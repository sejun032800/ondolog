/**
 * 각자의 하루 표의 짧은 이름 - 요청 · 응답 처리(I2 나 3절 · R199-8). ink 길에서만, 지면 표에 실리는 기록을 **한 요청에** 묶는다.
 *
 * - 보내는 것: 기록 id · 한 문장 · 장소(적었을 때) · 시간대 낱말. 사진 · 시각 · 누가 썼는지는 보내지 않는다.
 * - 받는 것: `{"labels":[{"id","label"}]}`. 이름마다 따로 본다 - 그 기록에 없는 낱말이 든 이름만 버리고 나머지는 쓴다(`setlogLabel.ts`).
 * - 이 결과가 없어도 코너와 호는 선다. 대체 이름은 호출부(`generateIssue.ts`)가 코드로 붙인다.
 *
 * 소속 판정(`scopedRecords`)은 비어 있다: 셋로그는 `RecordKind`에 없고, 조립(`participationAssembly.ts`)이 커플 · 기간을 이미 단언한다.
 * 돌려받은 id는 아래 `derive`가 보낸 기록 안에서만 찾는다.
 */
import { z } from 'zod'
import type { CornerModule, CornerResponseSpec, DerivedValues } from '../cornerPipeline.ts'
import { NO_ID_REFERENCES } from '../cornerPipeline.ts'
import type { LlmRequest, PromptBlock } from '../llmRequest.ts'
import { stringMaxCodePoints } from '../../../../src/types/corners/storedContent.ts'
import { SETLOG_LABEL_MAX, isGroundedLabel } from '../../../../src/engine/corners/setlogLabel.ts'
import { jsonLine } from './cornerCommon.ts'

export interface SetlogLabelRecord {
  readonly id: string
  readonly text: string
  readonly place?: string
  readonly timeband: string
}
export interface SetlogLabelsInput {
  readonly records: readonly SetlogLabelRecord[]
}

const setlogLabelsLlmSchema = z.object({ labels: z.array(z.object({ id: z.string(), label: z.string().nullable() })) })
type SetlogLabelsLlmOutput = z.infer<typeof setlogLabelsLlmSchema>

const SetlogLabelsStoredSchema = z.object({ labels: z.array(z.object({ id: z.string().min(1), label: stringMaxCodePoints(SETLOG_LABEL_MAX) })) })
export type SetlogLabelsStored = z.infer<typeof SetlogLabelsStoredSchema>

const INSTRUCTION_BLOCK: PromptBlock = {
  text: [
    '각자의 하루 기록마다 표에 넣을 짧은 이름을 하나씩 붙인다.',
    '- 10자 이내. 명사로 끝낸다.',
    '- 그 기록의 text와 place에 있는 낱말, 그리고 timeband 낱말만 쓴다. 비슷한 말로 바꾸거나 새 낱말을 더하지 않는다.',
    '- 기분이나 평가를 나타내는 말은 쓰지 않는다. 가장 눈에 띄는 물건이나 한 일을 고른다.',
    '- 예: text "비가 와서 우산을 두 개 챙겼다", timeband "아침" -> "아침 우산"',
    '- 붙일 말이 없으면 label을 null로 둔다.',
    '출력은 JSON 하나다: {"labels":[{"id":"입력의 id","label":"..."}]}',
  ].join('\n'),
}

function buildRequest(input: SetlogLabelsInput): LlmRequest {
  return {
    system: [INSTRUCTION_BLOCK],
    user: [
      {
        text: input.records
          .map((r) => jsonLine({ id: r.id, text: r.text, ...(r.place === undefined ? {} : { place: r.place }), timeband: r.timeband }))
          .join('\n'),
      },
    ],
  }
}

function responseSpec(input: SetlogLabelsInput): CornerResponseSpec<SetlogLabelsLlmOutput, SetlogLabelsStored> {
  return {
    llmSchema: setlogLabelsLlmSchema,
    isExplicitEmpty: () => false,
    references: NO_ID_REFERENCES,
    derive: (value): DerivedValues => {
      const parsed = setlogLabelsLlmSchema.safeParse(value)
      if (!parsed.success) return { ok: false, detail: parsed.error.message }
      // 같은 id가 두 번 오면 어느 쪽인지 알 수 없으므로 둘 다 쓰지 않는다.
      const labels = input.records.flatMap((r) => {
        const mine = parsed.data.labels.filter((x) => x.id === r.id)
        const label = mine.length === 1 ? mine[0].label : null
        return label !== null && isGroundedLabel(label, r) ? [{ id: r.id, label }] : []
      })
      return { ok: true, value: { labels } }
    },
    storedSchema: SetlogLabelsStoredSchema,
  }
}

export const setlogLabelsModule: CornerModule<SetlogLabelsInput, SetlogLabelsLlmOutput, SetlogLabelsStored> = {
  cornerName: '각자의 하루',
  pageTitle: '각자의 하루',
  hasMaterial: (input) => input.records.length > 0,
  scopedRecords: () => [],
  buildRequest: (input) => buildRequest(input),
  responseSpec: (input) => responseSpec(input),
}

/**
 * 2.0-B 우리 사이 Q4(AI 맞춤 질문) - 요청 · 응답 처리(MASTER 17-6 "Q4 생성 규칙" · R157-9 · 위임 `m20-b` ②). LLM 경로 두 곳 중 `_shared` 쪽(R132-1).
 *
 * - **주 1회 · 회차마다 한 번**. 이번 단계는 가짜 응답 시험만 한다(실제 호출 0). 운영에서 켜는 것은 마지막 실측(R135) - 부르는 곳은
 *   `scripts/ops/interviewQ4.ts`(CostMeter · 모델 fail-closed), 결과는 회차의 `generated_question`(jsonb `{text, basis, sourceRef}`)에 들어간다.
 * - 재료 = **그 주(월~일 KST)의 데이트 기록만**(날짜 · 장소 · 두 사람 메모 - 채팅 0). 그 주 데이트가 없으면 재료 없음 → 호출 0 → 3문항(MASTER "데이터 부족 시").
 * - 꼴: 질문 `question`(해요체 · 40자 · 한 문장) + 근거 `basis`(명사형 한 줄 · 30자) + 근거 데이트 id `sourceId`(입력에 있는 id만).
 *   고르지 못하면 `{"question":null}` → 명시적 빈 결과 → 3문항.
 * - 검사(고정 풀과 같은 질문 문장 규칙 · 자동 검사): 길이(40 · 30) · 정책어 · "유저/사용자"(84-a/g) · 말투(질문 = 해요체 · 근거 = 명사형) ·
 *   숫자 · 시각 · 요일(84-c - 근거 데이트의 입력값만) · **추궁 · 민감 주제 낱말**(`INTERVIEW_Q4_BANNED_WORDS` - 풀 규칙 2 · 3) ·
 *   **근거 밖 사건**(`sourceId`가 입력 데이트 id가 아니면 실패). 걸리면 골격의 재요청 1회 → 그래도 걸리면 3문항.
 * - 엔진을 부르지 않는다(Deno 경로). 원문을 출력에 옮겨 적지 않는다(질문 · 근거는 AI 문장 - 원문 칸 0).
 */

import { z } from 'zod'
import type { CornerContext, CornerModule, CornerResponseSpec, DerivedValues } from '../cornerPipeline.ts'
import { NO_ID_REFERENCES } from '../cornerPipeline.ts'
import type { LlmRequest, PromptBlock } from '../llmRequest.ts'
import { stringMaxCodePoints } from '../../../../src/types/corners/storedContent.ts'
import { COMMON_PRINCIPLES_BLOCK, dateLine, inChronologicalOrder, type DateRecord } from './cornerCommon.ts'
import { findJudgementWords, type ValueRule } from '../../../../src/engine/corners/valueChecks.ts'
import { runContentChecks, type ContentTarget } from '../../../../src/engine/corners/contentChecks.ts'
import { factsOfDate } from './contentTargets.ts'

/** 질문 40자 · 근거 30자(풀 규칙 1 · 계약 `couple_interview.json` basis max_chars 30). */
export const INTERVIEW_Q4_VALUE_RULES: readonly ValueRule[] = [
  { path: 'question', maxLength: 40 },
  { path: 'basis', maxLength: 30 },
]

/**
 * 추궁 · 판정 · 민감 주제 낱말(풀 문장 규칙 2 · 3 · 4 - `docs/magazine-2-0/interview-question-pool-r157.md` A절). 부분 문자열로 찾는다.
 * 규칙 2 "왜 ~했어요?" · "누가 더 ~?" · "서운했던 것은?" / 규칙 3 과거 연애 · 몸 · 외모 · 돈 · 건강 · 가족 갈등 · 성 / 규칙 4 한 사람을 깎는 말.
 */
export const INTERVIEW_Q4_BANNED_WORDS: readonly string[] = [
  '왜', '누가 더', '누가더', '서운', '섭섭', '잘못', '탓', '실망', '미안', '싸움', '싸웠', '다툼', '다퉜',
  '전 애인', '전애인', '전 남자친구', '전 여자친구', '헤어진', '몸무게', '살찐', '외모', '못생', '돈을', '돈이', '월급', '건강', '아팠', '가족', '부모님',
]

export interface InterviewQ4Input {
  /** 회차 시작일(월요일 KST) 'YYYY-MM-DD'. */
  readonly weekStart: string
  /** 그 주의 데이트 기록(입력 조립이 만든 `DateRecord`). 비면 재료 없음. */
  readonly dates: readonly DateRecord[]
}

export const interviewQ4LlmSchema = z.object({
  question: stringMaxCodePoints(40).nullable(),
  basis: stringMaxCodePoints(30).nullable().optional(),
  sourceId: z.string().min(1).nullable().optional(),
})
export type InterviewQ4LlmOutput = z.infer<typeof interviewQ4LlmSchema>

/** 회차 `generated_question`에 들어가는 모양. */
export const InterviewQ4StoredSchema = z.object({
  text: stringMaxCodePoints(40),
  basis: stringMaxCodePoints(30),
  sourceRef: z.string().min(1),
})
export type InterviewQ4Stored = z.infer<typeof InterviewQ4StoredSchema>

const CORNER_INSTRUCTION_BLOCK: PromptBlock = {
  text: [
    '코너: 우리 사이 - 이번 주 네 번째 질문(Q4)',
    '',
    '입력은 두 사람이 이번 주에 함께한 데이트 기록이다. 그중 한 데이트에서 실제로 있었던 일을 소재로, 두 사람에게 똑같이 묻는 질문 하나를 쓴다.',
    '각자 자기 답을 쓰고 상대의 답을 짐작하는 코너다. 그래서 두 사람 모두 답할 수 있고, 상대가 짐작해 볼 수 있는 질문이어야 한다.',
    '',
    '쓰는 것',
    '- question(질문 칸, 40자 이내, 한 문장, 해요체로 끝나는 물음): 예) "그날 카페에서 가장 기억에 남는 메뉴는 뭐예요?"',
    '- basis(라벨 칸, 30자 이내, 명사형): 어느 기록에서 나온 질문인지 - 예) "10월 9일 캠핑 기록"',
    '- sourceId: 소재로 삼은 데이트의 id(입력에 있는 id 그대로)',
    '',
    '쓰지 않는 것',
    '- 입력에 없는 사건 · 장소 · 날짜. 사진 속 모습 짐작.',
    '- "왜 그랬어요?", "누가 더 ~?" 같은 추궁 · 비교 질문, 서운함 · 다툼을 묻는 질문.',
    '- 과거 연애 · 몸 · 외모 · 돈 · 건강 · 가족 이야기.',
    '- 한 사람만 아는 일을 묻는 질문.',
    '',
    '고를 수 없으면 {"question":null}을 낸다.',
    '',
    '출력 형식(JSON 하나)',
    '{"question":"…예요?","basis":"…","sourceId":"…"} 또는 {"question":null}',
  ].join('\n'),
  cacheBreakpoint: true,
}

function buildRequest(input: InterviewQ4Input): LlmRequest {
  if (input.dates.length === 0) throw new Error('interviewQ4.buildRequest: 재료 없음 - hasMaterial이 먼저 막는다')
  return {
    system: [COMMON_PRINCIPLES_BLOCK, CORNER_INSTRUCTION_BLOCK],
    user: [
      { text: `이번 주: ${input.weekStart}부터 7일` },
      { text: ['이번 주 데이트(한 줄이 한 건):', ...inChronologicalOrder(input.dates).map((d) => dateLine(d, false, true))].join('\n') },
    ],
  }
}

function contentChecksFor(input: InterviewQ4Input): (llm: InterviewQ4LlmOutput) => string[] {
  return (llm) => {
    if (llm.question === null) return []
    const out: string[] = []
    const source = input.dates.find((d) => d.id === llm.sourceId)
    if (source === undefined) {
      out.push('sourceId: 입력 데이트의 id가 아니다(근거 밖 사건)')
      return out
    }
    if (llm.basis === null || llm.basis === undefined) out.push('basis: 근거 한 줄이 없다')
    const facts = factsOfDate(source)
    const day = source.source.dateOn.slice(0, 10)
    const targets: ContentTarget[] = [{ field: 'question', tone: 'question', text: llm.question, facts, contextDates: [day], knownDates: [day] }]
    if (typeof llm.basis === 'string') targets.push({ field: 'basis', tone: 'label', text: llm.basis, facts, contextDates: [day], knownDates: [day] })
    out.push(...runContentChecks(targets))
    out.push(...findJudgementWords(llm, ['question', 'basis'], INTERVIEW_Q4_BANNED_WORDS))
    return out
  }
}

function deriveFor() {
  return (value: unknown): DerivedValues => {
    const parsed = interviewQ4LlmSchema.safeParse(value)
    if (!parsed.success) return { ok: false, detail: parsed.error.message }
    const { question, basis, sourceId } = parsed.data
    if (question === null || typeof basis !== 'string' || typeof sourceId !== 'string') return { ok: false, detail: '질문 · 근거 · 근거 id가 모두 있어야 한다' }
    return { ok: true, value: { text: question, basis, sourceRef: sourceId } }
  }
}

function responseSpec(input: InterviewQ4Input, _context: CornerContext): CornerResponseSpec<InterviewQ4LlmOutput, InterviewQ4Stored> {
  return {
    llmSchema: interviewQ4LlmSchema,
    isExplicitEmpty: (llm) => llm.question === null,
    references: NO_ID_REFERENCES,
    derive: deriveFor(),
    storedSchema: InterviewQ4StoredSchema,
    valueRules: INTERVIEW_Q4_VALUE_RULES,
    contentChecks: contentChecksFor(input),
  }
}

export const interviewQ4Module: CornerModule<InterviewQ4Input, InterviewQ4LlmOutput, InterviewQ4Stored> = {
  cornerName: '우리 사이',
  pageTitle: '우리 사이',
  hasMaterial: (input) => input.dates.length > 0,
  scopedRecords: (input) => input.dates,
  buildRequest: (input) => buildRequest(input),
  responseSpec,
}

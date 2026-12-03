/**
 * 2.0-A2 연애리그 별지 (코너 `league_monthly`) — 변동 해설 요청 만들기 · 응답 처리 (MASTER 17-3 · 기획서 2절 5. · 계약 `league_monthly.json`).
 * 위임: .claude/state/prompts/phase-7/m20-a2-dispatch-league.md ⑥.
 *
 * ── 이 코너가 하는 것 ───────────────────────────────────────────────────
 * 지면의 숫자 칸(주간 카드 · OVR · 매치 리포트 · 능력치 배분 · 변동 근거)은 엔진(`src/engine/leagueSeason.ts`)이 정해 입력으로 들어온다.
 * LLM은 **1회**, 변동 항목마다 `explanation`(왜 움직였나 한두 문장)을 쓰고, 근거 주의 메시지 후보 가운데 인용할 줄을 **id로** 고른다(없으면 null).
 * 변동 항목이 0개면(관측 주가 없거나 움직임이 반올림 뒤 0) 호출하지 않는다 - 호출부가 같은 검증 길로 빈 해설(`{"changes":[]}`)을 저장한다(LLM 0).
 *
 * ── 인용 (R158-11 · R29-3) ───────────────────────────────────────────────
 * 다정한 말들의 **다툼 · 화해 맥락 제외 검사를 똑같이** 건다: 같은 제외 기준 문장(`SWEET_WORDS_CONFLICT_RULES` - 시험이 다정한 말들 요청 안에
 * 같은 문장이 있는지 대조) + 고른 줄마다 `conflict`(자기 점검, 필수) + 골격의 `dropFlagged`가 `true`인 줄을 뺀다
 * (`supabase/functions/_shared/corners/sweetWords.ts:101` `dropConflictLines`와 같은 처리). 통과한 줄이 없으면 그 항목의 근거는 날짜(주) + 지표만이고
 * `excerpt`는 null이다. 원문은 LLM이 쓰지 않고 골격이 id로 채운다(자르지 않음). 후보는 길이 상한(`LEAGUE_EXCERPT_MAX_CHARS`) 안의 줄만 - 넘는 줄은 후보에서 뺀다.
 *
 * ── 검사 (지금 것 그대로 + 코너 규칙) ────────────────────────────────────
 * - 길이(`explanation` 120 - 계약 max_chars) · 금지어(정책어 · 판정 낱말).
 * - 말투 합니다체 · 숫자 · 날짜 · 요일 대조(84-c `runContentChecks`) - 그 항목의 숫자(전 · 후 · 증감 · 지표 값 · 주차)와 **근거 주의 날짜만** 사실로 준다
 *   → "근거 밖 날짜"는 숫자 대조가 거른다.
 * - 하락 해설 규격(MASTER 17-3): 태도 · 의지 · 성의 낱말(`LEAGUE_ATTITUDE_WORDS`) · 별지 금지 표시 낱말(질투 · 집착 · 신경성 · 멘탈 회복력)이 있으면 실패.
 * 어기면 골격이 재요청 1회 → 그래도 어기면 실패(지금 규칙).
 *
 * ── 이 파일이 하지 않는 것 ────────────────────────────────────────────────
 * 엔진을 부르지 않는다(Deno 경로). 숫자는 호출부가 넣는다.
 */

import { z } from 'zod'
import type { CornerContext, CornerModule, CornerResponseSpec, DerivedValues, ReferenceMapping } from '../cornerPipeline.ts'
import type { LlmRequest, PromptBlock } from '../llmRequest.ts'
import { periodLabelOf } from '../periodLabel.ts'
import { LEAGUE_PAGE_TITLES } from '../../../../src/types/corners/cornerTitles.ts'
import {
  CORNER_SCHEMA_VERSION,
  LeagueMonthlyStoredSchema,
  codePointLength,
  stringMaxCodePoints,
  type LeagueMonthlyPayload,
  type LeagueMonthlyStored,
} from '../../../../src/types/corners/storedContent.ts'
import { COMMON_PRINCIPLES_BLOCK, inChronologicalOrder, jsonLine, messageLine, type ChatMessageRecord } from './cornerCommon.ts'
import { SPACED_HONORIFIC, TWO_PEOPLE_BANNED, findJudgementWords, type ValueRule } from '../../../../src/engine/corners/valueChecks.ts'
import { createNumberFacts, kstParts, runContentChecks, type ContentTarget, type NumberFacts } from '../../../../src/engine/corners/contentChecks.ts'

/** 인용 후보 한 줄의 길이 상한(코드 포인트). 넘는 줄은 후보에서 뺀다(자르지 않음 - R29-3). v0 · 메인 세션 안(지면 해설 상자 높이 · measure.json v2 `excerptLines`). */
export const LEAGUE_EXCERPT_MAX_CHARS = 60
/** 변동 항목 하나에 주는 인용 후보 수 상한(그 주 그 사람의 글 메시지를 시각 순으로 고르게 뽑는다). */
export const LEAGUE_QUOTE_CANDIDATES_MAX = 12

/**
 * 다정한 말들(17-4)의 제외 기준 문장 - **같은 문장**을 쓴다(R158-11). `sweetWords.ts` 코너 지시 블록의 줄과 바이트가 같아야 한다(시험이 대조).
 */
export const SWEET_WORDS_CONFLICT_RULES: readonly string[] = [
  '- 제외: 다툼, 비난, 냉담한 발화. 서로 날이 선 말이 오간 날의 대화와, 그 뒤에 풀어가는 화해 대화(사과, 서운함을 주고받는 말)도 싣지 않는다.',
  '- 다툼이나 화해를 가리키는 말은 표현이 다정해도 싣지 않는다. 다툼의 맥락 자체를 소환하지 않는다.',
]

/** 하락 해설 규격(17-3 "개인의 태도 · 의지 · 성의를 원인으로 지목하지 않는다") - 낱말(부분 문자열). 따옴표 안 원문 인용은 검사 밖. */
export const LEAGUE_ATTITUDE_WORDS: readonly string[] = [
  '소홀',
  '성의',
  '무성의',
  '무관심',
  '관심이 줄',
  '관심이 식',
  '마음이 식',
  '애정이 식',
  '덜 챙',
  '챙기지 않',
  '무심',
  '귀찮',
  '게을',
  '태도',
  '의지',
  '노력이 부족',
  '노력하지 않',
  '신경을 덜',
  '탓',
  '잘못',
]
/** 별지 표시 금지 낱말(R158-10 · R160-5 · R161-7) - 엔진 `LEAGUE_BANNED_DISPLAY_WORDS`와 같다(시험이 대조). */
export const LEAGUE_DISPLAY_BANNED_WORDS: readonly string[] = ['질투', '집착', '신경성', '멘탈 회복력']

export const LEAGUE_VALUE_RULES: readonly ValueRule[] = [{ path: 'changes[].explanation', maxLength: 120 }]

// ---------------------------------------------------------------------------
// 입력
// ---------------------------------------------------------------------------

/** 엔진이 정한 지면 숫자 칸(해설 · 인용 원문 빼고 전부). */
export type LeagueFactsPayload = Omit<LeagueMonthlyPayload, 'statChanges'>

export interface LeagueChangeInput {
  /** "a.emp" 꼴 - 응답이 같은 열쇠 · 같은 순서로 돌아와야 한다. */
  readonly key: string
  readonly side: 'a' | 'b'
  readonly name: string
  readonly stat: LeagueMonthlyPayload['statChanges'][number]['stat']
  readonly statLabel: string
  readonly from: number
  readonly to: number
  readonly delta: number
  readonly evidence: { readonly weekIndex: number; readonly weekLabel: string; readonly days: readonly string[]; readonly metrics: readonly { key: string; label: string; valueText: string }[] }
  /** 근거 주 · 그 사람의 인용 후보(메시지 레코드 - 원문은 골격이 id로 채운다). */
  readonly quoteCandidates: readonly ChatMessageRecord[]
}

export interface LeagueInput {
  /** null = 빠짐(성격 정보 없음 · 채팅 주 2주 미만) → 호출 전 `insufficient_input`. */
  readonly facts: LeagueFactsPayload | null
  readonly changes: readonly LeagueChangeInput[]
}

// ---------------------------------------------------------------------------
// LLM 출력
// ---------------------------------------------------------------------------

const ExcerptRefSchema = z.object({ messageId: z.string().min(1), conflict: z.boolean() })

export const leagueLlmSchema = z.object({
  changes: z
    .array(
      z.object({
        key: z.string().min(1),
        explanation: stringMaxCodePoints(120),
        excerpt: ExcerptRefSchema.nullable(),
      }),
    )
    .max(3),
})
export type LeagueLlmOutput = z.infer<typeof leagueLlmSchema>

/** R158-11 - 자기 점검 표시(`conflict: true`)가 붙은 인용을 뺀다(해설은 남긴다 → 근거는 날짜 + 지표만). 순수 함수. */
export function dropConflictExcerpts(llm: LeagueLlmOutput): LeagueLlmOutput {
  return { changes: llm.changes.map((c) => (c.excerpt !== null && c.excerpt.conflict === true ? { ...c, excerpt: null } : c)) }
}

export const LEAGUE_REFERENCES: ReferenceMapping = {
  kind: 'fields',
  fields: [{ path: 'changes[].excerpt.messageId', kind: 'message', copy: { text: 'text', at: 'at' } }],
}

// ---------------------------------------------------------------------------
// 요청
// ---------------------------------------------------------------------------

const CORNER_INSTRUCTION_BLOCK: PromptBlock = {
  text: [
    '코너: 연애리그 · 왜 움직였나',
    '',
    '두 사람의 스탯(성격 검사로 시작해 대화 지표로 고친 숫자)이 이번 달에 움직였다. 숫자와 근거는 이미 정해졌다. 너는 항목마다 그 근거를 담백하게 설명하는 문장(explanation)을 쓰고, 근거 주의 메시지 후보 가운데 인용할 한 줄을 id로 고른다.',
    '',
    '쓰는 것',
    '- explanation(글 칸, 120자 이내, 한두 문장): 입력의 근거(주 · 지표 값)에서 드러나는 사실만 쓴다. 모든 문장을 합니다체로 끝낸다.',
    '- 수치가 내려간 항목은 원인을 상황과 맥락(일정, 야근, 이동, 계절 등 입력에 드러난 것)에만 둔다. 개인의 태도, 의지, 성의를 원인으로 지목하지 않는다. 예: "답장에 소홀해졌습니다", "상대를 덜 챙겼습니다"는 쓰지 않는다.',
    '- 근거에 상황 정보가 없으면 해석하지 않고 사실만 쓴다. 예: "3주차에 답장 간격이 길어졌습니다."',
    '- 숫자 · 날짜는 그 항목의 입력에 있는 것만 쓴다. 근거 주 밖의 날짜, 입력에 없는 원인, 백분위, 순위를 만들지 않는다.',
    '- 스탯 이름은 입력의 statLabel 그대로 쓴다. 한 사람을 문제 삼거나, 두 사람을 견주어 낫다 못하다를 말하지 않는다.',
    '- 사람을 부를 때는 이름 뒤에 "님"을 붙여 쓴다(띄어 쓰지 않는다 - 예: 세준님). 두 사람을 함께 부를 때는 "두 사람"이라고 쓴다("두 분"은 쓰지 않는다).',
    '- excerpt: 그 항목의 quoteCandidates 가운데 근거를 보여 주는 한 줄의 messageId. 고를 줄이 없으면 null이다. 원문은 쓰지 않는다. id만 쓴다.',
    '- 수치가 내려간 항목(direction "내렸다")은 excerpt를 늘 null로 쓴다 - 근거는 날짜와 지표만이다. 인용은 올라간 항목에만 둔다.',
    '',
    '인용 고르는 기준(다정한 말들과 같다)',
    ...SWEET_WORDS_CONFLICT_RULES,
    '- conflict(자기 점검): 고른 줄마다 반드시 true나 false로 쓴다. 고른 뒤 앞뒤 메시지를 다시 보고, 그 말이 다툼이 있던 날에 오간 말이거나 다툼 뒤에 풀어가는 화해(사과, 서운함을 주고받는 말)의 맥락이면 true, 아니면 false다. 표현이 다정해도 그 맥락이면 true다. true로 표시한 줄은 지면에 실리지 않는다. 확신이 서지 않으면 true로 쓴다.',
    '',
    '출력 형식(JSON 하나) - changes는 입력 항목과 같은 key · 같은 순서다.',
    '{"changes":[{"key":"a.emp","explanation":"...","excerpt":{"messageId":"입력의 id","conflict":false}}]}',
  ].join('\n'),
  cacheBreakpoint: true,
}

function changePrompt(c: LeagueChangeInput): Record<string, unknown> {
  return {
    key: c.key,
    name: c.name,
    statLabel: c.statLabel,
    from: c.from,
    to: c.to,
    delta: c.delta,
    direction: c.delta > 0 ? '올랐다' : '내렸다',
    evidence: { week: c.evidence.weekLabel, metrics: c.evidence.metrics.map((m) => ({ label: m.label, value: m.valueText })) },
  }
}

function buildRequest(input: LeagueInput, context: CornerContext): LlmRequest {
  if (input.facts === null || input.changes.length === 0) throw new Error('league.buildRequest: 해설할 변동이 없다 - 호출부가 LLM 0 길로 저장한다')
  const user: { text: string }[] = [{ text: `기간: ${periodLabelOf(context)}` }]
  for (const c of input.changes) {
    user.push({
      text: [
        `항목(JSON): ${jsonLine(changePrompt(c))}`,
        'quoteCandidates(한 줄이 한 건, 시각 순):',
        ...(c.quoteCandidates.length === 0 ? ['(없음 - excerpt는 null)'] : inChronologicalOrder(c.quoteCandidates).map(messageLine)),
      ].join('\n'),
    })
  }
  return { system: [COMMON_PRINCIPLES_BLOCK, CORNER_INSTRUCTION_BLOCK], user }
}

// ---------------------------------------------------------------------------
// 검사
// ---------------------------------------------------------------------------

/** 항목 하나의 사실(숫자 대조) - 전 · 후 · 증감 · 지표 값의 숫자 · 주차 번호 · 근거 주의 날짜 · 그달. */
export function leagueChangeFacts(c: LeagueChangeInput): NumberFacts {
  const b = createNumberFacts()
  for (const n of [c.from, c.to, c.delta, Math.abs(c.delta), c.evidence.weekIndex]) b.addNumber(n)
  for (const m of c.evidence.metrics) for (const x of m.valueText.matchAll(/\d+(?:\.\d+)?/g)) b.addNumber(Number(x[0]))
  for (const d of c.evidence.days) b.addDate(d)
  for (const q of c.quoteCandidates) {
    const p = kstParts(q.source.at)
    if (p !== null) b.addDate(p.date)
  }
  b.addNumber(2) // 두 사람
  return b.build()
}

function contentChecksFor(input: LeagueInput): (llm: LeagueLlmOutput) => string[] {
  return (llm) => {
    const out: string[] = []
    const byKey = new Map(input.changes.map((c) => [c.key, c] as const))
    const targets: ContentTarget[] = []
    llm.changes.forEach((x, i) => {
      const c = byKey.get(x.key)
      if (c === undefined) return
      targets.push({ field: `changes[${i}].explanation`, tone: 'text', text: x.explanation, facts: leagueChangeFacts(c), contextDates: c.evidence.days, knownDates: c.evidence.days })
    })
    out.push(...runContentChecks(targets))
    out.push(...findJudgementWords(llm, ['changes[].explanation'], [...LEAGUE_ATTITUDE_WORDS, ...LEAGUE_DISPLAY_BANNED_WORDS]))
    // R171-10 · R171-5 - 호칭 "○○님"(붙여 씀) · "두 사람"
    llm.changes.forEach((x, i) => {
      if (x.explanation.includes(TWO_PEOPLE_BANNED)) out.push(`changes[${i}].explanation: "두 분" 대신 "두 사람"(R171-5)`)
      if (SPACED_HONORIFIC.test(x.explanation)) out.push(`changes[${i}].explanation: 호칭은 이름에 붙여 "○○님"(R171-10)`)
    })
    return out
  }
}

// ---------------------------------------------------------------------------
// 파생 · 저장
// ---------------------------------------------------------------------------

const FilledSchema = z.object({
  changes: z.array(
    z.object({
      key: z.string(),
      explanation: z.string(),
      excerpt: z.object({ messageId: z.string(), text: z.string(), at: z.string() }).nullable(),
    }),
  ),
})

function deriveFor(input: LeagueInput, context: CornerContext) {
  const titles = LEAGUE_PAGE_TITLES.league_monthly
  return (value: unknown): DerivedValues => {
    const parsed = FilledSchema.safeParse(value)
    if (!parsed.success) return { ok: false, detail: parsed.error.message }
    if (input.facts === null) return { ok: false, detail: '재료 없음' }
    const got = parsed.data.changes
    if (got.length !== input.changes.length || got.some((x, i) => x.key !== input.changes[i].key)) {
      return { ok: false, detail: '변동 항목의 열쇠 · 순서가 입력과 다르다' }
    }
    const statChanges = []
    for (const [i, c] of input.changes.entries()) {
      // R171-8 - 하락(▼)은 인용 0으로 고정(날짜 + 지표만) - 후보가 와도 싣지 않는다
      const x = c.delta < 0 ? { ...got[i], excerpt: null } : got[i]
      if (x.excerpt !== null) {
        if (!c.quoteCandidates.some((q) => q.id === x.excerpt?.messageId)) return { ok: false, detail: `changes[${i}]: 그 항목의 인용 후보가 아닌 id` }
        if (codePointLength(x.excerpt.text) > LEAGUE_EXCERPT_MAX_CHARS) return { ok: false, detail: `changes[${i}]: 인용 길이 상한 초과` }
      }
      statChanges.push({
        side: c.side,
        name: c.name,
        stat: c.stat,
        statLabel: c.statLabel,
        from: c.from,
        to: c.to,
        delta: c.delta,
        explanation: x.explanation,
        evidence: [
          {
            weekLabel: c.evidence.weekLabel,
            metrics: [...c.evidence.metrics],
            excerpt: x.excerpt?.text ?? null,
            messageId: x.excerpt?.messageId ?? null,
            at: x.excerpt?.at ?? null,
          },
        ],
      })
    }
    return {
      ok: true,
      value: {
        schemaVersion: CORNER_SCHEMA_VERSION,
        header: { cornerName: titles.cornerName, title: titles.pageTitle, periodLabel: periodLabelOf(context) },
        payload: { ...input.facts, statChanges },
      },
    }
  }
}

export function leagueResponseSpec(input: LeagueInput, context: CornerContext): CornerResponseSpec<LeagueLlmOutput, LeagueMonthlyStored> {
  return {
    llmSchema: leagueLlmSchema,
    isExplicitEmpty: () => false,
    dropFlagged: dropConflictExcerpts,
    references: LEAGUE_REFERENCES,
    derive: deriveFor(input, context),
    storedSchema: LeagueMonthlyStoredSchema,
    valueRules: LEAGUE_VALUE_RULES,
    contentChecks: contentChecksFor(input),
  }
}

export const leagueModule: CornerModule<LeagueInput, LeagueLlmOutput, LeagueMonthlyStored> = {
  cornerName: LEAGUE_PAGE_TITLES.league_monthly.cornerName,
  pageTitle: LEAGUE_PAGE_TITLES.league_monthly.pageTitle,
  // 재료(성격 두 사람 · 채팅 주 2주 이상)와 해설할 변동이 있을 때만 LLM 1회. 변동 0개는 호출부가 LLM 0 길로 저장한다.
  hasMaterial: (input) => input.facts !== null && input.changes.length > 0,
  scopedRecords: (input) => input.changes.flatMap((c) => c.quoteCandidates),
  buildRequest,
  responseSpec: leagueResponseSpec,
}

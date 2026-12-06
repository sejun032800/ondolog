/// <reference types="jest" />
/**
 * 2.0-X2 실측 고침(ROADMAP r171 R171-3 · R171-5 ~ R171-8 · R171-10) - 코너 응답 처리 · 프롬프트(가짜 클라이언트 · LLM 0).
 * 실측 원문(2.0-X · 합성 데이터)의 문장이 새 검사에 걸리는지 본다. 엔진 정수(R171-6)는 `__tests__/engine/m20a1Engines.test.ts`.
 */
import { processCornerResponse, runCornerModule, type CornerContext } from '../cornerPipeline.ts'
import { thisMonthLlmSchema, thisMonthModule, type ThisMonthInput } from './thisMonth.ts'
import { loveDnaModule, type LoveDnaFactsInput } from './loveDna.ts'
import { leagueModule, type LeagueInput } from './leagueMonthly.ts'
import { CHAT_MESSAGES, DATE_THIS_1, DATE_THIS_2, MONTHLY_CONTEXT, PHOTOS, scriptedLlmClient } from '../testFixtures/cornerFixtures.ts'
import { LOVE_DNA_EFFECT_WORDS, SPACED_HONORIFIC, THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX, THIS_MONTH_VALUE_RULES } from '../../../../src/engine/corners/valueChecks.ts'
import type { ChatMessageRecord } from './cornerCommon.ts'
import { LEAGUE_V0, computeLeagueSeason } from '../../../../src/engine/leagueSeason'
import type { NormData } from '../../../../src/engine/normPercentile'
import { leagueInputOf } from '../../../../scripts/ops/leagueInput.ts'
import { CHAT_DAYS_FOUR_WEEKS, PEOPLE, PROFILE_A, PROFILE_B, septemberEvents } from '../../../../scripts/ops/fixtures/m20a2-league/leagueFixtures'
import NORM_JSON from '../../../../src/engine/data/norm-synthetic-v3.json'

// ---------------------------------------------------------------------------
// ① 이달의 우리 소기사 본문 상한(R171-3)
// ---------------------------------------------------------------------------

const TM_INPUT: ThisMonthInput = { messages: CHAT_MESSAGES, photos: PHOTOS, dates: [DATE_THIS_1, DATE_THIS_2] }
function tm(body0: string) {
  return {
    kind: 'theme',
    theme: {
      headline: '새로운 동네를 다닌 달',
      lead: '이번 달에는 연남동과 성수동에 다녀온 기록이 남았습니다.',
      polarity: 'neutral',
      signals: [{ kind: 'place', value: '연남동', evidence: [{ type: 'date', dateId: 'd-1' }] }],
    },
    articles: [
      { title: '연남동의 하루', body: body0, evidence: [{ type: 'date', dateId: 'd-1' }] },
      { title: '아침 인사', body: '비가 오던 아침에 오간 대화가 있었습니다.', evidence: [{ type: 'message', messageId: 'm-1' }] },
    ],
    closing: '다음 달에도 새로운 곳을 찾아가 봅니다.',
  }
}
const body = (n: number) => ('연남동 골목에서 오래 걸었습니다. ').repeat(20).slice(0, n - 5) + '있습니다.'

// R172-4 - 상수 80 하나가 변형별 상한표로 바뀌었다(`THIS_MONTH_ARTICLE_BODY_CAPS` · 변형별 시험은 `r172Cleanup.test.ts`).
// 이 견본(`tm`)은 사진 근거가 없어 한 단(250 · R173-1) - 스키마 · 값 규칙은 표의 최댓값.
describe('① 이달의 우리 소기사 본문 상한 - 스키마 · 값 규칙 = 상한표의 최댓값(R172-4)', () => {
  it('스키마 · 값 규칙이 같은 값(250)', () => {
    expect(THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX).toBe(250)
    expect(THIS_MONTH_VALUE_RULES.find((r) => r.path === 'articles[].body')?.maxLength).toBe(THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX)
    expect(thisMonthLlmSchema.safeParse(tm(body(250))).success).toBe(true)
    expect(thisMonthLlmSchema.safeParse(tm(body(251))).success).toBe(false)
  })

  it('상한 이하 통과 · 넘으면 다시 받기(1회) - 원문 자르기 0', async () => {
    expect([...body(250)].length).toBe(250)
    expect(processCornerResponse(thisMonthModule, JSON.stringify(tm(body(250))), TM_INPUT, MONTHLY_CONTEXT).ok).toBe(true)
    const over = processCornerResponse(thisMonthModule, JSON.stringify(tm(body(251))), TM_INPUT, MONTHLY_CONTEXT)
    expect(over.ok).toBe(false)
    if (!over.ok) expect(over.reason).toBe('schema_invalid')
    const client = scriptedLlmClient([JSON.stringify(tm(body(300))), JSON.stringify(tm(body(70)))])
    const r = await runCornerModule(thisMonthModule, { input: TM_INPUT, context: MONTHLY_CONTEXT, llmClient: client })
    expect(client.requests.length).toBe(2)
    expect(r.outcome).toBe('success')
    if (r.outcome === 'success') expect((r.content.payload as { articles: { body: string }[] }).articles[0].body).toBe(body(70))
  })
})

// ---------------------------------------------------------------------------
// ③ ⑤ ⑧ 두 사람의 결
// ---------------------------------------------------------------------------

const FACTS: LoveDnaFactsInput = {
  score: { base: 61, chatDelta: 23, chatApplied: true, total: 84, coeffVersion: 'dna_v0', previousTotal: 86, delta: -2, firstIssue: false },
  partners: [{ name: '세준', labelKo: null }, { name: '서영', labelKo: null }],
  bigFive: [
    { key: 'o', label: '개방성', a: 62, b: 74, gap: 12, relation: 'close' },
    { key: 'c', label: '성실성', a: 70, b: 42, gap: 28, relation: 'apart' },
    { key: 'e', label: '외향성', a: 78, b: 24, gap: 54, relation: 'apart' },
    { key: 'a', label: '우호성', a: 55, b: 48, gap: 7, relation: 'close' },
    { key: 'n', label: '감정의 진폭', a: 38, b: 61, gap: 23, relation: 'apart' },
  ],
  sternberg: { intimacy: { a: 70, b: 70, shared: 70 }, passion: { a: 60, b: 60, shared: 60 }, commitment: { a: 75, b: 75, shared: 75 } },
  attachment: { a: 'secure', b: 'avoidant', pairLabel: '각자의 자리를 지켜 주는 짝' },
  actionTipsAllowed: false,
}
const DNA_OK = {
  explain: '일치율 84는 성격 검사로 정한 기저 61에 이번 달 대화의 결 23을 더해 나왔습니다.',
  attachmentCombo: { body: '조용함, 자기 세계라는 결이 두 사람 사이에 놓여 있습니다.' },
  strengths: ['개방성은 세준님 62, 서영님 74입니다.', '우호성은 세준님 55, 서영님 48입니다.'],
  complements: ['외향성은 세준님 78, 서영님 24로 세준님 쪽이 높습니다.', '성실성은 세준님 70, 서영님 42입니다.'],
  tryTogether: [],
}
const dna = (over: Record<string, unknown>) => processCornerResponse(loveDnaModule, JSON.stringify({ ...DNA_OK, ...over }), { facts: FACTS }, MONTHLY_CONTEXT)
const detail = (r: ReturnType<typeof dna>) => (r.ok ? '' : r.detail)

describe('③ ⑤ ⑧ 두 사람의 결 - 사실만 · 표제 = 짝 문장 · 두 사람 단위 · 호칭', () => {
  it('바른 응답 - 표제는 엔진 짝 문장 그대로(LLM 표제 0) · 정수 숫자 대조 통과', () => {
    const r = dna({})
    expect(r.ok).toBe(true)
    if (r.ok) {
      const p = (r.content as unknown as { payload: { attachmentCombo: { headline: string; body: string } } }).payload
      expect(p.attachmentCombo.headline).toBe('각자의 자리를 지켜 주는 짝')
    }
    // LLM이 표제를 보내도 쓰이지 않는다(스키마 밖 키는 버림)
    const r2 = dna({ attachmentCombo: { headline: '조용함과 자기 세계의 결이 놓인 조합', body: DNA_OK.attachmentCombo.body } })
    expect(r2.ok && (r2.content as unknown as { payload: { attachmentCombo: { headline: string } } }).payload.attachmentCombo.headline).toBe('각자의 자리를 지켜 주는 짝')
  })

  it('③ 2.0-X 실측 원문의 효과 · 이득 꼴은 걸린다(다른 점 · 닮은 점 · 애착 본문)', () => {
    for (const s of ['성실성은 70과 42로, 서로 다른 결을 더해 줍니다.', '외향성은 78과 24로, 바깥과 안쪽의 결이 어우러집니다.',
      '감정의 진폭은 38과 61로, 서로 다른 결로 폭을 넓힙니다', '성실성은 70과 42로, 서로 다른 결을 나눠 가집니다', '감정의 진폭은 38과 61로, 서로 다른 온도를 더합니다.']) {
      const r = dna({ complements: [s, DNA_OK.complements[1]] })
      expect(r.ok).toBe(false)
      expect(detail(r)).toMatch(/complements/)
    }
    expect(LOVE_DNA_EFFECT_WORDS).toEqual(expect.arrayContaining(['어우러', '더해 주', '폭을 넓', '나눠 가']))
  })

  it('⑤ 애착 본문 - 한 사람을 따로 규정 0(이름 0) · 없는 값 문장 0', () => {
    expect(detail(dna({ attachmentCombo: { body: '서영 님의 결은 조용함, 자기 세계라는 말로 불립니다.' } }))).toMatch(/이름 0/)
    expect(detail(dna({ attachmentCombo: { body: '세준 님 쪽 결을 부르는 말은 이번 기록에 없습니다.' } }))).toMatch(/없는 값/)
  })

  it('⑤ 프롬프트의 애착 결 말 = 있는 말만 · 누구 것인지 붙이지 않음', () => {
    const user = loveDnaModule.buildRequest({ facts: FACTS }, MONTHLY_CONTEXT).user.map((b) => b.text).join('\n')
    expect(user).toContain('"attachmentWords":["조용함, 자기 세계"]')
    expect(user).not.toMatch(/attachmentWords":\[[^\]]*null/)
  })

  it('⑧ "두 분" · 띄어 쓴 "세준 님"은 걸린다 · 붙여 쓴 "세준님"은 통과', () => {
    expect(detail(dna({ explain: '두 분의 일치율 84는 기저 61에 대화 23을 더해 나왔습니다.' }))).toMatch(/두 사람/)
    expect(detail(dna({ strengths: ['개방성은 세준 님 62, 서영 님 74입니다.', DNA_OK.strengths[1]] }))).toMatch(/○○님/)
    expect(SPACED_HONORIFIC.test('세준님')).toBe(false)
    expect(SPACED_HONORIFIC.test('세준 님')).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// ⑥ 리그 하락 해설 인용 0
// ---------------------------------------------------------------------------

const NORM = NORM_JSON as unknown as NormData
const CONTEXT: CornerContext = { coupleId: 'c-x2', cadence: 'monthly', period: { start: new Date('2026-09-01T00:00:00+09:00'), end: new Date('2026-10-01T00:00:00+09:00') } }

function leagueInput(): LeagueInput {
  // 1주차 빠른 답장 · 3 ~ 4주차 아주 느린 답장 → a.pus 하락(▼) · b.pus 상승(▲)
  const events = [...septemberEvents([2, 4], { gapA: 1, gapB: 1 }), ...septemberEvents(CHAT_DAYS_FOUR_WEEKS.slice(2), { gapA: 300, gapB: 400 })]
  const records: ChatMessageRecord[] = events.map((e) => ({
    id: e.id, coupleId: 'c-x2', kind: 'message', occurredAt: new Date(e.sentAt),
    source: { speaker: e.senderId === PEOPLE[0] ? PROFILE_A.name : PROFILE_B.name, text: e.text ?? '', at: e.sentAt, attribution: { display: '낮', at: e.sentAt, source: 'chat' } },
  }))
  const season = computeLeagueSeason({ profiles: { a: PROFILE_A, b: PROFILE_B }, people: PEOPLE, events, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: LEAGUE_V0 })
  return leagueInputOf(season, PEOPLE, events, records)
}

describe('⑥ 리그 하락(▼) 해설 - 인용 0 · 상승 인용 유지', () => {
  it('근거 고르기 단계에서 하락 항목은 인용 후보 0 · 상승은 후보 그대로', () => {
    const input = leagueInput()
    expect(input.changes.some((c) => c.delta < 0)).toBe(true)
    for (const c of input.changes) {
      if (c.delta < 0) expect(c.quoteCandidates).toEqual([])
    }
    expect(input.changes.some((c) => c.delta > 0 && c.quoteCandidates.length > 0)).toBe(true)
  })

  it('하락 항목에 인용 id가 와도 저장은 null(날짜 + 지표만) · 상승 인용은 실린다', async () => {
    const input = leagueInput()
    const up = input.changes.find((c) => c.delta > 0 && c.quoteCandidates.length > 0)!
    // 하락 항목에 상승 항목의 후보 id를 억지로 넣어도(후보 밖 id) 실패가 아니라 null로 고정된다
    const response = {
      changes: input.changes.map((c) => ({
        key: c.key,
        explanation: `${c.evidence.weekLabel}의 ${c.evidence.metrics[0].label}: ${c.evidence.metrics[0].valueText}입니다.`,
        excerpt: c.delta > 0 && c.quoteCandidates.length > 0 ? { messageId: c.quoteCandidates[0].id, conflict: false } : c.delta < 0 ? { messageId: up.quoteCandidates[0].id, conflict: false } : null,
      })),
    }
    const client = scriptedLlmClient([JSON.stringify(response)])
    const r = await runCornerModule(leagueModule, { input, context: CONTEXT, llmClient: client })
    expect(r.outcome).toBe('success')
    if (r.outcome !== 'success') return
    const sc = (r.content.payload as unknown as { statChanges: { delta: number; evidence: { excerpt: string | null }[] }[] }).statChanges
    for (const c of sc) {
      if (c.delta < 0) expect(c.evidence[0].excerpt).toBeNull()
    }
    expect(sc.some((c) => c.delta > 0 && c.evidence[0].excerpt !== null)).toBe(true)
    const sys = leagueModule.buildRequest(input, CONTEXT).system.map((b) => b.text).join('\n')
    expect(sys).toContain('수치가 내려간 항목(direction "내렸다")은 excerpt를 늘 null로 쓴다')
  })
})

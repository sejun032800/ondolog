/// <reference types="jest" />
/**
 * 2.0-A2 연애리그 변동 해설(LLM 1회) - 가짜 응답 시험(LLM 0). 위임 `m20-a2` ⑥: 정상 · 태도 귀속 문장 · 근거 밖 날짜 · 길이 초과 +
 * 인용 자기 점검(R158-11 - 다정한 말들과 같은 제외 문장 · `conflict` 표시 줄 빼기) · 원문 불변(R29-3).
 * 합성 입력만(`scripts/ops/fixtures/m20a2-league/leagueFixtures.ts`).
 */
import { runCornerModule, validateCornerResponse, type CornerContext } from '../cornerPipeline.ts'
import { scriptedLlmClient } from '../testFixtures/cornerFixtures.ts'
import type { ChatMessageRecord } from './cornerCommon.ts'
import { sweetWordsModule } from './sweetWords.ts'
import {
  LEAGUE_DISPLAY_BANNED_WORDS,
  LEAGUE_EXCERPT_MAX_CHARS,
  SWEET_WORDS_CONFLICT_RULES,
  dropConflictExcerpts,
  leagueModule,
  leagueResponseSpec,
  type LeagueInput,
} from './leagueMonthly.ts'
import { LEAGUE_BANNED_DISPLAY_WORDS, LEAGUE_V0_PROPOSAL, computeLeagueSeason } from '../../../../src/engine/leagueSeason'
import type { NormData } from '../../../../src/engine/normPercentile'
import { leagueInputOf } from '../../../../scripts/ops/leagueInput.ts'
import { CHAT_DAYS_FOUR_WEEKS, PEOPLE, PROFILE_A, PROFILE_B, septemberEvents } from '../../../../scripts/ops/fixtures/m20a2-league/leagueFixtures'
import NORM_JSON from '../../../../src/engine/data/norm-synthetic-v3.json'

// 규준은 호출부가 주입한다(MASTER 10-8-3) - 이 시험은 커밋된 v3 파일을 그대로 넣는다(Node 파일 읽기 없이 - 함수 tsconfig에 Node 타입이 없다)
const NORM = NORM_JSON as unknown as NormData
const COUPLE = 'c-league-test'
const CONTEXT: CornerContext = {
  coupleId: COUPLE,
  cadence: 'monthly',
  period: { start: new Date('2026-09-01T00:00:00+09:00'), end: new Date('2026-10-01T00:00:00+09:00') },
}

function recordsOf(events: ReturnType<typeof septemberEvents>): ChatMessageRecord[] {
  return events.map((e) => ({
    id: e.id,
    coupleId: COUPLE,
    kind: 'message',
    occurredAt: new Date(e.sentAt),
    source: { speaker: e.senderId === PEOPLE[0] ? PROFILE_A.name : PROFILE_B.name, text: e.text ?? '', at: e.sentAt, attribution: { display: '낮', at: e.sentAt, source: 'chat' } },
  }))
}

/** v0 안을 켠 시즌(시험 전용) - 변동이 생긴다. 1주차는 빠른 답장, 나머지는 느린 답장(주간 차이를 만든다). */
function inputWithChanges(): LeagueInput {
  const fast = septemberEvents([2, 4], { gapA: 1, gapB: 1 })
  const slow = septemberEvents(CHAT_DAYS_FOUR_WEEKS.slice(2), { gapA: 90, gapB: 150 })
  const events = [...fast, ...slow]
  const season = computeLeagueSeason({ profiles: { a: PROFILE_A, b: PROFILE_B }, people: PEOPLE, events, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: LEAGUE_V0_PROPOSAL })
  const input = leagueInputOf(season, PEOPLE, events, recordsOf(events))
  if (input.facts === null || input.changes.length === 0) throw new Error('시험 입력에 변동이 있어야 한다')
  return input
}

function good(input: LeagueInput) {
  return {
    changes: input.changes.map((c) => ({
      key: c.key,
      explanation: `${c.evidence.weekLabel}의 ${c.evidence.metrics[0].label}: ${c.evidence.metrics[0].valueText}입니다.`,
      excerpt: c.quoteCandidates.length > 0 ? { messageId: c.quoteCandidates[0].id, conflict: false } : null,
    })),
  }
}

async function run(input: LeagueInput, ...responses: unknown[]) {
  const client = scriptedLlmClient(responses.map((r) => JSON.stringify(r)))
  const result = await runCornerModule(leagueModule, { input, context: CONTEXT, llmClient: client })
  return { result, calls: client.requests.length, requests: client.requests }
}

describe('연애리그 변동 해설 - 응답 검사', () => {
  it('정상 - 해설 · 인용 원문(골격이 id로 채움 · 자르지 않음) · 숫자 칸은 엔진 값 그대로 · LLM 1회', async () => {
    const input = inputWithChanges()
    const { result, calls } = await run(input, good(input))
    expect(calls).toBe(1)
    expect(result.outcome).toBe('success')
    if (result.outcome !== 'success') return
    const p = result.content.payload
    expect(p.statChanges.map((c) => `${c.side}.${c.stat}`)).toEqual(input.changes.map((c) => c.key))
    expect(p.chatApplied).toBe(true)
    expect(p.coeffVersion).toBe('league_v0')
    const withQuote = input.changes.findIndex((c) => c.quoteCandidates.length > 0)
    expect(withQuote).toBeGreaterThanOrEqual(0)
    const q = input.changes[withQuote].quoteCandidates[0]
    expect(p.statChanges[withQuote].evidence[0].excerpt).toBe(q.source.text)
    expect(p.statChanges[withQuote].evidence[0].messageId).toBe(q.id)
    expect(p.current.cards).toEqual(input.facts?.current.cards)
  })

  it.each([
    ['태도 귀속 문장(하락 해설 규격)', (t: string) => `${t} 답장에 소홀해졌습니다.`],
    ['근거 밖 날짜', (_t: string, days: readonly string[]) => `9월 ${[...Array(30).keys()].map((i) => i + 1).find((d) => !days.includes(`2026-09-${String(d).padStart(2, '0')}`))}일에 대화 지표가 바뀌었습니다.`],
    ['길이 초과(120자)', () => `${'가'.repeat(118)}습니다.`],
    ['별지 금지 낱말(집착)', () => '애정 확인 값은 집착과 상관없습니다.'],
    ['합니다체 아님', () => '주고받기 비율이 올랐다'],
  ])('%s → 재요청 1회 → 그래도 어기면 실패', async (_name, bad: (t: string, days: readonly string[]) => string) => {
    const input = inputWithChanges()
    const g = good(input)
    const wrong = { changes: g.changes.map((c, i) => (i === 0 ? { ...c, explanation: bad(c.explanation, input.changes[0].evidence.days) } : c)) }
    const { result, calls } = await run(input, wrong, wrong)
    expect(calls).toBe(2)
    expect(result.outcome).toBe('failure')
    const fixed = await run(input, wrong, g)
    expect(fixed.result.outcome).toBe('success')
  })

  it('R158-11 - conflict: true인 인용은 뺀다(해설은 남음 · 근거는 날짜 + 지표만 · excerpt null)', async () => {
    const input = inputWithChanges()
    const g = good(input)
    const flagged = { changes: g.changes.map((c) => (c.excerpt === null ? c : { ...c, excerpt: { ...c.excerpt, conflict: true } })) }
    expect(dropConflictExcerpts(flagged).changes.every((c) => c.excerpt === null)).toBe(true)
    const { result } = await run(input, flagged)
    expect(result.outcome).toBe('success')
    if (result.outcome !== 'success') return
    for (const c of result.content.payload.statChanges) {
      expect(c.evidence[0].excerpt).toBeNull()
      expect(c.evidence[0].metrics.length).toBeGreaterThan(0)
    }
  })

  it('그 항목의 인용 후보가 아닌 id · 열쇠 순서가 다른 응답은 실패(재요청 → 실패)', async () => {
    const input = inputWithChanges()
    const g = good(input)
    const other = input.changes.flatMap((c) => c.quoteCandidates).find((q) => !input.changes[0].quoteCandidates.some((x) => x.id === q.id))
    if (other !== undefined) {
      const wrongId = { changes: g.changes.map((c, i) => (i === 0 ? { ...c, excerpt: { messageId: other.id, conflict: false } } : c)) }
      expect((await run(input, wrongId, wrongId)).result.outcome).toBe('failure')
    }
    if (g.changes.length > 1) {
      const swapped = { changes: [...g.changes].reverse() }
      expect((await run(input, swapped, swapped)).result.outcome).toBe('failure')
    }
  })

  it('인용 후보는 길이 상한 안의 줄만(자르지 않고 뺀다) · 근거 주 · 그 사람의 글만', () => {
    const input = inputWithChanges()
    for (const c of input.changes) {
      for (const q of c.quoteCandidates) {
        expect([...q.source.text].length).toBeLessThanOrEqual(LEAGUE_EXCERPT_MAX_CHARS)
        expect(c.evidence.days).toContain(q.source.at.slice(0, 10))
        expect(q.source.speaker).toBe(c.side === 'a' ? PROFILE_A.name : PROFILE_B.name)
      }
    }
  })

  it('변동 0개(⑨ 전)는 LLM 0 - 같은 검증 길로 빈 해설 저장 · hasMaterial false', () => {
    const events = septemberEvents(CHAT_DAYS_FOUR_WEEKS)
    const season = computeLeagueSeason({ profiles: { a: PROFILE_A, b: PROFILE_B }, people: PEOPLE, events, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: null })
    const input = leagueInputOf(season, PEOPLE, events, recordsOf(events))
    expect(input.changes).toEqual([])
    expect(leagueModule.hasMaterial(input)).toBe(false)
    const v = validateCornerResponse(JSON.stringify({ changes: [] }), leagueResponseSpec(input, CONTEXT), CONTEXT, [])
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.content.payload.statChanges).toEqual([])
    expect(v.content.payload.chatApplied).toBe(false)
    expect(v.content.payload.matchReport.items).toHaveLength(11)
  })
})

describe('연애리그 요청 - 같은 제외 검사 · 표시 이름', () => {
  it('다정한 말들 요청 안에 같은 제외 문장이 있다(R158-11 "똑같이")', () => {
    const sw = sweetWordsModule.buildRequest({ warmthIndex: null, messages: [] }, CONTEXT)
    const swText = sw.system.map((b) => b.text).join('\n')
    for (const line of SWEET_WORDS_CONFLICT_RULES) expect(swText).toContain(line)
    const lg = leagueModule.buildRequest(inputWithChanges(), CONTEXT)
    const lgText = lg.system.map((b) => b.text).join('\n')
    for (const line of SWEET_WORDS_CONFLICT_RULES) expect(lgText).toContain(line)
    expect(lgText).toContain('conflict(자기 점검)')
  })

  it('별지 금지 낱말 표가 엔진 표와 같다 · 프롬프트의 스탯 이름에 "질투" · "집착" 0', () => {
    expect(LEAGUE_DISPLAY_BANNED_WORDS).toEqual(LEAGUE_BANNED_DISPLAY_WORDS)
    const req = leagueModule.buildRequest(inputWithChanges(), CONTEXT)
    const all = [...req.system, ...req.user].map((b) => b.text).join('\n')
    expect(all).not.toMatch(/질투|집착|신경성/)
  })
})

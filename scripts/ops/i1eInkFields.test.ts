/// <reference types="jest" />
/**
 * I1 마 ② - ink로 만든 호에만 생기는 저장 칸 셋(한 달치 매치 리포트 · 번갈아 주고받은 비율 · 승인하지 않은 게스트 글).
 * 12월 재료(`dec2026`)의 값은 R222-2의 표와 견준다(메시지 본문은 찍지 않는다).
 * v2.2.0 길의 저장 내용은 바이트까지 그대로이고, 새 칸은 어느 요청에도 들어가지 않는다. 메모리 저장소 · 합성 행 · 샘플 모드 - 네트워크 0 · LLM 0.
 */
import * as fs from 'fs'
import * as path from 'path'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { computeChatMetrics, type ChatEvent } from '../../src/engine/chatMetrics.ts'
import { dnaChatFacts } from '../../src/engine/dnaChat.ts'
import { emojiMessageCounts } from '../../src/engine/emojiText.ts'
import { isChatWeek, splitLeagueWeeks, weeklyChatMetrics } from '../../src/engine/leagueSeason.ts'
import { computeLoveDnaFacts } from '../../src/engine/loveDna.ts'
import { matchMonthFacts } from '../../src/engine/matchMonth.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { LeagueMonthlyPayloadSchema, LeagueMonthlyStoredSchema, LoveDnaStoredSchema, PublicationNoteStoredSchema, RoughGuessStoredSchema } from '../../src/types/corners/storedContent.ts'
import { buildDecTables } from './fixtures/dec2026/tables.ts'
import { PROFILE_A, PROFILE_B } from './fixtures/m20a2-league/leagueFixtures'
import { COUPLE_ID, FIXTURE_YEAR, SEJUN_ID, SEOYOUNG_ID, buildTables, periodOf } from './fixtures/m1-month/dataset.ts'
import { LEAGUE_ENTRY, LOVE_DNA_ENTRY, generateIssue, storedDnaChat, type GenerateParams } from './generateIssue.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'

const NORM: NormData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/engine/data/norm-synthetic-v3.json'), 'utf8'))
const AGREED = '2026-01-01T00:00:00+09:00'
const Y = FIXTURE_YEAR
const BASIC: GenerateParams = { coupleId: COUPLE_ID, periodStart: `${Y}-09-01`, periodEndExclusive: `${Y}-10-01`, cadence: 'monthly' }
const INK: GenerateParams = { ...BASIC, edition: 'ink' }
const couple = { id: COUPLE_ID, status: 'active', nickname: 'test-i1e', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: AGREED })) }
const NEW_KEYS = ['matchMonth', 'turnTakingPercent', 'guestTextUnapproved', 'emojiMessages']

const assessment = (id: string, userId: string, over: Record<string, unknown>) => ({
  id, user_id: userId, seq: 1, mbti: 'ENFJ', q1: 'A', q2: 'B', big_o: 60, big_c: 70, big_e: 80, big_a: 50, big_n: 40, stern_intimacy: 70, stern_passion: 60, stern_commitment: 80,
  attach_anxiety: 40, attach_avoidance: 30, attachment: 'secure', enneagram_core: 7, engine_version: 'synthetic', ...over,
})
const answer = (id: string, a: boolean, b: boolean) => ({
  id, invite_id: 'inv-1', couple_id: COUPLE_ID, nickname: id, answer_g1: '처음부터 편해 보였어요', answer_g2: null, answer_custom: null, filtered: false, approved_by_a: a, approved_by_b: b, responded_at: `${Y}-09-22T10:00:00+09:00`,
})

async function run(params: GenerateParams, guests: Record<string, unknown>[]) {
  const base = buildTables()
  const tables: Record<string, readonly Record<string, unknown>[]> = {
    ...base,
    couples: (base.couples as Record<string, unknown>[]).map((c) => ({ ...c, relationship_start_date: `${Y}-06-20` })),   // 100일 = 9월 27일
    personality_assessments: [assessment('pa-1', SEJUN_ID, {}), assessment('pa-2', SEOYOUNG_ID, { mbti: 'INTP', big_e: 20, big_c: 40, attachment: 'avoidant', attach_avoidance: 75, enneagram_core: 5, q1: 'C', q2: 'A' })],
    personality_profiles: [
      { user_id: SEJUN_ID, active_assessment_id: 'pa-1', enneagram_effective: 7, love_type_code: 'AAA', attachment: 'secure' },
      { user_id: SEOYOUNG_ID, active_assessment_id: 'pa-2', enneagram_effective: 5, love_type_code: 'BBB', attachment: 'avoidant' },
    ],
    love_type_labels: [{ code: 'AAA', label_ko: '예시 라벨 가' }, { code: 'BBB', label_ko: '예시 라벨 나' }],
    guest_invites: [{ id: 'inv-1', couple_id: COUPLE_ID, milestone_type: 'days', milestone_days: 100, milestone_date: `${Y}-09-27`, question_codes: ['G1'], custom_question: null, created_at: `${Y}-09-21T10:00:00+09:00` }],
    guest_responses: guests,
  }
  const store = memoryStore({ tables, couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
  const media = memoryMedia((tables.data_entries as Record<string, unknown>[]).filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  const report = await generateIssue({ store, media, league: { norm: NORM } }, params)
  const content = (t: string) => store.corners.find((c) => c.corner_type === t)?.content
  return { report, content }
}
/** "첫째 주보다 …" 문장(`replyTrendLine`)은 ink에서 정하는 법이 다르다(R224-6) - 두 쪽 모두 빼고 견준다. */
const strip = (value: unknown): string => JSON.stringify(value, (k, v) => (NEW_KEYS.includes(k) || k === 'replyTrendLine' ? undefined : v))

describe('ink에만 생기는 저장 칸', () => {
  it('ink 호에는 새 칸이 있고, 그것을 빼면 v2.2.0의 저장 내용과 바이트까지 같다', async () => {
    const [ink, basic] = [await run(INK, [answer('가', true, true)]), await run(BASIC, [answer('가', true, true)])]
    expect(ink.report.realApiCalls).toBe(0)
    const league = LeagueMonthlyStoredSchema.parse(ink.content('league_monthly')).payload
    const chat = LoveDnaStoredSchema.parse(ink.content('love_dna')).payload.chat
    expect(league.matchMonth?.received).toEqual(chat?.received)
    expect(league.matchReport.weekLabel).toBe(league.current.weekLabel)   // 지금 칸은 마지막 주 그대로
    expect(chat?.turnTakingPercent).toEqual(expect.any(Number))
    expect(PublicationNoteStoredSchema.parse(ink.content('publication_note')).payload.noteMaterials.guestTextUnapproved).toBe(false)
    expect(RoughGuessStoredSchema.parse(ink.content('rough_guess')).payload.emojiMessages).toEqual({ a: expect.any(Number), b: expect.any(Number) })
    for (const t of ['league_monthly', 'love_dna', 'publication_note', 'special_guest', 'rough_guess']) {
      const text = JSON.stringify(basic.content(t))
      expect(NEW_KEYS.filter((k) => text.includes(k))).toEqual([])
      expect(strip(ink.content(t))).toBe(strip(basic.content(t)))
    }
  })

  it('승인하지 않은 글이 있으면 참 하나만 - 누구인지 · 몇 개인지 0 · 게스트 지면이 없는 호에는 칸도 없다', async () => {
    const note = async (g: Record<string, unknown>[]) => JSON.stringify((await run(INK, g)).content('publication_note'))
    const some = await note([answer('가', true, true), answer('숨은이름', true, false)])
    expect(some).toContain('"guestTextUnapproved":true')
    expect(some).not.toContain('숨은이름')
    expect(await note([answer('가', true, false)])).not.toContain('guestTextUnapproved')
  })
})

describe('요청에 넣지 않는다', () => {
  const context = { coupleId: COUPLE_ID, cadence: 'monthly' as const, period: periodOf() }

  it('연애리그 · 두 사람의 결의 요청은 새 칸이 있어도 없어도 같다', async () => {
    const { content } = await run(INK, [])
    const { statChanges, ...facts } = LeagueMonthlyStoredSchema.parse(content('league_monthly')).payload
    const c = statChanges[0]
    const change = { key: `${c.side}.${c.stat}`, side: c.side, name: c.name, stat: c.stat, statLabel: c.statLabel, from: c.from, to: c.to, delta: c.delta, evidence: { weekIndex: 1, weekLabel: '9월 1주차', days: [], metrics: [] }, quoteCandidates: [] }
    const { matchMonth, ...before } = facts
    expect(matchMonth).toBeDefined()
    const league = (f: unknown) => JSON.stringify(LEAGUE_ENTRY.module.buildRequest({ facts: f, changes: [change] }, context))
    expect(league(facts)).toBe(league(before))
    const dna = { ...LoveDnaStoredSchema.parse(content('love_dna')).payload, actionTipsAllowed: false }
    const { turnTakingPercent, ...chat } = dna.chat ?? {}
    expect(turnTakingPercent).toBeDefined()
    const love = (f: unknown) => JSON.stringify(LOVE_DNA_ENTRY.module.buildRequest({ facts: f }, context))
    expect(love(dna)).toBe(love({ ...dna, chat }))
  })
})

describe('12월 재료', () => {
  const t = buildDecTables()
  const who: [string, string] = [SEJUN_ID, SEOYOUNG_ID]
  const events: ChatEvent[] = t.messages.map((m) => ({ id: String(m.id), senderId: String(m.sender_id), sentAt: String(m.sent_at), kind: 'text' as const, text: String(m.body) }))
  const DEC = splitLeagueWeeks('2026-12-01', '2027-01-01', 'production')
  const metrics = computeChatMetrics(events, who)
  const chat = dnaChatFacts(metrics, DEC, events, who)
  if (chat === null) throw new Error('재료')
  const f = matchMonthFacts(events, who, DEC, chat.received ?? null)

  it('R222-2 · R223의 표와 같다', () => {
    expect([events.length, events.filter((e) => e.senderId === who[0]).length]).toEqual([205, 101])
    expect(f).toMatchObject({
      possession: { a: 49, b: 51 }, received: { a: 50, b: 50 }, lateNight: { a: 12, b: 16 }, rally: { roundTrips: 12, date: '2026-12-13' }, switches: 1,
      shots: { a: 21, b: 16 }, assists: { a: 0, b: 1 },
    })
  })

  it('R224 - 이모지가 든 메시지 하준 5 · 다영 9 · 25쪽 문장은 찍히는 값(두 주 모두 3 · 6)으로', () => {
    expect(emojiMessageCounts(events, who)).toEqual({ a: 5, b: 9 })
    expect([chat.replyWeekly[0], chat.replyWeekly[4]].map((w) => [w.a, w.b])).toEqual([[3, 6], [3, 6]])
    expect(chat.printedTrendLine).toBe('첫째 주와 다섯째 주의 간격이 비슷했습니다.')
    expect(storedDnaChat(chat, true).replyTrendLine).toBe(chat.printedTrendLine)
    expect(storedDnaChat(chat, false)).toMatchObject({ replyTrendLine: '첫째 주보다 다섯째 주의 간격이 길었습니다.' })
    expect(JSON.stringify(storedDnaChat(chat, false))).not.toContain('printed')
  })

  it('다른 쪽의 같은 뜻 값과 같다 - 25쪽 받은 답장 · 대화가 있던 다섯 주 · 저장 꼴을 통과한다', () => {
    expect(f.received).toEqual(chat.received)
    expect(weeklyChatMetrics(DEC, events, who).filter(isChatWeek)).toHaveLength(5)
    expect(LeagueMonthlyPayloadSchema.shape.matchMonth.parse(JSON.parse(JSON.stringify(f)))).toEqual(f)
  })

  it('번갈아 주고받은 비율 = 점수에 쓴 한 달 T를 자르지 않고 반올림한 값(0.6을 넘어도)', () => {
    const T = metrics.turnTaking as number
    expect(T).toBeGreaterThan(0.6)
    expect(chat.turnTakingPercent).toBe(Math.round(T * 100))
    expect(chat.turnTakingPercent).toBe(98)
    const dna = computeLoveDnaFacts({ a: PROFILE_A, b: PROFILE_B }, null, metrics)
    const again = computeLoveDnaFacts({ a: PROFILE_A, b: PROFILE_B }, null, { replyGap: metrics.replyGap, turnTaking: T })
    expect(dna).toEqual(again)   // 점수가 읽는 T도 이 값 하나다
  })
})

/**
 * 2.0-NF ②(위임 `m20-nf`) 엔진 · 저장 꼴 시험 - 대화 몫 나누기 · 25쪽 대화 칸 · 게스트 새 꼴 · 셋로그 장소 · 이름표. 합성 입력만(실제 사람 · 원문 0).
 */
import * as fs from 'fs'
import * as path from 'path'
import { computeChatMetrics, type ChatEvent } from '../../src/engine/chatMetrics'
import { chatRhythmScore, chatTurnScore, computeChatDelta, computeTotalScore } from '../../src/engine/dnaScore'
import { dnaChatFacts, replyMinutes } from '../../src/engine/dnaChat'
import { guestAnswersLeft, guestIssuePayload, guestPagePayload, guestStatementPagePayload, type GuestReplyPartRow } from '../../src/engine/guest20c'
import { issuePersonLabels } from '../../src/engine/issueSupplements'
import { answeredShareOf, computeLeagueSeason, LEAGUE_COEFFICIENTS, observationInputOf, splitLeagueWeeks, weeklyChatMetrics } from '../../src/engine/leagueSeason'
import { DNA_BASE_COEFFICIENTS, DNA_CHAT_DELTA_V0, DNA_COEFF_VERSION, computeLoveDnaFacts, splitChatDelta } from '../../src/engine/loveDna'
import type { NormData } from '../../src/engine/normPercentile'
import { computeRoughGuess } from '../../src/engine/roughGuess'
import { chooseSetlogDay } from '../../src/engine/setlogDay'
import { OfflineSetlogPayloadSchema, SpecialGuestPayloadSchema, SponsoredPayloadSchema } from '../../src/types/corners/storedContent'
import { CHAT_DAYS_FOUR_WEEKS, PEOPLE, PROFILE_A, PROFILE_B, septemberEvents } from '../../scripts/ops/fixtures/m20a2-league/leagueFixtures'

const PROFILES = { a: PROFILE_A, b: PROFILE_B }
const NORM: NormData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/engine/data/norm-synthetic-v3.json'), 'utf8'))

describe('대화 몫 나누기(R199-3)', () => {
  it('전제: 식 = −10 + 35 × (0.5r + 0.5t) · 기저 정수 · 계수 버전 dna_v0', () => {
    expect(DNA_CHAT_DELTA_V0).toMatchObject({ min: -10, max: 25, rhythmWeight: 0.5 })
    expect(Object.values(DNA_BASE_COEFFICIENTS).every(Number.isInteger)).toBe(true)
    expect(DNA_COEFF_VERSION).toBe('dna_v0')
  })

  it('촘촘히: 합 어긋남 0 · 부호 뒤집힘 0 · 정수 · 양수 · 0 · 음수가 모두 나온다(실제 기저와 위아래에서 잘리는 기저)', () => {
    const c = DNA_CHAT_DELTA_V0
    let wrong = 0
    let flipped = 0
    const signs = new Set<number>()
    const clipped = { top: 0, bottom: 0 }
    for (const base of [50, 52, 55, 61, 65, 69, 80, 88, 97, 100]) {
      for (let m = 0; m <= 60; m += 1) {
        const median = 40 * Math.pow(300, m / 60)   // 40초 ~ 12000초(로그 간격)
        for (let k = 0; k <= 60; k += 1) {
          const ratio = 0.15 + k * 0.0083
          const chatDelta = Math.round(computeTotalScore(base, computeChatDelta({ replyGapMedianSeconds: median, turnTakingRatio: ratio }, c))) - base
          const [r, t] = [chatRhythmScore(median, c), chatTurnScore(ratio, c)]
          const p = splitChatDelta(base, r, t, chatDelta)
          if (p.reply + p.balance !== chatDelta || !Number.isInteger(p.reply) || !Number.isInteger(p.balance) || Object.is(p.reply, -0) || Object.is(p.balance, -0)) wrong += 1
          const raw = [-5 + 17.5 * r, -5 + 17.5 * t]
          if (raw[0] * p.reply < 0 || raw[1] * p.balance < 0) flipped += 1
          const sum = base + raw[0] + raw[1]
          if (sum > 100) clipped.top += 1
          if (sum < 50) clipped.bottom += 1
          signs.add(Math.sign(chatDelta)).add(Math.sign(p.reply) * 10).add(Math.sign(p.balance) * 100)
        }
      }
    }
    expect({ wrong, flipped }).toEqual({ wrong: 0, flipped: 0 })
    expect(clipped.top).toBeGreaterThan(100)
    expect(clipped.bottom).toBeGreaterThan(100)
    for (const s of [-1, 0, 1, -10, 10, -100, 100]) expect(signs.has(s)).toBe(true)
  })

  it('손으로 센 값: 바닥 · 꼭대기 · 소수가 큰 쪽 · 같으면 답장부터 · 위에서 자르기(크기에 비례) · 아래에서 자르기', () => {
    expect(splitChatDelta(65, 0, 0, -10)).toEqual({ reply: -5, balance: -5 })
    expect(splitChatDelta(65, 1, 1, 25)).toEqual({ reply: 13, balance: 12 })   // 12.5 + 12.5
    expect(splitChatDelta(65, 0.4, 0.5, 6)).toEqual({ reply: 2, balance: 4 })   // 2 + 3.75 = 5.75 → 6
    expect(splitChatDelta(90, 1, 0.6, 10)).toEqual({ reply: 7, balance: 3 })   // 12.5 + 5.5 = 18 → 10으로: 6.94 + 3.06
    expect(splitChatDelta(95, 1, 0, 5)).toEqual({ reply: 10, balance: -5 })   // 12.5 − 5 = 7.5 → 5: 넘친 2.5는 양수 몫에서만
    expect(splitChatDelta(52, 0, 0.4, -2)).toEqual({ reply: -4, balance: 2 })   // −5 + 2 = −3 → −2: 모자란 1은 음수 몫에서만
  })

  it('computeLoveDnaFacts: 두 몫의 합 = chatDelta = total − base · 채팅이 없으면 칸 없음 · 옛 숫자 칸은 그대로', () => {
    const m = computeChatMetrics(septemberEvents(CHAT_DAYS_FOUR_WEEKS), PEOPLE)
    const on = computeLoveDnaFacts(PROFILES, null, m)
    if (!on.ok) throw new Error('재료')
    const s = on.facts.score
    expect((s.chatDeltaParts?.reply ?? NaN) + (s.chatDeltaParts?.balance ?? NaN)).toBe(s.chatDelta)
    expect(s.total - s.base).toBe(s.chatDelta)
    const off = computeLoveDnaFacts(PROFILES, null, { replyGap: null, turnTaking: null })
    if (!off.ok) throw new Error('재료')
    expect(off.facts.score).not.toHaveProperty('chatDeltaParts')
  })
})

// ── 25쪽 대화 칸 ─────────────────────────────────────────────────────────────
const [A, B] = PEOPLE
let seq = 0
/** 그날 09시 · 19시 두 묶음: 먼저 = first, 답 = 다른 사람 `gap`초 뒤, 다시 그 답 `back`초 뒤. */
function day(date: string, first: string, gap: number, back: number): ChatEvent[] {
  const other = first === A ? B : A
  return ['09', '19'].flatMap((h) => {
    const t0 = Date.parse(`${date}T${h}:00:00+09:00`)
    return [[first, 0], [other, gap], [first, gap + back]].map(([who, s]) => {
      seq += 1
      return { id: `e${String(seq).padStart(5, '0')}`, senderId: String(who), sentAt: new Date(t0 + Number(s) * 1000).toISOString(), kind: 'text' as const, text: '글' }
    })
  })
}
const facts = (events: ChatEvent[], start: string, end: string) => {
  const weeks = splitLeagueWeeks(start, end, 'production')
  return { weeks, f: dnaChatFacts(computeChatMetrics(events, PEOPLE), weeks, events, PEOPLE) }
}

describe('25쪽 대화 칸(R197-8)', () => {
  it('연애리그 · 어림짐작과 같은 값: 주 이름 · 주별 지표 · 먼저 말 건 비율 · 한 달 중앙값', () => {
    const events = septemberEvents(CHAT_DAYS_FOUR_WEEKS)
    const metrics = computeChatMetrics(events, PEOPLE)
    const { weeks, f } = facts(events, '2026-09-01', '2026-10-01')
    if (f === null) throw new Error('재료')
    const league = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: LEAGUE_COEFFICIENTS })
    if (!league.ok) throw new Error('재료')
    expect(f.replyWeekly.map((w) => w.weekLabel)).toEqual(league.facts.seasonTrend.map((w) => w.weekLabel))
    const weekly = weeklyChatMetrics(weeks, events, PEOPLE)
    f.replyWeekly.forEach((w, i) => {
      const by = weekly[i].replyGap?.byResponder
      expect([w.a, w.b]).toEqual([by?.a ? replyMinutes(by.a.median) : null, by?.b ? replyMinutes(by.b.median) : null])
      expect(league.facts.seasonTrend[i].chatWeek).toBe(observationInputOf(weekly[i]).chatWeek)
    })
    expect(f.initiation.a + f.initiation.b).toBe(100)
    const guess = computeRoughGuess({ profiles: PROFILES, metrics: { ...metrics, messageCount: 999 }, coupleId: 'c', period: '2026-09' })
    if (!guess.ok) throw new Error('재료')
    const item = (key: string) => guess.facts.items.find((x) => x.key === key) as unknown as { a: { value: number }; b: { value: number } }
    expect(f.initiation).toEqual({ a: item('talk_first').a.value, b: item('talk_first').b.value })
    expect(f.replyMedian).toEqual({ a: replyMinutes(item('reply_speed').a.value), b: replyMinutes(item('reply_speed').b.value) })
  })

  it('다섯 주인 달 · 빈 주는 null(0 아님) · 한 달 중앙값은 주별 값의 평균이 아니다 · 사람별 두 선', () => {
    const events = [
      ...day('2026-06-02', A, 600, 120), ...day('2026-06-03', A, 600, 120), ...day('2026-06-04', A, 600, 120),
      ...day('2026-06-09', A, 300, 60),
      // 셋째 주 없음
      ...day('2026-06-23', B, 240, 180), ...day('2026-06-30', B, 60, 60),
    ]
    const { weeks, f } = facts(events, '2026-06-01', '2026-07-01')
    expect(weeks.map((w) => w.days.length)).toEqual([7, 7, 7, 9])   // 6월은 끝 이틀이 넷째 주에 붙는다
    expect(f?.replyWeekly).toEqual([
      { weekLabel: '6월 1주차', a: 2, b: 10 }, { weekLabel: '6월 2주차', a: 1, b: 5 }, { weekLabel: '6월 3주차', a: null, b: null }, { weekLabel: '6월 4주차', a: 3, b: 2 },
    ])
    expect(f?.replyMedian).toEqual({ a: 2, b: 8 })   // b의 열두 값 가운데 = 300초와 600초 사이 450초. 주별 값의 평균(5.7분)이 아니다
    const five = splitLeagueWeeks('2026-07-01', '2026-08-01', 'production')
    expect(five).toHaveLength(5)
    const july = facts([...day('2026-07-02', A, 120, 120), ...day('2026-07-28', A, 600, 600)], '2026-07-01', '2026-08-01').f
    expect(july?.replyWeekly).toHaveLength(5)
    expect(july?.replyTrendLine).toBe('첫째 주보다 다섯째 주의 간격이 길었습니다.')
  })

  it('비교 문장은 셋뿐 · 분으로 같으면 "같았습니다" · 값이 있는 주가 하나면 문장 없음', () => {
    const line = (g1: number, g2: number) => facts([...day('2026-09-02', A, g1, g1), ...day('2026-09-29', A, g2, g2)], '2026-09-01', '2026-10-01').f?.replyTrendLine
    expect(line(600, 120)).toMatch(/^첫째 주보다 \S+ 주의 간격이 짧았습니다\.$/)
    expect(line(120, 600)).toMatch(/^첫째 주보다 \S+ 주의 간격이 길었습니다\.$/)
    expect(line(120, 125)).toMatch(/^첫째 주와 \S+ 주의 간격이 같았습니다\.$/)
    expect(facts(day('2026-09-02', A, 60, 60), '2026-09-01', '2026-10-01').f).not.toHaveProperty('replyTrendLine')
  })

  it('채팅이 모자라면 전부 없음 · 1분보다 짧은 값은 0으로 적지 않는다', () => {
    expect(facts(day('2026-09-02', A, 60, 60).slice(0, 3), '2026-09-01', '2026-10-01').f).toBeNull()
    expect(facts([], '2026-09-01', '2026-10-01').f).toBeNull()
    expect([20, 59, 60, 89, 90, 5400].map(replyMinutes)).toEqual([0.3, 0.9, 1, 1, 2, 90])
  })

  /** 그날 아홉 번: first가 말을 걸고 other가 `gap`초 뒤 답한다(first는 답하지 않는다 - 묶음 사이 1시간 30분). */
  const oneSided = (date: string, first: string, gap = 120): ChatEvent[] =>
    day(date, first, gap, 60).filter((_, i) => i % 3 !== 2)

  it('받은 비율(R211-4) = 상대가 답한 차례의 몫 · 합 100 · 답장 0이면 칸 없음', () => {
    const month = (dates: string[], build: (d: string) => ChatEvent[]) => facts(dates.flatMap(build), '2026-09-01', '2026-10-01').f
    const dates = ['2026-09-02', '2026-09-03', '2026-09-09', '2026-09-16', '2026-09-23', '2026-09-28']
    const bAnswers = month(dates, (d) => oneSided(d, A))
    const aAnswers = month(dates, (d) => oneSided(d, B))
    expect(bAnswers?.received).toEqual({ a: 100, b: 0 })   // 나래만 답한 달 - 받은 사람은 가람
    expect(aAnswers?.received).toEqual({ a: 0, b: 100 })
    expect(month(dates, (d) => day(d, A, 60, 60))?.received).toEqual({ a: 50, b: 50 })
    expect(answeredShareOf({ a: 0, b: 0 })).toBeNull()
    expect(answeredShareOf(null)).toBeNull()
  })

  it('25쪽과 31쪽은 같은 사람 쪽이 크다 - 같은 주만 있는 달: 받은 비율 = 저장된 주고받기 균형(답한 비율)을 바꾼 값', () => {
    // 네 주가 모두 같은 대화 - 한 달 값과 마지막 주 값이 같다. 주마다 나래의 답 10 · 가람의 답 4
    const events = [1, 8, 15, 22].flatMap((w) => [0, 1, 2, 3, 4].flatMap((k) => {
      const d = `2026-09-${String(w + k).padStart(2, '0')}`
      return k < 3 ? oneSided(d, A) : day(d, A, 60, 60)
    }))
    const f = facts(events, '2026-09-01', '2026-10-01').f
    const league = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: LEAGUE_COEFFICIENTS })
    if (!league.ok || !f?.received) throw new Error(`재료 ${JSON.stringify([league.ok, f])}`)
    const item = league.facts.matchReport.items.find((x) => x.key === 'give_take_balance')
    expect(item?.measured).toBe(true)
    expect(item?.valueText).toBe(`${f.received.b} : ${f.received.a}`)
    expect(f.received.a).toBeGreaterThan(70)   // 나래가 거의 다 답했다
  })
})

// ── 특별 게스트 ──────────────────────────────────────────────────────────────
const TEXTS = { statement_a_text: '문장 가다.', statement_b_text: '먼저 연락하는 쪽은 늘 지호다.', statement_c_text: '문장 다다.' }
const inv = (id: string, over = {}) => ({
  id, form: 'statement' as const, milestone_type: 'days' as const, milestone_days: 500, milestone_date: '2026-12-12', question_codes: [], custom_question: null,
  statement_a: 'A01', statement_b: 'B01', statement_b_who: 'b', statement_c: 'C01', ...TEXTS, ...over,
})
const part = (p: GuestReplyPartRow['part'], position: number | null, body: string | null, ok: boolean | 'one' = true): GuestReplyPartRow =>
  ({ part: p, position, body, approved_by_a: ok !== false, approved_by_b: ok === true })
const reply = (id: string, nickname: string, at: string, parts: GuestReplyPartRow[], over = {}) =>
  ({ id, invite_id: 'i1', nickname, relation: null as string | null, filtered: false, responded_at: `2026-12-1${at}:00+00:00`, parts, ...over })

describe('특별 게스트 새 꼴', () => {
  it('두 사람 모두 승인한 묶음만 - 글도 칸도 0 · 응원은 따로 · 보낸 차례(같은 시각이면 id) · 사람 수 = 하나라도 실린 사람', () => {
    const p = guestStatementPagePayload([inv('i1')], [[
      reply('r9', '셋째', '3T10:00', [part('A', 6, null), part('B', 1, '한쪽만 고른 글', 'one'), part('C', 2, '글')], { relation: '회사 동료' }),
      reply('r2', '둘째', '2T10:00', [part('A', 0, ' 원문 그대로 '), part('B', 5, '아닌 글', false), part('C', 5, null, false), part('cheer', null, '오래오래')], { relation: '가족' }),
      reply('r1', '첫째', '2T10:00', [part('A', 3, '글1'), part('B', 4, null), part('C', 0, null)]),
      reply('r3', '응원만', '2T11:00', [part('A', 1, '숨김', false), part('cheer', null, '축하해')]),
      reply('r4', '없음', '2T12:00', [part('A', 1, '숨김2', false)]),
      reply('r5', '걸림', '2T09:00', [part('A', 1, '걸린 글')], { filtered: true }),
    ]])
    expect(p).toEqual({
      milestone: { label: '500일', date: '2026-12-12' },
      questions: [
        { ref: 'a', text: TEXTS.statement_a_text, seq: 1, statement: TEXTS.statement_a_text },
        { ref: 'b', text: TEXTS.statement_b_text, seq: 2, statement: TEXTS.statement_b_text },
        { ref: 'c', text: TEXTS.statement_c_text, seq: 3, statement: TEXTS.statement_c_text },
      ],
      responses: [
        { nickname: '첫째', answers: [{ text: '글1', position: 3 }, { text: '', position: 4 }, { text: '', position: 0 }] },
        { nickname: '둘째', relation: '가족', answers: [{ text: ' 원문 그대로 ', position: 0 }, { text: '', position: null }, { text: '', position: null }] },
        { nickname: '셋째', relation: '회사 동료', answers: [{ text: '', position: 6 }, { text: '', position: null }, { text: '글', position: 2 }] },
      ],
      cheers: [{ message: '오래오래', author: '가족 둘째' }, { message: '축하해', author: '응원만' }],
      responderCount: 4,
    })
    expect(SpecialGuestPayloadSchema.parse(p)).toEqual(p)
  })

  it('승인된 묶음이 0인 문장은 빼고 번호를 다시 센다 · 셋 다 0이면 null(응원만으로는 싣지 않음)', () => {
    const p = guestStatementPagePayload([inv('i1')], [[reply('r1', '가', '2T10:00', [part('A', 1, null, false), part('B', 2, null), part('C', 3, '글')])]])
    expect(p?.questions.map((q) => [q.ref, q.seq])).toEqual([['b', 1], ['c', 2]])
    expect(p?.responses[0].answers).toEqual([{ text: '', position: 2 }, { text: '글', position: 3 }])
    expect(guestStatementPagePayload([inv('i1')], [[reply('r1', '가', '2T10:00', [part('A', 1, '글', 'one'), part('cheer', null, '축하')])]])).toBeNull()
    expect(guestStatementPagePayload([inv('i1', { statement_a_text: null, statement_b_text: null, statement_c_text: null })], [[]])).toBeNull()
    expect(guestStatementPagePayload([], [])).toBeNull()
  })

  it('링크가 여럿: 같은 문장 셋이면 합치고 다르면 고른 답이 있는 마지막 링크만 · 옛 꼴만 있으면 지금 값 그대로 · 섞이면 마지막 꼴 먼저', () => {
    const one = (id: string, inviteId: string, name: string, at: string, ok = true) => reply(id, name, at, [part('A', 1, '글', ok)], { invite_id: inviteId })
    const names = (p: ReturnType<typeof guestIssuePayload>) => p?.responses.map((r) => r.nickname)
    expect(names(guestIssuePayload([inv('i1'), inv('i2')], [], [one('r1', 'i1', '앞', '2T10:00'), one('r2', 'i2', '뒤', '3T10:00')]))).toEqual(['앞', '뒤'])
    expect(names(guestIssuePayload([inv('i1'), inv('i2', { statement_a: 'A02' })], [], [one('r1', 'i1', '앞', '2T10:00'), one('r2', 'i2', '뒤', '3T10:00')]))).toEqual(['뒤'])
    expect(names(guestIssuePayload([inv('i1'), inv('i2', { statement_a: 'A02' })], [], [one('r1', 'i1', '앞', '2T10:00'), one('r2', 'i2', '뒤', '3T10:00', false)]))).toEqual(['앞'])
    const old = { id: 'o1', milestone_type: 'days' as const, milestone_days: 500, milestone_date: '2026-12-12', question_codes: ['G1'], custom_question: null }
    const ans = { invite_id: 'o1', nickname: '옛', answer_g1: '글', answer_g2: null, answer_custom: null, filtered: false, approved_by_a: true, approved_by_b: true, responded_at: '2026-12-12T10:00:00+00:00' }
    expect(guestIssuePayload([old], [ans], [])).toEqual(guestPagePayload([old], [[ans]]))
    expect(names(guestIssuePayload([old, inv('i1')], [ans], [one('r1', 'i1', '새', '2T10:00')]))).toEqual(['새'])
    expect(names(guestIssuePayload([old, inv('i1')], [ans], []))).toEqual(['옛'])
    expect(guestIssuePayload([], [], [])).toBeNull()
  })

  it('담기지 않은 승인된 답은 수로 남는다 - 다른 링크 · 다른 꼴 · 응원만 승인된 달. 한쪽만 고른 답 · 걸린 답은 세지 않는다', () => {
    const left = (invs: Parameters<typeof guestIssuePayload>[0], res: Parameters<typeof guestIssuePayload>[1], reps: Parameters<typeof guestIssuePayload>[2]) =>
      guestAnswersLeft(res, reps, guestIssuePayload(invs, res, reps))
    const three = [part('A', 1, '글'), part('B', 2, null), part('cheer', null, '축하')]
    const other = inv('i2', { statement_a: 'A02' })
    const last = reply('r2', '뒤', '3T10:00', [part('A', 1, '글'), part('B', 1, null), part('C', 1, '한쪽만', 'one')], { invite_id: 'i2' })
    expect(left([inv('i1'), other], [], [reply('r1', '앞', '2T10:00', three), last])).toEqual({ textsLeft: 2, marksLeft: 1 })
    expect(left([other], [], [last])).toBeNull()
    const old = { id: 'o1', milestone_type: 'days' as const, milestone_days: 500, milestone_date: '2026-12-12', question_codes: ['G1'], custom_question: null }
    const ans = { invite_id: 'o1', nickname: '옛', answer_g1: '글', answer_g2: null, answer_custom: '둘', filtered: false, approved_by_a: true, approved_by_b: true, responded_at: '2026-12-12T10:00:00+00:00' }
    expect(left([old, other], [ans], [last])).toEqual({ textsLeft: 2, marksLeft: 0 })
    expect(left([inv('i1')], [], [reply('r1', '가', '2T10:00', [part('A', 1, '글', 'one'), part('cheer', null, '축하')]), reply('r2', '나', '2T11:00', three, { filtered: true })])).toEqual({ textsLeft: 1, marksLeft: 0 })
    expect(left([], [], [])).toBeNull()
  })
})

describe('각자의 하루 장소 · 이름표 · 옛 저장 꼴', () => {
  it('장소는 적은 글 그대로 · 없거나 빈칸뿐이면 칸 없음 · 저장 꼴은 21자 거부', () => {
    const e = (id: string, h: string, placeName?: string | null) => ({ id, authorId: 'a', at: `2026-12-17T${h}:00:00+09:00`, path: 'p', width: 1, height: 1, text: '글', ...(placeName === undefined ? {} : { placeName }) })
    const f = chooseSetlogDay({ entries: [e('1', '08'), e('2', '09', null), e('3', '10', ' '), e('4', '11', '회사 앞 카페')], people: ['a', 'b'], names: ['가', '나'] })
    expect(f?.columns[0].entries.map((x) => ('placeName' in x ? x.placeName : '-'))).toEqual(['-', '-', '-', '회사 앞 카페'])
    const payload = (extra: object) => ({ day: '2026-12-17', dayText: '12월 17일 목요일', overlap: null, overlapLine: null, notShown: 0,
      columns: [{ name: '가', entries: [{ time: '08:00', photo: { path: 'p', width: 1, height: 1, capturedAt: '2026-12-17T08:00:00+09:00' }, text: '글', ...extra }] }] })
    for (const ok of [{}, { placeName: '가'.repeat(20) }, { shortLabel: '아침 카페' }]) expect(OfflineSetlogPayloadSchema.safeParse(payload(ok)).success).toBe(true)
    for (const no of [{ placeName: '가'.repeat(21) }, { shortLabel: '가'.repeat(11) }]) expect(OfflineSetlogPayloadSchema.safeParse(payload(no)).success).toBe(false)
  })

  it('이름표: 적은 칸만 · 성별은 남/여만("그 밖" 비움) · 아무것도 없으면 칸째 없음', () => {
    const none = { sideLabel: null, romanName: null, gender: null }
    expect(issuePersonLabels(['가', '나'], [{ sideLabel: '남자친구', romanName: 'Ga', gender: 'male' }, { ...none, gender: 'other' }])).toEqual([
      { name: '가', sideLabel: '남자친구', romanName: 'Ga', gender: 'male' }, { name: '나' },
    ])
    expect(issuePersonLabels(['가', '나'], [none, { ...none, gender: 'other' }])).toBeUndefined()
  })

  it('글자 수는 DB처럼 코드포인트로 센다 - 이모지로 꽉 찬 글도 저장된다', () => {
    const guest = (text: string, message: string) => ({ milestone: { label: '500일', date: '2026-09-27' }, questions: [{ ref: 'a', text: '문장', seq: 1, statement: '문장' }],
      responses: [{ nickname: '🙂'.repeat(20), relation: '🙂'.repeat(12), answers: [{ text, position: 0 }] }], cheers: [{ message, author: '가' }], responderCount: 1 })
    expect(SpecialGuestPayloadSchema.safeParse(guest('🙂'.repeat(100), '🙂'.repeat(40))).success).toBe(true)
    expect(SpecialGuestPayloadSchema.safeParse(guest('', '축하')).success).toBe(true)
    expect(SpecialGuestPayloadSchema.safeParse(guest('가'.repeat(101), '축하')).success).toBe(false)
    expect(SpecialGuestPayloadSchema.safeParse(guest('글', '가'.repeat(41))).success).toBe(false)
  })

  it('옛 호는 그대로 읽힌다(새 칸 없음)', () => {
    const guest = { milestone: { label: '500일', date: '2026-09-27' }, questions: [{ ref: 'g1', text: '물음' }], responses: [{ nickname: '친구', answers: [{ text: '글' }] }], responderCount: 1 }
    expect(SpecialGuestPayloadSchema.parse(guest)).toEqual(guest)
    const ad = { label: '협찬', brand: '가게', headline: '문구', body: null, image: null }
    expect(SponsoredPayloadSchema.parse(ad)).toEqual(ad)
  })
})

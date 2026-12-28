/**
 * ink 31쪽의 한 달치 매치 리포트(ROADMAP R222-2) · 22쪽의 승인 여부(R216-5). 합성 입력만 쓴다 - 12월 재료의 값은 `scripts/ops/i1eInkFields.test.ts`가 본다.
 */
import { computeChatMetrics, type ChatEvent } from '../../src/engine/chatMetrics'
import { dnaChatFacts, printedTrendLine } from '../../src/engine/dnaChat'
import { containsEmoji, emojiMessageCounts } from '../../src/engine/emojiText'
import { splitLeagueWeeks, weeklyChatMetrics } from '../../src/engine/leagueSeason'
import { guestTextUnapproved, type GuestReplyPartRow } from '../../src/engine/guest20c'
import { asksQuestion, isReaction, matchReactions, REACTION_WORDS } from '../../src/engine/matchReactions'
import { initiatorSwitches, longestRally, matchMonthFacts } from '../../src/engine/matchMonth'

const [A, B] = ['p-a', 'p-b']
const PEOPLE: [string, string] = [A, B]
let seq = 0
const say = (who: string, at: string, plus = 0, text = '글'): ChatEvent => {
  seq += 1
  return { id: `m${String(seq).padStart(5, '0')}`, senderId: who, sentAt: new Date(Date.parse(`${at}+09:00`) + plus * 1000).toISOString(), kind: 'text', text }
}
/** `who`의 글자마다 한 메시지 - 앞 메시지에서 `gap`초 뒤. */
const run = (who: string, at: string, gap: number): ChatEvent[] => [...who].map((c, i) => say(c === 'a' ? A : B, at, i * gap))
const DEC = splitLeagueWeeks('2026-12-01', '2027-01-01', 'production')
const month = (events: ChatEvent[]) => {
  const metrics = computeChatMetrics(events, PEOPLE)
  return matchMonthFacts(events, PEOPLE, DEC, dnaChatFacts(metrics, DEC, events, PEOPLE)?.received ?? null)
}

describe('티키타카', () => {
  it('60초는 이어지고 61초는 끊긴다 · 왕복 = 보낸 사람이 바뀐 횟수 ÷ 2(버림)', () => {
    expect(longestRally(run('ababa', '2026-12-05T10:00:00', 60), PEOPLE)).toEqual({ roundTrips: 2, date: '2026-12-05' })
    expect(longestRally(run('ababa', '2026-12-05T10:00:00', 61), PEOPLE)).toEqual({ roundTrips: 0, date: null })
    expect(longestRally(run('aaabbbaa', '2026-12-05T10:00:00', 10), PEOPLE)).toEqual({ roundTrips: 1, date: '2026-12-05' })
    expect(longestRally(run('abab', '2026-12-05T10:00:00', 10), PEOPLE).roundTrips).toBe(1)   // 세 번 바뀜
    expect(longestRally(run('ab', '2026-12-05T10:00:00', 10), PEOPLE)).toEqual({ roundTrips: 0, date: null })   // 한 번 바뀜
  })

  it('같으면 앞선 구간 · 자정을 넘으면 시작한 날 · 입력 차례와 무관 · 없는 달은 0', () => {
    const same = [...run('ababa', '2026-12-20T10:00:00', 5), ...run('babab', '2026-12-08T10:00:00', 5)]
    expect(longestRally(same, PEOPLE)).toEqual({ roundTrips: 2, date: '2026-12-08' })
    expect(longestRally([...same].reverse(), PEOPLE)).toEqual({ roundTrips: 2, date: '2026-12-08' })
    expect(longestRally(run('abababa', '2026-12-09T23:58:30', 40), PEOPLE)).toEqual({ roundTrips: 3, date: '2026-12-09' })
    expect(longestRally(run('aaaa', '2026-12-09T10:00:00', 5), PEOPLE)).toEqual({ roundTrips: 0, date: null })
    expect(longestRally([], PEOPLE)).toEqual({ roundTrips: 0, date: null })
    expect(longestRally([say(A, '2026-12-05T10:00:00'), say('other', '2026-12-05T10:00:05'), say(B, '2026-12-05T10:00:50'), say(A, '2026-12-05T10:01:00')], PEOPLE).roundTrips).toBe(1)
  })
})

describe('교체', () => {
  // 주마다 09시 · 19시 묶음의 시작을 정한다(묶음 셋)
  const weekOf = (first: string, starts: string): ChatEvent[] => [...starts].flatMap((c, i) => run(c === 'a' ? 'ab' : 'ba', `${first}T${['03', '11', '19'][i]}:00:00`, 30))
  const count = (...weeks: [string, string][]) => initiatorSwitches(weeklyChatMetrics(DEC, weeks.flatMap(([d, s]) => weekOf(d, s)), PEOPLE))

  it('앞 주와 달라진 횟수 · 같은 주와 빈 주는 건너뛴다', () => {
    expect(count(['2026-12-02', 'aab'], ['2026-12-09', 'bba'], ['2026-12-16', 'aab'], ['2026-12-23', 'aaa'], ['2026-12-29', 'bbb'])).toBe(3)
    expect(count(['2026-12-02', 'aab'], ['2026-12-09', 'ab'], ['2026-12-16', 'bbb'])).toBe(1)
    expect(count(['2026-12-02', 'aab'], ['2026-12-16', 'aab'], ['2026-12-29', 'bba'])).toBe(1)
    expect(count(['2026-12-02', 'ab'], ['2026-12-09', 'ba'], ['2026-12-16', 'ab'])).toBe(0)
    expect(count()).toBe(0)
  })
})

describe('점유율 · 늦은 밤 · 주고받기 균형', () => {
  it('한 사람이 하나도 보내지 않은 달 - 점유율 100 : 0 · 그 사람의 늦은 밤은 셀 것이 없음(null) · 나머지는 0', () => {
    const only = month([...run('aaa', '2026-12-05T23:00:00', 10), ...run('aaa', '2026-12-06T12:00:00', 10)])
    expect(only).toMatchObject({ possession: { a: 100, b: 0 }, received: null, lateNight: { a: 50, b: null }, rally: { roundTrips: 0, date: null }, switches: 0, shots: { a: 0, b: 0 }, assists: { a: 0, b: 0 } })
    expect(month([])).toMatchObject({ possession: null, received: null, lateNight: { a: null, b: null }, rally: { roundTrips: 0, date: null }, switches: 0 })
  })

  it('늦은 밤 = 그 사람이 보낸 것 가운데 23:00 ~ 01:59', () => {
    const at = ['22:59:59', '23:00:00', '01:59:59', '02:00:00'].map((t) => say(A, `2026-12-10T${t}`))
    expect(month([...at, say(B, '2026-12-10T23:30:00')]).lateNight).toEqual({ a: 50, b: 100 })
  })
})

describe('N주 - 달력의 주(월요일 시작)', () => {
  const next = (y: number, m: number) => (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`)
  const weeks = (y: number, m: number) => splitLeagueWeeks(`${y}-${String(m).padStart(2, '0')}-01`, next(y, m), 'production')

  it('28 · 29 · 30 · 31일의 달 · 월요일 · 일요일에 시작하는 달 - 늘 넷이나 다섯이고 모든 날이 한 번씩 든다', () => {
    // 달력을 따로 세어 적은 값: 첫 주나 마지막 주가 나흘(minDaysInMonth)보다 짧으면 옆 주에 붙는다
    const cases: [number, number, number, number][] = [[2027, 2, 28, 4], [2028, 2, 29, 4], [2026, 11, 30, 4], [2026, 12, 31, 5], [2027, 3, 31, 4], [2027, 8, 31, 4]]
    for (const [y, m, days, count] of cases) {
      const w = weeks(y, m)
      expect([y, m, w.length]).toEqual([y, m, count])
      expect(new Set(w.flatMap((x) => x.days)).size).toBe(days)
    }
    for (let y = 2026; y < 2038; y += 1) for (let m = 1; m <= 12; m += 1) expect([4, 5]).toContain(weeks(y, m).length)
  })

  it('견준 마지막 주의 이름 - 마지막 주에 대화가 없으면 그 앞 주', () => {
    const talk = (...days: string[]) => days.flatMap((d) => ['03', '11', '19'].flatMap((h) => run('abab', `${d}T${h}:00:00`, 30)))
    const line = (events: ChatEvent[]) => dnaChatFacts(computeChatMetrics(events, PEOPLE), DEC, events, PEOPLE)?.replyTrendLine
    expect(line(talk('2026-12-02', '2026-12-30'))).toBe('첫째 주와 다섯째 주의 간격이 같았습니다.')
    expect(line(talk('2026-12-09', '2026-12-22'))).toBe('둘째 주와 넷째 주의 간격이 같았습니다.')
  })
})

describe('ink 29쪽 이모지(R224-3)', () => {
  const m = (who: string, text: string) => say(who, '2026-12-05T10:00:00', 0, text)

  it('이모지가 든 메시지의 수 - 한 메시지에 여럿이어도 1 · 국기만 있어도 1 · ㅋㅋ는 아니다 · 사진은 세지 않는다', () => {
    const photo: ChatEvent = { ...m(A, ''), kind: 'media', text: null }
    expect(emojiMessageCounts([m(A, '좋아 👍👍😊'), m(A, '🇰🇷'), m(A, 'ㅋㅋ ㅠㅠ'), photo, m(B, '👨‍👩‍👧'), m(B, '❤️ ❄️'), m(B, '1️⃣'), m(B, '1 # *')], PEOPLE)).toEqual({ a: 2, b: 3 })
    expect(emojiMessageCounts([], PEOPLE)).toEqual({ a: 0, b: 0 })
  })

  it('31쪽 어시스트와 같은 함수 - 이모지뿐인 메시지는 모두 맞장구다', () => {
    for (const w of ['😋', '🇰🇷', '1️⃣', '👍🏻', '❄️']) expect([w, containsEmoji(w), isReaction(w)]).toEqual([w, true, true])
  })
})

describe('ink 25쪽 "첫째 주보다 …"(R224-6)', () => {
  const line = (...rows: [number | null, number | null][]) => printedTrendLine(rows.map(([a, b], i) => ({ weekLabel: `${i}`, a, b })))

  it('찍히는 두 사람의 값으로 정한다', () => {
    expect(line([4, 6], [9, 9], [3, 6])).toBe('첫째 주보다 셋째 주의 간격이 짧았습니다.')
    expect(line([4, 6], [3, 5])).toBe('첫째 주보다 둘째 주의 간격이 짧았습니다.')
    expect(line([3, 6], [3, 7])).toBe('첫째 주보다 둘째 주의 간격이 길었습니다.')
    expect(line([3, 6], [9, 1], [3, 6], [null, null])).toBe('첫째 주와 셋째 주의 간격이 비슷했습니다.')
    expect(line([0.3, 6], [0.7, 6])).toBe('첫째 주와 둘째 주의 간격이 비슷했습니다.')   // 둘 다 "1분 미만"
  })

  it('엇갈리거나 한 주라도 한 사람의 값이 없으면 문장이 없다', () => {
    expect(line([3, 6], [4, 5])).toBeNull()
    expect(line([3, null], [3, 6])).toBeNull()
    expect(line([3, null], [2, null])).toBeNull()
    expect(line([3, 6], [null, null])).toBeNull()
    expect(line()).toBeNull()
  })
})

describe('유효슈팅 · 어시스트 - 차례로 센다(R223-2)', () => {
  /** [누가, 앞에서 몇 초 뒤, 글 | null(사진)] */
  const talk = (...rows: [string, number, string | null][]): ChatEvent[] => {
    let at = 0
    return rows.map(([who, gap, text]) => {
      at += gap
      const ev = say(who, '2026-12-05T10:00:00', at, text ?? '')
      return text === null ? { ...ev, kind: 'media' as const, text: null } : ev
    })
  }
  const count = (...rows: [string, number, string | null][]) => matchReactions(talk(...rows), PEOPLE)
  const SIX = 6 * 60 * 60

  it('유효슈팅 - 답이 없는 물음 0 · 나눠 보낸 물음 셋은 1 · 주소 속 물음표 0', () => {
    expect(count([A, 0, '밥 먹었어?']).shots).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, '밥 먹었어?'], [A, 30, '어디야?'], [A, 30, '언제 와？'], [B, 60, '지금 가']).shots).toEqual({ a: 1, b: 0 })
    expect(count([A, 0, '어디야?'], [A, 10, '심심해'], [B, 60, '집']).shots).toEqual({ a: 1, b: 0 })
    expect(count([A, 0, 'https://a.kr/x?id=1'], [B, 60, '봤어']).shots).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, 'map.a.kr/p/1?id=2 www.b.kr?x'], [B, 60, '봤어']).shots).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, 'https://a.kr/x?id=1 여기 어때?'], [B, 60, '좋네요']).shots).toEqual({ a: 1, b: 0 })
  })

  it('여섯 시간 뒤의 답은 세지 않는다 · 쉬면 같은 사람의 차례도 끊긴다', () => {
    expect(count([A, 0, '자?'], [B, SIX - 1, '깼다'])).toEqual({ shots: { a: 1, b: 0 }, assists: { a: 0, b: 0 } })
    expect(count([A, 0, '자?'], [B, SIX, '깼다'])).toEqual({ shots: { a: 0, b: 0 }, assists: { a: 0, b: 0 } })
    expect(count([A, 0, '자?'], [A, SIX, '일어났다'], [B, 60, '나도 깼다']).shots).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, '응'], [B, SIX, '깼다']).assists).toEqual({ a: 0, b: 0 })
  })

  it('어시스트 - 차례 전체가 이모지 · ㅋㅋ · 정해진 낱말뿐이고 상대가 이어 말했을 때', () => {
    expect(count([B, 0, '👍'], [A, 60, '그래서']).assists).toEqual({ a: 0, b: 1 })
    expect(count([A, 0, '응 😊'], [B, 60, '그래서']).assists).toEqual({ a: 1, b: 0 })
    expect(count([A, 0, 'ㅋㅋㅋ'], [A, 5, '대박!'], [B, 60, '그래서']).assists).toEqual({ a: 1, b: 0 })
    expect(count([A, 0, '응'], [A, 5, '나 지금 나가'], [B, 60, '그래']).assists).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, '응'], [A, 5, null], [B, 60, '그래']).assists).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, '응']).assists).toEqual({ a: 0, b: 0 })
    expect(count([A, 0, '진짜?'], [B, 60, '그래'])).toEqual({ shots: { a: 1, b: 0 }, assists: { a: 0, b: 0 } })
    expect(count([A, 0, '밥 먹자'], [B, 60, '그래'])).toEqual({ shots: { a: 0, b: 0 }, assists: { a: 0, b: 0 } })
  })

  it('맞장구 판정 - 낱말 21개뿐 · 글자 수로 가르지 않는다', () => {
    expect([REACTION_WORDS.length, new Set(REACTION_WORDS).size]).toEqual([21, 21])
    for (const w of [...REACTION_WORDS, '응~!', '맞아맞아'.slice(0, 2), '좋아 ㅎㅎ', '❤️', '👩‍❤️‍👨', '👍🏽', '🇰🇷', 'ㅠㅠ', '응 응', '당연하지ㅋㅋ😊']) expect([w, isReaction(w)]).toEqual([w, true])
    for (const w of ['', '...', '밥', '응응', '어디', '1', 'ㅇㅋ', '응 가자', '좋아요', null]) expect([w, isReaction(w)]).toEqual([w, false])
    expect([asksQuestion(null), asksQuestion('응'), asksQuestion('응?')]).toEqual([false, false, true])
  })
})

describe('승인하지 않은 게스트 글', () => {
  const part = (p: GuestReplyPartRow['part'], body: string | null, a = true, b = true): GuestReplyPartRow => ({ part: p, position: 1, body, approved_by_a: a, approved_by_b: b })
  const reply = (parts: GuestReplyPartRow[], filtered = false) => ({ id: 'r', nickname: '가', relation: null, filtered, responded_at: '2026-12-02T10:00:00+09:00', parts })
  const old = (a: boolean, b: boolean, text: string | null = '글', filtered = false) =>
    ({ nickname: '옛', answer_g1: text, answer_g2: null, answer_custom: null, filtered, approved_by_a: a, approved_by_b: b, responded_at: '2026-12-02T10:00:00+09:00' })

  it('글 하나라도 한쪽만 고르거나 걸러졌으면 참 · 칸만 고른 답은 글이 아니다', () => {
    expect(guestTextUnapproved([], [])).toBe(false)
    expect(guestTextUnapproved([old(true, true)], [reply([part('A', '글'), part('B', null, false, false), part('C', '', false, false)])])).toBe(false)
    expect(guestTextUnapproved([], [reply([part('A', '글'), part('B', '글', true, false)])])).toBe(true)
    expect(guestTextUnapproved([], [reply([part('cheer', '축하', false, false)])])).toBe(true)
    expect(guestTextUnapproved([], [reply([part('A', '글')], true)])).toBe(true)
    expect(guestTextUnapproved([old(true, false)], [])).toBe(true)
    expect(guestTextUnapproved([old(false, false, null)], [])).toBe(false)
    expect(guestTextUnapproved([old(true, true, '글', true)], [])).toBe(true)
  })
})

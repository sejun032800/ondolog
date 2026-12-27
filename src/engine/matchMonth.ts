/**
 * 연애리그 매치 리포트의 **한 달치** 값(ROADMAP R222-2 · R223 · ink 31쪽) - 순수 함수 · 결정론 · LLM 0.
 * 마지막 주만 세는 `computeMatchReport`(v2.2.0 · garden이 읽는 값)는 그대로 두고, 저장에는 선택 칸 `matchMonth` 하나로 따로 싣는다. LLM 요청에는 넣지 않는다.
 *
 * - `possession` 점유율 = 한 달에 보낸 메시지의 몫(정수 % · 합 100). 메시지 0이면 null.
 * - `received` 주고받기 균형 = 25쪽의 "받은 답장의 비율"과 **같은 값**(호출부가 `dnaChatFacts().received`를 넘긴다 - 여기서 다시 세지 않는다).
 * - `lateNight` 늦은 밤 = 사람마다 23:00 ~ 01:59(KST)에 보낸 것 ÷ 그 사람이 보낸 것(정수 %). 보낸 것이 0인 사람은 null(분모 0).
 * - `rally` 티키타카 = 앞 메시지에서 60초 안에 이어진 구간 가운데 말하는 사람이 가장 많이 바뀐 구간. 왕복 = 보낸 사람이 바뀐 횟수 ÷ 2(버림 · R223-4) ·
 *   같으면 앞선 구간 · 날짜는 시작한 날. 왕복이 없으면 0 · 날짜 null.
 * - `switches` 교체 = 주마다 대화를 더 많이 시작한 사람(`initiator` - 30쪽 그래프와 같은 주 값)이 앞 주와 달라진 횟수. 같은 주 · 대화가 없는 주(`isChatWeek`)는 건너뛴다.
 * - `shots` 유효슈팅 · `assists` 어시스트 = `matchReactions.ts`.
 */

import type { ChatEvent, ChatMetrics, PairValue } from './chatMetrics'
import { isChatWeek, lateNightShareOf, messageShareOf, weeklyChatMetrics, type LeagueWeek } from './leagueSeason'
import { inSentOrder } from './matchOrder'
import { matchReactions } from './matchReactions'
import { roundTo } from './numeric'
import { kstDayKey } from './temperature'

/** 티키타카 - 앞 메시지에서 이 간격 **이하**면 이어진 것이다. */
export const RALLY_GAP_MS = 60_000

export interface MatchRally {
  readonly roundTrips: number
  /** 시작한 KST 날(YYYY-MM-DD). 왕복이 0이면 null. */
  readonly date: string | null
}

export interface MatchMonthFacts {
  readonly possession: PairValue<number> | null
  readonly received: PairValue<number> | null
  readonly lateNight: PairValue<number | null>
  readonly rally: MatchRally
  readonly switches: number
  readonly shots: PairValue<number>
  readonly assists: PairValue<number>
}

export function longestRally(events: readonly ChatEvent[], people: readonly [string, string]): MatchRally {
  let best = { changes: 0, at: '' }
  let changes = 0
  let startAt = ''
  let prev: { readonly ev: ChatEvent; readonly ms: number } | null = null
  for (const x of inSentOrder(events, people)) {
    if (prev === null || x.ms - prev.ms > RALLY_GAP_MS) {
      changes = 0
      startAt = x.ev.sentAt
    } else if (x.ev.senderId !== prev.ev.senderId) {
      changes += 1
    }
    if (changes > best.changes) best = { changes, at: startAt }
    prev = x
  }
  const roundTrips = Math.floor(best.changes / 2)
  return { roundTrips, date: roundTrips === 0 ? null : kstDayKey(best.at) }
}

/** 주마다 먼저 말을 더 많이 건 사람이 바뀐 횟수. */
export function initiatorSwitches(weekly: readonly ChatMetrics[]): number {
  let count = 0
  let before: 'a' | 'b' | null = null
  for (const m of weekly) {
    if (!isChatWeek(m) || m.initiator === null || m.initiator.a === m.initiator.b) continue
    const now = m.initiator.a > m.initiator.b ? 'a' : 'b'
    if (before !== null && before !== now) count += 1
    before = now
  }
  return count
}

/** 그 사람이 보낸 것만 놓고 센 늦은 밤의 몫(%). */
function lateNightOf(events: readonly ChatEvent[], people: readonly [string, string], who: string): number | null {
  const share = lateNightShareOf(events.filter((ev) => ev.senderId === who), people)
  return share === null ? null : Math.round(share * 100)
}

/** `events` = 그달 메시지 · `weeks` = 그달의 주(`splitLeagueWeeks`) · `received` = 25쪽 값(`dnaChatFacts().received`). */
export function matchMonthFacts(
  events: readonly ChatEvent[],
  people: readonly [string, string],
  weeks: readonly LeagueWeek[],
  received: PairValue<number> | null,
): MatchMonthFacts {
  const share = messageShareOf(events, people)
  const a = share === null ? 0 : roundTo(share.a * 100, 0)
  return {
    possession: share === null ? null : { a, b: 100 - a },
    received,
    lateNight: { a: lateNightOf(events, people, people[0]), b: lateNightOf(events, people, people[1]) },
    rally: longestRally(events, people),
    switches: initiatorSwitches(weeklyChatMetrics(weeks, events, people)),
    ...matchReactions(events, people),
  }
}

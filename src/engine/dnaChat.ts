/**
 * 두 사람의 결 25쪽의 대화 칸 — 순수 함수 · 결정론(위임 `m20-nf` ② · ROADMAP R197-8 · R199-3).
 * 새로 재는 것 0: 한 달 값은 `computeChatMetrics`, 주별 값은 연애리그와 **같은 주 나누기 · 같은 함수**(`splitLeagueWeeks` · `weeklyChatMetrics`)에서 꺼내기만 한다.
 *
 * - `initiation` 먼저 말 건 비율(정수 % · 합 100) = `initiator`(어림짐작 5번과 같은 값 · 같은 반올림).
 * - `replyWeekly` 사람별 · 주별 답장 간격 중앙값(분). 묶음이 모자라거나 그 사람이 답한 자리가 없는 주는 null(0으로 채우지 않는다).
 * - `replyMedian` 사람별 한 달 중앙값(분) - 한 달 메시지로 따로 센 값(주별 값의 평균이 아니다 · 어림짐작 4번과 같은 값).
 * - `replyTrendLine` 값이 있는 첫 주와 마지막 주의 비교 한 문장(짧았습니다 · 길었습니다 · 같았습니다 셋뿐). 견주는 값 = **두 사람 합친 중앙값**
 *   (연애리그 EMP의 관측 값과 같은 것 - 두 사람의 방향이 엇갈려도 한 가지로 정해진다). 분으로 반올림해 같으면 "같았습니다". 값이 있는 주가 둘보다 적으면 칸 없음.
 * - `printedTrendLine` ink 25쪽의 같은 자리(R224-6) - 합친 중앙값이 아니라 **그래프에 찍히는 두 사람의 값**으로 정한다. 줄어든 쪽만 있으면 "짧았습니다", 늘어난 쪽만 있으면
 *   "길었습니다", 둘 다 같으면 "비슷했습니다". 서로 엇갈리거나 견주는 두 주에 한 사람이라도 값이 없으면 칸 없음. 1분보다 짧은 값끼리는 같은 값이다(지면이 모두 "1분 미만").
 *   ink로 만든 호는 이 문장을 `replyTrendLine`에 저장한다(`storedDnaChat`). v2.2.0의 저장 내용은 그대로다.
 * - `received` 답장을 **받은** 비율(정수 % · 합 100) - 한 달 전체에서 상대가 답한 차례의 몫. `received.a` = b가 답한 차례 ÷ 둘의 합.
 *   차례는 연애리그 `give_take_balance`(각자가 **답한** 비율)와 같은 함수(`replyTurnsOf` · `answeredShareOf`)로 세고 적는 사람만 바꾼다. 답장이 하나도 없으면 칸 없음.
 *
 * - `turnTakingPercent` 번갈아 주고받은 비율(정수 %) - 일치율의 주고받기 점수에 쓴 **한 달 T**(`metrics.turnTaking`)를 그대로 반올림한 값. 점수가 자르는 0.2 ~ 0.6으로 자르지 않는다(R217-2).
 *   ink 25쪽의 문장만 읽는다(v2.2.0 · garden은 읽지 않고, 그 호에는 저장하지 않는다).
 *
 * 채팅이 모자라면(`replyGap` · `turnTaking` · `initiator`가 하나라도 없음 = `chatApplied` false) 전부 없음(null).
 */

import type { ChatEvent, ChatMetrics, PairValue } from './chatMetrics'
import { answeredShareOf, replyTurnsOf, weeklyChatMetrics, type LeagueWeek } from './leagueSeason'
import { roundTo } from './numeric'

export interface DnaChatFacts {
  readonly initiation: PairValue<number>
  readonly received?: PairValue<number>
  readonly replyWeekly: readonly { readonly weekLabel: string; readonly a: number | null; readonly b: number | null }[]
  readonly replyMedian: PairValue<number | null>
  readonly replyTrendLine?: string
  readonly printedTrendLine?: string
  readonly turnTakingPercent: number
}

/** 초 → 지면의 분. 1분 이상은 정수, 1분보다 짧으면 소수 한 자리이고 늘 1보다 작다(지면은 "1분 미만"으로 적는다). */
export function replyMinutes(seconds: number): number {
  return seconds < 60 ? Math.min(0.9, roundTo(seconds / 60, 1)) : Math.round(seconds / 60)
}

const minutesOrNull = (d: { readonly median: number } | null | undefined): number | null => (d === null || d === undefined ? null : replyMinutes(d.median))
const WEEK_WORDS = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째'] as const

function trendLine(weekly: readonly ChatMetrics[]): string | null {
  const seen = weekly.map((m, i) => ({ i, v: minutesOrNull(m.replyGap?.all) })).filter((x): x is { i: number; v: number } => x.v !== null)
  if (seen.length < 2) return null
  const first = seen[0]
  const last = seen[seen.length - 1]
  const [f, l] = [WEEK_WORDS[first.i], WEEK_WORDS[last.i]]
  if (f === undefined || l === undefined) return null
  if (first.v === last.v) return `${f} 주와 ${l} 주의 간격이 같았습니다.`
  return `${f} 주보다 ${l} 주의 간격이 ${last.v < first.v ? '짧았습니다' : '길었습니다'}.`
}

type PrintedWeek = DnaChatFacts['replyWeekly'][number]

/** ink 25쪽 - 값이 있는 첫 주와 마지막 주에 찍히는 두 사람의 값을 견준다. */
export function printedTrendLine(weekly: readonly PrintedWeek[]): string | null {
  const seen = weekly.map((w, i) => ({ i, w })).filter(({ w }) => w.a !== null || w.b !== null)
  if (seen.length < 2) return null
  const first = seen[0]
  const last = seen[seen.length - 1]
  const [f, l] = [WEEK_WORDS[first.i], WEEK_WORDS[last.i]]
  if (f === undefined || l === undefined) return null
  const moves: number[] = []
  for (const side of ['a', 'b'] as const) {
    const [from, to] = [first.w[side], last.w[side]]
    if (from === null || to === null) return null
    moves.push(from < 1 && to < 1 ? 0 : Math.sign(to - from))
  }
  const [shorter, longer] = [moves.includes(-1), moves.includes(1)]
  if (shorter && longer) return null
  if (!shorter && !longer) return `${f} 주와 ${l} 주의 간격이 비슷했습니다.`
  return `${f} 주보다 ${l} 주의 간격이 ${shorter ? '짧았습니다' : '길었습니다'}.`
}

/** `metrics` = 한 달 지표 · `weeks` = 연애리그의 주(`splitLeagueWeeks`). */
export function dnaChatFacts(metrics: ChatMetrics, weeks: readonly LeagueWeek[], events: readonly ChatEvent[], people: readonly [string, string]): DnaChatFacts | null {
  if (metrics.replyGap === null || metrics.turnTaking === null || metrics.initiator === null) return null
  const weekly = weeklyChatMetrics(weeks, events, people)
  const a = roundTo(metrics.initiator.a * 100, 0)
  const line = trendLine(weekly)
  const answered = answeredShareOf(replyTurnsOf(metrics))
  const replyWeekly = weekly.map((m, i) => ({ weekLabel: weeks[i].label, a: minutesOrNull(m.replyGap?.byResponder.a), b: minutesOrNull(m.replyGap?.byResponder.b) }))
  const printed = printedTrendLine(replyWeekly)
  return {
    initiation: { a, b: 100 - a },
    ...(answered === null ? {} : { received: { a: answered.b, b: answered.a } }),
    replyWeekly,
    replyMedian: { a: minutesOrNull(metrics.replyGap.byResponder.a), b: minutesOrNull(metrics.replyGap.byResponder.b) },
    ...(line === null ? {} : { replyTrendLine: line }),
    ...(printed === null ? {} : { printedTrendLine: printed }),
    turnTakingPercent: roundTo(metrics.turnTaking * 100, 0),
  }
}

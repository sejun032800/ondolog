/** 매치 리포트의 한 달치 셈이 함께 쓰는 메시지 차례 - 순수 함수. */
import type { ChatEvent } from './chatMetrics'

/** 두 사람이 보낸 것만 · 시각 오름차순(같으면 id - `computeChatMetrics`와 같은 차례). */
export function inSentOrder(events: readonly ChatEvent[], people: readonly [string, string]): { readonly ev: ChatEvent; readonly ms: number }[] {
  return events
    .filter((ev) => ev.senderId === people[0] || ev.senderId === people[1])
    .map((ev) => {
      const ms = Date.parse(ev.sentAt)
      if (!Number.isFinite(ms)) throw new RangeError(`matchMonth: 시각을 해석할 수 없다 (${ev.id})`)
      return { ev, ms }
    })
    .sort((x, y) => x.ms - y.ms || (x.ev.id < y.ev.id ? -1 : x.ev.id > y.ev.id ? 1 : 0))
}

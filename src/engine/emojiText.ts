/**
 * 본문에서 이모지를 알아보는 곳 하나(ROADMAP R224-3) - 순수 함수. ink 29쪽 "이모지를 더 쓰는 쪽"과 31쪽 어시스트(`matchReactions.ts`)가 같이 쓴다.
 * 바탕은 `chatMetrics.hasEmoji`와 같은 `Extended_Pictographic`이고, 거기에 국기와 숫자 키(1️⃣)를 더한다. `hasEmoji`(v2.2.0의 값)는 그대로 둔다.
 * "ㅋㅋ" · "ㅠㅠ"는 이모지가 아니다. 남는 것은 수뿐이다(원문 0).
 */

import type { ChatEvent, PairValue } from './chatMetrics'

const KEYCAP = '[0-9#*]\\u{FE0F}?\\u{20E3}'
const HAS_RE = new RegExp(`${KEYCAP}|\\p{Extended_Pictographic}|\\p{Regional_Indicator}`, 'u')
/** 이모지와 그것을 잇거나 꾸미는 문자(살빛 · 이음 · 모양 고르개 · 국기 · 키캡 테두리) 한 덩어리. */
const PARTS_RE = new RegExp(`(?:${KEYCAP}|[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{Regional_Indicator}\\u{200D}\\u{FE0E}\\u{FE0F}\\u{20E3}\\u{E0020}-\\u{E007F}])+`, 'gu')

export const containsEmoji = (text: string): boolean => HAS_RE.test(text)
export const withoutEmoji = (text: string): string => text.replace(PARTS_RE, ' ')

/** 사람마다 이모지가 든 메시지의 수 - 한 메시지에 여럿이어도 1. */
export function emojiMessageCounts(events: readonly ChatEvent[], people: readonly [string, string]): PairValue<number> {
  const of = (who: string): number => events.filter((ev) => ev.senderId === who && ev.text !== null && containsEmoji(ev.text)).length
  return { a: of(people[0]), b: of(people[1]) }
}

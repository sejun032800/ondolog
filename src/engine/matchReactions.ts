/**
 * 연애리그 매치 리포트의 유효슈팅 · 어시스트(ROADMAP R223-2 · ink 31쪽) - 순수 함수 · 결정론 · LLM 0.
 *
 * 세는 단위는 메시지가 아니라 **차례**다. 차례 = 한 사람이 이어 보낸 메시지들이고, 여섯 시간(`CHAT_METRICS_V0.sessionGapMs`) 이상 쉬면 같은 사람이라도 끊긴다.
 * 어느 쪽이든 같은 대화 안에서 **바로 다음 차례가 상대일 때만** 1로 센다.
 * - 유효슈팅 = 물음표(`?` · `？`)가 든 차례. 여럿이어도 1 · 인터넷 주소 속 물음표는 뺀다.
 * - 어시스트 = 차례의 모든 메시지가 맞장구인 차례. 맞장구 = 이모지 · ㅋㅎㅠㅜ뿐이거나 `REACTION_WORDS`의 낱말뿐인 메시지(이모지 · 문장 부호 · ㅋㅎㅠㅜ는 떼고 본다).
 *   다른 말이 하나라도 섞이면 아니다. 물음표가 든 것은 물음이라 맞장구가 아니다. 사진은 맞장구가 아니다. 글자 수로 가르지 않는다.
 *
 * 본문에서 보는 것은 물음표 · 이모지 · 정해진 낱말이 있는지뿐이다(R223-3). 결과에는 수만 남는다 - 원문 · 메시지 id 0.
 */

import { CHAT_METRICS_V0, type ChatEvent, type PairValue } from './chatMetrics'
import { inSentOrder } from './matchOrder'

/** 맞장구로 보는 낱말 21개 - 이 목록 하나뿐이다. */
export const REACTION_WORDS: readonly string[] = [
  '응', '어', '웅', 'ㅇㅇ', '네', '맞아', '맞네', '그치', '그러게', '인정', '좋아', '좋지', '콜', '오케이', '오키', '완벽해', '대박', '진짜', '헐', '당연하지', '최고',
]
const WORDS: ReadonlySet<string> = new Set(REACTION_WORDS)

const URL_RE = /(?:https?:\/\/|www\.)\S+|[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*/giu
const QUESTION_RE = /[?？]/u
/** 이모지와 그것을 잇거나 꾸미는 문자(살빛 · 이음 · 모양 고르개 · 국기 · 키캡 테두리). 바탕은 29쪽 `hasEmoji`와 같은 `Extended_Pictographic`. */
const EMOJI_PARTS_RE = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{200D}\u{FE0E}\u{FE0F}\u{20E3}\u{E0020}-\u{E007F}]+/gu
const LAUGH_RE = /[ㅋㅎㅠㅜ]+/gu
const MARKS_RE = /[\p{P}\p{S}]+/gu

export const asksQuestion = (text: string | null): boolean => text !== null && QUESTION_RE.test(text.replace(URL_RE, ' '))

export function isReaction(text: string | null): boolean {
  if (text === null || asksQuestion(text)) return false
  const bare = text.normalize('NFC').replace(EMOJI_PARTS_RE, ' ').replace(LAUGH_RE, ' ')
  const words = bare.replace(MARKS_RE, ' ').split(/\s+/u).filter((w) => w !== '')
  // 남은 낱말이 없으면 이모지나 ㅋㅎㅠㅜ가 실제로 있었을 때만(문장 부호뿐인 것은 아니다)
  return words.length === 0 ? bare !== text.normalize('NFC') : words.every((w) => WORDS.has(w))
}

export interface MatchReactions {
  readonly shots: PairValue<number>
  readonly assists: PairValue<number>
}

export function matchReactions(events: readonly ChatEvent[], people: readonly [string, string]): MatchReactions {
  const shots = { a: 0, b: 0 }
  const assists = { a: 0, b: 0 }
  let turn: ChatEvent[] = []
  let lastMs = 0
  for (const { ev, ms } of inSentOrder(events, people)) {
    const apart = turn.length > 0 && ms - lastMs >= CHAT_METRICS_V0.sessionGapMs
    if (turn.length > 0 && !apart && ev.senderId !== turn[0].senderId) {
      const who = turn[0].senderId === people[0] ? 'a' : 'b'
      if (turn.some((m) => asksQuestion(m.text))) shots[who] += 1
      if (turn.every((m) => isReaction(m.text))) assists[who] += 1
    }
    turn = apart || turn.length === 0 || ev.senderId !== turn[0].senderId ? [ev] : [...turn, ev]
    lastMs = ms
  }
  return { shots, assists }
}

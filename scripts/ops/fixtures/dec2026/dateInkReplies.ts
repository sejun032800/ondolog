/**
 * 지어낸 12월 재료에 맞춘 데이트 아카이브(ink)의 **지어낸 응답**(I2 나 3부). 실제 LLM 응답이 아니다. 번호는 `withNumbers`가 요청에서 읽어 붙인다.
 * 교정의 지시문은 이달의 우리와 같으므로 어느 코너의 교정인지는 바로 앞의 쓰기로 가린다(`inkResponder`).
 */
import { monthInkResponder, monthStepOf, reviewReply, withNumbers, type MonthAsk, type MonthPatch, type ReviewReply } from './monthInkReplies.ts'

export interface DateLine { x: string; e: string[] }
export interface DateReply {
  title?: { lines: string[]; e: string[] }
  opening?: DateLine[]
  captions?: { stopId: string; s: DateLine[] }[]
  question?: { x: string; basis: string; e: string[] }
  [extra: string]: unknown
}
export type DateStep = 'write' | 'review'

export const DATE_REPLIES: Readonly<Record<string, () => DateReply>> = {
  d06: () => ({
    title: { lines: ['놀이공원의 오전에서', '작은 술집의 밤까지'], e: ['d06-s1', 'd06-s6'] },
    opening: [{ x: '놀이공원 광장에서 시작해 작은 술집까지, 두 사람은 {F:이날 들른 곳 수}을 들렀습니다.', e: ['d06', 'F:이날 들른 곳 수'] }],
    captions: [{ stopId: 'd06-s2', s: [{ x: '놀이공원 광장에서 나와 {T:d06-s2}에 단지 산책길로 갔습니다.', e: ['d06-s1', 'd06-s2', 'T:d06-s2'] }, { x: '이곳에서 찍은 사진은 {F:단지 산책길에서 찍은 사진 수}입니다.', e: ['F:단지 산책길에서 찍은 사진 수'] }] }],
    question: { x: '다 마른 그림을 찾으러 갈 때는 어디에 들러 볼까요?', basis: '그림 공방에 남긴 메모', e: ['d06-s4-memo1'] },
  }),
  d12: () => ({
    title: { lines: ['동네 공원에서', '강가 계단의 케이크까지'], e: ['d12-s1', 'd12-s3-memo1'] },
    opening: [{ x: '동네 공원에서 시작해 강가 계단까지, 두 사람은 {F:이날 들른 곳 수}을 들렀습니다.', e: ['d12', 'F:이날 들른 곳 수'] }],
    captions: [
      { stopId: 'd12-s1', s: [{ x: '이날의 첫 곳이고, {T:d12-s1}에 도착했습니다.', e: ['d12-s1', 'T:d12-s1'] }, { x: '이곳에서 사진 {F:동네 공원에서 찍은 사진 수}을 남겼습니다.', e: ['F:동네 공원에서 찍은 사진 수'] }] },
      { stopId: 'd12-s2', s: [{ x: '공원을 나와 {T:d12-s2}에 빨간 문 북카페로 옮겼습니다.', e: ['d12-s1', 'd12-s2', 'T:d12-s2'] }] },
    ],
    question: { x: '다음 기념일에는 어디에서 케이크를 먹어 볼까요?', basis: '강가 계단에서 먹은 500일 케이크', e: ['d12-s3-memo1'] },
  }),
}

/** 어느 데이트의 쓰기 요청인가. 아니면 null. */
export function dateOfAsk(ask: MonthAsk): string | null {
  if (!ask.system.includes('코너: 데이트 아카이브\n\n하루의 데이트를 한 편의 기사로 연다.')) return null
  return /^\{"id":"([^"]+)"/m.exec(ask.user)?.[1] ?? null
}

/** 다시 쓰라는 자리가 있으면 그 자리만 낸다. 응답을 지어 두지 않은 데이트는 빈 답이다. */
function writeReply(id: string, ask: MonthAsk): DateReply {
  const full = DATE_REPLIES[id]?.() ?? {}
  const again = ask.user.split('다시 쓸 자리와 까닭.')[1]
  if (again === undefined) return full
  const captions = full.captions?.filter((c) => again.includes(`stopId ${c.stopId}`)) ?? []
  return Object.fromEntries(Object.entries({ ...full, captions }).filter(([k]) => (k === 'captions' ? captions.length > 0 : again.includes(`\n- ${k}`))))
}

export interface DatePatch {
  readonly write?: (r: DateReply, date: string, round: number) => unknown
  readonly review?: (r: ReviewReply, date: string, round: number, ask: MonthAsk) => unknown
}
export interface InkReply {
  /** "date:d06:write" · "month:pick". */
  readonly step: string
  readonly text: string
}
export function inkResponder(patch: { readonly date?: DatePatch; readonly month?: MonthPatch } = {}): (ask: MonthAsk) => InkReply | null {
  const month = monthInkResponder(patch.month)
  const rounds: Record<string, number> = {}
  let writing: string | null = null
  return (ask) => {
    const date = dateOfAsk(ask)
    const step = monthStepOf(ask)
    if (date !== null) writing = date
    else if (step === null) return null
    else if (step !== 'review') writing = null
    if (writing === null) return { step: `month:${step as string}`, text: month(ask) ?? '{}' }
    const name = `date:${writing}:${date === null ? 'review' : 'write'}`
    const round = (rounds[name] = (rounds[name] ?? 0) + 1)
    const reply = date !== null ? withNumbers(patch.date?.write?.(writeReply(date, ask), date, round) ?? writeReply(date, ask), ask)
      : (patch.date?.review?.(reviewReply(ask), writing, round, ask) ?? reviewReply(ask))
    return { step: name, text: typeof reply === 'string' ? reply : JSON.stringify(reply) }
  }
}

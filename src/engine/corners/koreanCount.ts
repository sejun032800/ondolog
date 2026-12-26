/**
 * 우리말 수 읽기 · 낱말이 글에 나왔는지 보기(I2 가 ③ ④). 순수 함수.
 */

import { codaOf } from '../../utils/josa'

// ---------------------------------------------------------------------------
// 수 읽기 (④-1)
// ---------------------------------------------------------------------------

/** 본문 = 열까지 우리말 · 부제와 근거 줄(caption) = 늘 숫자(R197-5). */
export type TextPosition = 'body' | 'caption'
export type CountUnit = '날' | '번' | '곳' | '사람' | '장' | '편' | '개' | '분' | '%'

const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'] as const
const SPAN = ['', '하루', '이틀', '사흘', '나흘'] as const
/** 숫자와 함께 쓸 때의 세는 말. "5날" · "11사람"은 우리말이 아니다. 날은 부제와 근거 줄에서 "번"("간 날 9번"), 본문에서 "일"("간 날은 11일"). */
const DIGIT_UNIT: Partial<Record<CountUnit, string>> = { 날: '번', 사람: '명' }

export function countText(n: number, unit: CountUnit, position: TextPosition): string {
  if (position === 'body' && n >= 1 && n <= 10 && (unit === '날' || unit === '번' || unit === '곳' || unit === '사람')) {
    if (unit === '날' && n <= 4) return SPAN[n] // "세 날" · "네 날"은 쓰지 않는 말이다(R218-4). 다섯부터는 그대로
    return `${NATIVE[n]} ${unit}`
  }
  if (position === 'body' && unit === '날') return `${n}일`
  return `${n}${DIGIT_UNIT[unit] ?? unit}`
}

/** 며칠 사이("다시 가기까지 사흘"). 닷새부터는 숫자로 쓴다 - "이레" · "여드레"는 낯설다. */
export function daySpanText(n: number, position: TextPosition): string {
  return position === 'body' && n >= 1 && n <= 4 ? SPAN[n] : `${n}일`
}

/** 걸린 시간(분). */
export function durationText(minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60]
  return h === 0 ? `${m}분` : m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

// ---------------------------------------------------------------------------
// 낱말 뒤가 조사인가 (③ 낱말 세기 · ④ 대상 찾기)
// ---------------------------------------------------------------------------

const ANY = '에게서|에서|에게|에|한테|께|까지|부터|보다|처럼|마다|조차|마저|밖에|하고|도|만|의|뿐|요|입니다'
const CODA = '은|이랑|이나|이야|이다|이에요|이라|이란|이고|이며|이지|이네|이었|인데|이|을|과'
const OPEN = '는|가|를|와|랑|나|야|예요|라|란|였|이다'
const AFTER = '(?:은|는|도|만|의|요|까지|부터|이나|나)?'
const tail = (forms: string): RegExp => new RegExp(`^(?:(?:${forms})${AFTER}|(?:이었|였)\\p{L}*)$`, 'u')
const TAIL_BY_CODA = {
  other: tail(`${ANY}|${CODA}|으로`),
  rieul: tail(`${ANY}|${CODA}|로`),
  none: tail(`${ANY}|${OPEN}|로`),
} as const
const TAIL_ANY = tail(`${ANY}|${CODA}|${OPEN}|으로|로`)

/** `word` 바로 뒤에 붙은 글자가 비었거나 조사인가. 받침에 맞는 조사만 본다("강가"의 "가"는 조사가 아니다). */
export function isParticleTail(word: string, rest: string): boolean {
  if (rest === '') return true
  return (/[가-힣][^\p{L}\p{N}]*$/u.test(word) ? TAIL_BY_CODA[codaOf(word)] : TAIL_ANY).test(rest)
}

const WORD_CHAR = /[\p{L}\p{N}]/u

/** `at`부터 이어진 글자(띄어쓰기 · 부호 앞까지). */
export function wordRun(text: string, at: number): string {
  return /^[\p{L}\p{N}]*/u.exec(text.slice(at))?.[0] ?? ''
}

/** 낱말이 나온 자리들 - 띄어쓰기나 부호 바로 뒤에서 시작하고, 뒤가 비었거나 조사일 때만("강"에 "강아지" · "강가"는 들지 않는다). */
export function findMentions(text: string, term: string, person = false): number[] {
  const out: number[] = []
  if (term === '') return out
  for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + 1)) {
    const before = Array.from(text.slice(0, i)).pop()
    if (before !== undefined && WORD_CHAR.test(before)) continue
    const rest = wordRun(text, i + term.length)
    if (isParticleTail(term, rest)) out.push(i)
    // 사람 이름은 "세준이가" · "세준님은"까지
    else if (person && /^(이|님|씨)/.test(rest) && isParticleTail(rest[0], rest.slice(1))) out.push(i)
  }
  return out
}

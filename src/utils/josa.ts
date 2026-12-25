/**
 * 이름 뒤 "이다/다" — 받침 없는 한글로 끝나면 "다"(지호다), 그 밖은 "이다"(세준이다 · Jun이다 · 2호기2이다). 순수 함수.
 * DB `guest_statement_text`(마이그레이션 `20261223120000_m20nf_new_fields.sql`)와 같은 규칙이고, 시험
 * `__tests__/db/josaParity20nf.test.ts`가 같은 이름을 두 함수에 넣어 견준다. 규칙을 바꾸려면 둘을 함께 바꾼다.
 */

/** DB `btrim`과 같게 띄어쓰기만 뗀다. */
const trimSpaces = (s: string): string => s.replace(/^ +| +$/g, '')

/** "다" 또는 "이다". */
export function idaSuffix(name: string): '다' | '이다' {
  const chars = Array.from(trimSpaces(name))
  const code = chars[chars.length - 1]?.codePointAt(0) ?? 0
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 0 ? '다' : '이다'
}

/** 이름 + "다/이다". */
export function withIda(name: string): string {
  return `${trimSpaces(name)}${idaSuffix(name)}`
}

/** `{이름}` 자리가 든 문장에 이름을 넣는다("{이름}이다"는 조사까지 맞춘다). */
export function fillNameTemplate(template: string, name: string): string {
  return template.split('{이름}이다').join(withIda(name)).split('{이름}').join(trimSpaces(name))
}

// ---------------------------------------------------------------------------
// 받침에 따라 갈리는 조사 여섯 쌍(I2 가 ④-2) - 이름 · 수 · 영문 별명까지. "이다/다"는 위 함수(DB와 같은 규칙)를 그대로 쓴다.
// ---------------------------------------------------------------------------

/** 앞 = 받침이 있을 때, 뒤 = 없을 때. "으로/로"만 ㄹ 받침도 뒤쪽을 쓴다. */
export const JOSA_PAIRS = [
  ['은', '는'],
  ['이', '가'],
  ['을', '를'],
  ['과', '와'],
  ['으로', '로'],
  ['이었', '였'],
] as const
export type JosaPair = (typeof JOSA_PAIRS)[number]

/** 숫자는 읽는 소리의 끝(영 · 일 · 이 · 삼 …)으로 본다. 십 · 백 · 천 · 만도 0처럼 받침이 있다. */
const DIGIT_CODA = ['other', 'rieul', 'none', 'other', 'none', 'none', 'other', 'rieul', 'rieul', 'none'] as const

/** 낱말 끝소리: 받침 없음 · ㄹ 받침 · 그 밖의 받침. 끝의 부호는 건너뛴다. 영문은 글자로 어림한다(Jun은 · Amy는 · Paul로). */
export function codaOf(word: string): 'none' | 'rieul' | 'other' {
  if (/%[^\p{L}\p{N}]*$/u.test(word)) return 'none' // 퍼센트
  const chars = Array.from(word.replace(/[^\p{L}\p{N}]+$/u, ''))
  const last = chars[chars.length - 1]
  if (last === undefined) return 'other'
  const code = last.codePointAt(0) ?? 0
  if (code >= 0xac00 && code <= 0xd7a3) {
    const j = (code - 0xac00) % 28
    return j === 0 ? 'none' : j === 8 ? 'rieul' : 'other'
  }
  if (/[0-9]/.test(last)) return DIGIT_CODA[Number(last)]
  if (/l/i.test(last)) return 'rieul'
  if (/[bckmnpqg]/i.test(last)) return 'other'
  return /[a-z]/i.test(last) ? 'none' : 'other'
}

/** 낱말 뒤에 올 조사. */
export function pickJosa(word: string, pair: JosaPair): string {
  const coda = codaOf(word)
  return coda === 'none' || (coda === 'rieul' && pair[0] === '으로') ? pair[1] : pair[0]
}

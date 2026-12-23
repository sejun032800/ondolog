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

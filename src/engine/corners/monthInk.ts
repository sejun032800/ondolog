/**
 * ink 이달의 우리의 자리 · 길이 · 문장 규칙(I2 나 6 · 7절). 지시문과 검사가 이 파일의 숫자 하나를 읽는다.
 * 순수 함수 - LLM · DB · 시계 · 난수 0. 부르는 차례는 `supabase/functions/_shared/thisMonthInkRun.ts`가 정한다.
 */
import { classifyEnding, splitSentences, stripQuoted, toneViolations } from './contentChecks'
import { FORBIDDEN_PERSON_EXPRESSIONS, FORBIDDEN_VALUE_EXPRESSIONS, TWO_PEOPLE_BANNED } from './valueChecks'

export type Slot = 1 | 2 | 3 | 4
export type Side = 'left' | 'right'

// ---------------------------------------------------------------------------
// 자리와 길이(7절) - 글자 수는 번호를 값으로 바꾼 뒤 공백까지 센 코드포인트. 최대값은 모든 칸을 이 길이로 채워도 틀에 들어간다(`render/tests/test_i2b_month.py`가 긴 낱말 견본으로 잰다).
// ---------------------------------------------------------------------------

export interface LengthLimit {
  readonly goal: number
  readonly min: number
  readonly max: number
}
export const HEADLINE_LINE = { min: 2, max: 10, lines: 2 } as const
export const LEAD_LIMIT: LengthLimit = { goal: 169, min: 110, max: 180 }
export const CLOSING_LIMIT: LengthLimit = { goal: 45, min: 20, max: 50 }
export const ARTICLE_LIMITS: Readonly<Record<Slot, { readonly left: LengthLimit; readonly right?: LengthLimit }>> = {
  1: { left: { goal: 292, min: 190, max: 305 }, right: { goal: 177, min: 110, max: 185 } },
  2: { left: { goal: 130, min: 80, max: 138 }, right: { goal: 119, min: 70, max: 126 } },
  3: { left: { goal: 140, min: 90, max: 148 } },
  4: { left: { goal: 140, min: 90, max: 148 } },
}
export const TITLE_LINE: Readonly<Record<Slot, { readonly max: number; readonly lines: 1 | 2 }>> = {
  1: { max: 9, lines: 2 },
  2: { max: 7, lines: 2 },
  3: { max: 14, lines: 1 },
  4: { max: 14, lines: 1 },
}
const TITLE_LINE_MIN = 2
/** 큰 인용 자리(7-3) - 한 줄 글자 수(따옴표까지 세어 잰 값 21 · 26 · 12자보다 작다) · 줄 수. 셋째와 넷째는 자리 하나를 함께 쓴다. */
export const QUOTE_BOX: Readonly<Record<Slot, { readonly perLine: number; readonly lines: number }>> = {
  1: { perLine: 19, lines: 4 },
  2: { perLine: 24, lines: 3 },
  3: { perLine: 10, lines: 3 },
  4: { perLine: 10, lines: 3 },
}
/** 다시 쓴 뒤에도 짧은 기사를 실을 수 있는 확인된 문장 수(R208-7). */
export const SHORT_ARTICLE_SENTENCES = 3

export const lengthOf = (text: string): number => Array.from(text).length

/** 띄어쓰기에서만 줄을 바꿀 때의 줄 수. 한 줄보다 긴 낱말은 글자에서 나뉜다. */
export function wrappedLines(text: string, perLine: number): number {
  let lines = 0
  for (const row of text.split(/\r?\n/)) {
    let used = 0
    lines += 1
    for (const word of row.trim().split(/\s+/)) {
      const n = lengthOf(word)
      if (used > 0 && used + 1 + n <= perLine) used += 1 + n
      else {
        if (used > 0) lines += 1
        lines += Math.max(0, Math.ceil(n / perLine) - 1)
        used = n === 0 ? 0 : ((n - 1) % perLine) + 1
      }
    }
  }
  return lines
}

/** 큰 인용 자리에 들어가는가 - 두 마디면 마디마다 줄을 바꾼다. 양끝 따옴표 두 자까지 센다. */
export function fitsQuoteBox(texts: readonly string[], slot: Slot): boolean {
  const box = QUOTE_BOX[slot]
  return texts.every((t) => t.trim() !== '') && texts.reduce((n, t) => n + wrappedLines(`“${t.trim()}”`, box.perLine), 0) <= box.lines
}

// ---------------------------------------------------------------------------
// 문장 하나
// ---------------------------------------------------------------------------

/** 지시문이 쓰지 말라고 한 말(8-4) · 감상 · 까닭 짐작 · 다음 호 약속. 따옴표 안과 장소 이름은 보지 않는다. */
const BANNED: readonly RegExp[] = [
  /추억/, /소중한/, /특별한/, /행복/, /완벽한/, /덕분/, /만큼/, /근거/, /사랑스/, /설레|설렘/, /그리운|그리움|그립(?!니다)/, /뭉클|애틋|다정한|다정하게/,
  /따뜻한\s*(?:시간|마음|순간|하루|분위기|기억|달|날)/, /즐거운|즐거웠|즐거움|기뻤|기쁨|슬펐|슬픔|아쉬[운웠움]/, /(?<!\p{L})탓(?:에|으로|이)?(?!\p{L})/u,
  /(?:다음|이번|지난)\s*호(?=$|[^\p{L}]|[는를의도로와가]|에|까지|부터)/u, /이\s*글|이\s*기사|이\s*지면/, /\p{N}+\s*편의\s*(?:글|기사|이야기)/u,
  /(?:하|되|지|가|오|나|있|없)?(?:길|기를)\s*(?:바랍|바라|빕|기원)/, /(?:될|할|갈|올|있을)\s*것입니다|(?:될|할|갈|올|있을)\s*겁니다/,
]
/** 테마 제목에서만 조건을 걸어 허용하는 말(7-2). */
const LIKED = /좋아(?:한|했던)(?!\p{L})/u
const FEELING = /좋아[하한했]|좋았|사랑|미안|(?<!무)서운|섭섭|화해|다툼|다퉜|싸[웠움]/

const withoutNames = (text: string, names: readonly string[]): string => [...names].sort((a, b) => b.length - a.length).reduce((t, n) => (n === '' ? t : t.split(n).join(' ')), text)

/** 금지어 · 판정 · 감상. 걸린 갈래 이름만 돌려준다(문장 0). */
export function bannedIn(text: string, names: readonly string[]): string[] {
  const t = withoutNames(stripQuoted(text), names)
  const out: string[] = []
  if ([...FORBIDDEN_VALUE_EXPRESSIONS, ...FORBIDDEN_PERSON_EXPRESSIONS, TWO_PEOPLE_BANNED].some((w) => t.includes(w))) out.push('판정하는 말')
  if (BANNED.some((p) => p.test(t))) out.push('쓰지 않는 말')
  if (FEELING.test(t)) out.push('감정 낱말')
  return out
}

/** 묻는 문장의 꼴(7-1) - "~ㄹ까요."로 끝나고 물음표가 없다. */
export function isAsking(text: string): boolean {
  const m = /([가-힣])까요\.?$/.exec(text.trim())
  return m !== null && ((m[1].codePointAt(0) as number) - 0xac00) % 28 === 8
}

/** 문장의 말투 - 합니다체. 묻는 자리의 문장만 7-1의 꼴. */
export function toneOk(text: string, ask: boolean): boolean {
  if (ask) return isAsking(text) && splitSentences(text).length === 1
  return !/[?？]/.test(stripQuoted(text)) && toneViolations(text, 'text').length === 0
}

/** 앞 문장을 가리키며 시작하는 문장(6절) - 앞 문장이 빠지면 함께 뺀다. */
export function pointsBack(text: string): boolean {
  return /^(?:그(?:날|중|곳|때|리고|러|다음|뒤|\s)|이(?:어|날|곳|때|\s*날)|거기|여기|다시|또(?:한)?\s|같은\s*날|둘\s*다)/.test(text.trim())
}

/** 이어서 같은 글자가 이만큼이면 옮겨 적은 것으로 본다(6절). */
export const COPY_RUN = 12
/** `pieces`(번호 · 장소 이름 자리에서 끊은 글) 가운데 어느 하나가 `sources`와 12자 이상 이어서 같은가. */
export function copiesFrom(pieces: readonly string[], sources: readonly string[]): boolean {
  const flat = (s: string): string => s.replace(/\s+/g, ' ')
  const texts = sources.map(flat)
  return pieces.some((p) => {
    const chars = Array.from(flat(p))
    for (let i = 0; i + COPY_RUN <= chars.length; i += 1) {
      const part = chars.slice(i, i + COPY_RUN).join('')
      if (texts.some((t) => t.includes(part))) return true
    }
    return false
  })
}
/** AI가 쓴 글을 번호와 장소 이름 자리에서 끊는다 - 그 자리의 말은 옮겨 적은 것이 아니다. */
export function ownWords(raw: string, names: readonly string[]): string[] {
  return withoutNames(raw.replace(/\{[^{}]*\}/g, '\u0000'), []).split('\u0000').flatMap((p) => [...names].sort((a, b) => b.length - a.length).reduce<string[]>((parts, n) => (n === '' ? parts : parts.flatMap((x) => x.split(n))), [p]))
}

// ---------------------------------------------------------------------------
// 제목(7-2)
// ---------------------------------------------------------------------------

export type TitleKind = { readonly at: 'headline'; readonly mayLike: boolean } | { readonly at: 'article'; readonly slot: Slot } | { readonly at: 'date' }
/** 데이트 제목(10절) - 두 줄, 줄당 13자. */
export const DATE_TITLE_LINE = { min: 2, max: 13, lines: 2 } as const

/** 줄마다의 길이 · 끝맺음 · 금지어. 걸린 갈래만. */
export function titleProblems(lines: readonly string[], kind: TitleKind, names: readonly string[]): string[] {
  const box = kind.at === 'headline' ? HEADLINE_LINE : kind.at === 'date' ? DATE_TITLE_LINE : TITLE_LINE[kind.slot]
  const text = lines.join(' ')
  const out: string[] = []
  if (lines.length === 0 || lines.length > box.lines || lines.some((l) => lengthOf(l) < TITLE_LINE_MIN || lengthOf(l) > box.max)) out.push('줄 길이')
  const end = classifyEnding(text)
  if (!(end === 'noun' || (kind.at === 'article' && end === 'da')) || /[?？!！]/.test(text)) out.push('끝맺음')
  out.push(...bannedIn(kind.at === 'headline' && kind.mayLike ? text.replace(LIKED, ' ') : text, names))
  return out
}
export const saysLiked = (text: string): boolean => LIKED.test(text)

/** 띄어쓰기에서만 나눈다. 두 줄이면 길이가 고른 쪽. 들어가지 않으면 null. */
export function splitTitle(text: string, box: { readonly max: number; readonly lines: 1 | 2 }): string[] | null {
  const t = text.trim().replace(/\s+/g, ' ')
  if (t === '') return null
  if (lengthOf(t) <= box.max) return [t]
  if (box.lines === 1) return null
  const words = t.split(' ')
  let best: { lines: string[]; widest: number } | null = null
  for (let i = 1; i < words.length; i += 1) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const widest = Math.max(...lines.map(lengthOf))
    if (widest <= box.max && (best === null || widest < best.widest)) best = { lines, widest }
  }
  return best === null ? null : best.lines
}

// ---------------------------------------------------------------------------
// 문장 묶음 - 빼기 · 길이 맞추기 · 짧은 판
// ---------------------------------------------------------------------------

/** 쓰기가 낸 문장 하나와 지금까지의 판정. 뺀 문장도 자리에 남긴다 - 바로 뒤 문장이 기대고 있을 수 있다. */
export interface MonthSentence {
  readonly side: Side
  /** 값으로 바꾼 글. 뺀 문장은 ''. */
  readonly text: string
  readonly k: 0 | 1
  /** 앞 문장이 있어야 뜻이 선다(번호의 대상이 앞 문장에 있음 · "그날"). */
  readonly leans: boolean
  readonly on: boolean
  /** 뺀 까닭의 갈래. */
  readonly why?: string
}

/** 뺀 문장에 기대는 문장도 뺀다 - 남기면 가리키는 대상이 바뀐다. */
export function dropLeaning<S extends MonthSentence>(list: readonly S[]): S[] {
  const out: S[] = []
  for (const s of list) out.push(s.on && s.leans && out.length > 0 && !out[out.length - 1].on ? { ...s, on: false, why: '앞 문장이 빠짐' } : s)
  return out
}

export const textOf = (list: readonly MonthSentence[], side: Side): string => list.filter((s) => s.on && s.side === side).map((s) => s.text).join(' ')

/** 최대 길이를 넘는 쪽에서 `k`가 0인 문장을 뒤에서부터 뺀다(6절). 그래도 넘으면 `over`. */
export function fitSides<S extends MonthSentence>(list: readonly S[], limits: Partial<Record<Side, LengthLimit>>): { readonly list: S[]; readonly over: boolean } {
  let now = [...list]
  let over = false
  for (const side of ['left', 'right'] as const) {
    const max = limits[side]?.max
    if (max === undefined) continue
    while (lengthOf(textOf(now, side)) > max) {
      const at = now.map((s) => s.on && s.side === side && s.k === 0).lastIndexOf(true)
      if (at === -1) {
        over = true
        break
      }
      now = dropLeaning(now.map((s, i) => (i === at ? { ...s, on: false, why: '길이' } : s)))
    }
  }
  return { list: now, over }
}

/** 짧은 판 = `k`가 1인 문장만. 앞 문장이 짧은 판에서 빠지면 거기 기대는 문장도 뺀다(AI의 `k`를 믿지 않는다). */
export function shortOf(list: readonly MonthSentence[], side: Side): string {
  return textOf(dropLeaning(list.map((s) => (s.on && s.k === 0 ? { ...s, on: false } : s))), side)
}

export const isShort = (list: readonly MonthSentence[], limits: Partial<Record<Side, LengthLimit>>): boolean =>
  (['left', 'right'] as const).some((side) => {
    const min = limits[side]?.min
    return min !== undefined && lengthOf(textOf(list, side)) < min
  })

/** 다시 쓴 뒤에도 짧을 때 실어도 되는가(R208-7) - 확인된 문장 셋 이상, 첫째 · 둘째는 왼쪽과 오른쪽에 하나씩. */
export function printableShort(list: readonly MonthSentence[], limits: Partial<Record<Side, LengthLimit>>): boolean {
  return list.filter((s) => s.on).length >= SHORT_ARTICLE_SENTENCES && (['left', 'right'] as const).every((side) => limits[side] === undefined || textOf(list, side) !== '')
}

// ---------------------------------------------------------------------------
// 다툼 구간(4절)
// ---------------------------------------------------------------------------

/** 첫 메시지와 끝 메시지 사이가 이보다 길면 너무 넓다(R208-8 "사흘"). */
export const CONFLICT_SPAN_MAX_MS = 72 * 60 * 60 * 1000

export interface ConflictReading {
  readonly blocked: ReadonlySet<string>
  readonly tooWide: boolean
  /** 운영 기록 - 가장 긴 구간의 날 수(반올림) · 메시지 가운데 비율. */
  readonly longestDays: number
  readonly share: number
}
/** `ordered` = 그달 메시지 전부, 시각 순. 없는 id거나 끝이 처음보다 앞이면 null(형식 오류). */
export function readConflicts(ordered: readonly { readonly id: string; readonly atMs: number }[], spans: readonly { readonly from: string; readonly to: string }[]): ConflictReading | null {
  const at = new Map(ordered.map((m, i) => [m.id, i] as const))
  const blocked = new Set<string>()
  let longest = 0
  for (const s of spans) {
    const [a, b] = [at.get(s.from), at.get(s.to)]
    if (a === undefined || b === undefined || b < a) return null
    longest = Math.max(longest, ordered[b].atMs - ordered[a].atMs)
    for (let i = a; i <= b; i += 1) blocked.add(ordered[i].id)
  }
  const share = ordered.length === 0 ? 0 : blocked.size / ordered.length
  return { blocked, tooWide: longest > CONFLICT_SPAN_MAX_MS || share > 0.5, longestDays: Math.round(longest / 86_400_000), share }
}

/**
 * 번호를 값으로 바꾸기 · 숫자를 직접 쓴 문장 잡기 · 의심 문장 빼기(I2 가 ④ · ROADMAP R191-2 · R197-4 · R197-5 · R206-7).
 * 위임: .claude/state/prompts/phase-7/m20-i2a-dispatch-fact-ledger.md
 *
 * 순수 함수. ink 길만 부른다.
 *
 * 결과는 셋 중 하나다: `failed`(다시 받기) · `clean`(글) · `suspect`(교정 AI가 "맞다"고 한 문장만 `settle`로 남긴다 - 그 전의 글은 돌려주지 않는다).
 *
 * 쓸 수 있는 꼴: `{f12}` · `{d3}` `{d3:요일}` `{d3:요일만}` · `{t7}` `{t7:오후}` · `{m}` `{m:다음}` · `{q:기록id:11편}`. 그 밖은 실패.
 * `ink` 칸을 주면 `{p1}` `{p2}`(두 사람) · `{w:기록id}`(원문 전체를 ‘ ’로)도 쓸 수 있다. 그 대신 이름과 원문을 직접 적은 글은 실패다(R191-4 · R207-4).
 * 따옴표 안은 **입력 원문에 그대로 있을 때만** 검사에서 뺀다 - 아니면 따옴표만 둘러 숫자를 쓸 수 있다.
 */

import { WEEKDAY_NAMES, weekdayViolations } from './contentChecks'
import { clockText, dateText, factValueText, weekdayText, type Fact, type FactLedger } from './factLedger'
import { findMentions, isParticleTail, wordRun, type TextPosition } from './koreanCount'
import { JOSA_PAIRS, pickJosa } from '../../utils/josa'

/** ink의 글에서만 쓰는 규칙. */
export interface InkTextRules {
  /** 두 사람의 이름 - `{p1}` · `{p2}` 차례. */
  readonly people: readonly [string, string]
  /** `{w}`로 쓸 수 있는 기록 - 쓰기 전 확인을 지난 후보. */
  readonly quotable: ReadonlySet<string>
  /** 같은 기사의 큰 인용에 실리는 기록 - `{w}`로 되풀이하지 않는다. */
  readonly bigQuotes: ReadonlySet<string>
  /** 바로 앞 문장(번호를 바꾼 뒤). 문장을 하나씩 부를 때 번호의 대상을 여기서도 찾는다. */
  readonly previous?: { readonly text: string; readonly dateIds: readonly string[] } | null
  /** 이 글이 놓인 정류장(데이트의 캡션). 이곳에서 센 값이면 문장에 장소 이름이 없어도 된다. */
  readonly stopId?: string
}

export interface FactTextInput {
  readonly text: string
  readonly position: TextPosition
  /** 그 기사가 근거로 고른 기록의 id(메시지 · 사진 · 데이트, 정류장 · 메모도 됨). */
  readonly evidence: readonly string[]
  /** `q`로 쓸 수 없는 기록(다툼이 오간 메시지 등) - 메모는 데이트 id로 막아도 된다. */
  readonly blockedIds?: ReadonlySet<string>
  readonly ink?: InkTextRules
}

export interface SuspectSentence {
  readonly index: number
  /** 번호를 바꾼 뒤의 문장과 바로 앞 문장. */
  readonly sentence: string
  readonly previous: string | null
  readonly reasons: readonly string[]
}
export interface SettledText {
  readonly text: string
  /** 뺀 문장의 번호. */
  readonly dropped: readonly number[]
  /** 남은 문장에 쓴 `f` · `d` 번호(근거 줄 `evidenceFactLine`에 넘긴다). */
  readonly usedIds: readonly string[]
}
interface InkFindings {
  /** 첫 문장이 `ink.previous`에 기대는가 - 앞 문장이 빠지면 함께 빼야 한다. */
  readonly leans: boolean
  /** `{w}` · `{q}`로 가져온 기록. */
  readonly quotedIds: readonly string[]
}
export type FactTextResult =
  | { readonly status: 'failed'; readonly failures: readonly string[] }
  | ({ readonly status: 'clean'; readonly text: string; readonly usedIds: readonly string[] } & InkFindings)
  | ({
      readonly status: 'suspect'
      readonly suspects: readonly SuspectSentence[]
      /** 문장 번호 → 교정의 답. 정확히 `'맞다'`인 문장만 남고, 나머지(아니다 · 모름 · 응답 없음)는 빠진다. */
      readonly settle: (verdicts: Readonly<Record<number, unknown>>) => SettledText
    } & InkFindings)

// ---------------------------------------------------------------------------
// 우리말 수 · 세는 말
// ---------------------------------------------------------------------------

const TENS = '열|스물|스무|서른|마흔|쉰|예순|일흔|여든|아흔'
const UNITS = '하나|둘|셋|넷|한|두|세|네|석|넉|다섯|여섯|일곱|여덟|아홉'
const VAGUE = '한두|두세|서너|너덧|네댓|대여섯|예닐곱|일고여덟|두어|여남은|열댓'
/** 둘 이상을 뜻하는 우리말 수. */
const NATIVE_MANY = `(?:(?:${TENS})\\s?(?:${UNITS})?|${VAGUE}|두|세|네|석|넉|다섯|여섯|일곱|여덟|아홉)`
const SINO_BIG = '(?:[일이삼사오육칠팔구수]?[십백천만])+[일이삼사오육칠팔구여]?'
const COUNTERS =
  '번|날|곳|군데|사람|명|분|장면|장|편|개월|개|시간|시|초|달|주일|주|해|년|월|일|회|차례|가지|마리|잔|권|줄|통|쌍|끼|건|점|층|위|살|박|쪽|마디|문장|바퀴|그릇|조각|송이|병|대|채|벌|켤레|퍼센트|프로|미터|킬로미터|킬로|원'
/** 세는 말 뒤에 붙어도 수인 것. */
const COUNT_SUFFIX = /^(째|쯤|씩|간|동안|정도|가량|만에|뒤|후|전|이상|이하|남짓|짜리|사이|안|이?나마|넘게)/

const NOT_AFTER_HANGUL = '(?<![\\p{L}\\p{N}])'
const re = (body: string): RegExp => new RegExp(`${NOT_AFTER_HANGUL}(?:${body})`, 'gu')

interface Rule {
  readonly pattern: RegExp
  readonly label: string
  readonly level: 'fail' | 'suspect'
}

const DIRECT_RULES: readonly Rule[] = [
  { pattern: re(`${NATIVE_MANY}\\s*(?:${COUNTERS})`), label: '우리말 수', level: 'fail' },
  // "세 이야기"처럼 세는 말이 없어도 수다("네"는 "너의"일 수 있어 뺀다)
  { pattern: re('(?:세|다섯|여섯|일곱|여덟|아홉)\\s+[가-힣]+'), label: '우리말 수', level: 'fail' },
  { pattern: re('(?:셋|넷|다섯|여섯|일곱|여덟|아홉)'), label: '우리말 수', level: 'fail' },
  { pattern: re('한\\s*(?:개월|개|시간|명)|한\\s+(?:번|날|곳|군데|장|편|주|시|달\\s*(?:만에|전|뒤|후))|한번도'), label: '우리말 수', level: 'fail' },
  { pattern: re('(?:이틀|사흘|나흘|닷새|엿새|이레|여드레|아흐레|열흘|보름)'), label: '날 수', level: 'fail' },
  { pattern: re('하루\\s*(?:만에|뒤|전|걸러|동안|차)|하루도|하루뿐'), label: '날 수', level: 'fail' },
  { pattern: /(?:날|곳|번)(?:은|이|도)?\s*하루/gu, label: '날 수', level: 'fail' },
  { pattern: re(`${SINO_BIG}\\s*(?:${COUNTERS})`), label: '한자말 수', level: 'fail' },
  { pattern: re('[삼육칠팔]\\s*(?:년|월|일|주일|주|개월|개|분|장|편|명|번|퍼센트)|[일사오구]\\s*(?:년|월|개월|주일|퍼센트)|(?:유|시)월|이\\s*(?:개월|퍼센트)|[일오]분'), label: '한자말 수', level: 'fail' },
  { pattern: re('[일삼사오육칠팔구]\\s+(?:회|분|층|위|장|편|명|번)'), label: '한자말 수', level: 'fail' },
  { pattern: /[월화수목금토일]요일/gu, label: '요일', level: 'fail' },
  { pattern: re('정오|자정'), label: '시각', level: 'fail' },
  // 숫자인지 아닌지 코드가 가를 수 없는 말
  { pattern: re('하나'), label: '수일 수 있는 말', level: 'suspect' },
  { pattern: re('두\\s+(?!사람)[가-힣]+'), label: '수일 수 있는 말', level: 'suspect' },
  { pattern: re('이\\s*(?:분|주|년|월|일|장|편|회)|[사오구일]일'), label: '수일 수 있는 말', level: 'suspect' },
]

/** 셀 수 있는 것처럼 말하는 낱말(④-3). */
const FUZZY = re('매일(?:같이)?|날마다|매주|주마다|매달|매번|빠짐없이|대부분|대다수|절반|과반|(?:가장|제일)\\s*(?:많이|많은|많았|자주|잦은|잦았|늦게|늦은|늦었|일찍|이른|먼저|오래|긴|길었|짧은|짧았)')
/** 수가 아닌 관용구 - 검사 전에 지운다. */
const IDIOMS: readonly RegExp[] = [/(?<![\p{L}\p{N}])한\s*번\s*더(?!\p{L})/gu, /다시\s*한\s*번(?!\s*도|\p{L})/gu, /(?<![\p{L}\p{N}])두\s*사람/gu, /(?<![\p{L}\p{N}])한\s*(?:사람|장면)/gu]

/** 규칙이 맞은 자리의 뒤에 붙은 글자까지 보아 정말 수인지. "세 장면"의 "장"처럼 낱말 중간에서 끊긴 것은 버린다. */
function hits(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].flatMap((m) => {
    const word = m[0].trim()
    const rest = wordRun(text, m.index + m[0].length)
    return isParticleTail(word, rest) || COUNT_SUFFIX.test(rest) || /(?:[가-힣]요일|하루도|하루뿐|많았|잦았|늦었|길었|짧았|날(?:은|이|도)?\s*하루)$/.test(word) ? [word] : []
  })
}

// ---------------------------------------------------------------------------
// q - 두 사람이 직접 말한 수 (R206-7)
// ---------------------------------------------------------------------------

const Q_COUNTERS = COUNTERS.split('|').filter((c) => !['시', '월', '일', '년', '해', '날'].includes(c)).join('|')
/** 우리말 수는 띄어 쓴 것만 - "한편" · "두통" · "이번"은 수가 아니다. */
const Q_NUMBER = `(?:(?:\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s?|(?:(?:${TENS})\\s?(?:${UNITS})?|한|두|세|네|석|넉|다섯|여섯|일곱|여덟|아홉|${SINO_BIG}|[일삼사오육칠팔구])\\s)`
const Q_TEXT = new RegExp(`^${Q_NUMBER}(?:${Q_COUNTERS})째?$`, 'u')
const Q_MAX = 10
const NUMBER_BEFORE = new RegExp(`(?:\\p{N}[.,]?|(?:${TENS}|[십백천만])\\s?)$`, 'u')

/** `before` 바로 뒤에서 `part`를 떼면 수가 잘리는가. "9시 30분"의 30분은 시각이라 이것도 잘린 것으로 본다. */
function cutsNumber(before: string, part: string): boolean {
  return (/^\p{N}/u.test(part) ? NUMBER_BEFORE.test(before) : NUMBER_BEFORE.test(before) || /[\p{L}\p{N}]$/u.test(before)) || (/^\S+분/.test(part) && /시\s*$/.test(before))
}

/** 원문에 그 수가 온전히 있는가 - 앞뒤로 수가 이어지면 다른 수다("11편" 안의 "1편" · "스물세 번" 안의 "세 번"). */
function containsCount(raw: string, count: string): boolean {
  for (let i = raw.indexOf(count); i !== -1; i = raw.indexOf(count, i + 1)) {
    if (!cutsNumber(raw.slice(0, i), count) && isParticleTail(count, wordRun(raw, i + count.length))) return true
  }
  return false
}

// ---------------------------------------------------------------------------
// 바꾸기
// ---------------------------------------------------------------------------

interface Piece {
  /** 바꾼 뒤의 글자. */
  readonly out: string
  readonly fact?: Fact
  readonly dateId?: string
  readonly quoteCount?: boolean
  /** `{w}` - 원문 전체. 바로 뒤에는 "라고" · "라는"만 온다. */
  readonly whole?: boolean
  /** `{p1}` · `{p2}` - 바로 뒤에는 조사만 온다. */
  readonly person?: boolean
  /** 가져온 기록의 id(`q` · `w`). */
  readonly recordId?: string
  /** AI가 쓴 글자 그대로(인용 · 장소 이름) - 뒤의 조사를 건드리지 않는다. */
  readonly literal?: boolean
}

const QUOTED = /"[^"]*"|'[^']*'|“[^”]*”|‘[^’]*’|「[^」]*」|『[^』]*』/gu
const PLACEHOLDER = /\{([^{}]*)\}/g
const BARE_REF = /(?<![A-Za-z0-9])[fdt]\d+(?![A-Za-z0-9])/
/** 조각 하나 = 사용자 영역 글자 하나. 문장을 나눌 때 안의 부호에 걸리지 않는다. */
const MASK_BASE = 0xe000
const MASK = /[\ue000-\uf8ff]/gu
const MASK_COUNT = 0xf8ff - MASK_BASE + 1

const JOSA_AFTER = new RegExp(`^(?:(은|는|이|가|을|를)(?![\\p{L}\\p{N}])|(과|와)(?=(?:의|는|도)?(?![\\p{L}\\p{N}]))|(으로|로)(?=(?:는|도|만|서|부터|의)?(?![\\p{L}\\p{N}]))|(이었|였))`, 'u')

/** 바뀐 말 뒤의 조사를 받침에 맞춘다. 조사가 아니면 그대로. */
function fixJosa(value: string, after: string): string {
  const m = JOSA_AFTER.exec(after)
  if (m === null) return after
  const pair = JOSA_PAIRS.find((p) => (p as readonly string[]).includes(m[0]))
  return pair === undefined ? after : pickJosa(value, pair) + after.slice(m[0].length)
}

function resolvePlaceholder(body: string, ledger: FactLedger, input: FactTextInput): Piece | string {
  const token = `「{${body}}」`
  let m: RegExpExecArray | null
  if ((m = /^f\d+$/.exec(body)) !== null) {
    const fact = ledger.facts.find((f) => f.id === body)
    if (fact === undefined || !ledger.shown.has(body)) return `장부에 없는 번호 ${token}`
    return { out: factValueText(fact, input.position, ledger.timeBands), fact }
  }
  const scopes = input.evidence.flatMap((id) => ledger.scopes.get(id) ?? [])
  if ((m = /^(d\d+)(?::(요일|요일만))?$/.exec(body)) !== null) {
    const date = ledger.dates[m[1]]
    if (date === undefined) return `없는 날짜 번호 ${token}`
    if (!scopes.some((s) => s.dates.has((m as RegExpExecArray)[1]))) return `근거와 상관없는 날짜 번호 ${token}`
    return { out: m[2] === '요일만' ? weekdayText(date) : m[2] === '요일' ? `${dateText(date)} ${weekdayText(date)}` : dateText(date), dateId: m[1] }
  }
  if ((m = /^(t\d+)(?::(오후))?$/.exec(body)) !== null) {
    const minute = ledger.times[m[1]]
    if (minute === undefined) return `없는 시각 번호 ${token}`
    if (!scopes.some((s) => s.times.has((m as RegExpExecArray)[1]))) return `근거와 상관없는 시각 번호 ${token}`
    if (m[2] !== undefined && minute < 720) return `오전 시각에 쓴 ${token}`
    return { out: clockText(minute, ledger.timeBands, m[2] !== undefined) }
  }
  if (body === 'm' || body === 'm:다음') {
    const month = Number(ledger.month.slice(5, 7))
    return { out: `${body === 'm' ? month : (month % 12) + 1}월` }
  }
  if ((m = /^q:([^:]+):([^:]+)$/.exec(body)) !== null) {
    const [, id, count] = m
    const raw = ledger.texts.get(id)
    if (raw === undefined) return `입력에 없는 기록의 수 ${token}`
    const owners = [id, ...(raw.parent === null ? [] : [raw.parent])]
    if (owners.some((x) => input.blockedIds?.has(x) === true)) return `쓸 수 없는 기록의 수 ${token}`
    if (!owners.some((x) => input.evidence.includes(x))) return `근거에 없는 기록의 수 ${token}`
    if (Array.from(count).length > Q_MAX || !Q_TEXT.test(count)) return `수와 세는 말이 아님 ${token}`
    if (!containsCount(raw.text, count)) return `원문에 그대로 없는 수 ${token}`
    return { out: count, quoteCount: true, recordId: id }
  }
  if (input.ink !== undefined && (m = /^p([12])$/.exec(body)) !== null) return { out: `${input.ink.people[Number(m[1]) - 1]} 씨`, person: true }
  if (input.ink !== undefined && (m = /^w:([^:]+)$/.exec(body)) !== null) {
    const raw = ledger.texts.get(m[1])
    if (raw === undefined) return `입력에 없는 원문 ${token}`
    const owners = [m[1], ...(raw.parent === null ? [] : [raw.parent])]
    if (owners.some((x) => input.blockedIds?.has(x) === true) || !input.ink.quotable.has(m[1])) return `쓸 수 없는 원문 ${token}`
    if (!owners.some((x) => input.evidence.includes(x))) return `근거에 없는 원문 ${token}`
    if (input.ink.bigQuotes.has(m[1])) return `큰 인용과 같은 원문 ${token}`
    const whole = wholeQuoteText(raw.text)
    return whole === null ? `길거나 줄이 바뀌는 원문 ${token}` : { out: whole, whole: true, literal: true, recordId: m[1] }
  }
  return `꼴이 틀린 번호 ${token}`
}

/** `{w}`로 넣을 수 있는 원문의 길이(띄어쓰기 포함). */
export const WHOLE_QUOTE_MAX = 20
/** 원문 전체를 ‘ ’로 - 끝의 마침표만 뗀다. 길거나 줄이 바뀌면 null(자르지 않는다). */
export function wholeQuoteText(raw: string): string | null {
  if (raw.trim() === '' || /[\r\n]/.test(raw) || Array.from(raw).length > WHOLE_QUOTE_MAX) return null
  return `‘${raw.trim().replace(/(?<!\.)\.$/, '')}’`
}

// ---------------------------------------------------------------------------
// 전체
// ---------------------------------------------------------------------------

interface Sentence {
  readonly raw: string
  /** 앞 문장과의 사이(띄어쓰기 · 줄바꿈). */
  readonly gap: string
  readonly pieces: readonly Piece[]
  readonly out: string
}

const SUPERLATIVE = /^(가장|제일)/

/** AI가 쓴 글 한 칸을 바꾸고 검사한다. */
export function resolveFactText(ledger: FactLedger, input: FactTextInput): FactTextResult {
  const failures: string[] = []
  const masks: Piece[] = []
  const mask = (p: Piece): string => {
    if (masks.length === MASK_COUNT) throw new RangeError('factText: 번호와 따옴표가 너무 많다')
    masks.push(p)
    return String.fromCharCode(MASK_BASE + masks.length - 1)
  }
  if (input.text.search(MASK) !== -1) return { status: 'failed', failures: ['쓸 수 없는 글자'] }

  // 1. 따옴표 - 입력 원문 그대로면 통째로 뺀다
  const originals = [...ledger.texts].flatMap(([id, t]) => (input.blockedIds?.has(id) === true || (t.parent !== null && input.blockedIds?.has(t.parent) === true) ? [] : [t.text]))
  // ink: 원문은 {w}로만 넣는다 - 직접 두른 따옴표는 센 낱말과 장소 이름에만 받는다
  const quotableNames = new Set([...ledger.placeNames, ...ledger.facts.flatMap((f) => (f.key.startsWith('word|') ? [f.key.slice(5)] : []))])
  let text = input.text.replace(QUOTED, (q) => {
    if (/[{}]/.test(q)) {
      failures.push('따옴표 안에 쓴 번호')
      return ' '
    }
    const inner = q.slice(1, -1).trim()
    if (input.ink !== undefined) {
      if (quotableNames.has(inner)) return mask({ out: q, literal: true })
      failures.push('따옴표로 직접 적은 말')
      return ' '
    }
    return inner !== '' && originals.some((o) => wholeIn(o, inner)) ? mask({ out: q, literal: true }) : q
  })

  // 2. 번호
  text = text.replace(PLACEHOLDER, (_all, body: string) => {
    const piece = resolvePlaceholder(body, ledger, input)
    if (typeof piece !== 'string') return mask(piece)
    failures.push(piece)
    return ' '
  })
  if (/[{}]/.test(text)) failures.push('꼴이 깨진 번호')
  text = text.replace(/[{}]/g, ' ')
  const bare = BARE_REF.exec(text)
  if (bare !== null) failures.push(`괄호 없는 번호 「${bare[0]}」`)
  text = text.replace(new RegExp(BARE_REF.source, 'g'), ' ')

  // 3. 숫자가 든 장소 이름(긴 이름 먼저)
  for (const name of ledger.placeNames.filter(hasNumber).sort((a, b) => b.length - a.length)) {
    for (const at of findMentions(text, name).reverse()) text = text.slice(0, at) + mask({ out: name, literal: true }) + text.slice(at + name.length)
  }

  // ink: 사람은 {p1} · {p2}로만 부른다
  for (const name of input.ink?.people ?? []) {
    const rest = ledger.placeNames.filter((p) => p.includes(name)).sort((a, b) => b.length - a.length).reduce((t, p) => t.split(p).join(' '), text)
    if (findMentions(rest, name, true).length > 0) failures.push('직접 적은 이름')
  }

  // 4. 문장마다
  const parts = text.split(/((?<=[.?!…？！])\s+|\n+)/)
  const sentences: Sentence[] = []
  let gap = ''
  for (let i = 0; i < parts.length; i += 1) {
    if (i % 2 === 1 || parts[i].trim() === '') {
      gap += parts[i]
      continue
    }
    const raw = parts[i]
    const pieces = Array.from(raw.matchAll(MASK), (m) => masks[m[0].charCodeAt(0) - MASK_BASE])
    sentences.push({ raw, gap, pieces, out: unmask(raw, masks) })
    gap = ''
  }

  const contextDates = input.evidence.flatMap((id) => [...(ledger.scopes.get(id)?.dates ?? [])].map((d) => ledger.dates[d]))
  const reasons: string[][] = sentences.map(() => [])
  /** 앞 문장이 있어야 뜻이 서는 문장. */
  const leansOnPrevious: boolean[] = sentences.map(() => false)
  sentences.forEach((s, i) => {
    const facts = s.pieces.flatMap((p) => p.fact ?? [])
    const add = (level: Rule['level'], message: string): void => {
      ;(level === 'fail' ? failures : reasons[i]).push(message)
    }
    for (const m of s.raw.matchAll(/[\ue000-\uf8ff]\s*/gu)) {
      const piece = masks[m[0].charCodeAt(0) - MASK_BASE]
      const after = s.raw.slice(m.index + 1)
      if (piece.whole === true && !/^라[고는]/.test(after)) add('fail', '원문 바로 뒤가 "라고" · "라는"이 아님')
      if (piece.person === true && (!isParticleTail('', wordRun(after, 0)) || /^\s*(?:씨|님)/.test(after))) add('fail', '사람 번호 뒤에 조사가 아닌 말')
      if (piece.literal === true || !/^count|^days|^minutes/.test(piece.fact?.value.kind ?? '')) continue
      const doubled = new RegExp(`^(?:${COUNTERS})`, 'u').exec(s.raw.slice(m.index + m[0].length))?.[0]
      if (doubled !== undefined && isParticleTail(doubled, wordRun(s.raw, m.index + m[0].length + doubled.length))) add('fail', `번호 뒤에 겹쳐 쓴 「${doubled}」`)
    }
    let plain = s.raw
    for (const idiom of IDIOMS) plain = plain.replace(idiom, ' ')
    const digits = plain.match(/\p{N}+(?:[.,:]\p{N}+)*/gu)
    if (digits !== null) add('fail', `직접 쓴 숫자 「${digits.join(' ')}」`)
    let rest = plain.replace(/\p{N}+/gu, ' ')
    for (const rule of DIRECT_RULES) {
      for (const word of hits(rest, rule.pattern)) {
        add(rule.level, `${rule.level === 'fail' ? '직접 쓴 ' : ''}${rule.label} 「${word}」`)
        rest = rest.replace(word, ' ')
      }
    }
    for (const word of hits(plain, FUZZY)) {
      if (facts.length === 0) add('fail', `번호 없이 쓴 「${word}」`)
      else if (!SUPERLATIVE.test(word) || !facts.some((f) => f.superlative)) add('suspect', `「${word}」이 번호와 맞는지`)
    }
    // "평일" · "주말"은 지금 검사(R134-4)대로 - 문장의 날짜, 없으면 근거 날짜가 모두 맞아야 한다
    const groupWords = WEEKDAY_NAMES.reduce((t, w) => t.split(w).join(' '), s.out)
    for (const v of weekdayViolations(groupWords, contextDates, Object.values(ledger.dates))) add('fail', v)

    if (s.pieces.some((p) => p.quoteCount === true)) reasons[i].push('두 사람이 직접 말한 수')
    if (s.pieces.some((p) => p.whole === true)) reasons[i].push('두 사람의 말을 넣은 문장')
    const before = input.ink?.previous
    const previous: Pick<Sentence, 'out' | 'pieces'> | null =
      i > 0 ? sentences[i - 1] : before === undefined || before === null ? null : { out: before.text, pieces: before.dateIds.map((dateId) => ({ out: '', dateId })) }
    for (const f of facts) {
      for (const subject of f.subjects) {
        const label = subject.kind === 'date' ? subject.anyOf.map(dateText).join(' · ') : subject.anyOf[0]
        if (names(s, subject, ledger) || (subject.kind === 'place' && input.ink?.stopId !== undefined && f.evidence.includes(input.ink.stopId))) continue
        if (previous !== null && names(previous, subject, ledger)) leansOnPrevious[i] = true
        else reasons[i].push(`{${f.id}}가 센 「${label}」이 이 문장과 앞 문장에 없음`)
      }
      const said = s.pieces.flatMap((p) => (p.dateId === undefined ? [] : [ledger.dates[p.dateId]]))
      if (f.dates.length > 0 && said.some((d) => !f.dates.includes(d))) reasons[i].push(`{${f.id}}가 센 날이 아닌 날짜와 함께 쓰임`)
    }
  })
  if (failures.length > 0) return { status: 'failed', failures }

  const found: InkFindings = { leans: leansOnPrevious[0] === true, quotedIds: sentences.flatMap((s) => s.pieces.flatMap((p) => p.recordId ?? [])) }
  const usedIds = (keep: readonly boolean[]): string[] => sentences.flatMap((s, i) => (keep[i] ? s.pieces.flatMap((p) => p.fact?.id ?? p.dateId ?? []) : []))
  const join = (keep: readonly boolean[]): string => {
    let out = ''
    let pending = ''
    sentences.forEach((s, i) => {
      // 뺀 문장의 줄바꿈은 다음 문장이 잇는다
      pending = pending.includes('\n') ? pending : s.gap
      if (!keep[i]) return
      out += (out === '' ? '' : pending) + s.out
      pending = ''
    })
    return out.trim()
  }
  if (reasons.every((r) => r.length === 0)) {
    const all = sentences.map(() => true)
    return { status: 'clean', text: join(all), usedIds: usedIds(all), ...found }
  }

  return {
    status: 'suspect',
    ...found,
    suspects: sentences.flatMap((s, index) => (reasons[index].length === 0 ? [] : [{ index, sentence: s.out, previous: index > 0 ? sentences[index - 1].out : null, reasons: reasons[index] }])),
    settle: (verdicts) => {
      const keep: boolean[] = []
      sentences.forEach((_s, i) => {
        // 앞 문장에 기대던 문장은 앞 문장이 빠지면 함께 빠진다("그중 {f13}은 …"이 다른 것의 수가 된다)
        keep.push((reasons[i].length === 0 || verdicts[i] === '맞다') && !(i > 0 && leansOnPrevious[i] && !keep[i - 1]))
      })
      return { text: join(keep), dropped: keep.flatMap((k, i) => (k ? [] : [i])), usedIds: usedIds(keep) }
    },
  }
}

/** 원문 조각이 낱말 · 숫자 중간에서 잘리지 않았는가. */
function wholeIn(original: string, part: string): boolean {
  for (let i = original.indexOf(part); i !== -1; i = original.indexOf(part, i + 1)) {
    if (!hasNumber(part)) return true
    if (!cutsNumber(original.slice(0, i), part) && !(/\p{N}$/u.test(part) && /^[.,:]?\p{N}/u.test(original.slice(i + part.length)))) return true
  }
  return false
}

/** "직접 쓴 수" 검사(④-1) - 숫자이거나 우리말 · 한자말 수인가. */
export function hasNumber(text: string): boolean {
  return /\p{N}/u.test(text) || DIRECT_RULES.some((r) => hits(text, r.pattern).length > 0)
}

function names(s: Pick<Sentence, 'out' | 'pieces'>, subject: Fact['subjects'][number], ledger: FactLedger): boolean {
  if (subject.kind === 'date') return s.pieces.some((p) => p.dateId !== undefined && subject.anyOf.includes(ledger.dates[p.dateId]))
  return subject.anyOf.some((term) => {
    // "둑길 벤치"는 "둑길"을 말한 것이 아니다 - 이 이름이 든 더 긴 장소 이름은 지우고 본다
    const longer = subject.kind === 'place' ? ledger.placeNames.filter((n) => n !== term && n.includes(term)).sort((a, b) => b.length - a.length) : []
    return findMentions(longer.reduce((t, n) => t.split(n).join(' '), s.out), term, subject.kind === 'person').length > 0
  })
}

function unmask(raw: string, masks: readonly Piece[]): string {
  let out = ''
  let rest = raw
  for (;;) {
    const at = rest.search(/[\ue000-\uf8ff]/u)
    if (at === -1) return out + rest
    const piece = masks[rest.charCodeAt(at) - MASK_BASE]
    out += rest.slice(0, at) + piece.out
    rest = rest.slice(at + 1)
    if (piece.literal !== true) rest = fixJosa(piece.out, rest)
  }
}

/**
 * ink의 글에 함께 쓰는 검사와 읽기(I2 나 6절) - 이달의 우리(`thisMonthInkRun.ts`)와 데이트(`dateArchiveInkRun.ts`)가 같은 함수를 쓴다. 전부 동기 순수 함수.
 */
import type { ZodType } from 'zod'
import type { RecordBook, ReviewItem, WrittenSentence } from './corners/thisMonthInk.ts'
import { dateText, factValueText, weekdayText, type FactLedger } from '../../../src/engine/corners/factLedger.ts'
import { resolveFactText } from '../../../src/engine/corners/factText.ts'
import { pickJosa } from '../../../src/utils/josa.ts'
import { bannedIn, copiesFrom, dropLeaning, ownWords, pointsBack, toneOk, type MonthSentence, type Side } from '../../../src/engine/corners/monthInk.ts'

export interface Line extends MonthSentence {
  readonly raw: WrittenSentence
  readonly ask: boolean
  readonly usedIds: readonly string[]
  readonly quotedIds: readonly string[]
  readonly look: readonly string[]
}

export function readJson<T>(text: string, schema: ZodType<T>): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** 까닭에서 지면의 글자를 뺀다 - 운영 기록에는 갈래만. */
export const kindOfReason = (why: string): string => why.replace(/「[^」]*」/g, '').replace(/\s+/g, ' ').trim()
export const same = (a: string, b: string): boolean => a.replace(/\s+/g, '') === b.replace(/\s+/g, '')
/** 의심 표시가 붙은 문장도 우선 모두 남긴 글 - 남길지는 교정이 정한다. */
export const settleAll = (r: Exclude<ReturnType<typeof resolveFactText>, { status: 'failed' }>): { readonly text: string; readonly usedIds: readonly string[] } =>
  r.status === 'clean' ? r : r.settle(Object.fromEntries(r.suspects.map((s) => [s.index, '맞다'])))

export interface SentenceRules {
  readonly book: RecordBook
  /** 번호가 기댈 수 있는 기록. */
  readonly evidence: readonly string[]
  /** `e`에 적어도 되는 id. */
  readonly known: (id: string) => boolean
  readonly blocked: ReadonlySet<string>
  readonly quotable: ReadonlySet<string>
  readonly bigQuotes: ReadonlySet<string>
  /** 지시문의 예문. */
  readonly examples: readonly string[]
  /** 묻는 문장이 오는 자리(차례). */
  readonly askAt?: number
  /** 이 글이 놓인 정류장(캡션). */
  readonly stopId?: string
  /** 자리에 따른 검사 - 걸린 까닭. */
  readonly also?: (text: string, raw: WrittenSentence) => string | null
}

/** 문장마다의 코드 검사. 뺀 문장도 자리에 남는다(`on: false`). `unusable` = 예문을 베꼈다. */
export function checkSentences(rules: SentenceRules, raws: readonly { side: Side; raw: WrittenSentence }[]): { readonly lines: Line[]; readonly why: Set<string>; readonly unusable: boolean } {
  const { book, evidence } = rules
  const { ledger } = book
  const names = [...ledger.placeNames, ...book.input.names]
  const originals = [...ledger.texts.values()].map((t) => t.text)
  const examples = rules.examples.flatMap((x) => ownWords(x, []))
  const why = new Set<string>()
  let unusable = false
  let quotedOnce = false
  const out: Line[] = []
  raws.forEach(({ side, raw }, i) => {
    const ask = rules.askAt === i
    const off = (reason: string): void => {
      out.push({ side, raw, text: '', k: raw.k, leans: false, on: false, why: reason, ask, usedIds: [], quotedIds: [], look: [] })
    }
    if (raw.e.some((id) => !rules.known(id))) {
      why.add('e에 주지 않은 id가 있음')
      return off('모르는 근거 id')
    }
    if (raw.e.length === 0 && !ask) return off('근거 없음')
    const own = ownWords(raw.x, names)
    if (copiesFrom(own, examples)) {
      why.add('지시문의 예문과 같은 글')
      unusable = true
      return off('예문과 같음')
    }
    if (copiesFrom(own, originals)) return off('원문을 옮겨 적음')
    const before = out[out.length - 1]
    const r = resolveFactText(ledger, {
      text: raw.x, position: 'body', evidence, blockedIds: rules.blocked,
      ink: {
        people: book.input.names, quotable: rules.quotable, bigQuotes: rules.bigQuotes,
        previous: before?.on === true ? { text: before.text, dateIds: before.usedIds.filter((id) => id.startsWith('d')) } : null,
        ...(rules.stopId === undefined ? {} : { stopId: rules.stopId }),
      },
    })
    if (r.status === 'failed') return off(r.failures[0])
    const settled = settleAll(r)
    const text = settled.text
    if (!toneOk(text, ask)) return off(ask ? '묻는 꼴이 아님' : '말투')
    const banned = bannedIn(text, names)
    if (banned.length > 0) return off(banned[0])
    const more = rules.also?.(text, raw) ?? null
    if (more !== null) return off(more)
    if (/\{w:/.test(raw.x)) {
      if (quotedOnce || (raw.x.match(/\{w:/g) ?? []).length > 1) return off('한 기사에 원문이 둘')
      quotedOnce = true
    }
    // 근거가 설명 없는 사진뿐이면 보지 않은 모습을 말한 것일 수 있다
    const kinds = raw.e.map(book.kindOf)
    const photosOnly = kinds.includes('photo') && raw.e.every((id, n) => kinds[n] === 'photo' || /^[dt]\d+$/.test(id)) && !raw.e.some((id) => book.input.photos?.of(id)?.see !== undefined)
    out.push({
      side, raw, text, k: raw.k, leans: r.leans || pointsBack(text), on: true, ask, usedIds: settled.usedIds, quotedIds: r.quotedIds,
      look: [...(r.status === 'suspect' ? r.suspects.flatMap((s) => s.reasons).map((x) => x.replace(/\{f\d+\}가 센/, '문장의 수가 센')) : []), ...(photosOnly ? ['근거가 사진의 장소와 시각뿐임'] : [])],
    })
  })
  return { lines: dropLeaning(out), why, unusable }
}

export const factLine = (ledger: FactLedger, id: string): string => {
  const f = ledger.facts.find((x) => x.id === id)
  return f === undefined ? '' : `${f.name}: ${factValueText(f, 'body', ledger.timeBands)}`
}

/** 교정에 보내는 한 줄. `angleOf` = 기사 번호("a1")가 다루는 것. */
export function reviewItemOf(book: RecordBook, part: string, l: Line, angleOf: (slot: number) => string = () => ''): ReviewItem {
  const facts = [...new Set([...l.raw.e, ...l.usedIds])].flatMap((id) => {
    if (/^f\d+$/.test(id)) return [factLine(book.ledger, id)]
    const day = book.ledger.dates[id]
    if (day !== undefined) return [`날짜: ${dateText(day)} ${weekdayText(day)}`]
    const slot = /^a([1-4])$/.exec(id)?.[1]
    return slot === undefined ? [] : [`기사 ${slot}${pickJosa(slot, ['이', '가'])} 다루는 것: ${angleOf(Number(slot))}`]
  })
  return {
    part, text: l.text, facts,
    records: [...new Set([...l.raw.e, ...l.quotedIds])].filter((id) => book.has(id)),
    ...(l.ask ? { ask: 1 as const } : {}),
    ...(l.look.length > 0 ? { look: l.look } : {}),
  }
}

/** 교정의 답 하나 - 없거나 둘이면 "yes"가 아니다. */
export function verdictOf(checks: readonly { readonly n: number; readonly v: string; readonly r?: number }[], n: number): { readonly ok: boolean; readonly why: string } {
  const mine = checks.filter((c) => c.n === n)
  const r = mine[0]?.r ?? 0
  return { ok: mine.length === 1 && mine[0].v === 'yes', why: `교정 ${r >= 1 && r <= 4 ? `${r}번` : '답 없음'}` }
}

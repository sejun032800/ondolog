/**
 * ink 데이트 아카이브를 만드는 차례(I2 나 10절): 대표와 둘째 고르기(코드) → 데이트마다 쓰기 → 코드 검사 → 교정 → (한 번만) 다시 쓰기.
 *
 * - 글은 대표와 둘째 둘만 받는다. 나머지 데이트는 부르지 않는다. 데이트 하나에 많아야 네 번 부른다.
 * - 사진 설명이 있으면 다 쓴 뒤에 사진 속 모습을 말한 문장만 사진과 한 번 견준다(두 데이트를 합쳐 많아야 두 번). 빠진 문장 때문에 다시 쓰게 하지는 않는다.
 *   도중에 사진 동의가 사라지면 사진 없이 처음부터 다시 쓴다.
 * - 교정에서 "yes"를 받은 글만 남는다. 못 쓴 자리는 코드 제목 · 대체 물음 · 빈칸이다. 호출 실패만 호를 멈춘다(`halted`).
 * - 운영 기록(`DateInkLog`)에는 수 · 까닭의 갈래 · id만 남긴다. 문장 내용은 넣지 않는다.
 */
import type { LlmClient } from './llmClient.ts'
import { Halt, askWith, type Ask } from './inkCalls.ts'
import { ConsentLost } from './inkPhotos.ts'
import { NOT_SEEN, PhotoCheck, claimOf, type PhotoClaim } from './photoCheck.ts'
import { checkSentences, kindOfReason, reviewItemOf, same, settleAll, verdictOf, type Line } from './inkSentence.ts'
import { DATE_EXAMPLE_TEXTS } from './corners/dateInkPrompts.ts'
import { reviewRequest, reviewSchema, type ReviewItem, type RewriteNote } from './corners/thisMonthInk.ts'
import {
  dateCaption, dateDesk, dateQuestion, dateSentences, dateTitle, dateWriteRequest, dateWriteSchema,
  type DateDesk, type DateInkInput, type DateInkText,
} from './corners/dateArchiveInk.ts'
import type { DateRecord } from './corners/cornerCommon.ts'
import { resolveFactText } from '../../../src/engine/corners/factText.ts'
import { CAPTION_LIMIT, CAPTION_SEEN_LIMIT, OPENING_LIMIT, QUESTION_LIMIT, dateTitleProblems, leadDate, questionProblems, recalledWords, secondDate } from '../../../src/engine/corners/dateInk.ts'
import { bannedIn, copiesFrom, dropLeaning, fitSides, isShort, lengthOf, ownWords, textOf, type LengthLimit } from '../../../src/engine/corners/monthInk.ts'

export type DateInkStep = 'write' | 'review' | 'photo'

export interface DateInkDayLog {
  readonly dateId: string
  readonly role: 'lead' | 'second'
  /** `photo`(사진과 견주기)는 부른 때만 있다. */
  readonly calls: Record<Exclude<DateInkStep, 'photo'>, number> & { photo?: number }
  /** 까닭의 갈래 → 뺀 글의 수(다시 쓴 것까지). */
  readonly dropped: Record<string, number>
  rewritten: string[]
  /** 코드의 글이거나 비운 자리. */
  readonly byCode: string[]
  /** 지면에 실린 글마다의 근거(문장 내용 0). */
  readonly sentences: { part: string; e: readonly string[] }[]
}
export interface DateInkLog {
  readonly dates: number
  readonly days: DateInkDayLog[]
  /** 도중에 사진 동의가 사라져 사진 없이 다시 썼는가. */
  photoConsentLost?: true
}
export type DateInkResult =
  | { readonly outcome: 'success'; readonly leadId: string; readonly texts: ReadonlyMap<string, DateInkText>; readonly log: DateInkLog }
  | { readonly outcome: 'none'; readonly log: DateInkLog }
  | { readonly outcome: 'halted'; readonly stage: string; readonly detail: string; readonly log: DateInkLog }

export async function runDateArchiveInk(input: DateInkInput, client: LlmClient): Promise<DateInkResult> {
  try {
    return await runOnce(input, client)
  } catch (error) {
    if (!(error instanceof ConsentLost)) throw error
    const { photos: _photos, ...without } = input
    const result = await runOnce(without, client)
    result.log.photoConsentLost = true
    return result
  }
}

async function runOnce(input: DateInkInput, client: LlmClient): Promise<DateInkResult> {
  const { dates } = input.source
  const log: DateInkLog = { dates: dates.length, days: [] }
  const lead = leadDate(dates)
  if (lead === null) return { outcome: 'none', log }
  const second = secondDate(dates, lead)
  const texts = new Map<string, DateInkText>()
  let day: DateInkDayLog
  const photoCheck = new PhotoCheck((request, schema) => askWith<DateInkStep>(client, day.calls, input.photos)('photo', request, schema), input.photos)
  try {
    for (const [role, date] of [['lead', lead], ['second', second]] as const) {
      if (date === null) continue
      day = { dateId: date.id, role, calls: { write: 0, review: 0 }, dropped: {}, rewritten: [], byCode: [], sentences: [] }
      log.days.push(day)
      const made = dateDesk(input, date)
      if (!made.ok) throw new Halt('ledger', made.detail)
      texts.set(date.id, await writeDay(made.desk, askWith<DateInkStep>(client, day.calls, input.photos), day, (claims) => photoCheck.confirm(claims, second === null ? undefined : 1)))
    }
    return { outcome: 'success', leadId: lead.id, texts, log }
  } catch (error) {
    if (error instanceof Halt) return { outcome: 'halted', stage: error.stage, detail: error.detail, log }
    throw error
  }
}

// ---------------------------------------------------------------------------
// 데이트 하나
// ---------------------------------------------------------------------------

/** 자리 하나의 글. `text`가 null이면 못 쓴 것이고 `why`가 다시 쓸 까닭이다. */
interface Spot<T> {
  readonly text: T | null
  readonly e: readonly string[]
  readonly why: readonly string[]
  /** 문장으로 된 자리의 문장들 - 사진과 견준 뒤 문장만 뺀다. */
  readonly list?: readonly Line[]
  /** 사진 설명이 있는 곳의 캡션이 짧지만 실을 수는 있다 - 다시 써도 못 쓰면 이것을 싣는다. */
  readonly spare?: T
}
interface Page {
  title: Spot<readonly string[]>
  opening: Spot<string>
  question: Spot<{ readonly text: string; readonly basis: string | null }>
  captions: Map<string, Spot<string>>
}
type Part = 'title' | 'opening' | 'question' | `caption:${string}`
const lost = (why: string): Spot<never> => ({ text: null, e: [], why: [why] })
const BAD_SHAPE = '형식이 정해진 것과 다름'

async function writeDay(desk: DateDesk, ask: Ask<DateInkStep>, log: DateInkDayLog, confirm: (claims: readonly PhotoClaim[]) => Promise<(boolean | null)[]>): Promise<DateInkText> {
  const page = await writeOnce(desk, ask, log, null)
  const again: Part[] = [
    ...(['title', 'opening', 'question'] as const).filter((p) => page[p].text === null),
    ...[...page.captions].flatMap(([stopId, s]) => (s.text === null ? [`caption:${stopId}` as const] : [])),
  ]
  if (again.length > 0) {
    log.rewritten = again
    const spotOf = (p: Part): Spot<unknown> => (p === 'title' || p === 'opening' || p === 'question' ? page[p] : (page.captions.get(p.slice(8)) as Spot<string>))
    const notes: RewriteNote[] = again.map((p) => ({ part: p.startsWith('caption:') ? `captions의 stopId ${p.slice(8)}` : p, why: spotOf(p).why }))
    const second = await writeOnce(desk, ask, log, { parts: new Set(again), notes })
    // 처음에 확인된 자리는 그대로 두고 못 쓴 자리만 받는다
    if (page.title.text === null) page.title = second.title
    if (page.opening.text === null) page.opening = second.opening
    if (page.question.text === null) page.question = second.question
    for (const [stopId, s] of second.captions) if (page.captions.get(stopId)?.text === null && (s.text !== null || s.spare !== undefined || page.captions.get(stopId)?.spare === undefined)) page.captions.set(stopId, s)
  }
  for (const [stopId, s] of page.captions) if (s.text === null && s.spare !== undefined) page.captions.set(stopId, { ...s, text: s.spare })
  if (desk.seen.length > 0) await seenInPhotos(desk, page, confirm, log)
  const captions = new Map<string, string>()
  const keep = (part: string, s: Spot<unknown>): void => {
    if (s.text === null) log.byCode.push(part)
    else log.sentences.push({ part, e: s.e })
  }
  keep('title', page.title)
  keep('opening', page.opening)
  for (const [stopId, s] of page.captions) {
    keep(`caption:${stopId}`, s)
    if (s.text !== null) captions.set(stopId, s.text)
  }
  keep('question', page.question)
  return { title: page.title.text, opening: page.opening.text, captions, question: page.question.text }
}

/** 사진 속 모습을 말한 글을 사진과 견준다. "yes"가 아닌 문장만 빼고, 남은 글이 제자리의 최소 길이를 채우면 그대로 싣는다. */
async function seenInPhotos(desk: DateDesk, page: Page, confirm: (claims: readonly PhotoClaim[]) => Promise<(boolean | null)[]>, log: DateInkDayLog): Promise<void> {
  const { book } = desk
  const claims: { readonly claim: PhotoClaim; readonly drop: () => void }[] = []
  const add = (claim: PhotoClaim | null, drop: () => void): void => {
    if (claim !== null) claims.push({ claim, drop })
  }
  const { title, question } = page
  if (title.text !== null) add(claimOf(book, title.text.join(' '), [...title.e, ...desk.seen], 'title'), () => { page.title = lost(NOT_SEEN) })
  const sentences = (s: Spot<string>, min: number, set: (next: Spot<string>) => void): void => {
    if (s.text === null || s.list === undefined) return
    const list = [...s.list]
    list.forEach((l, i) => {
      if (l.on) add(claimOf(book, l.text, l.raw.e), () => {
        list[i] = { ...l, on: false, why: NOT_SEEN }
        const left = dropLeaning(list)
        const text = textOf(left, 'left')
        set(lengthOf(text) < min ? lost(NOT_SEEN) : { text, e: left.flatMap((x) => (x.on ? x.raw.e : [])), why: [] })
      })
    })
  }
  sentences(page.opening, OPENING_LIMIT.min ?? 1, (next) => { page.opening = next })
  for (const [stopId, s] of page.captions) sentences(s, CAPTION_LIMIT.min ?? 1, (next) => { page.captions.set(stopId, next) })
  if (question.text !== null) {
    const { text, basis } = question.text
    add(claimOf(book, text, question.e), () => { page.question = lost(NOT_SEEN) })
    if (basis !== null) add(claimOf(book, basis, question.e), () => { if (page.question.text !== null) page.question = { ...page.question, text: { text, basis: null } } })
  }
  if (claims.length === 0) return
  const answers = await confirm(claims.map((c) => c.claim))
  claims.forEach((c, i) => {
    if (answers[i] === true) return
    count(log, NOT_SEEN)
    c.drop()
  })
}

/** 한 번 쓰고, 코드로 보고, 교정까지 받는다. */
async function writeOnce(desk: DateDesk, ask: Ask<DateInkStep>, log: DateInkDayLog, again: { readonly parts: ReadonlySet<Part>; readonly notes: readonly RewriteNote[] } | null): Promise<Page> {
  const { date, book } = desk
  const wanted = (p: Part): boolean => again === null || again.parts.has(p)
  const answer = await ask('write', dateWriteRequest(desk, again?.notes ?? []), dateWriteSchema)

  // 코드 검사
  let title: Spot<readonly string[]> = lost(BAD_SHAPE)
  let question: Page['question'] = lost(BAD_SHAPE)
  const lines = new Map<Part, Line[]>()
  const limits = new Map<Part, LengthLimit>()
  const whys = new Map<Part, string[]>()
  const put = (part: Part, limit: LengthLimit, raws: readonly { x: string; e: string[] }[], stopId?: string): void => {
    // 길면 뒤 문장부터 뺀다 - 첫 문장만 꼭 남길 문장으로 본다
    const r = checkSentences({
      book, evidence: desk.records, known: (id) => desk.given.has(id), blocked: NONE, quotable: NONE, bigQuotes: NONE, examples: DATE_EXAMPLE_TEXTS,
      ...(stopId === undefined ? {} : { stopId }),
      also: (text, raw) => {
        if (stopId !== undefined && raw.e.some((id) => book.kindOf(id) === 'photo' && book.stopOf(id) !== stopId)) return '다른 곳의 사진'
        return date.recalled === true ? recalledWords(text)[0] ?? null : null
      },
    }, raws.map((raw, i) => ({ side: 'left' as const, raw: { ...raw, k: i === 0 ? 1 as const : 0 as const } })))
    lines.set(part, r.unusable ? r.lines.map((l) => (l.on ? { ...l, on: false, why: '예문과 같음' } : l)) : r.lines)
    limits.set(part, limit)
    whys.set(part, [...r.why])
  }
  if (wanted('title')) {
    const parsed = dateTitle.safeParse(answer?.title)
    title = parsed.success ? checkTitle(desk, parsed.data) : title
  }
  if (wanted('opening')) {
    const parsed = dateSentences.safeParse(answer?.opening)
    if (parsed.success) put('opening', OPENING_LIMIT, parsed.data)
    else whys.set('opening', [BAD_SHAPE])
  }
  if (wanted('question')) {
    const parsed = dateQuestion.safeParse(answer?.question)
    question = parsed.success ? checkQuestion(desk, parsed.data) : question
  }
  const seenStops = new Set(desk.seen.map(book.stopOf))
  const stops = [...date.source.stops].sort((a, b) => a.seq - b.seq)
  const captions = (Array.isArray(answer?.captions) ? answer.captions : []).map((c: unknown) => ({ stopId: (c as { stopId?: unknown } | null)?.stopId, parsed: dateCaption.safeParse(c) }))
  for (const c of captions) if (!stops.some((s) => s.id === c.stopId)) count(log, '모르는 곳의 캡션')
  for (const s of stops) {
    const part = `caption:${s.id as string}` as const
    const mine = captions.filter((c) => c.stopId === s.id)
    if (!wanted(part)) continue
    if (mine.length === 0) {
      if (again !== null) whys.set(part, [BAD_SHAPE])
      continue // 처음부터 내지 않은 곳은 쓸 사실이 없는 곳이다
    }
    // 두 사람의 글이 있는 곳과 이름을 모르는 곳에는 싣지 않는다 - 다시 묻지도 않는다
    if (s.userNotes.length > 0 || s.placeName === null || mine.length > 1) count(log, s.userNotes.length > 0 ? '두 사람의 글이 있는 곳의 캡션' : s.placeName === null ? '이름 없는 곳의 캡션' : '한 곳에 캡션 둘')
    else if (!mine[0].parsed.success) whys.set(part, [BAD_SHAPE])
    else put(part, seenStops.has(s.id as string) ? CAPTION_SEEN_LIMIT : CAPTION_LIMIT, mine[0].parsed.data.s, s.id as string)
  }

  // 교정 - 지면의 차례대로. 그날의 기록을 통째로 함께 보낸다(들른 차례가 있어야 "시작해 …까지"를 가릴 수 있다)
  const items: { item: ReviewItem; apply: (ok: boolean, why: string) => void }[] = []
  const about = (part: string, l: Line): ReviewItem => ({ ...reviewItemOf(book, part, l), records: [date.id, ...new Set(l.raw.e.filter((id) => book.kindOf(id) === 'photo'))] })
  const plain = (text: string, e: readonly string[]): Line => ({ side: 'left', raw: { x: text, e: [...e], k: 1 }, text, k: 1, leans: false, on: true, ask: false, usedIds: [], quotedIds: [], look: [] })
  if (title.text !== null) {
    const drop = (why: string): void => { title = { text: null, e: [], why: [why] }; count(log, why) }
    items.push({ item: about('제목', plain(title.text.join(' '), title.e)), apply: (ok, why) => { if (!ok) drop(why) } })
  }
  for (const [part, list] of lines) {
    const name = part === 'opening' ? '여는 글' : `캡션(${book.placeOf(part.slice(8)) ?? ''})`
    list.forEach((l, i) => {
      if (l.on) items.push({ item: about(name, l), apply: (ok, why) => { if (!ok) list[i] = { ...l, on: false, why } } })
    })
  }
  if (question.text !== null) {
    const { text, basis } = question.text
    const e = question.e
    items.push({ item: { ...about('물음', plain(text, e)), ask: 1 }, apply: (ok, why) => { if (!ok) { question = { text: null, e: [], why: [why] }; count(log, why) } } })
    if (basis !== null) items.push({ item: about('물음의 근거', plain(basis, e)), apply: (ok) => { if (!ok && question.text !== null) question = { ...question, text: { text, basis: null } } } })
  }
  if (items.length > 0) {
    const checks = (await ask('review', reviewRequest(book, items.map((x) => x.item)), reviewSchema))?.checks ?? []
    items.forEach((x, i) => {
      const verdict = verdictOf(checks, i + 1)
      x.apply(verdict.ok, verdict.why)
    })
  }

  const spotOf = (part: Part): Spot<string> => {
    const list = lines.get(part)
    if (list === undefined) return { text: null, e: [], why: whys.get(part) ?? [BAD_SHAPE] }
    const limit = { left: limits.get(part) as LengthLimit }
    const fitted = fitSides(dropLeaning(list), limit)
    for (const l of fitted.list) if (!l.on) count(log, kindOfReason(l.why ?? ''))
    const off = fitted.list.flatMap((l, i) => (l.on || l.why === '길이' ? [] : [`${i + 1}번째 문장 ${l.why}`]))
    const why = [...(whys.get(part) ?? []), ...(fitted.over ? ['최대 길이를 넘음'] : []), ...(isShort(fitted.list, limit) ? [`최소 길이보다 짧음${off.length === 0 ? '' : `. 뺀 문장: ${off.join(', ')}`}`] : [])]
    const usable = !fitted.over && !isShort(fitted.list, limit)
    const text = textOf(fitted.list, 'left')
    return {
      text: usable ? text : null, e: fitted.list.flatMap((l) => (l.on ? l.raw.e : [])), why, list: fitted.list,
      ...(!usable && !fitted.over && limit.left === CAPTION_SEEN_LIMIT && !isShort(fitted.list, { left: CAPTION_LIMIT }) ? { spare: text } : {}),
    }
  }
  return {
    title, question,
    opening: spotOf('opening'),
    captions: new Map([...new Set([...lines.keys(), ...whys.keys()])].flatMap((p) => (p.startsWith('caption:') ? [[p.slice(8), spotOf(p)] as const] : []))),
  }
}
const NONE: ReadonlySet<string> = new Set()
const count = (log: DateInkDayLog, kind: string): void => {
  log.dropped[kind] = (log.dropped[kind] ?? 0) + 1
}

// ---------------------------------------------------------------------------
// 제목과 물음의 코드 검사
// ---------------------------------------------------------------------------

/** 번호를 값으로 바꾼다. 쓸 수 없으면 null. {w}와 사람 번호는 두 자리에 쓰지 않는다. */
function settled(desk: DateDesk, raw: string): string | null {
  if (/\{[qwp]/.test(raw)) return null
  const r = resolveFactText(desk.book.ledger, { text: raw.trim(), position: 'body', evidence: desk.records, blockedIds: NONE, ink: { people: desk.book.input.names, quotable: NONE, bigQuotes: NONE } })
  return r.status === 'failed' ? null : settleAll(r).text
}
/** 예문이나 두 사람의 글을 옮겨 적었는가. */
const copied = (desk: DateDesk, raw: string): boolean => {
  const own = ownWords(raw, [...desk.book.ledger.placeNames, ...desk.book.input.names])
  return copiesFrom(own, DATE_EXAMPLE_TEXTS.flatMap((x) => ownWords(x, []))) || copiesFrom(own, [...desk.book.ledger.texts.values()].map((t) => t.text))
}

function checkTitle(desk: DateDesk, raw: { readonly lines: readonly string[]; readonly e: readonly string[] }): Spot<readonly string[]> {
  const { book, date, given } = desk
  if (raw.e.length === 0 || raw.e.some((id) => !given.has(id))) return lost('제목의 e가 비었거나 주지 않은 id')
  const lines = raw.lines.map((l) => settled(desk, l))
  if (lines.some((l) => l === null)) return lost('제목의 번호나 숫자가 규칙에 맞지 않음')
  const text = lines.join(' ')
  const names = [...book.ledger.placeNames, ...book.input.names]
  const ownText = book.ledger.placeNames.reduce((t, n) => t.split(n).join(' '), text)
  const problems = [
    ...dateTitleProblems(lines as string[], names, date.recalled === true),
    ...(book.input.names.some((n) => ownText.includes(n)) ? ['한 사람을 부름'] : []),
    ...(copied(desk, text) || DATE_EXAMPLE_TEXTS.some((x) => same(x, text)) ? ['옮겨 적은 글'] : []),
  ]
  return problems.length > 0 ? lost(`제목이 규칙에 맞지 않음(${problems.join(', ')})`) : { text: lines as string[], e: raw.e, why: [] }
}

function checkQuestion(desk: DateDesk, raw: { readonly x: string; readonly basis: string; readonly e: readonly string[] }): Page['question'] {
  const { book, date, given } = desk
  if (raw.e.some((id) => !given.has(id))) return lost('e에 주지 않은 id가 있음')
  const text = settled(desk, raw.x)
  if (text === null) return lost('물음의 번호나 숫자가 규칙에 맞지 않음')
  const names = [...book.ledger.placeNames, ...book.input.names]
  const ownText = book.ledger.placeNames.reduce((t, n) => t.split(n).join(' '), text)
  const size = lengthOf(text)
  const problems = [
    ...questionProblems(text, names),
    ...(date.recalled === true ? recalledWords(text) : []),
    ...(book.input.names.some((n) => ownText.includes(n)) ? ['한 사람의 행동을 물음'] : []),
    ...(copied(desk, raw.x) ? ['옮겨 적은 글'] : []),
    ...(size < QUESTION_LIMIT.min || size > QUESTION_LIMIT.max ? [`길이 ${QUESTION_LIMIT.min}~${QUESTION_LIMIT.max}자가 아님`] : []),
  ]
  if (problems.length > 0) return lost(problems.join(', '))
  // 근거 칸은 지면에 나오지 않는다 - 걸리면 그 칸만 비운다
  const basis = settled(desk, raw.basis)
  return { text: { text, basis: basis === null || basis === '' || copied(desk, raw.basis) || bannedIn(basis, names).length > 0 ? null : basis }, e: raw.e, why: [] }
}

/**
 * ink 이달의 우리를 만드는 차례(I2 나 4절): 고르기 → 확인 → 다시 세기 → 쓰기 → 코드 검사 → 교정 → (한 번만) 다시 쓰기 → 저장할 값.
 *
 * - 호출은 받은 `LlmClient`로만 한다. 시간 · 비용 · HTTP 시도 수는 클라이언트가 본다(최대 일곱 번 부른다: 2 + 1 + 2 + 2. 사진 설명이 있으면 사진과 견주기 2를 더한다).
 * - 사진 속 모습을 말한 문장은 교정과 견주기가 모두 "yes"라야 남는다. 도중에 사진 동의가 사라지면 사진 없이 처음부터 다시 쓴다.
 * - 교정에서 "yes"를 받은 문장만 남는다. 지면에 가는 글은 언제나 쓰기(AI 3)가 낸 문장이거나 코드가 장부로 만든 글이다.
 * - 첫째나 둘째 기사를 못 쓰면 멈춘다(`halted`). 호출부가 호를 멈추고 경보를 남긴다.
 * - 운영 기록(`MonthInkLog`)에는 수 · 까닭의 갈래 · id만 남긴다. 문장 내용은 넣지 않는다.
 */
import type { LlmClient } from './llmClient.ts'
import { Halt, askWith, type Ask as AskOf } from './inkCalls.ts'
import { ConsentLost } from './inkPhotos.ts'
import { MONTH_PHOTO_CHECK_CALLS_MAX, NOT_SEEN, PhotoCheck, claimOf, type PhotoClaim } from './photoCheck.ts'
import { TIME_OF_DAY_LABELS } from './timeOfDayLabel.ts'
import { checkSentences, factLine, kindOfReason, reviewItemOf, same, settleAll, verdictOf, type Line } from './inkSentence.ts'
import { EXAMPLE_TEXTS } from './corners/monthInkPrompts.ts'
import {
  articleSchema, checkRequest, checkSchema, headlineSchema, pickRequest, pickSchema, recordBook, reviewRequest, reviewSchema, sentencesSchema, writeRequest, writeSchema,
  type ArticleBrief, type MonthInkInput, type MonthPick, type PlaceQuestion, type RecordBook, type ReviewItem, type RewriteNote, type WrittenSentence,
} from './corners/thisMonthInk.ts'
import { inChronologicalOrder } from './corners/cornerCommon.ts'
import {
  buildFactLedger, dateText, evidenceFactLine, subtitleFactLine, weekdayText,
  type FactLedger, type LedgerFocus, type PlaceGroup,
} from '../../../src/engine/corners/factLedger.ts'
import { resolveFactText, wholeQuoteText } from '../../../src/engine/corners/factText.ts'
import { findMentions } from '../../../src/engine/corners/koreanCount.ts'
import { codeClosing, codeLead } from '../../../src/engine/corners/factSentence.ts'
import {
  ARTICLE_LIMITS, CLOSING_LIMIT, HEADLINE_LINE, LEAD_LIMIT, TITLE_LINE,
  bannedIn, copiesFrom, dropLeaning, fitSides, fitsQuoteBox, isShort, ownWords, pointsBack, printableShort, readConflicts, saysLiked, shortOf, splitTitle, textOf, titleProblems, toneOk,
  type LengthLimit, type MonthSentence, type Side, type Slot,
} from '../../../src/engine/corners/monthInk.ts'
import type { ThisMonthPayload } from '../../../src/types/corners/storedContent.ts'

export type MonthInkStep = 'pick' | 'check' | 'write' | 'review' | 'photo'

export interface MonthInkLog {
  /** `photo`(사진과 견주기)는 부른 때만 있다. */
  readonly calls: Record<Exclude<MonthInkStep, 'photo'>, number> & { photo?: number }
  /** 도중에 사진 동의가 사라져 사진 없이 다시 썼는가. */
  photoConsentLost?: true
  conflicts: { spans: number; longestDays: number; share: number; tooWide: boolean }
  /** AI 1을 다시 부른 까닭의 갈래. */
  pickRetry: string[]
  groups: { offered: number; checked: number; kept: number; placesDropped: number }
  quotes: { offered: number; checked: number; kept: number }
  /** 확인(AI 2)을 받지 못해 묶음과 인용 없이 이어 갔는가. */
  checkFailed: boolean
  /** 까닭의 갈래 → 뺀 문장 수(다시 쓴 것까지). */
  readonly dropped: Record<string, number>
  rewritten: string[]
  /** 코드가 만든 자리. */
  readonly byCode: string[]
  missingSlots: number[]
  /** 지면에 실린 문장마다의 근거(문장 내용 0). */
  sentences: { part: string; side: Side; e: readonly string[]; k: 0 | 1 }[]
}

export type MonthInkResult =
  /** `labels` = 사진에서 확인된 짧은 말(사진 id → 말). 배치 임시 파일에만 넘기고 코너에는 저장하지 않는다. */
  | { readonly outcome: 'success'; readonly payload: ThisMonthPayload; readonly labels: ReadonlyMap<string, string>; readonly log: MonthInkLog }
  | { readonly outcome: 'none'; readonly log: MonthInkLog }
  | { readonly outcome: 'halted'; readonly stage: string; readonly detail: string; readonly log: MonthInkLog }

const COUNTED_WORDS_MAX = 5
const GROUPS_MAX = 4
const PHOTO_EVIDENCE_MAX = 6
type PartName = 'lead' | 'closing' | Slot
const partLabel = (p: PartName): string => (p === 'lead' ? '여는 글' : p === 'closing' ? '맺음' : `기사 ${p}`)
const partKey = (p: PartName): string => (typeof p === 'number' ? `articles의 slot ${p}` : p)
interface Draft {
  readonly part: PartName
  readonly lines: readonly Line[]
  /** 한 번 다시 쓸 까닭. */
  readonly why: readonly string[]
  /** 실으면 안 되는 글(예문 베낌 · 지난 호와 같음 · 꼴이 틀림). */
  readonly unusable: boolean
}
interface TitleDraft {
  readonly lines: readonly string[] | null
  readonly like: boolean
}

export async function runThisMonthInk(input: MonthInkInput, client: LlmClient): Promise<MonthInkResult> {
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

async function runOnce(input: MonthInkInput, client: LlmClient): Promise<MonthInkResult> {
  const log: MonthInkLog = {
    calls: { pick: 0, check: 0, write: 0, review: 0 }, conflicts: { spans: 0, longestDays: 0, share: 0, tooWide: false }, pickRetry: [],
    groups: { offered: 0, checked: 0, kept: 0, placesDropped: 0 }, quotes: { offered: 0, checked: 0, kept: 0 }, checkFailed: false,
    dropped: {}, rewritten: [], byCode: [], missingSlots: [], sentences: [],
  }
  const ask = askWith<MonthInkStep>(client, log.calls, input.photos)

  try {
    // ① 장부
    const base = ledgerOf(input, [], [])
    const baseBook = recordBook(input, base)

    // ② 고르기
    const picked = await pickTheme(baseBook, ask, log)
    if (picked === null) return { outcome: 'none', log }

    // ③ 확인 → 다시 세기
    const confirmed = await confirm(baseBook, picked, ask, log)
    const book = recordBook(input, ledgerOf(input, confirmed.groups, confirmed.words, focusOf(baseBook, picked)))
    const briefs = briefsOf(book, picked, confirmed.quotes)

    // ④ ~ ⑥ 쓰기 · 검사 · 교정
    const written = await writeAndReview(book, picked, briefs, ask, log)
    return { outcome: 'success', payload: payloadOf(book, picked, briefs, written, log), labels: written.labels, log }
  } catch (error) {
    if (error instanceof Halt) return { outcome: 'halted', stage: error.stage, detail: error.detail, log }
    throw error
  }
}
type Ask = AskOf<MonthInkStep>

/** 고른 기사의 정류장과 날. 하루만 다루는 기사의 날을 앞에 둔다 - 그 기사는 그날의 사실 말고는 쓸 것이 적다. */
function focusOf(book: RecordBook, { pick }: Picked): LedgerFocus {
  const daysOf = pick.articles.map((a) => [...new Set(a.evidence.map(book.dayOf))].sort())
  const ids = pick.articles.flatMap((a) => a.evidence)
  return {
    stopIds: new Set([...book.expand(ids), ...ids.flatMap((id) => book.stopOf(id) ?? [])].filter((id) => book.kindOf(id) === 'stop')),
    dates: [...new Set([...daysOf.filter((d) => d.length === 1).flat(), ...daysOf.flat()])],
  }
}

function ledgerOf(input: MonthInkInput, groups: readonly PlaceGroup[], words: readonly string[], focus?: LedgerFocus): FactLedger {
  const r = buildFactLedger(input.source, { month: input.month, timeBands: TIME_OF_DAY_LABELS, groups, words, received: input.received, focus })
  if (!r.ok) throw new Halt('ledger', r.problems.join(' / '))
  return r.ledger
}

// ---------------------------------------------------------------------------
// ② 고르기
// ---------------------------------------------------------------------------

interface Picked {
  readonly pick: MonthPick
  readonly blocked: ReadonlySet<string>
}

async function pickTheme(book: RecordBook, ask: Ask, log: MonthInkLog): Promise<Picked | null> {
  const ordered = book.messages.map((m) => ({ id: m.id, atMs: Date.parse(m.source.at) }))
  let retry: string[] = []
  for (let round = 1; ; round += 1) {
    const pick = await ask('pick', pickRequest(book, retry), pickSchema)
    if (pick?.kind === 'none') return null
    const conflicts = pick === null ? null : readConflicts(ordered, pick.conflicts)
    retry = []
    if (pick === null || conflicts === null) retry.push('형식이 정해진 것과 다름(열쇠, 기사 번호, conflicts의 메시지 id를 확인)')
    else {
      const usable = { ...pick, articles: pick.articles.map((a) => ({ ...a, evidence: [...new Set(a.evidence)].filter((id) => book.has(id) && !conflicts.blocked.has(id)) })) }
      const thin = usable.articles.filter((a) => a.evidence.length < 2).map((a) => a.slot)
      // 넓은 구간은 까닭만 알리고 한 번 더 묻는다. 그래도 같으면 따른다
      if (conflicts.tooWide && round === 1) retry.push('구간이 너무 넓음')
      if (thin.some((s) => s <= 2) && !(conflicts.tooWide && round === 1)) retry.push(`기사 ${thin.filter((s) => s <= 2).join(', ')}번의 쓸 수 있는 근거가 모자람`)
      if (retry.length === 0) {
        log.conflicts = { spans: pick.conflicts.length, longestDays: conflicts.longestDays, share: Math.round(conflicts.share * 100) / 100, tooWide: conflicts.tooWide }
        return { pick: { ...usable, articles: usable.articles.filter((a) => a.slot <= 2 || a.evidence.length >= 2) }, blocked: conflicts.blocked }
      }
    }
    if (round === 2) throw new Halt(pick === null || conflicts === null ? 'pick_invalid' : 'too_little_evidence', retry.join(' / '))
    log.pickRetry = retry
  }
}

// ---------------------------------------------------------------------------
// ③ 확인
// ---------------------------------------------------------------------------

interface Confirmed {
  readonly groups: readonly PlaceGroup[]
  readonly words: readonly string[]
  /** 확인받은 인용 - 후보를 이은 글자로 찾는다. */
  readonly quotes: ReadonlySet<string>
}
const quoteKey = (ids: readonly string[]): string => ids.join('+')

async function confirm(book: RecordBook, { pick, blocked }: Picked, ask: Ask, log: MonthInkLog): Promise<Confirmed> {
  const { input, ledger } = book
  const stops = input.source.dates.filter((d) => d.recalled !== true).flatMap((d) => d.source.stops)
  const said = [...ledger.texts.values()].map((t) => t.text)

  // 묶음 - 이름이 입력에 있는 말이고 정류장이 모두 있는 것만. 같은 이름의 정류장은 모두 함께 묶인다(일부만 묶으면 한 글에 두 가지 수가 섞인다)
  const groups: { name: string; places: { place: string; stopIds: string[] }[] }[] = []
  for (const g of pick.groups.slice(0, GROUPS_MAX)) {
    const name = g.name.trim()
    const mine = g.stopIds.map((id) => stops.find((s) => s.id === id))
    if (name === '' || g.stopIds.length === 0 || mine.some((s) => s === undefined || s.placeName === null) || ![...ledger.placeNames, ...said].some((t) => t.includes(name))) continue
    const places = [...new Set(mine.map((s) => (s?.placeName ?? '').trim()))].filter((p) => p !== '').sort()
    const group = { name, places: places.map((place) => ({ place, stopIds: stops.filter((s) => s.placeName?.trim() === place).map((s) => s.id as string) })) }
    if (places.length >= 2 && ledgerAccepts(input, [...groups, group])) groups.push(group)
  }

  // 낱말 - 다툼이 오간 대화에만 나온 말은 세지 않는다
  const words = [...new Set(pick.words.map((w) => w.trim()))]
    .filter((w) => w !== '' && Array.from(w).length <= 10 && !/[\p{N}{}‘’]/u.test(w) && book.messages.some((m) => !blocked.has(m.id) && findMentions(m.source.text, w).length > 0))
    .slice(0, COUNTED_WORDS_MAX)

  // 인용 - 길이와 이어짐을 먼저 코드로 본다
  const candidates = new Map<string, readonly string[]>()
  for (const a of pick.articles) {
    for (const ids of a.quoteIds.slice(0, 3)) if (quotable(book, ids, a.slot, blocked)) candidates.set(quoteKey(ids), ids)
    for (const id of a.shortIds.slice(0, 3)) if (usableText(book, id, blocked) && wholeQuoteText(ledger.texts.get(id)?.text ?? '') !== null) candidates.set(id, [id])
  }
  const questions: PlaceQuestion[] = groups.flatMap((g) => g.places.map((p) => ({ group: g.name, place: p.place, stopIds: p.stopIds })))
  const quotes = [...candidates.values()]
  log.groups = { offered: pick.groups.length, checked: groups.length, kept: 0, placesDropped: 0 }
  log.quotes = { offered: pick.articles.reduce((n, a) => n + a.quoteIds.length + a.shortIds.length, 0), checked: quotes.length, kept: 0 }
  if (questions.length === 0 && quotes.length === 0) return { groups: [], words, quotes: new Set() }

  let answer: { places: { n: number; v: string }[]; quotes: { n: number; v: string }[] } | null = null
  try {
    answer = await ask('check', checkRequest(book, questions, quotes, blocked), checkSchema)
  } catch (error) {
    if (!(error instanceof Halt)) throw error
  }
  if (answer === null) {
    // 확인받지 못한 것을 쓰지 않을 뿐, 글은 쓸 수 있다
    log.checkFailed = true
    return { groups: [], words, quotes: new Set() }
  }
  const yes = (list: readonly { n: number; v: string }[], i: number): boolean => {
    const mine = list.filter((x) => x.n === i + 1)
    return mine.length === 1 && mine[0].v === 'yes'
  }
  const okPlaces = new Set(questions.filter((_q, i) => yes(answer.places, i)).map((q) => `${q.group}\u0000${q.place}`))
  let kept: PlaceGroup[] = []
  for (const g of groups) {
    const left = g.places.filter((p) => okPlaces.has(`${g.name}\u0000${p.place}`))
    const next = [...kept, { name: g.name, stopIds: left.flatMap((p) => p.stopIds) }]
    if (left.length >= 2 && ledgerAccepts(input, next.map((x) => ({ name: x.name, places: [{ stopIds: x.stopIds }] })))) kept = next
  }
  const okQuotes = new Set(quotes.filter((_q, i) => yes(answer.quotes, i)).map(quoteKey))
  log.groups = { ...log.groups, kept: kept.length, placesDropped: questions.length - okPlaces.size }
  log.quotes = { ...log.quotes, kept: okQuotes.size }
  return { groups: kept, words, quotes: okQuotes }
}

function ledgerAccepts(input: MonthInkInput, groups: readonly { readonly name: string; readonly places: readonly { readonly stopIds: readonly string[] }[] }[]): boolean {
  return buildFactLedger(input.source, { month: input.month, timeBands: TIME_OF_DAY_LABELS, groups: groups.map((g) => ({ name: g.name, stopIds: g.places.flatMap((p) => p.stopIds) })) }).ok
}

/** 지면에 원문을 실어도 되는 기록인가 - 입력에 있고, 다툼 구간이 아니고, 다정한 말들에 실리지 않은 글. */
function usableText(book: RecordBook, id: string, blocked: ReadonlySet<string>): boolean {
  return book.ledger.texts.has(id) && !blocked.has(id) && !book.input.usedQuotes.has(id)
}

/** 큰 인용의 조건(7-3) - 둘이면 바로 이어진 두 사람의 같은 날 메시지이고 첫 기사만. 메모는 둘째 기사만. */
function quotable(book: RecordBook, ids: readonly string[], slot: Slot, blocked: ReadonlySet<string>): boolean {
  if (ids.some((id) => !usableText(book, id, blocked))) return false
  if (ids.some((id) => book.kindOf(id) === 'note') && slot !== 2) return false
  if (ids.length === 2) {
    const at = book.messages.findIndex((m) => m.id === ids[0])
    const [a, b] = ids.map((id) => book.input.whoOf.get(id))
    if (slot !== 1 || at === -1 || book.messages[at + 1]?.id !== ids[1] || a === undefined || b === undefined || a === b || book.dayOf(ids[0]) !== book.dayOf(ids[1])) return false
  }
  return fitsQuoteBox(ids.map((id) => book.ledger.texts.get(id)?.text ?? ''), slot)
}

function briefsOf(book: RecordBook, { pick, blocked }: Picked, confirmed: ReadonlySet<string>): ArticleBrief[] {
  const used = new Set<string>()
  let pairTaken = false
  return pick.articles.map((a) => {
    // 셋째와 넷째는 자리 하나를 함께 쓴다
    const free = a.slot <= 2 || !pairTaken
    const quote = free ? (a.quoteIds.slice(0, 3).find((ids) => confirmed.has(quoteKey(ids)) && quotable(book, ids, a.slot, blocked) && ids.every((id) => !used.has(id))) ?? null) : null
    quote?.forEach((id) => used.add(id))
    if (a.slot > 2 && quote !== null) pairTaken = true
    const short = [...new Set(a.shortIds.slice(0, 3))].filter((id) => confirmed.has(id) && usableText(book, id, blocked) && wholeQuoteText(book.ledger.texts.get(id)?.text ?? '') !== null && quote?.includes(id) !== true)
    return { slot: a.slot, angle: a.angle, evidence: [...new Set([...a.evidence, ...(quote ?? []), ...short])], quote, quotable: short }
  })
}

// ---------------------------------------------------------------------------
// ④ ~ ⑥ 쓰기 · 코드 검사 · 교정
// ---------------------------------------------------------------------------

interface Written {
  readonly headline: readonly string[]
  readonly headlineByCode: boolean
  readonly lead: readonly Line[] | null
  readonly closing: readonly Line[] | null
  readonly articles: readonly { readonly slot: Slot; readonly title: readonly string[]; readonly titleByCode: boolean; readonly lines: readonly Line[] }[]
  /** 사진에서 확인된 짧은 말(사진 id → 말). */
  readonly labels: ReadonlyMap<string, string>
}

async function writeAndReview(book: RecordBook, picked: Picked, briefs: readonly ArticleBrief[], ask: Ask, log: MonthInkLog): Promise<Written> {
  const { pick } = picked
  const desk = deskOf(book, picked, briefs, log, ask)
  const slots = briefs.map((b) => b.slot)
  const parts: PartName[] = ['lead', ...slots, 'closing']

  // 첫 번째 판
  const first = await writeOnce(desk, ask, pick.subject, parts, true, [])
  const keep = new Map(first.drafts.map((d) => [d.part, d] as const))
  const titles = new Map(first.titles)
  let subjectOk = first.subjectOk

  // 한 번만 다시 - 까닭이 있는 자리와, 그때 함께 고칠 제목
  const again = parts.filter((p) => (keep.get(p) as Draft).why.length > 0)
  if (again.length > 0) {
    const badTitles = [...titles].filter(([, t]) => t.lines === null).map(([at]) => at)
    const askHeadline = badTitles.includes('headline')
    const titleOnly = slots.filter((s) => badTitles.includes(s) && !again.includes(s))
    const notes: RewriteNote[] = [
      ...again.map((p) => ({ part: partKey(p), why: [...(keep.get(p) as Draft).why, ...(typeof p === 'number' && badTitles.includes(p) ? ['제목이 규칙이나 기록에 맞지 않음'] : [])] })),
      ...titleOnly.map((s) => ({ part: `${partKey(s)}(slot과 title만)`, why: ['제목이 규칙이나 기록에 맞지 않음'] })),
      ...(askHeadline ? [{ part: 'headline', why: ['제목이 규칙이나 기록에 맞지 않음'] }] : []),
    ]
    log.rewritten = [...again.map(partLabel), ...titleOnly.map((s) => `${partLabel(s)} 제목`), ...(askHeadline ? ['테마 제목'] : [])]
    const second = await writeOnce(desk, ask, pick.subject, again, askHeadline, notes, titleOnly)
    subjectOk = subjectOk || second.subjectOk
    for (const d of second.drafts) {
      const old = keep.get(d.part) as Draft
      keep.set(d.part, acceptable(d) ? d : acceptable(old) ? old : { ...d, lines: [], unusable: true })
    }
    for (const [at, title] of second.titles) if (title.lines !== null) titles.set(at, title)
  }

  // 기사 - 첫째와 둘째는 없으면 안 된다
  const lost = slots.filter((s) => !acceptable(keep.get(s) as Draft))
  if (lost.some((s) => s <= 2)) throw new Halt('article_missing', `기사 ${lost.filter((s) => s <= 2).join(', ')}번을 쓰지 못함`)
  log.missingSlots = lost
  const articles = briefs.filter((b) => !lost.includes(b.slot)).map((b) => {
    const made = titles.get(b.slot)?.lines ?? null
    if (made === null) log.byCode.push(`${partLabel(b.slot)} 제목`)
    return { slot: b.slot, title: made ?? codeTitle(book, b), titleByCode: made === null, lines: (keep.get(b.slot) as Draft).lines }
  })

  // 여는 글 - 빠진 기사를 예고한 문장을 뺀다
  const leadDraft = keep.get('lead') as Draft
  const lead = dropLeaning(leadDraft.lines.map((l) => (l.on && l.raw.e.some((id) => lost.some((s) => id === `a${s}`)) ? { ...l, on: false, why: '빠진 기사의 예고' } : l)))
  const usable = (d: Draft, list: readonly Line[]): readonly Line[] | null => (d.unusable || !list.some((l) => l.on) ? null : list)
  const closing = keep.get('closing') as Draft

  // 기사의 근거 사진의 짧은 말 - 문장과 함께 묻지 못했고 부를 수가 남았으면 여기서 묻는다
  const cited = articlePhotos(book, articles.map((a) => ({ ids: (briefs.find((b) => b.slot === a.slot) as ArticleBrief).evidence, lines: a.lines })))
  const unasked = labelClaims(desk, cited)
  const answers = await desk.photoCheck.confirm(unasked.map((x) => x.claim))
  unasked.forEach((x, i) => desk.labels.set(x.id, answers[i] === true))
  const labels = new Map(cited.flatMap((id) => {
    const label = book.input.photos?.of(id)?.label
    return label !== undefined && desk.labels.get(id) === true ? [[id, label] as const] : []
  }))

  const headline = titles.get('headline')?.lines ?? null
  if (headline === null) log.byCode.push('테마 제목')
  return {
    headline: headline ?? codeHeadline(book, pick.subject, subjectOk),
    headlineByCode: headline === null,
    lead: usable(leadDraft, lead),
    closing: usable(closing, closing.lines),
    articles,
    labels,
  }
}

const limitsOf = (part: PartName): Partial<Record<Side, LengthLimit>> => (part === 'lead' ? { left: LEAD_LIMIT } : part === 'closing' ? { left: CLOSING_LIMIT } : ARTICLE_LIMITS[part])

/** 지면에 실을 수 있는가 - 길이를 채웠거나, 짧아도 확인된 문장이 셋 이상이다(R208-7). 여는 글과 맺음은 한 문장이면 된다. */
function acceptable(d: Draft): boolean {
  const limits = limitsOf(d.part)
  if (d.unusable || fitSides(d.lines, limits).over) return false
  return typeof d.part !== 'number' ? d.lines.some((l) => l.on) : !isShort(d.lines, limits) || printableShort(d.lines, limits)
}

interface Desk {
  readonly book: RecordBook
  readonly picked: Picked
  readonly briefs: readonly ArticleBrief[]
  readonly log: MonthInkLog
  /** 자리마다 쓸 수 있는 기록(딸린 것까지). */
  readonly recordsOf: (part: PartName) => readonly string[]
  readonly likeOk: boolean
  readonly photoCheck: PhotoCheck
  /** 물어본 짧은 말의 답(사진 id → 확인됐는가). */
  readonly labels: Map<string, boolean>
}
/** 이 사진들의 짧은 말 가운데 아직 묻지 않은 것. */
const labelClaims = (desk: Desk, ids: readonly string[]): { readonly id: string; readonly claim: PhotoClaim }[] =>
  ids.flatMap((id) => {
    const label = desk.book.input.photos?.of(id)?.label
    return label === undefined || desk.labels.has(id) ? [] : [{ id, claim: { text: label, photos: [id] } }]
  })
function deskOf(book: RecordBook, picked: Picked, briefs: readonly ArticleBrief[], log: MonthInkLog, ask: Ask): Desk {
  const own = new Map(briefs.map((b) => [b.slot, book.expand(b.evidence)] as const))
  const all = [...new Set([...own.values()].flat())]
  const top = book.ledger.facts.find((f) => f.key === 'topPlace')
  return {
    book, picked, briefs, log,
    recordsOf: (part) => (typeof part === 'number' ? own.get(part) ?? [] : all),
    likeOk: top?.value.kind === 'place' && top.value.name === picked.pick.subject.trim(),
    photoCheck: new PhotoCheck((request, schema) => ask('photo', request, schema), book.input.photos, MONTH_PHOTO_CHECK_CALLS_MAX), labels: new Map(),
  }
}

interface Round {
  readonly drafts: readonly Draft[]
  readonly titles: ReadonlyMap<PartName | 'headline', TitleDraft>
  readonly subjectOk: boolean
}

/** 한 번 쓰고, 코드로 보고, 교정까지 받는다. */
async function writeOnce(desk: Desk, ask: Ask, subject: string, parts: readonly PartName[], withHeadline: boolean, notes: readonly RewriteNote[], titleOnly: readonly Slot[] = []): Promise<Round> {
  const { book, briefs, log } = desk
  const answer = await ask('write', writeRequest(book, subject, briefs, notes), writeSchema)
  const drafts: Draft[] = []
  const titles = new Map<PartName | 'headline', TitleDraft>()
  for (const part of parts) {
    if (typeof part !== 'number') {
      const parsed = sentencesSchema.safeParse(answer?.[part])
      drafts.push(parsed.success ? checkPart(desk, part, parsed.data.map((raw) => ({ side: 'left' as const, raw }))) : broken(part))
      continue
    }
    const mine = (answer?.articles ?? []).filter((a) => (a as { slot?: unknown } | null)?.slot === part)
    const parsed = articleSchema.safeParse(mine[0])
    const shapeOk = mine.length === 1 && parsed.success && (parsed.data.right !== undefined) === (part <= 2)
    if (!shapeOk) {
      drafts.push(broken(part))
      titles.set(part, { lines: null, like: false })
      continue
    }
    drafts.push(checkPart(desk, part, [...parsed.data.left.map((raw) => ({ side: 'left' as const, raw })), ...(parsed.data.right ?? []).map((raw) => ({ side: 'right' as const, raw }))]))
    titles.set(part, checkTitle(desk, part, parsed.data.title))
  }
  for (const slot of titleOnly) {
    const mine = (answer?.articles ?? []).find((a) => (a as { slot?: unknown } | null)?.slot === slot)
    const parsed = headlineSchema.safeParse((mine as { title?: unknown } | undefined)?.title)
    if (parsed.success) titles.set(slot, checkTitle(desk, slot, parsed.data))
  }
  if (withHeadline) {
    const parsed = headlineSchema.safeParse(answer?.headline)
    titles.set('headline', parsed.success ? checkTitle(desk, 'headline', parsed.data) : { lines: null, like: false })
  }

  // 교정 - 남은 문장과 제목을 지면의 차례대로
  const items: { item: ReviewItem; apply: (ok: boolean, why: string) => void }[] = []
  const lines = new Map<PartName, Line[]>(drafts.map((d) => [d.part, [...d.lines]] as const))
  const headline = titles.get('headline')
  const themeRecords = [...new Set(desk.picked.pick.signals.flatMap((s) => s.evidence))].filter((id) => book.has(id) && !desk.picked.blocked.has(id))
  const themeFacts = book.ledger.facts.filter((f) => book.ledger.shown.has(f.id)).slice(0, THEME_FACTS).map((f) => factLine(book.ledger, f.id))
  let subjectOk = false
  if (headline !== undefined && headline.lines !== null) {
    const like = headline.like
    items.push({ item: { part: '테마 제목', text: headline.lines.join(' '), records: themeRecords, facts: themeFacts, ...(like ? { like: 1 as const } : {}) }, apply: (ok) => { if (!ok) titles.set('headline', { lines: null, like }) } })
  }
  if (withHeadline && subjectProblems(desk, subject).length === 0) items.push({ item: { part: '테마 이름', text: subject.trim(), records: themeRecords, facts: themeFacts }, apply: (ok) => { subjectOk = ok } })
  const askTitle = (slot: Slot): void => {
    const title = titles.get(slot)
    if (title === undefined || title.lines === null) return
    const brief = briefs.find((b) => b.slot === slot) as ArticleBrief
    items.push({ item: { part: `${partLabel(slot)} 제목`, text: title.lines.join(' '), records: brief.evidence, facts: [] }, apply: (ok) => { if (!ok) titles.set(slot, { lines: null, like: false }) } })
  }
  titleOnly.forEach(askTitle)
  for (const d of drafts) {
    if (typeof d.part === 'number') askTitle(d.part)
    const list = lines.get(d.part) as Line[]
    list.forEach((l, i) => {
      if (!l.on) return
      items.push({
        item: reviewItem(desk, d.part, l),
        apply: (ok, why) => { if (!ok) list[i] = { ...l, on: false, why } },
      })
    })
  }
  if (items.length > 0) {
    const checks = (await ask('review', reviewRequest(book, items.map((x) => x.item)), reviewSchema))?.checks ?? []
    items.forEach((x, i) => {
      const verdict = verdictOf(checks, i + 1)
      x.apply(verdict.ok, verdict.why)
    })
  }
  await seenInPhotos(desk, drafts.map((d) => d.part), lines, titles, themeRecords)

  const done = drafts.map((d): Draft => {
    if (d.unusable && d.lines.length === 0) return d
    const limits = limitsOf(d.part)
    const fitted = fitSides(dropLeaning(lines.get(d.part) as Line[]), limits)
    for (const l of fitted.list) {
      if (l.on) continue
      const kind = kindOfReason(l.why ?? '')
      log.dropped[kind] = (log.dropped[kind] ?? 0) + 1
    }
    const why = [...d.why]
    if (fitted.over) why.push('최대 길이를 넘음')
    if (isShort(fitted.list, limits)) why.push(`최소 길이보다 짧음${droppedNote(fitted.list)}`)
    return { ...d, lines: fitted.list, why }
  })
  return { drafts: done, titles, subjectOk }
}
const THEME_FACTS = 12

/** 교정을 지난 글 가운데 사진 속 모습을 말한 것을 사진과 견준다(한 번). 남는 자리에 근거 사진의 짧은 말을 함께 묻는다. */
async function seenInPhotos(desk: Desk, parts: readonly PartName[], lines: ReadonlyMap<PartName, Line[]>, titles: Map<PartName | 'headline', TitleDraft>, themeRecords: readonly string[]): Promise<void> {
  const { book, briefs, log } = desk
  if (book.input.photos === undefined) return
  const claims: { readonly claim: PhotoClaim; readonly drop: () => void }[] = []
  const add = (text: string, evidence: readonly string[], drop: () => void): void => {
    const claim = claimOf(book, text, evidence)
    if (claim !== null) claims.push({ claim, drop })
  }
  // 없으면 안 되는 첫째와 둘째 기사가 먼저다
  const order = [...parts].sort((a, b) => (typeof a === 'number' ? a : 9) - (typeof b === 'number' ? b : 9))
  for (const part of order) (lines.get(part) as Line[]).forEach((l, i, list) => { if (l.on) add(l.text, l.raw.e, () => { list[i] = { ...l, on: false, why: NOT_SEEN } }) })
  for (const [at, title] of titles) {
    if (title.lines === null) continue
    const evidence = at === 'headline' ? themeRecords : (briefs.find((b) => b.slot === at) as ArticleBrief).evidence
    const claim = claimOf(book, title.lines.join(' '), book.expand(evidence), 'title')
    if (claim !== null) claims.push({ claim, drop: () => { titles.set(at, { lines: null, like: false }); log.dropped[NOT_SEEN] = (log.dropped[NOT_SEEN] ?? 0) + 1 } })
  }
  const labels = labelClaims(desk, articlePhotos(book, briefs.map((b) => ({ ids: b.evidence, lines: (lines.get(b.slot) ?? []).filter((l) => l.on) }))))
  // 물을 문장이 없으면 짧은 말은 끝에 한 번에 묻는다
  if (claims.length === 0) return
  const answers = await desk.photoCheck.confirm([...claims.map((c) => c.claim), ...labels.map((l) => l.claim)], 1)
  claims.forEach((c, i) => { if (answers[i] !== true) c.drop() })
  labels.forEach((l, i) => { const a = answers[claims.length + i]; if (a !== null) desk.labels.set(l.id, a) })
}
const broken = (part: PartName): Draft => ({ part, lines: [], why: ['형식이 정해진 것과 다름'], unusable: true })

function droppedNote(list: readonly Line[]): string {
  const out = (['left', 'right'] as const).flatMap((side) => list.filter((l) => l.side === side).flatMap((l, i) => (l.on || l.why === '길이' ? [] : [`${side} ${i + 1}번째 문장 ${l.why}`])))
  return out.length === 0 ? '' : `. 뺀 문장: ${out.join(', ')}`
}

const reviewItem = (desk: Desk, part: PartName, l: Line): ReviewItem =>
  reviewItemOf(desk.book, partLabel(part), l, (slot) => desk.briefs.find((b) => b.slot === slot)?.angle ?? '')

// ---------------------------------------------------------------------------
// 코드 검사(6절)
// ---------------------------------------------------------------------------

function checkPart(desk: Desk, part: PartName, raws: readonly { side: Side; raw: WrittenSentence }[]): Draft {
  const { book, briefs, picked } = desk
  const { ledger } = book
  const evidence = desk.recordsOf(part)
  const given = new Set(evidence)
  const brief = briefs.find((b) => b.slot === part)
  const checked = checkSentences({
    book, evidence, blocked: picked.blocked, quotable: new Set(brief?.quotable ?? []), bigQuotes: new Set(brief?.quote ?? []), examples: EXAMPLE_TEXTS,
    known: (id) => given.has(id) || ledger.shown.has(id) || ledger.dates[id] !== undefined || ledger.times[id] !== undefined || (part === 'lead' && briefs.some((b) => id === `a${b.slot}`)),
    ...(part === 'closing' && raws.length > 1 ? { askAt: raws.length - 1 } : {}),
  }, raws)
  const { lines, why } = checked
  let unusable = checked.unusable
  const opening = lines.find((l) => l.on)?.text
  if (typeof part === 'number' && opening !== undefined && book.input.recent.some((x) => x.articles.some((a) => same(a.first, opening)))) {
    why.add('지난 호의 첫 문장과 같음')
    unusable = true
  }
  return { part, lines, why: [...why], unusable }
}

function checkTitle(desk: Desk, at: Slot | 'headline', raw: readonly string[]): TitleDraft {
  const { book, picked } = desk
  const fail: TitleDraft = { lines: null, like: false }
  const names = [...book.ledger.placeNames, ...book.input.names]
  // 제목은 그 자리의 기록 전부가 근거다. {q} · {w}는 제목에 쓰지 않는다
  if (raw.some((l) => /\{[qwp]/.test(l))) return fail
  const lines: string[] = []
  for (const l of raw) {
    const r = resolveFactText(book.ledger, { text: l.trim(), position: 'body', evidence: desk.recordsOf(at === 'headline' ? 'lead' : at), blockedIds: picked.blocked, ink: { people: book.input.names, quotable: new Set(), bigQuotes: new Set() } })
    if (r.status === 'failed') return fail
    lines.push(settleAll(r).text)
  }
  const text = lines.join(' ')
  const like = at === 'headline' && saysLiked(text) && desk.likeOk && findMentions(text, picked.pick.subject.trim()).length > 0
  if (titleProblems(lines, at === 'headline' ? { at, mayLike: like } : { at: 'article', slot: at }, names).length > 0) return fail
  if (copiesFrom(ownWords(text, names), [...EXAMPLE_TEXTS]) || EXAMPLE_TEXTS.some((x) => same(x, text))) return fail
  const recent = book.input.recent.flatMap((x) => (at === 'headline' ? [x.headline] : x.articles.map((a) => a.title)))
  return recent.some((t) => same(t, text)) ? fail : { lines, like }
}

// ---------------------------------------------------------------------------
// 코드가 만드는 글(7-2)
// ---------------------------------------------------------------------------

const box = { max: HEADLINE_LINE.max, lines: 2 as const }
function subjectProblems(desk: Desk, subject: string): string[] {
  const lines = splitTitle(subject, box)
  if (lines === null) return ['줄 길이']
  const said = [...desk.book.ledger.placeNames, ...[...desk.book.ledger.texts].filter(([id]) => !desk.picked.blocked.has(id)).map(([, t]) => t.text)].some((t) => t.includes(subject.trim()))
  // 코드가 쓰는 테마 이름은 "강"처럼 한 글자여도 된다 - 칸에 들어가는지만 본다
  return [...titleProblems(lines, { at: 'headline', mayLike: false }, desk.book.ledger.placeNames).filter((p) => p !== '줄 길이'), ...(said ? [] : ['입력에 없는 말'])]
}
function codeHeadline(book: RecordBook, subject: string, subjectOk: boolean): string[] {
  return (subjectOk ? splitTitle(subject, box) : null) ?? [`${Number(book.ledger.month.slice(5, 7))}월`]
}

/** 근거에서 가장 많이 나온 장소 이름, 없거나 칸보다 길면 날짜. */
function codeTitle(book: RecordBook, brief: ArticleBrief): string[] {
  const most = (values: readonly (string | null)[]): string[] => {
    const n = new Map<string, number>()
    for (const v of values) if (v !== null) n.set(v, (n.get(v) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([v]) => v)
  }
  const ids = book.expand(brief.evidence)
  const place = most(ids.map(book.placeOf))[0]
  const lines = place === undefined ? null : splitTitle(place, TITLE_LINE[brief.slot])
  return lines ?? [dateText(most(ids.map(book.dayOf))[0])]
}

// ---------------------------------------------------------------------------
// ⑦ 저장할 값(9절)
// ---------------------------------------------------------------------------

function payloadOf(book: RecordBook, picked: Picked, briefs: readonly ArticleBrief[], written: Written, log: MonthInkLog): ThisMonthPayload {
  const { ledger, input } = book
  const { pick, blocked } = picked
  const short = (list: readonly Line[], side: Side): string | undefined => {
    const s = shortOf(list, side)
    return s === '' || s === textOf(list, side) ? undefined : s
  }
  const quoted = new Set<string>()
  const messageOnly = (ids: readonly string[]): void => ids.forEach((id) => { if (book.kindOf(id) === 'message') quoted.add(id) })
  for (const [part, list] of [['lead', written.lead], ...written.articles.map((a) => [a.slot, a.lines] as const), ['closing', written.closing]] as const) {
    for (const l of list ?? []) if (l.on) log.sentences.push({ part: partLabel(part), side: l.side, e: l.raw.e, k: l.k })
  }

  const articles = written.articles.map((a, seq) => {
    const brief = briefs.find((b) => b.slot === a.slot) as ArticleBrief
    const on = a.lines.filter((l) => l.on)
    const left = textOf(a.lines, 'left')
    const right = textOf(a.lines, 'right')
    messageOnly(brief.quote ?? [])
    messageOnly(on.filter((l) => /\{w:/.test(l.raw.x)).flatMap((l) => l.quotedIds))
    const kicker = subtitleFactLine(ledger, brief.evidence)
    const line = seq === 0 ? evidenceFactLine(ledger, on.flatMap((l) => l.usedIds)) : null
    const quote = quoteOf(book, brief.quote)
    const leftShort = short(a.lines, 'left')
    const rightShort = short(a.lines, 'right')
    return {
      seq,
      title: a.title.join(' '),
      titleLines: [...a.title],
      ...(a.titleByCode ? { titleByCode: true as const } : {}),
      ...(kicker === null ? {} : { kicker }),
      body: [left, right].filter((t) => t !== '').join('\n\n'),
      left,
      ...(right === '' ? {} : { right }),
      ...(leftShort === undefined ? {} : { leftShort }),
      ...(rightShort === undefined ? {} : { rightShort }),
      ...(quote === null ? {} : { quote }),
      ...(line === null ? {} : { evidenceLine: line }),
      evidence: evidenceOf(book, brief.evidence, on),
    }
  })

  // 신호의 말은 입력에 있는 것만 - 교정을 거치지 않는 칸이다
  const texts = [...ledger.texts].filter(([id]) => !blocked.has(id)).map(([, t]) => t.text)
  const signals = pick.signals.flatMap((s) => {
    const mine = [...new Set(s.evidence)].filter((id) => book.has(id) && !blocked.has(id))
    const value = s.value.trim()
    return mine.length > 0 && [...ledger.placeNames, ...texts].some((t) => t.includes(value)) ? [{ kind: s.kind, value, count: mine.length }] : []
  })
  if (written.lead === null) log.byCode.push('여는 글')
  if (written.closing === null) log.byCode.push('맺음')
  const lead = written.lead === null ? codeLead(ledger) : textOf(written.lead, 'left')
  const leadShort = written.lead === null ? undefined : short(written.lead, 'left')
  const closing = written.closing === null ? codeClosing(ledger) : textOf(written.closing, 'left')
  const closingShort = written.closing === null ? undefined : short(written.closing, 'left')
  const month = `${Number(input.month.slice(5, 7))}월`
  return {
    theme: {
      headline: written.headline.join(' '),
      headlineLines: [...written.headline],
      ...(written.headlineByCode ? { headlineByCode: true as const } : {}),
      lead,
      ...(leadShort === undefined ? {} : { leadShort }),
      ...(written.lead === null ? { leadByCode: true as const } : {}),
      polarity: pick.polarity,
      signals: signals.length > 0 ? signals : [{ kind: 'activity', value: month, count: briefs[0].evidence.length }],
    },
    articles,
    closing,
    ...(closingShort === undefined ? {} : { closingShort }),
    ...(written.closing === null ? { closingByCode: true as const } : {}),
    quotedMessageIds: [...quoted].sort(),
  }
}

/** 원문 그대로(따옴표도 붙이지 않는다). 낸 사람 줄은 "12.09 — 다영 · 하준" · 메모면 "12.14 — 하준의 메모". */
function quoteOf(book: RecordBook, ids: readonly string[] | null): ThisMonthPayload['articles'][number]['quote'] | null {
  if (ids === null) return null
  const [, month, day] = book.dayOf(ids[0]).split('-')
  const names = ids.map((id) => book.input.whoOf.get(id)).map((who) => (who === undefined ? '' : book.input.names[who]))
  const text = (id: string): string => book.ledger.texts.get(id)?.text ?? ''
  const memo = book.kindOf(ids[0]) === 'note'
  return {
    ...(memo ? { memoId: ids[0] } : { messageId: ids[0] }),
    text: text(ids[0]),
    attribution: `${month}.${day} — ${memo ? `${names[0]}의 메모` : names.join(' · ')}`,
    ...(ids.length === 2 ? { second: { messageId: ids[1], text: text(ids[1]) } } : {}),
  }
}

/** 문장이 쓴 사실(번호로 적었거나 근거로 댄 것). */
const factsOf = (book: RecordBook, l: Line): FactLedger['facts'][number][] =>
  [...new Set([...l.raw.e, ...l.usedIds])].flatMap((id) => book.ledger.facts.find((f) => f.id === id) ?? [])

/** 기사가 다루는 곳의 정류장(묶음이면 묶음 전체) - 살아남은 문장의 장소 사실에 가장 많이 나온 곳. 없거나 같은 수면 문장이 가리킨 정류장. */
function coveredStops(book: RecordBook, lines: readonly Line[]): ReadonlySet<string> {
  const n = new Map<string, number>()
  for (const f of lines.flatMap((l) => factsOf(book, l))) {
    for (const p of new Set([...f.subjects.flatMap((s) => (s.kind === 'place' ? s.anyOf : [])), ...(f.value.kind === 'place' ? [f.value.name] : [])])) n.set(p, (n.get(p) ?? 0) + 1)
  }
  const [first, second] = [...n].sort((a, b) => b[1] - a[1])
  if (first !== undefined && first[1] !== second?.[1]) {
    return new Set(book.ledger.facts.find((f) => f.key === `visitDays|${first[0]}`)?.evidence.filter((id) => book.kindOf(id) === 'stop'))
  }
  const byTime = new Map(Object.entries(book.ledger.refs).flatMap(([id, r]) => (r.t === undefined ? [] : [[r.t, id] as const])))
  return new Set(lines.flatMap((l) => [...l.raw.e, ...[...l.raw.x.matchAll(/\{(t\d+)/g)].map((m) => m[1])]).flatMap((id) => book.stopOf(byTime.get(id) ?? id) ?? []))
}

/**
 * 기사에 놓을 수 있는 사진. 정류장 없는 사진과 자정을 넘겨 찍은 사진은 넣지 않는다 - 그 기사의 장면이라고 말할 수 없다.
 * - 근거가 하루면 그날의 정류장 모두. 정류장이나 사진을 짚었으면 그 정류장만.
 * - 근거가 여러 날이면 그 기사가 다루는 곳의 정류장만.
 */
function photosOf(book: RecordBook, ids: readonly string[], lines: readonly Line[]): string[] {
  const isStop = (id: string): boolean => book.kindOf(id) === 'stop'
  const own = ids.flatMap((id) => book.stopOf(id) ?? [])
  const at = (stops: readonly string[]): string[] =>
    [...new Set(stops)].flatMap((stop) => book.expand([stop]).filter((id) => book.kindOf(id) === 'photo' && book.dayOf(id) === book.dayOf(stop)))
  if (new Set(ids.map(book.dayOf)).size > 1) {
    const covered = coveredStops(book, lines)
    return at([...own, ...book.expand(ids).filter(isStop)].filter((id) => covered.has(id)))
  }
  const named = new Set(ids.filter((id) => ['stop', 'photo'].includes(book.kindOf(id) ?? '')).map(book.dateOf))
  const whole = book.expand(ids.filter((id) => book.kindOf(id) === 'date' && !named.has(id))).filter(isStop)
  return [...new Set([...ids.filter((id) => book.kindOf(id) === 'photo'), ...at([...own, ...whole])])]
}

/** 여섯 장까지 - 날마다, 그 안에서는 정류장마다 고르게. 본문이 말한 "가장 늦은 사진"과 AI 1이 짚은 사진이 먼저다. */
function choosePhotos(book: RecordBook, ids: readonly string[], lines: readonly Line[]): string[] {
  const order = inChronologicalOrder(book.input.source.photos).map((p) => p.id)
  const latest = new Set(lines.flatMap((l) => factsOf(book, l)).filter((f) => f.key.split('|')[0] === 'latestPhoto').flatMap((f) => f.evidence).filter((id) => order.includes(id)))
  const pool = [...new Set([...latest, ...photosOf(book, ids, lines)])].sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const nth = (id: string): number => pool.filter((x) => book.stopOf(x) === book.stopOf(id)).indexOf(id)
  const rank = (id: string): number => (latest.has(id) ? -2 : ids.includes(id) ? -1 : nth(id))
  const days = [...new Set(pool.map(book.dayOf))].map((d) => pool.filter((id) => book.dayOf(id) === d).sort((a, b) => rank(a) - rank(b) || order.indexOf(a) - order.indexOf(b)))
  const kept = new Set([...latest].slice(0, PHOTO_EVIDENCE_MAX))
  for (let round = 0; kept.size < Math.min(PHOTO_EVIDENCE_MAX, pool.length); round += 1) for (const list of days) if (round < list.length && kept.size < PHOTO_EVIDENCE_MAX) kept.add(list[round])
  return pool.filter((id) => kept.has(id))
}

/** 기사마다의 근거 사진 모두 - 어느 것이 실릴지는 렌더러의 배치가 정한다. 기사마다 첫 사진부터 돌아가며 담는다(자리가 모자라도 한 기사만 비지 않게). */
function articlePhotos(book: RecordBook, articles: readonly { readonly ids: readonly string[]; readonly lines: readonly Line[] }[]): string[] {
  const lists = articles.map((a) => choosePhotos(book, a.ids, a.lines.filter((l) => l.on)))
  return [...new Set(Array.from({ length: PHOTO_EVIDENCE_MAX }, (_, i) => lists.flatMap((list) => list[i] ?? [])).flat())]
}

/** 저장 계약의 근거 셋(메시지 · 사진 · 데이트). 정류장과 메모는 그 데이트로 적는다. */
function evidenceOf(book: RecordBook, ids: readonly string[], lines: readonly Line[]): ThisMonthPayload['articles'][number]['evidence'] {
  const { source, names, whoOf } = book.input
  const dates = [...new Set(ids.flatMap((id) => (['date', 'stop', 'note'].includes(book.kindOf(id) ?? '') ? [book.dateOf(id) as string] : [])))]
  return [
    ...ids.flatMap((id) => {
      const m = book.kindOf(id) === 'message' ? source.messages.find((x) => x.id === id) : undefined
      return m === undefined ? [] : [{ type: 'message' as const, messageId: id, at: m.source.at, excerpt: m.source.text, attribution: m.source.attribution }]
    }),
    ...choosePhotos(book, ids, lines).flatMap((id) => {
      const p = source.photos.find((x) => x.id === id)
      const place = book.placeOf(id)
      const by = whoOf.get(id)
      return p === undefined ? [] : [{ type: 'photo' as const, at: p.source.at, photoPath: p.source.path, ...(place === null ? {} : { placeName: place }), ...(by === undefined ? {} : { takenBy: names[by] }) }]
    }),
    ...dates.map((id) => ({ type: 'date' as const, at: book.dayOf(id) })),
  ]
}

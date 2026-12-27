/**
 * ink 이달의 우리 - AI 네 번의 요청 만들기 · 응답 꼴(I2 나 4 · 5 · 8절). 전부 동기 순수 함수(정적 규칙 G). 부르는 차례와 판정은 `_shared/thisMonthInkRun.ts`.
 *
 * - 기록은 DB 행의 id 하나로 부르고, 그 옆에 장부의 날짜 · 시각 번호를 적는다. 시각을 모르면 시각 칸도 번호도 없다.
 * - 두 사람은 `p1` · `p2`로만 적는다(쓰기). 확인과 교정에는 값으로 바꾼 말("다영 씨")을 적는다.
 * - 보내지 않는 것: 게스트의 글 · 좌표 · 파일 경로 · 모르는 시각 · 지난달 기록. 이 파일은 `MonthInkInput` 밖의 것을 읽지 않는다.
 */
import { z } from 'zod'
import type { LlmRequest } from '../llmRequest.ts'
import type { AssembledInput } from '../inputAssembly.ts'
import type { InkPhotos } from '../inkPhotos.ts'
import { inkCommonFor, PICK_BLOCK, CHECK_BLOCK, REVIEW_BLOCK, WRITE_BLOCK, WRITE_BLOCK_WITH_PHOTOS } from './monthInkPrompts.ts'
import { inChronologicalOrder, isDateOnly, jsonLine, type ChatMessageRecord, type NoteSource } from './cornerCommon.ts'
import { kstParts } from '../../../../src/engine/corners/contentChecks.ts'
import { clockText, dateText, factListText, weekdayText, type FactLedger, type LedgerSource, type LedgerOptions } from '../../../../src/engine/corners/factLedger.ts'
import type { Slot } from '../../../../src/engine/corners/monthInk.ts'

/** 지난 호에서 AI가 쓴 글 - 되풀이하지 않게 한다. */
export interface RecentIssue {
  readonly headline: string
  readonly articles: readonly { readonly title: string; readonly first: string }[]
}

export interface MonthInkInput {
  /** 'YYYY-MM'. */
  readonly month: string
  readonly source: Pick<AssembledInput, 'messages' | 'photos' | 'dates' | 'photoTimeKnown' | 'sizeLessPhotos'> & Pick<LedgerSource, 'setlog'>
  /** `{p1}` · `{p2}` 차례의 이름. */
  readonly names: readonly [string, string]
  /** 메시지 · 메모 · 사진 id → 말한 사람 · 쓴 사람 · 찍은 사람. */
  readonly whoOf: ReadonlyMap<string, 0 | 1>
  readonly recent: readonly RecentIssue[]
  /** 다정한 말들에 실린 메시지 - 인용 후보에서 뺀다. */
  readonly usedQuotes: ReadonlySet<string>
  readonly received?: LedgerOptions['received']
  /** 사진 설명(I2 다). 없으면 사진 없는 길 - 요청이 바이트까지 같다. */
  readonly photos?: InkPhotos
}

// ---------------------------------------------------------------------------
// 기록 찾아보기
// ---------------------------------------------------------------------------

export interface RecordBook {
  readonly input: MonthInkInput
  readonly ledger: FactLedger
  /** 그달 메시지 전부, 시각 순. */
  readonly messages: readonly ChatMessageRecord[]
  readonly has: (id: string) => boolean
  readonly kindOf: (id: string) => RecordEntry['kind'] | null
  /** 기록과 거기 딸린 것(데이트 → 정류장 · 사진 · 메모, 정류장 → 사진 · 메모). */
  readonly expand: (ids: readonly string[]) => string[]
  /** 이 기록이 속한 데이트. 메시지처럼 없으면 null. */
  readonly dateOf: (id: string) => string | null
  /** 이 기록이 속한 정류장. 없으면 null. */
  readonly stopOf: (id: string) => string | null
  readonly placeOf: (id: string) => string | null
  readonly dayOf: (id: string) => string
  /** 쓰기에 보내는 한 줄(번호 · p1 · p2). */
  readonly forWriting: (id: string) => Record<string, unknown>
  /** 확인 · 교정에 보내는 한 줄(번호 없이 값으로). */
  readonly forChecking: (id: string) => Record<string, unknown>
}
interface RecordEntry {
  readonly kind: 'message' | 'photo' | 'date' | 'stop' | 'note'
  readonly dateId: string | null
  readonly stopId: string | null
  readonly children: readonly string[]
  readonly view: (words: Words) => Record<string, unknown>
}
/** 같은 기록을 쓰기용(번호)과 확인용(값)으로 적는 두 가지 말. */
interface Words {
  readonly mark: (id: string) => Record<string, unknown>
  readonly who: (id: string) => Record<string, unknown>
  readonly when: (id: string) => Record<string, unknown>
}

const compact = (o: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)))

export function recordBook(input: MonthInkInput, ledger: FactLedger): RecordBook {
  const entries = new Map<string, RecordEntry>()
  const messages = inChronologicalOrder(input.source.messages)
  for (const m of messages) entries.set(m.id, { kind: 'message', dateId: null, stopId: null, children: [], view: (w) => ({ ...w.mark(m.id), ...w.who(m.id), ...w.when(m.id), text: m.source.text }) })

  const placeOfPhoto = new Map<string, { dateId: string; stopId: string | null; place: string | null }>()
  const dates = inChronologicalOrder(input.source.dates).filter((d) => d.recalled !== true)
  for (const d of dates) {
    for (const p of d.source.dateLevel?.photos ?? []) placeOfPhoto.set(p.path, { dateId: d.id, stopId: null, place: null })
    for (const s of d.source.stops) for (const p of s.photos) placeOfPhoto.set(p.path, { dateId: d.id, stopId: s.id as string, place: s.placeName })
  }
  const photosAt = new Map<string, string[]>()
  for (const p of inChronologicalOrder(input.source.photos)) {
    const at = placeOfPhoto.get(p.source.path)
    const owner = at === undefined ? null : at.stopId ?? at.dateId
    if (owner !== null) photosAt.set(owner, [...(photosAt.get(owner) ?? []), p.id])
    entries.set(p.id, {
      kind: 'photo', dateId: at?.dateId ?? null, stopId: at?.stopId ?? null, children: [],
      view: (w) => ({ ...w.mark(p.id), photo: 1, ...w.when(p.id), place: at?.place, stop: at?.stopId, by: w.who(p.id).who, see: input.photos?.of(p.id)?.see }),
    })
  }
  const noteView = (n: NoteSource, w: Words): Record<string, unknown> => ({ ...w.mark(n.id as string), ...w.who(n.id as string), ...(n.type === 'memo' ? { memo: n.text } : { drawing: 1 }) })
  for (const d of dates) {
    const notes = (list: readonly NoteSource[], stopId: string | null, place: string | null): string[] =>
      list.map((n) => {
        entries.set(n.id as string, { kind: 'note', dateId: d.id, stopId, children: [], view: (w) => ({ ...noteView(n, w), date: d.source.dateOn, place }) })
        return n.id as string
      })
    // 크기를 몰라 실을 수 없는 사진이 있으면 장부의 장수와 다르다 - 두 가지 수를 함께 보내지 않는다
    const stopView = (s: (typeof d.source.stops)[number], w: Words): Record<string, unknown> => ({
      ...w.mark(s.id as string), ...w.when(s.id as string), place: s.placeName, photoCount: input.source.sizeLessPhotos.some((p) => p.stopId === s.id) ? undefined : s.photos.length, notes: s.userNotes.map((n) => noteView(n, w)),
    })
    const stopIds = d.source.stops.map((s) => {
      const id = s.id as string
      const own = notes(s.userNotes, id, s.placeName)
      entries.set(id, { kind: 'stop', dateId: d.id, stopId: id, children: [...(photosAt.get(id) ?? []), ...own], view: (w) => ({ ...stopView(s, w), date: d.source.dateOn, region: d.source.region }) })
      return id
    })
    const own = notes(d.source.dateLevel?.userNotes ?? [], null, null)
    entries.set(d.id, {
      kind: 'date', dateId: d.id, stopId: null, children: [...stopIds, ...(photosAt.get(d.id) ?? []), ...own],
      view: (w) => ({
        ...w.mark(d.id), date: d.source.dateOn, weekday: weekdayText(d.source.dateOn), region: d.source.region,
        stops: d.source.stops.map((s) => compact(stopView(s, w))), notes: (d.source.dateLevel?.userNotes ?? []).map((n) => noteView(n, w)),
      }),
    })
  }

  const atOf = new Map([...messages, ...input.source.photos].map((r) => [r.id, r.source.at] as const))
  const refs = ledger.refs
  const person = (id: string): 0 | 1 | undefined => input.whoOf.get(id)
  const writing: Words = {
    mark: (id) => ({ id, d: refs[id]?.d, t: refs[id]?.t }),
    who: (id) => ({ who: person(id) === undefined ? undefined : `p${(person(id) as number) + 1}` }),
    when: (id) => {
      const at = atOf.get(id)
      if (at === undefined) return { time: refs[id]?.t === undefined ? undefined : hhmm(ledger.times[refs[id].t as string]) }
      const k = isDateOnly(at) ? null : kstParts(at)
      const date = k?.date ?? at.slice(0, 10)
      return { date, weekday: weekdayText(date), time: k === null ? undefined : hhmm(k.minute) }
    },
  }
  const checking: Words = {
    mark: () => ({}),
    who: (id) => ({ who: person(id) === undefined ? undefined : `${input.names[person(id) as 0 | 1]} 씨` }),
    when: (id) => {
      const ref = refs[id]
      const day = ref === undefined ? undefined : ledger.dates[ref.d]
      const minute = ref?.t === undefined ? undefined : ledger.times[ref.t]
      return { date: day === undefined ? undefined : `${dateText(day)} ${weekdayText(day)}`, time: minute === undefined ? undefined : `${clockText(minute, ledger.timeBands)} (${clockText(minute, ledger.timeBands, true)})` }
    },
  }
  const expand = (ids: readonly string[]): string[] => {
    const out = new Set<string>()
    const add = (id: string): void => {
      const e = entries.get(id)
      if (e === undefined || out.has(id)) return
      out.add(id)
      e.children.forEach(add)
    }
    ids.forEach(add)
    return [...out]
  }
  const view = (id: string, w: Words): Record<string, unknown> => compact(entries.get(id)?.view(w) ?? {})
  return {
    input, ledger, messages,
    has: (id) => entries.has(id),
    kindOf: (id) => entries.get(id)?.kind ?? null,
    expand,
    dateOf: (id) => entries.get(id)?.dateId ?? null,
    stopOf: (id) => entries.get(id)?.stopId ?? null,
    placeOf: (id) => {
      const stopId = entries.get(id)?.stopId ?? null
      return stopId === null ? null : (dates.flatMap((d) => d.source.stops).find((s) => s.id === stopId)?.placeName ?? null)
    },
    dayOf: (id) => ledger.dates[refs[id].d],
    forWriting: (id) => view(id, writing),
    forChecking: (id) => {
      const v = view(id, checking)
      const { stop: _stop, ...rest } = v
      // 정류장 · 데이트의 날짜는 요일까지 말로 적는다
      return typeof rest.date === 'string' && /^\d{4}-/.test(rest.date) ? { ...rest, date: `${dateText(rest.date)} ${weekdayText(rest.date)}`, weekday: undefined } : rest
    },
  }
}
const hhmm = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

/** 사진 설명이 든 요청의 표시 - 실패 상세에 서버의 문장을 남기지 않는다. */
export const photoMark = (photos: InkPhotos | undefined): Pick<LlmRequest, 'aboutPhotos'> => (photos?.any() === true ? { aboutPhotos: true } : {})

const lines = (head: string, rows: readonly unknown[]): { text: string }[] => (rows.length === 0 ? [] : [{ text: [head, ...rows.map((r) => (typeof r === 'string' ? r : jsonLine(r)))].join('\n') }])
const FACT_HEAD = '사실 목록(번호 | 뜻 | 값):'
const recentRows = (input: MonthInkInput): unknown[] => input.recent.map((r) => ({ theme: r.headline, articles: r.articles.map((a) => ({ title: a.title, first: a.first })) }))
const RECENT_HEAD = '지난 호에 쓴 제목과 첫 문장(recent):'

// ---------------------------------------------------------------------------
// AI 1 - 테마와 묶음
// ---------------------------------------------------------------------------

const Id = z.string().min(1)
const slotSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
export const pickSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }).strict(),
  z.object({
    kind: z.literal('theme'),
    subject: z.string().min(1),
    polarity: z.enum(['neutral', 'positive']),
    /** 없으면 형식 오류다 - 다툼이 없으면 빈 배열을 내야 한다. */
    conflicts: z.array(z.object({ from: Id, to: Id }).strict()),
    groups: z.array(z.object({ name: z.string().min(1), stopIds: z.array(Id) }).strict()),
    words: z.array(z.string().min(1)),
    signals: z.array(z.object({ kind: z.enum(['place', 'keyword', 'activity']), value: z.string().min(1), evidence: z.array(Id) }).strict()),
    articles: z
      .array(z.object({ slot: slotSchema, angle: z.string().min(1), evidence: z.array(Id), quoteIds: z.array(z.array(Id).min(1).max(2)), shortIds: z.array(Id) }).strict())
      .min(2)
      .max(4)
      .refine((list) => list.every((a, i) => a.slot === i + 1), '기사 번호가 1번부터 이어지지 않음'),
  }).strict(),
])
export type MonthPick = Extract<z.infer<typeof pickSchema>, { kind: 'theme' }>

export function pickRequest(book: RecordBook, retry: readonly string[] = []): LlmRequest {
  const { input, ledger } = book
  const photos = inChronologicalOrder(input.source.photos).map((p) => book.forWriting(p.id))
  return {
    ...photoMark(input.photos),
    system: [inkCommonFor(photos), { ...PICK_BLOCK, cacheBreakpoint: true }],
    user: [
      { text: `이번 달: ${ledger.month}` },
      ...lines(FACT_HEAD, factListText(ledger).split('\n').filter((l) => l !== '')),
      ...lines('메시지(한 줄이 한 건, 시각 순):', book.messages.map((m) => book.forWriting(m.id))),
      ...lines('데이트(한 줄이 한 건, 날짜 순. stops의 id가 stopIds에 쓰는 id다):', inChronologicalOrder(input.source.dates).filter((d) => d.recalled !== true).map((d) => book.forWriting(d.id))),
      ...lines('사진(한 줄이 한 건, 시각 순. stop은 찍은 곳의 id다):', photos),
      ...lines(RECENT_HEAD, recentRows(input)),
      ...lines('앞의 답을 쓰지 못한 까닭:', retry.map((r) => `- ${r}`)),
    ],
  }
}

// ---------------------------------------------------------------------------
// AI 2 - 쓰기 전 확인
// ---------------------------------------------------------------------------

/** 낯선 값은 "yes"가 아닌 것으로 읽으면 되므로 글자만 본다. */
export const checkSchema = z.object({
  places: z.array(z.object({ n: z.number().int(), v: z.string() })),
  quotes: z.array(z.object({ n: z.number().int(), v: z.string() })),
})
export interface PlaceQuestion {
  readonly group: string
  readonly place: string
  readonly stopIds: readonly string[]
}
/** 앞뒤로 함께 보내는 메시지 수. */
export const QUOTE_AROUND = 5

export function checkRequest(book: RecordBook, places: readonly PlaceQuestion[], quotes: readonly (readonly string[])[], blocked: ReadonlySet<string>): LlmRequest {
  const at = new Map(book.messages.map((m, i) => [m.id, i] as const))
  const days = [...new Set(places.flatMap((p) => p.stopIds.map(book.dayOf)))].sort()
  const talk = (m: ChatMessageRecord): Record<string, unknown> => book.forChecking(m.id)
  const around = (ids: readonly string[]): Record<string, unknown>[] => {
    const first = at.get(ids[0])
    const last = at.get(ids[ids.length - 1])
    if (first !== undefined && last !== undefined) return book.messages.slice(Math.max(0, first - QUOTE_AROUND), last + QUOTE_AROUND + 1).map(talk)
    // 메모에는 앞뒤가 없다 - 그날의 메시지 가운데 그곳에 있던 시각과 가까운 것부터
    const day = book.dayOf(ids[0])
    const dateId = book.dateOf(ids[0])
    const same = book.messages.filter((m) => book.dayOf(m.id) === day)
    const minutes = book.expand(dateId === null ? [] : [dateId]).filter((x) => book.kindOf(x) === 'stop' && book.placeOf(x) === book.placeOf(ids[0])).flatMap((x) => book.ledger.times[book.ledger.refs[x].t ?? ''] ?? [])
    const near = (m: ChatMessageRecord): number => (minutes.length === 0 ? 0 : Math.abs((book.ledger.times[book.ledger.refs[m.id].t ?? ''] ?? 0) - minutes[0]))
    const keep = new Set([...same].sort((a, b) => near(a) - near(b)).slice(0, QUOTE_AROUND * 2).map((m) => m.id))
    return same.filter((m) => keep.has(m.id)).map(talk)
  }
  return {
    system: [CHECK_BLOCK],
    user: [
      ...lines('places(묶음의 장소. visits는 그곳에 간 날):', places.map((p, i) => ({ n: i + 1, group: p.group, place: p.place, visits: p.stopIds.map((id) => {
        const v = book.forChecking(id)
        return compact({ date: v.date, region: v.region, time: v.time, notes: v.notes })
      }) }))),
      ...lines('그 날들의 대화:', book.messages.filter((m) => days.includes(book.dayOf(m.id)) && !blocked.has(m.id)).map(talk)),
      ...lines('quotes(인용 후보. around는 앞뒤 대화):', quotes.map((ids, i) => ({ n: i + 1, quote: ids.map((id) => {
        const v = book.forChecking(id)
        return compact({ who: v.who, text: v.text ?? v.memo, date: v.date, place: v.place })
      }), around: around(ids) }))),
    ],
  }
}

// ---------------------------------------------------------------------------
// AI 3 - 글쓰기
// ---------------------------------------------------------------------------

export const sentenceSchema = z.object({ x: z.string().min(1), e: z.array(z.string()), k: z.union([z.literal(0), z.literal(1)]) }).strict()
export const sentencesSchema = z.array(sentenceSchema).min(1)
const titleSchema = z.array(z.string())
export const articleSchema = z.object({ slot: slotSchema, title: titleSchema, left: sentencesSchema, right: sentencesSchema.optional() }).strict()
export const headlineSchema = titleSchema
/** 자리마다의 꼴은 따로 본다 - 한 자리가 깨졌다고 나머지까지 버리지 않는다. 모르는 자리가 있으면 통째로 틀린 답이다. */
export const writeSchema = z.object({ headline: z.unknown().optional(), lead: z.unknown().optional(), articles: z.array(z.unknown()).optional(), closing: z.unknown().optional() }).strict()
export type WrittenSentence = z.infer<typeof sentenceSchema>

export interface ArticleBrief {
  readonly slot: Slot
  readonly angle: string
  /** AI 1이 고른 근거(다툼을 뺀 것) + 확인된 인용. */
  readonly evidence: readonly string[]
  /** 큰 인용 - 코드가 이미 골랐다. */
  readonly quote: readonly string[] | null
  readonly quotable: readonly string[]
}
/** 다시 쓸 자리와 까닭. */
export interface RewriteNote {
  readonly part: string
  readonly why: readonly string[]
}

/** 근거로 준 기록을 겹치지 않게 - 데이트를 보냈으면 그 안의 정류장과 메모는 거기 적혀 있다. 사진은 번호가 따로라 늘 한 줄씩 적는다. */
function briefRecords(book: RecordBook, evidence: readonly string[]): Record<string, unknown>[] {
  const picked = new Set(evidence)
  const top = book.expand(evidence).filter((id) => {
    const kind = book.kindOf(id)
    if (kind === 'photo' || kind === 'message' || kind === 'date') return true
    const dateId = book.dateOf(id) as string
    if (picked.has(dateId)) return false
    return kind === 'stop' || !book.expand([...picked].filter((x) => book.kindOf(x) === 'stop')).includes(id)
  })
  const order = { date: 0, stop: 1, note: 2, photo: 3, message: 4 } as const
  return top.sort((a, b) => order[book.kindOf(a) as keyof typeof order] - order[book.kindOf(b) as keyof typeof order]).map(book.forWriting)
}

export function writeRequest(book: RecordBook, subject: string, briefs: readonly ArticleBrief[], rewrite: readonly RewriteNote[] = []): LlmRequest {
  const records = new Map(briefs.map((b) => [b.slot, briefRecords(book, b.evidence)] as const))
  return {
    ...photoMark(book.input.photos),
    system: [inkCommonFor([...records.values()].flat()), { ...(book.input.photos?.any() === true ? WRITE_BLOCK_WITH_PHOTOS : WRITE_BLOCK), cacheBreakpoint: true }],
    user: [
      { text: `이번 달: ${book.ledger.month}\n테마(subject): ${subject}\n기사: ${briefs.map((b) => b.slot).join(', ')}번` },
      ...lines(FACT_HEAD, factListText(book.ledger).split('\n').filter((l) => l !== '')),
      ...briefs.flatMap((b) => lines(`기사 ${b.slot} - ${b.angle}`, [
        ...(records.get(b.slot) ?? []),
        { quotes: (b.quote ?? []).map((id) => ({ id, text: book.ledger.texts.get(id)?.text })) },
        { quotable: b.quotable.map((id) => ({ id, who: book.forWriting(id).who, text: book.ledger.texts.get(id)?.text })) },
      ])),
      ...lines(RECENT_HEAD, recentRows(book.input)),
      ...(rewrite.length === 0
        ? []
        : [{ text: ['다시 쓸 자리와 까닭. 여기 적힌 자리의 열쇠만 내고, 나머지 자리의 열쇠는 넣지 않는다:', ...rewrite.map((r) => `- ${r.part}: ${r.why.join(' / ')}`)].join('\n') }]),
    ],
  }
}

// ---------------------------------------------------------------------------
// AI 4 - 교정
// ---------------------------------------------------------------------------

export const reviewSchema = z.object({ checks: z.array(z.object({ n: z.number().int(), v: z.string(), r: z.number().optional() })) })

export interface ReviewItem {
  /** 문장이 놓인 자리("기사 1") - 앞뒤 문장을 가려 읽게. */
  readonly part: string
  readonly text: string
  readonly records: readonly string[]
  /** 사실 · 날짜 번호 · 기사 번호를 말로 푼 것. */
  readonly facts: readonly string[]
  readonly ask?: 1
  readonly like?: 1
  /** 코드가 가리지 못한 것 - 눈여겨볼 까닭. */
  readonly look?: readonly string[]
}

export function reviewRequest(book: RecordBook, items: readonly ReviewItem[]): LlmRequest {
  return {
    ...photoMark(book.input.photos),
    system: [REVIEW_BLOCK],
    user: lines('문장(한 줄이 하나, 지면의 차례대로. records는 그 문장의 기록, facts는 사실의 뜻과 값, look은 눈여겨볼 점):', items.map((x, i) =>
      compact({ n: i + 1, part: x.part, text: x.text, ask: x.ask, like: x.like, look: x.look, facts: x.facts, records: x.records.map((id) => book.forChecking(id)) }))),
  }
}

/**
 * 사실 장부(I2 가 · ROADMAP R191-2 · R197-1 · R197-5 · R206-7 · R207-6 · R214-2) - 코드가 세고 번호를 붙인다. AI는 번호만 쓰고 `factText.ts`가 값으로 바꾼다.
 * 위임: .claude/state/prompts/phase-7/m20-i2a-dispatch-fact-ledger.md
 *
 * 순수 함수 - DB · LLM · 시계 · 난수 0. 입력 순서를 섞어도 번호와 값이 같다. ink 길만 부른다(이달의 우리 - `_shared/thisMonthInkRun.ts`). v2.2.0 길은 부르지 않는다.
 *
 * ── 번호 ────────────────────────────────────────────────────────────────
 * - `f1`… 센 값(중요한 순서) · `d1`… 날짜(같은 날 = 같은 번호) · `t1`… 기록 하나의 시각(믿을 수 있을 때만). d · t는 목록이 아니라 기록 옆(`refs`)에 적는다.
 * - 정류장과 메모의 id는 DB 행의 id(`date_stops.id` · `data_entries.id`)다. 장부 · AI 입력 · 근거가 같은 id를 쓴다.
 *
 * ── 세는 규칙 ────────────────────────────────────────────────────────────
 * - 재소환 데이트(`recalled`)는 다른 달의 기록이라 장부에 아예 넣지 않는다. 각자의 하루(`setlog`)는 날짜 번호만 붙이고 세지 않는다.
 * - 간 날 = 데이트의 날짜(하루에 두 번 = 하루). 때(해 진 뒤 · 시간대)는 그 날짜에 찍힌 사진과 정류장 시각으로만 본다.
 * - 시각을 모르는 사진(`photoTimeKnown`이 true가 아님)은 장수에만 들어가고 시각 사실과 `t`에서 빠진다.
 * - 시각을 아는 기록이 하나도 없는 날이 끼어 있는 장소에서는 때(해 진 뒤 · 시간대)를 세지 않는다 - 모르는 날을 빼고 세면 적게 센 수가 된다(R218-2).
 * - 사진 수는 크기를 몰라 지면에 실을 수 없는 사진(`sizeLessPhotos`)까지 센다.
 * - "가장 늦은 사진": 00:00–02:59 사진이 하나라도 있으면 만들지 않는다. 날짜로는 다음 날 새벽이지만 읽는 사람에게는 그 밤이 더 늦다.
 *   같은 까닭으로 그날의 "첫 사진"과 "첫 사진과 마지막 사진 사이"도 만들지 않는다.
 * - 0인 사실 · 동점인 1등은 만들지 않는다.
 */

import { kstParts, weekdayOf } from './contentChecks'
import { countText, daySpanText, durationText, findMentions, type CountUnit, type TextPosition } from './koreanCount'
import { isAfterDark } from './sunset'
import { pickJosa } from '../../utils/josa'

// ---------------------------------------------------------------------------
// 입력 - 입력 조립 결과(`AssembledInput`)가 그대로 맞는 모양
// ---------------------------------------------------------------------------

interface LedgerNote {
  readonly id?: string
  readonly type: 'memo' | 'drawing'
  /** 메모일 때만 있다. */
  readonly text?: string
}
interface LedgerPhotoRef {
  readonly path: string
}
export interface LedgerStop {
  /** `date_stops.id`. 타입은 선택이지만 없으면 장부를 만들지 않는다(다른 기록을 가리키게 된다). 메모의 `id`도 같다. */
  readonly id?: string
  readonly seq: number
  /** "14:20". 앱이 늘 실제 시각만 저장한다(R30-2). 모르면 칸째 없다(R204-2) - 시각으로 세는 사실에 들지 않는다. */
  readonly time?: string
  readonly placeName: string | null
  readonly photos: readonly LedgerPhotoRef[]
  readonly userNotes: readonly LedgerNote[]
}
export interface LedgerDate {
  readonly id: string
  readonly recalled?: boolean
  readonly source: {
    readonly dateOn: string
    readonly stops: readonly LedgerStop[]
    readonly dateLevel?: { readonly photos: readonly LedgerPhotoRef[]; readonly userNotes: readonly LedgerNote[] }
  }
}
export interface LedgerSource {
  readonly messages: readonly { readonly id: string; readonly source: { readonly speaker: string; readonly text: string; readonly at: string } }[]
  readonly photos: readonly { readonly id: string; readonly source: { readonly path: string; readonly at: string } }[]
  readonly dates: readonly LedgerDate[]
  readonly photoTimeKnown: Readonly<Record<string, boolean>>
  /** 가로 · 세로를 몰라 지면에는 실을 수 없지만 찍은 것은 맞는 사진 - 장부만 센다. */
  readonly sizeLessPhotos?: readonly { readonly id: string; readonly at: string; readonly timeKnown: boolean; readonly dateId: string | null; readonly stopId: string | null }[]
  /** 각자의 하루 - 한 사람이 혼자 간 곳이라 아무것도 세지 않는다. */
  readonly setlog?: readonly { readonly id: string; readonly at: string; readonly text: string; readonly placeName: string | null }[]
}

export interface PlaceGroup {
  readonly name: string
  /** 정류장 id. 장소 하나를 묶을 때는 그 이름의 정류장을 모두 넣는다. */
  readonly stopIds: readonly string[]
}

export interface LedgerOptions {
  /** 이번 호의 달 'YYYY-MM'. */
  readonly month: string
  /** 시간대 표 - `timeOfDayLabel.ts`의 `TIME_OF_DAY_LABELS`를 그대로 넘긴다(R185-5 표 하나 · 엔진은 그 파일을 가져올 수 없다). */
  readonly timeBands: readonly { readonly startHour: number; readonly label: string }[]
  readonly groups?: readonly PlaceGroup[]
  /** 셀 낱말. */
  readonly words?: readonly string[]
  /** 답장을 **받은** 몫 - `dnaChatFacts().received`(= `payload.chat.received`)를 그대로. 연애리그의 저장된 값(각자가 답한 몫)을 넣으면 뒤바뀐다(R214-2). */
  readonly received?: { readonly names: readonly [string, string]; readonly a: number; readonly b: number }
  /** 데이트 하나의 장부(I2 나 11절) - 그날의 들른 곳 수와 사진 수만 센다. `photos`가 false면 사진은 세지 않는다(다 세지 못한 날). */
  readonly day?: { readonly photos: boolean }
  /** 고른 기사에 맞춘 차례(글쓰기의 장부). 넘기지 않으면 달 전체의 차례 그대로다. 값은 같고 번호와 60개 안에 드는 것만 달라진다. */
  readonly focus?: LedgerFocus
}
export interface LedgerFocus {
  /** 기사의 근거에 든 정류장. */
  readonly stopIds: ReadonlySet<string>
  /** 기사의 근거에 든 날, 먼저 보일 차례로. */
  readonly dates: readonly string[]
}

// ---------------------------------------------------------------------------
// 장부
// ---------------------------------------------------------------------------

export type FactValue =
  | { readonly kind: 'count'; readonly n: number; readonly unit: CountUnit }
  | { readonly kind: 'days'; readonly n: number }
  | { readonly kind: 'minutes'; readonly n: number }
  | { readonly kind: 'clock'; readonly minute: number }
  | { readonly kind: 'date'; readonly date: string }
  | { readonly kind: 'place'; readonly name: string }

/** 무엇을 센 값인가 - 같은 문장이나 바로 앞 문장에 `anyOf` 중 하나가 있어야 한다(④-4). 날짜는 `d` 번호로 본다. */
export interface FactSubject {
  readonly kind: 'place' | 'person' | 'word' | 'topic' | 'date'
  readonly anyOf: readonly string[]
}

export interface Fact {
  readonly id: string
  /** 사실의 정체("visitDays|한강") - 번호와 달리 묶어도 뜻이 같다. */
  readonly key: string
  readonly name: string
  /** 부제 · 근거 줄에서 수 앞에 오는 말("해 진 뒤 한강에 간 날"). */
  readonly captionLabel: string
  readonly subjects: readonly FactSubject[]
  readonly value: FactValue
  /** "가장 …"의 근거가 되는 사실. */
  readonly superlative: boolean
  /** 세는 데 쓴 기록의 날짜(오름차순). */
  readonly dates: readonly string[]
  /** 세는 데 쓴 기록의 id 전부(오름차순). */
  readonly evidence: readonly string[]
}

export interface LedgerRef {
  readonly d: string
  readonly t?: string
}
/** 기록 하나를 근거로 골랐을 때 함께 따라오는 날짜 · 시각(데이트 → 그 정류장 · 사진 · 메모). */
interface RecordScope {
  readonly dates: ReadonlySet<string>
  readonly times: ReadonlySet<string>
}

export interface FactLedger {
  readonly month: string
  readonly timeBands: LedgerOptions['timeBands']
  /** 중요한 순서 = 번호 순서. */
  readonly facts: readonly Fact[]
  /** AI에게 보여 주는 번호(앞에서 `FACT_LIST_MAX`개). 나머지를 쓰면 실패다. */
  readonly shown: ReadonlySet<string>
  /** 'd3' → 'YYYY-MM-DD'. */
  readonly dates: Readonly<Record<string, string>>
  /** 't7' → 0시부터의 분. */
  readonly times: Readonly<Record<string, number>>
  /** 기록 id(정류장 · 메모 포함) → 그 기록 옆에 적을 번호. */
  readonly refs: Readonly<Record<string, LedgerRef>>
  readonly scopes: ReadonlyMap<string, RecordScope>
  /** 메시지 · 메모 원문(`q` 번호와 따옴표 인용이 견주는 것). `parent` = 메모의 데이트 id. */
  readonly texts: ReadonlyMap<string, { readonly text: string; readonly parent: string | null }>
  /** 입력에 있는 장소 이름(숫자가 든 이름을 숫자로 잡지 않게). */
  readonly placeNames: readonly string[]
}

export type LedgerResult = { readonly ok: true; readonly ledger: FactLedger } | { readonly ok: false; readonly problems: readonly string[] }

export const FACT_LIST_MAX = 60
/** "둘 다 2일 넘게 간 곳끼리만" - 2일보다 많이. */
const PAIR_MIN_DAYS = 3
/** 이 시각 전의 사진이 있으면 "가장 늦은 사진"을 정하지 않는다("밤 12시 30분"은 앞 밤의 끝으로 읽힌다). */
const SMALL_HOURS_END = 3 * 60
const DAY_MS = 86_400_000

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort(cmp)
const dayNo = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}
const clockMinute = (clock: string): number => {
  const [h, m] = clock.split(':').map(Number)
  return h * 60 + m
}

export function dateText(date: string): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`
}
export function weekdayText(date: string): string {
  return weekdayOf(date)
}

/** "밤 10시 40분"(시간대 표) · `half`면 "오후 10시 40분". */
export function clockText(minute: number, bands: LedgerOptions['timeBands'], half = false): string {
  const h = Math.floor(minute / 60)
  let label = h < 12 ? '오전' : '오후'
  if (!half) for (const b of bands) if (h >= b.startHour) label = b.label
  const m = minute % 60
  return `${label} ${h % 12 === 0 ? 12 : h % 12}시${m === 0 ? '' : ` ${m}분`}`
}

/** 지면에 쓰는 말. */
export function factValueText(fact: Pick<Fact, 'value'>, position: TextPosition, bands: LedgerOptions['timeBands']): string {
  const v = fact.value
  switch (v.kind) {
    case 'count':
      return countText(v.n, v.unit, position)
    case 'days':
      return daySpanText(v.n, position)
    case 'minutes':
      return durationText(v.n)
    case 'clock':
      return clockText(v.minute, bands)
    case 'date':
      return dateText(v.date)
    case 'place':
      return v.name
  }
}

// ---------------------------------------------------------------------------
// 재료 고르기
// ---------------------------------------------------------------------------

interface Shot {
  readonly id: string
  readonly date: string
  /** 모르면 null. */
  readonly minute: number | null
}
interface Visit {
  readonly stopId: string
  readonly dateId: string
  readonly date: string
  readonly seq: number
  readonly place: string
  /** 모르면 null - "때"를 세지 않는다. */
  readonly minute: number | null
  /** 앞 정류장보다 이른 시각 = 자정을 넘긴 정류장. 어느 날짜의 시각인지 입력에 없어 "때"를 세지 않는다. */
  readonly pastMidnight: boolean
  readonly shots: readonly Shot[]
}

function assignPlaces(dates: readonly LedgerDate[], groups: readonly PlaceGroup[]): { problems: string[]; placeOf: Map<string, string> } {
  const own = new Map<string, string | null>()
  for (const d of dates) for (const s of d.source.stops) own.set(s.id as string, s.placeName?.trim() || null)
  const problems: string[] = []
  const placeOf = new Map<string, string>()
  const names = new Set<string>()
  for (const g of groups) {
    const name = g.name.trim()
    if (name === '' || g.stopIds.length === 0) problems.push(`묶음 「${name}」이 비었음`)
    if (names.has(name)) problems.push(`묶음 이름 「${name}」이 두 번`)
    names.add(name)
    for (const id of new Set(g.stopIds)) {
      if (!own.has(id)) problems.push(`묶음 「${name}」: 이번 입력에 없는 정류장 ${id}`)
      else if (placeOf.has(id)) problems.push(`정류장 ${id}가 두 묶음에 있음`)
      else placeOf.set(id, name)
    }
  }
  const grouped = new Set([...placeOf.keys()].map((id) => own.get(id)))
  const left = new Set<string>()
  for (const [id, place] of own) {
    if (placeOf.has(id) || place === null) continue
    // 같은 장소의 정류장을 일부만 묶으면 한 글에 두 가지 수가 섞인다
    if (grouped.has(place)) left.add(`장소 「${place}」의 정류장이 일부만 묶임`)
    else if (names.has(place)) left.add(`묶음 이름 「${place}」과 같은 이름의 장소가 묶이지 않음`)
    placeOf.set(id, place)
  }
  return { problems: [...problems, ...sorted(left)], placeOf }
}

// ---------------------------------------------------------------------------
// 만들기
// ---------------------------------------------------------------------------

type Draft = Omit<Fact, 'id' | 'superlative' | 'captionLabel'> & {
  readonly captionLabel?: string
  readonly superlative?: boolean
  /** 작을수록 먼저. */
  readonly tier: number
  /** 같은 단계 안에서 클수록 먼저. */
  readonly weight: number
}

/** 장부를 만든다. 묶음을 넘기면 장소에 관한 모든 사실을 묶은 뒤의 정류장으로 처음부터 다시 센다(R207-6). */
export function buildFactLedger(source: LedgerSource, options: LedgerOptions): LedgerResult {
  const dates = source.dates.filter((d) => d.recalled !== true).sort((a, b) => cmp(a.source.dateOn, b.source.dateOn) || cmp(a.id, b.id))
  const nameless = dates.filter((d) => [...d.source.stops, ...d.source.stops.flatMap((s) => s.userNotes), ...(d.source.dateLevel?.userNotes ?? [])].some((x) => !x.id))
  if (nameless.length > 0) return { ok: false, problems: [`정류장이나 메모의 id가 없음(데이트 ${nameless.length}건)`] }
  const { problems, placeOf } = assignPlaces(dates, options.groups ?? [])
  if (problems.length > 0) return { ok: false, problems }

  const shotByPath = new Map<string, Shot>()
  const shots: Shot[] = []
  for (const p of source.photos) {
    const at = kstParts(p.source.at)
    if (at === null) return { ok: false, problems: [`사진 ${p.id}의 시각을 읽을 수 없음`] }
    const shot = { id: p.id, date: at.date, minute: source.photoTimeKnown[p.id] === true ? at.minute : null }
    shotByPath.set(p.source.path, shot)
    shots.push(shot)
  }
  const sizeLess: (Shot & { readonly dateId: string | null; readonly stopId: string | null })[] = []
  for (const p of source.sizeLessPhotos ?? []) {
    const at = kstParts(p.at)
    if (at === null) return { ok: false, problems: [`사진 ${p.id}의 시각을 읽을 수 없음`] }
    sizeLess.push({ id: p.id, date: at.date, minute: p.timeKnown ? at.minute : null, dateId: p.dateId, stopId: p.stopId })
  }
  shots.push(...sizeLess.map(({ id, date, minute }) => ({ id, date, minute })))
  const messages: { id: string; date: string; minute: number; speaker: string; text: string }[] = []
  for (const m of source.messages) {
    const at = kstParts(m.source.at)
    if (at === null) return { ok: false, problems: [`메시지 ${m.id}의 시각을 읽을 수 없음`] }
    messages.push({ id: m.id, date: at.date, minute: at.minute, speaker: m.source.speaker, text: m.source.text })
  }

  const shotsOf = (refs: readonly LedgerPhotoRef[]): Shot[] => refs.flatMap((r) => shotByPath.get(r.path) ?? [])
  const visits: Visit[] = []
  const stops: { id: string; dateId: string; date: string; minute: number | null }[] = []
  const memos: { id: string; dateId: string; date: string; text: string }[] = []
  const photosOfDate = new Map<string, Shot[]>()
  for (const d of dates) {
    const { dateOn, dateLevel } = d.source
    const mine = [...shotsOf(dateLevel?.photos ?? []), ...sizeLess.filter((s) => s.dateId === d.id && s.stopId === null)]
    const notes = (list: readonly LedgerNote[]): void => {
      for (const n of list) if (n.type === 'memo' && n.text !== undefined) memos.push({ id: n.id as string, dateId: d.id, date: dateOn, text: n.text })
    }
    notes(dateLevel?.userNotes ?? [])
    let latest = -1
    for (const s of [...d.source.stops].sort((a, b) => a.seq - b.seq)) {
      const id = s.id as string
      const minute = s.time === undefined ? null : clockMinute(s.time)
      const own = [...shotsOf(s.photos), ...sizeLess.filter((x) => x.stopId === id)]
      mine.push(...own)
      stops.push({ id, dateId: d.id, date: dateOn, minute })
      notes(s.userNotes)
      const place = placeOf.get(id)
      if (place !== undefined) visits.push({ stopId: id, dateId: d.id, date: dateOn, seq: s.seq, place, minute, pastMidnight: minute !== null && minute < latest, shots: own })
      if (minute !== null) latest = Math.max(latest, minute)
    }
    photosOfDate.set(d.id, mine)
  }

  const inOrder = (options.day !== undefined ? dayDrafts(dates, visits, photosOfDate, options.day.photos) : [
    ...placeDrafts(visits, options),
    ...stopSpanDrafts(visits),
    ...pairDrafts(visits),
    ...photoDayDrafts(shots, options),
    ...totalDrafts(dates, visits, shots, memos, messages),
    ...wordDrafts(messages, options.words ?? []),
    ...receivedDrafts(options.received, messages.map((m) => m.id)),
  ]).sort((a, b) => a.tier - b.tier || b.weight - a.weight || cmp(a.key, b.key))
  const drafts = options.focus === undefined ? inOrder : focusOrder(inOrder, options.focus)
  const facts: Fact[] = drafts.map(({ tier: _t, weight: _w, captionLabel, superlative, ...f }, i) => ({
    ...f,
    id: `f${i + 1}`,
    captionLabel: captionLabel ?? f.name.replace(/ 수$/, ''),
    superlative: superlative === true,
    dates: sorted(f.dates),
    evidence: sorted(f.evidence),
  }))

  // ── 날짜 · 시각 번호 ──────────────────────────────────────────────────────
  const setlog = (source.setlog ?? []).flatMap((s) => {
    const at = kstParts(s.at)
    return at === null ? [] : [{ id: s.id, date: at.date }]
  })
  const allDates = sorted([...dates.map((d) => d.source.dateOn), ...shots.map((s) => s.date), ...messages.map((m) => m.date), ...setlog.map((s) => s.date)])
  const dOf = new Map(allDates.map((d, i) => [d, `d${i + 1}`] as const))
  const timed = [...messages, ...shots, ...stops]
    .flatMap((r) => (r.minute === null ? [] : [{ id: r.id, date: r.date, minute: r.minute }]))
    .sort((a, b) => cmp(a.date, b.date) || a.minute - b.minute || cmp(a.id, b.id))
  const tOf = new Map(timed.map((r, i) => [r.id, `t${i + 1}`] as const))
  const refs: Record<string, LedgerRef> = {}
  const addRef = (id: string, date: string): void => {
    const t = tOf.get(id)
    refs[id] = { d: dOf.get(date) as string, ...(t === undefined ? {} : { t }) }
  }
  for (const r of [...messages, ...shots, ...stops, ...memos, ...setlog]) addRef(r.id, r.date)
  for (const d of dates) addRef(d.id, d.source.dateOn)

  const scopes = new Map<string, RecordScope>()
  const scope = (id: string, ids: readonly string[]): void => {
    scopes.set(id, { dates: new Set(ids.map((x) => refs[x].d)), times: new Set(ids.flatMap((x) => refs[x].t ?? [])) })
  }
  const dateOfShot = new Map([...photosOfDate].flatMap(([dateId, list]) => list.map((s) => [s.id, dateId] as const)))
  for (const m of [...messages, ...setlog]) scope(m.id, [m.id])
  for (const s of shots) scope(s.id, [s.id, ...(dateOfShot.has(s.id) ? [dateOfShot.get(s.id) as string] : [])])
  for (const x of [...stops, ...memos]) scope(x.id, [x.id])
  for (const d of dates) {
    scope(d.id, [d.id, ...stops.filter((s) => s.dateId === d.id).map((s) => s.id), ...(photosOfDate.get(d.id) ?? []).map((s) => s.id)])
  }

  const texts = new Map<string, { text: string; parent: string | null }>()
  for (const m of messages) texts.set(m.id, { text: m.text, parent: null })
  for (const m of memos) texts.set(m.id, { text: m.text, parent: m.dateId })

  return {
    ok: true,
    ledger: {
      month: options.month,
      timeBands: options.timeBands,
      facts,
      shown: new Set(facts.slice(0, FACT_LIST_MAX).map((f) => f.id)),
      dates: Object.fromEntries([...dOf].map(([date, id]) => [id, date])),
      times: Object.fromEntries(timed.map((r, i) => [`t${i + 1}`, r.minute])),
      refs,
      scopes,
      texts,
      placeNames: sorted([
        ...placeOf.values(),
        ...dates.flatMap((d) => d.source.stops.flatMap((s) => s.placeName?.trim() || [])),
        ...(source.setlog ?? []).flatMap((s) => s.placeName?.trim() || []),
      ]),
    },
  }
}

// ---------------------------------------------------------------------------
// 사실 묶음마다
// ---------------------------------------------------------------------------

function byPlace(visits: readonly Visit[]): Map<string, Visit[]> {
  const out = new Map<string, Visit[]>()
  for (const v of visits) out.set(v.place, [...(out.get(v.place) ?? []), v])
  return out
}

/** 가장 늦은 사진들(같은 시각이면 모두). 새벽 사진이 있거나 시각을 아는 사진이 없으면 없음. */
function latestShots(shots: readonly Shot[]): { minute: number; list: Shot[] } | null {
  const known = shots.flatMap((s) => (s.minute === null ? [] : [{ s, minute: s.minute }]))
  if (known.length === 0 || known.some((k) => k.minute < SMALL_HOURS_END)) return null
  const minute = Math.max(...known.map((k) => k.minute))
  return { minute, list: known.filter((k) => k.minute === minute).map((k) => k.s) }
}

function placeDrafts(visits: readonly Visit[], options: LedgerOptions): Draft[] {
  const out: Draft[] = []
  const groups = byPlace(visits)
  const ranking: { place: string; days: string[]; list: Visit[] }[] = []
  for (const [place, list] of groups) {
    const days = sorted(list.map((v) => v.date))
    ranking.push({ place, days, list })
    // 한 번 간 곳의 사실은 뒤로 - 여러 번 간 곳이 60개 안에 먼저 든다
    const late = days.length === 1 ? 20 : 0
    const subjects: FactSubject[] = [{ kind: 'place', anyOf: [place] }]
    const visitIds = (vs: readonly Visit[]): string[] => vs.flatMap((v) => [v.dateId, v.stopId])
    const add = (kind: string, tier: number, d: Pick<Draft, 'name' | 'value' | 'evidence' | 'dates'> & Partial<Draft>): void => {
      out.push({ subjects, weight: days.length, ...d, key: `${kind}|${place}`, tier: tier + late })
    }
    add('visitDays', 2, { name: `${place}에 간 날 수`, value: { kind: 'count', n: days.length, unit: '날' }, evidence: visitIds(list), dates: days })

    // 때 - 그 날짜에 찍힌 사진 · 정류장 시각
    const moments = list.flatMap((v) => [
      ...(v.pastMidnight || v.minute === null ? [] : [{ v, id: v.stopId, minute: v.minute }]),
      ...v.shots.flatMap((s) => (s.minute === null || s.date !== v.date ? [] : [{ v, id: s.id, minute: s.minute }])),
    ])
    const timedDays = new Set(moments.map((m) => m.v.date))
    const everyDayTimed = days.every((d) => timedDays.has(d))
    const daysWhere = (kind: string, tier: number, label: string, hit: (m: (typeof moments)[number]) => boolean): void => {
      if (!everyDayTimed) return
      const got = moments.filter(hit)
      const on = sorted(got.map((m) => m.v.date))
      if (on.length > 0) add(kind, tier, { name: `${label} ${place}에 간 날 수`, value: { kind: 'count', n: on.length, unit: '날' }, evidence: got.flatMap((m) => [m.v.dateId, m.id]), dates: on })
    }
    daysWhere('afterDark', 3, '해 진 뒤', (m) => isAfterDark(m.v.date, m.minute))
    for (const label of new Set(options.timeBands.map((b) => b.label))) {
      daysWhere(`band:${label}`, 9, `${label}에`, (m) => clockText(m.minute, options.timeBands).startsWith(`${label} `))
    }

    const taken = new Map(list.flatMap((v) => v.shots.map((s) => [s.id, s] as const)))
    if (taken.size > 0) {
      add('photos', 6, {
        name: `${place}에서 찍은 사진 수`, captionLabel: `${place} 사진`, value: { kind: 'count', n: taken.size, unit: '장' },
        evidence: [...taken.keys()], dates: [...taken.values()].map((s) => s.date),
      })
      const last = latestShots([...taken.values()])
      if (last !== null) {
        add('latestPhoto', 8, {
          name: `${place}에서 찍은 가장 늦은 사진의 시각(${sorted(last.list.map((s) => s.date)).map(dateText).join(' · ')})`,
          value: { kind: 'clock', minute: last.minute }, evidence: last.list.map((s) => s.id), dates: last.list.map((s) => s.date), superlative: true,
        })
      }
    }

    const onDay = (day: string): Visit[] => list.filter((v) => v.date === day)
    const dayFact = (kind: string, name: string, day: string): void => add(kind, 7, { name, value: { kind: 'date', date: day }, evidence: visitIds(onDay(day)), dates: [day] })
    if (days.length === 1) dayFact('onlyDay', `${place}에 간 날`, days[0])
    else {
      dayFact('firstDay', `이달 ${place}에 처음 간 날`, days[0])
      dayFact('lastDay', `이달 ${place}에 마지막으로 간 날`, days[days.length - 1])
    }
    let run = [days[0]]
    let best = run
    for (let i = 1; i < days.length; i += 1) {
      const [from, to] = [days[i - 1], days[i]]
      const gap = dayNo(to) - dayNo(from)
      add(`gap:${from}`, 11, {
        name: `${dateText(from)}에 간 ${place}${pickJosa(place, ['을', '를'])} ${dateText(to)}에 다시 가기까지`,
        subjects: [...subjects, { kind: 'date', anyOf: [from, to] }],
        value: { kind: 'days', n: gap }, evidence: visitIds([...onDay(from), ...onDay(to)]), dates: [from, to],
      })
      run = gap === 1 ? [...run, to] : [to]
      if (run.length > best.length) best = run
    }
    if (best.length > 1) {
      add('run', 10, { name: `${place}에 가장 길게 연달아 간 날 수`, value: { kind: 'count', n: best.length, unit: '날' }, evidence: best.flatMap((d) => visitIds(onDay(d))), dates: best, superlative: true })
    }
  }

  ranking.sort((a, b) => b.days.length - a.days.length || cmp(a.place, b.place))
  const [first, second] = ranking
  if (first !== undefined && first.days.length > 1 && first.days.length > (second?.days.length ?? 0)) {
    out.push({
      key: 'topPlace', name: '이달 가장 자주 간 곳', subjects: [], value: { kind: 'place', name: first.place }, superlative: true,
      evidence: first.list.flatMap((v) => [v.dateId, v.stopId]), dates: first.days, tier: 1, weight: 0,
    })
  }
  return out
}

/** 달 전체의 사실이 고른 기사의 사실을 밀어내지 않게 - 앞자리에 둘 수. */
const FOCUS_HEAD_MAX = 30
const MONTH_KINDS: ReadonlySet<string> = new Set(['topPlace', 'dateCount', 'dateDays', 'photoCount', 'memoCount', 'placeCount', 'talkDays', 'latestPhoto', 'received', 'word'])

/**
 * 글쓰기의 차례: ① 꼭 있어야 하는 것(가장 자주 간 곳의 날 수 · 해 진 뒤 · 사진 수 · 가장 늦은 사진, 둘째로 자주 간 곳의 날 수, 두 곳의 앞뒤, 센 낱말)과 달 전체의 센 값,
 * 여러 번 간 곳의 센 값 → ② 고른 기사의 정류장과 날의 사실 → ③ 나머지 → 맨 뒤에 "다시 가기까지 며칠". 같은 단계 안은 원래 차례다.
 */
function focusOrder(drafts: readonly Draft[], focus: LedgerFocus): Draft[] {
  const kindOf = (d: Draft): string => d.key.split(/[|:]/)[0]
  const rest = (d: Draft): string => d.key.slice(d.key.indexOf('|') + 1)
  const [first, second] = drafts.filter((d) => kindOf(d) === 'visitDays').map(rest)
  const pair = drafts.find((d) => ['aThenB', 'bThenA'].includes(kindOf(d)) && d.subjects.some((s) => s.anyOf.includes(first)))
  const must = (d: Draft): boolean =>
    d === pair || (MONTH_KINDS.has(kindOf(d)) && (kindOf(d) !== 'latestPhoto' || !d.key.includes('|')))
    || (rest(d) === first && ['visitDays', 'afterDark', 'photos', 'latestPhoto'].includes(kindOf(d))) || (rest(d) === second && kindOf(d) === 'visitDays')
  // 한 번 간 곳은 뒤 단계(20을 더한 값)에 있다
  const often = (d: Draft): boolean => d.tier <= 6 || (kindOf(d) === 'latestPhoto' && d.tier < 20)
  const musts = drafts.filter(must)
  const head = new Set([...musts, ...drafts.filter((d) => !must(d) && often(d)).slice(0, Math.max(0, FOCUS_HEAD_MAX - musts.length))])
  const day = new Map(focus.dates.map((d, i) => [d, i] as const))
  const places = new Set(drafts.filter((d) => kindOf(d) === 'visitDays' && d.evidence.some((id) => focus.stopIds.has(id))).map(rest))
  const near = (d: Draft): number | null => {
    if (kindOf(d) === 'stopSpan') return focus.stopIds.has(rest(d)) ? 0 : null
    if (['firstDay', 'lastDay'].includes(kindOf(d))) return places.has(rest(d)) ? 1 : null
    const at = ['dayFirst', 'dayLast', 'daySpan'].includes(kindOf(d)) ? day.get(rest(d)) : undefined
    return at === undefined ? null : 2 + at
  }
  const step = (d: Draft): readonly [number, number] => (head.has(d) ? [1, 0] : near(d) !== null ? [2, near(d) as number] : kindOf(d) === 'gap' ? [4, 0] : [3, 0])
  return drafts.map((d, i) => ({ d, i, at: step(d) })).sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.i - b.i).map((x) => x.d)
}

/** 정류장마다 그곳에서 찍은 첫 사진과 마지막 사진 사이. 머문 시간이 아니다 - 사진을 찍은 동안일 뿐이라 이름도 그렇게 적는다. */
function stopSpanDrafts(visits: readonly Visit[]): Draft[] {
  return visits.flatMap((v): Draft[] => {
    const known = v.shots.flatMap((s) => (s.minute === null ? [] : [{ id: s.id, date: s.date, minute: s.minute }])).sort((a, b) => a.minute - b.minute || cmp(a.id, b.id))
    if (known.length < 2 || known.some((k) => k.date !== v.date || k.minute < SMALL_HOURS_END)) return []
    const [first, end] = [known[0], known[known.length - 1]]
    if (first.minute === end.minute) return []
    // 같은 날 두 번 들른 곳은 몇 번째인지까지 적어야 어느 쪽의 사진인지 갈린다
    const sameDay = visits.filter((x) => x.date === v.date && x.place === v.place).sort(visitOrder)
    const which = sameDay.length > 1 ? ` ${sameDay.indexOf(v) + 1}번째 들른` : ''
    return [{
      key: `stopSpan|${v.stopId}`, name: `${dateText(v.date)}${which} ${v.place}에서 찍은 첫 사진과 마지막 사진 사이`,
      subjects: [{ kind: 'place', anyOf: [v.place] }, { kind: 'topic', anyOf: ['사진'] }, { kind: 'date', anyOf: [v.date] }],
      value: { kind: 'minutes', n: end.minute - first.minute }, evidence: [v.stopId, first.id, end.id], dates: [v.date], tier: 12, weight: known.length,
    }]
  })
}

/** 같은 날 간 두 곳. 앞뒤는 그날 처음 들른 정류장의 차례로 본다. */
function pairDrafts(visits: readonly Visit[]): Draft[] {
  const out: Draft[] = []
  const places = [...byPlace(visits)].map(([place, list]) => ({ place, list, days: new Set(list.map((v) => v.date)) })).filter((p) => p.days.size >= PAIR_MIN_DAYS).sort((a, b) => cmp(a.place, b.place))
  for (let i = 0; i < places.length; i += 1) {
    for (let j = i + 1; j < places.length; j += 1) {
      const [a, b] = [places[i], places[j]]
      const both = sorted([...a.days].filter((d) => b.days.has(d)))
      if (both.length === 0) continue
      const order = { ab: [] as string[], ba: [] as string[] }
      for (const day of both) {
        const rank = (list: readonly Visit[]): Visit => list.filter((v) => v.date === day).sort(visitOrder)[0]
        const diff = visitOrder(rank(a.list), rank(b.list))
        // 데이트 둘에 나뉘어 있고 시각까지 같으면 앞뒤를 모른다
        if (diff !== 0) (diff < 0 ? order.ab : order.ba).push(day)
      }
      const add = (key: string, name: string, days: readonly string[], tier: number): void => {
        if (days.length === 0) return
        out.push({
          key, name, subjects: [{ kind: 'place', anyOf: [a.place] }, { kind: 'place', anyOf: [b.place] }], value: { kind: 'count', n: days.length, unit: '날' },
          evidence: [...a.list, ...b.list].filter((v) => days.includes(v.date)).flatMap((v) => [v.dateId, v.stopId]), dates: days, tier: days.length === 1 ? 13 : tier, weight: days.length,
        })
      }
      const pair = `${a.place}|${b.place}`
      add(`sameDay|${pair}`, `${a.place}${pickJosa(a.place, ['과', '와'])} ${b.place}에 같은 날 간 날 수`, both, 4)
      add(`aThenB|${pair}`, `${a.place}에 간 뒤 같은 날 ${b.place}에도 간 날 수`, order.ab, 4)
      add(`bThenA|${pair}`, `${b.place}에 간 뒤 같은 날 ${a.place}에도 간 날 수`, order.ba, 4)
    }
  }
  return out
}

/** 하루의 사실 - 들른 곳 수 · 정류장마다 사진 수 · 그날의 사진 수. */
function dayDrafts(dates: readonly LedgerDate[], visits: readonly Visit[], photosOfDate: ReadonlyMap<string, readonly Shot[]>, withPhotos: boolean): Draft[] {
  return dates.flatMap((d): Draft[] => {
    const day = d.source.dateOn
    const mine = visits.filter((v) => v.dateId === d.id).sort(visitOrder)
    const base = { dates: [day], weight: 0 }
    const out: Draft[] = []
    // 이름 없는 곳이나 두 번 들른 곳이 있으면 몇 곳인지 알 수 없다 - 틀린 수보다 없는 수가 낫다
    if (mine.length > 0 && mine.length === d.source.stops.length && new Set(mine.map((v) => v.place)).size === mine.length) {
      out.push({ ...base, key: `dayStops|${d.id}`, name: '이날 들른 곳 수', subjects: [{ kind: 'topic', anyOf: ['곳'] }], value: { kind: 'count', n: mine.length, unit: '곳' }, evidence: [d.id, ...mine.map((v) => v.stopId)], tier: 1 })
    }
    if (!withPhotos) return out
    mine.forEach((v, i) => {
      if (v.shots.length === 0) return
      const same = mine.filter((x) => x.place === v.place)
      const which = same.length > 1 ? `${same.indexOf(v) + 1}번째 들른 ` : ''
      out.push({ ...base, key: `stopPhotos|${v.stopId}`, name: `${which}${v.place}에서 찍은 사진 수`, subjects: [{ kind: 'place', anyOf: [v.place] }, { kind: 'topic', anyOf: ['사진'] }], value: { kind: 'count', n: v.shots.length, unit: '장' }, evidence: [v.stopId, ...v.shots.map((s) => s.id)], tier: 2, weight: -i })
    })
    const all = photosOfDate.get(d.id) ?? []
    if (all.length > 0) out.push({ ...base, key: `dayPhotos|${d.id}`, name: '이날 데이트의 사진 수', subjects: [{ kind: 'topic', anyOf: ['사진'] }], value: { kind: 'count', n: all.length, unit: '장' }, evidence: [d.id, ...all.map((s) => s.id)], tier: 3 })
    return out
  })
}

function visitOrder(x: Visit, y: Visit): number {
  if (x.dateId === y.dateId) return x.seq - y.seq
  return x.minute === null || y.minute === null ? 0 : x.minute - y.minute
}

function photoDayDrafts(shots: readonly Shot[], options: LedgerOptions): Draft[] {
  const out: Draft[] = []
  const last = latestShots(shots)
  if (last !== null) {
    const on = sorted(last.list.map((s) => s.date))
    out.push({
      key: 'latestPhoto', name: `이달 가장 늦은 사진의 시각(${on.map(dateText).join(' · ')})`, subjects: [{ kind: 'topic', anyOf: ['사진'] }],
      value: { kind: 'clock', minute: last.minute }, evidence: last.list.map((s) => s.id), dates: on, superlative: true, tier: 5, weight: 0,
    })
  }
  for (const day of sorted(shots.map((s) => s.date))) {
    const known = shots.flatMap((s) => (s.date === day && s.minute !== null ? [{ id: s.id, minute: s.minute }] : [])).sort((a, b) => a.minute - b.minute || cmp(a.id, b.id))
    if (known.length < 2) continue
    const [first, end] = [known[0], known[known.length - 1]]
    const add = (kind: string, name: string, value: FactValue, evidence: readonly string[]): void => {
      out.push({
        key: `${kind}|${day}`, name: `${dateText(day)} ${name}`, subjects: [{ kind: 'topic', anyOf: ['사진'] }, { kind: 'date', anyOf: [day] }],
        value, evidence, dates: [day], tier: 12, weight: known.length,
      })
    }
    const smallHours = first.minute < SMALL_HOURS_END
    if (!smallHours) add('dayFirst', '첫 사진의 시각', { kind: 'clock', minute: first.minute }, [first.id])
    add('dayLast', '마지막 사진의 시각', { kind: 'clock', minute: end.minute }, [end.id])
    if (!smallHours && end.minute > first.minute) add('daySpan', '첫 사진과 마지막 사진 사이', { kind: 'minutes', n: end.minute - first.minute }, [first.id, end.id])
  }
  return out
}

function totalDrafts(
  dates: readonly LedgerDate[],
  visits: readonly Visit[],
  shots: readonly Shot[],
  memos: readonly { id: string; date: string }[],
  messages: readonly { id: string; date: string; speaker: string }[],
): Draft[] {
  const speakers = new Map<string, Set<string>>()
  for (const m of messages) speakers.set(m.date, (speakers.get(m.date) ?? new Set()).add(m.speaker))
  const talked = sorted([...speakers].filter(([, s]) => s.size > 1).map(([d]) => d))
  const dateIds = dates.map((d) => d.id)
  const dateDays = sorted(dates.map((d) => d.source.dateOn))
  const total = (key: string, name: string, n: number, unit: CountUnit, topic: string[], evidence: readonly string[], on: readonly string[]): Draft[] =>
    n === 0 ? [] : [{ key, name, value: { kind: 'count', n, unit }, subjects: [{ kind: 'topic', anyOf: topic }], evidence, dates: on, tier: 5, weight: 0 }]
  return [
    ...total('dateCount', '데이트 수', dateIds.length, '번', ['데이트'], dateIds, dateDays),
    ...total('dateDays', '데이트한 날 수', dateDays.length, '날', ['데이트', '데이트한'], dateIds, dateDays),
    ...total('photoCount', '각자의 하루를 뺀 사진 수', shots.length, '장', ['사진'], shots.map((s) => s.id), shots.map((s) => s.date)),
    ...total('memoCount', '데이트에 남긴 메모 수', memos.length, '개', ['메모'], memos.map((m) => m.id), memos.map((m) => m.date)),
    ...total('placeCount', '이름을 적어 둔 간 곳 수', byPlace(visits).size, '곳', ['곳', '장소'], visits.flatMap((v) => [v.dateId, v.stopId]), visits.map((v) => v.date)),
    ...total('talkDays', '글로 대화가 오간 날 수', talked.length, '날', ['대화', '메시지'], messages.filter((m) => talked.includes(m.date)).map((m) => m.id), talked),
  ]
}

function wordDrafts(messages: readonly { id: string; date: string; minute: number; text: string }[], words: readonly string[]): Draft[] {
  return sorted(words.map((w) => w.trim()).filter((w) => w !== '')).flatMap((word): Draft[] => {
    const hits = messages.filter((m) => findMentions(m.text, word).length > 0)
    if (hits.length === 0) return []
    const label = `‘${word}’${pickJosa(word, ['이', '가'])}`
    const first = sorted(hits.map((m) => m.date))[0]
    const subjects: FactSubject[] = [{ kind: 'word', anyOf: [word] }]
    return [
      {
        key: `word|${word}`, name: `${label} 나온 메시지 수`, captionLabel: `대화 속 ${label} 나온 메시지`, subjects, value: { kind: 'count', n: hits.length, unit: '개' },
        evidence: hits.map((m) => m.id), dates: hits.map((m) => m.date), tier: 3, weight: hits.length,
      },
      { key: `wordFirst|${word}`, name: `이달 ${label} 처음 나온 날`, subjects, value: { kind: 'date', date: first }, evidence: hits.filter((m) => m.date === first).map((m) => m.id), dates: [first], tier: 7, weight: hits.length },
    ]
  })
}

function receivedDrafts(received: LedgerOptions['received'], messageIds: readonly string[]): Draft[] {
  if (received === undefined) return []
  return received.names.flatMap((name, i): Draft[] => {
    const n = i === 0 ? received.a : received.b
    if (n === 0) return []
    return [{ key: `received|${i === 0 ? 'a' : 'b'}`, name: `${name}${pickJosa(name, ['이', '가'])} 받은 답장의 몫`, subjects: [{ kind: 'person', anyOf: [name] }, { kind: 'topic', anyOf: ['답장'] }], value: { kind: 'count', n, unit: '%' }, evidence: messageIds, dates: [], tier: 6, weight: 0 }]
  })
}

// ---------------------------------------------------------------------------
// ⑤ 목록 · 사실 줄
// ---------------------------------------------------------------------------

/** AI에게 보여 줄 목록 - "f12 | 한강에 간 날 수 | 아홉 날". */
export function factListText(ledger: FactLedger): string {
  return ledger.facts
    .filter((f) => ledger.shown.has(f.id))
    .map((f) => `${f.id} | ${f.name} | ${factValueText(f, 'body', ledger.timeBands)}`)
    .join('\n')
}

const captionOf = (ledger: FactLedger, f: Fact): string => `${f.captionLabel} ${factValueText(f, 'caption', ledger.timeBands)}`

/**
 * 부제(N2) - "12월, 해 진 뒤 한강에 간 날 5번". 기사 근거와 가장 많이 겹치는 사실 하나(같으면 더 좁은 사실 → 목록 순서).
 * 달 전체의 수는 어느 기사와도 겹치므로 쓰지 않는다. 맞는 사실이 없으면 null.
 */
export function subtitleFactLine(ledger: FactLedger, evidence: readonly string[]): string | null {
  const mine = new Set(evidence)
  let best: { f: Fact; overlap: number } | null = null
  for (const f of ledger.facts) {
    if (!ledger.shown.has(f.id) || f.value.kind !== 'count' || f.value.n < 2 || !f.subjects.some((s) => s.kind === 'place' || s.kind === 'word')) continue
    const overlap = f.evidence.filter((id) => mine.has(id)).length
    if (overlap > 0 && (best === null || overlap > best.overlap || (overlap === best.overlap && f.evidence.length < best.f.evidence.length))) best = { f, overlap }
  }
  return best === null ? null : `${Number(ledger.month.slice(5, 7))}월, ${captionOf(ledger, best.f)}`
}

const EVIDENCE_LINE_DATES = 3
const EVIDENCE_LINE_FACTS = 2

/**
 * 첫 기사의 근거 줄 - 그 기사에 실제로 쓴 번호(`usedIds` - `d` · `f`)의 날짜와 수. "12.09 · 12.12 강가 사진 14장 · 대화 속 ‘무서운 이야기’가 나온 메시지 8개".
 * 날짜는 앞의 셋 + "외 n일", 수는 쓴 차례로 둘. 날짜 바로 뒤에 붙는 수는 **그 날짜들에서 센 것일 때만** 붙이고, 아니면 " · "로 뗀다.
 */
export function evidenceFactLine(ledger: FactLedger, usedIds: readonly string[]): string | null {
  const used = [...new Set(usedIds)].flatMap((id) => ledger.facts.find((f) => f.id === id) ?? [])
  const dates = sorted([...usedIds.flatMap((id) => ledger.dates[id] ?? []), ...used.flatMap((f) => (f.value.kind === 'date' ? [f.value.date] : []))])
  const counts = used.filter((f) => f.value.kind === 'count').slice(0, EVIDENCE_LINE_FACTS)
  const more = dates.length - EVIDENCE_LINE_DATES
  const dateLine = dates.slice(0, EVIDENCE_LINE_DATES).map((d) => `${d.slice(5, 7)}.${d.slice(8, 10)}`).join(' · ') + (more > 0 ? ` 외 ${more}일` : '')
  const countLine = counts.map((f) => captionOf(ledger, f)).join(' · ')
  if (dateLine === '' || countLine === '') return dateLine || countLine || null
  return `${dateLine}${counts[0].dates.join() === dates.join() ? ' ' : ' · '}${countLine}`
}

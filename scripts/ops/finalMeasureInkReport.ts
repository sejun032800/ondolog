/**
 * 12월 재현(I3)의 분석표 - 순수 함수(파일 0 · LLM 0). 입력은 회차 기록(`finalMeasureInk.ts`)과 렌더가 적은 지면의 글자(`final_measure_render.py`의 `facts.json`).
 *
 * 세는 일은 모두 `dec2026_raw.json`에서 따로 한다 - 생성 코드 · 노트를 짜는 코드의 셈을 부르지 않는다(R221-6). 재료는 지어낸 것이라 원문을 적어도 된다.
 */
import type { DecVolumeRaw } from './fixtures/dec2026/volume.ts'
import { TEST_VALUES, photoFiles } from './fixtures/dec2026/volume.ts'
import type { CostGroup, LedgerPage, RoundResult, RoundState } from './finalMeasureInk.ts'

/** [자리 이름, 견본 번호, 글자, 고정 글자인가] */
export type Cell = readonly [string, string, string, boolean]
export interface PageFact { readonly n: number; readonly stem: string; readonly cells: readonly Cell[]; readonly photos: readonly string[]; readonly text: string; readonly fonts?: readonly string[] }
export interface LeftOut { readonly file: string; readonly slot: string; readonly why: string; readonly value: string }
export interface RenderSummary { readonly stopped: string | null; readonly pages?: number; readonly pdfMb?: number; readonly facts?: readonly string[]; readonly reductions?: readonly string[]; readonly placement?: { readonly empty: readonly { slot: string; why: readonly string[] }[] } | null; readonly settled?: unknown }
export type Samples = Readonly<Record<string, string | readonly string[]>>
export interface RoundInput {
  readonly round: number
  readonly state: RoundState | null
  readonly result: RoundResult | null
  readonly pages: readonly PageFact[] | null
  readonly leftOut: readonly LeftOut[] | null
  readonly summary: RenderSummary | null
}
/** ok = null은 "판정하지 않음"(재료의 셈이 없거나 이번 글에 나오지 않음). */
export interface Check { readonly what: string; readonly printed: string; readonly counted: string; readonly ok: boolean | null; readonly note?: string }

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Json : {})
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v as Json[] : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
/** 글자만 견준다 - 빈칸과 따옴표의 꼴은 지면이 바꾼다. */
export const flat = (s: string): string => s.normalize('NFC').replace(/[\s“”"‘’'\u200b\ufe0f]/g, '')
const row = (what: string, printed: unknown, counted: unknown, note?: string): Check => ({ what, printed: String(printed), counted: String(counted), ok: String(printed) === String(counted), ...(note === undefined ? {} : { note }) })
const cellsOf = (pages: readonly PageFact[], stem: RegExp): Cell[] => pages.filter((p) => stem.test(p.stem)).flatMap((p) => p.cells)
const payloadOf = (r: RoundResult | null, type: string): Json => obj(obj(r?.corners.find((c) => c.corner_type === type)?.content).payload)
const onPages = (pages: readonly PageFact[], stem: RegExp, texts: readonly string[]): number => {
  const all = flat(pages.filter((p) => stem.test(p.stem)).map((p) => p.text).join(' '))
  return texts.filter((t) => all.includes(flat(t))).length
}
const md = (iso: string): string => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`

// ---------------------------------------------------------------------------
// 3쪽 - 발행 노트
// ---------------------------------------------------------------------------

/** 재료 파일에서 센 "모은 양". */
export function collectedOf(raw: DecVolumeRaw): Record<string, number> {
  const guest = raw.guest.responses as unknown as { cheer: string; answers: { text: string }[] }[]
  const weekOf = (at: string): number => Math.floor((Date.parse(`${at.slice(0, 10)}T00:00:00Z`) / 86_400_000 + 3) / 7)   // 월요일에 시작하는 주
  return {
    데이트: raw.dates.length,
    메모: raw.dates.reduce((n, d) => n + d.stops.reduce((m, s) => m + s.userNotes.length, 0), 0),
    '성격 정보': (['A', 'B'] as const).filter((k) => Object.keys(raw.personality[k]?.answers ?? {}).length === 5).length,
    '각자의 하루': raw.setlog.length,
    '게스트 글': guest.reduce((n, g) => n + g.answers.filter((a) => a.text !== '').length + (g.cheer === '' ? 0 : 1), 0),
    '부록 사진': raw.photos.length - raw.setlog.length,
    사진: raw.photos.length,
    대화: raw.messages.length,
    '우리 사이 답': raw.interview.reduce((n, r) => n + r.questions.reduce((m, q) => m + Object.values(q.answers).length + Object.values(q.guesses).length, 0), 0),
    '대화가 오간 주': new Set(raw.messages.map((m) => weekOf(m.at))).size,
  }
}

const notes = (raw: DecVolumeRaw): { text: string; date: string }[] => raw.dates.flatMap((d) => d.stops.flatMap((s) => (s.userNotes as unknown as { text: string }[]).map((n) => ({ text: n.text, date: d.dateOn }))))
const printedDates = (raw: DecVolumeRaw, pages: readonly PageFact[]): DecVolumeRaw['dates'] => {
  const text = pages.filter((p) => p.stem.startsWith('da-')).map((p) => p.text).join(' ')
  return raw.dates.filter((d) => text.includes(d.dateOn.replace(/-/g, '.')))
}
/** 대화에서 인용한 말 - 다정한 말들의 말, 이달의 우리의 인용 칸(한 칸에 두 말이 들어가기도 한다), 기사 글 안의 ‘…’ 가운데 메시지와 글자가 같은 것. */
function quotedMessages(raw: DecVolumeRaw, pages: readonly PageFact[]): Set<string> {
  const quotes = [...cellsOf(pages, /^sweet-words/).filter((c) => c[0] === '.text'), ...cellsOf(pages, /^tm-/).filter((c) => /quote\.text$/.test(c[0]))].map((c) => c[2])
  quotes.push(...cellsOf(pages, /^tm-/).filter((c) => !/quote/.test(c[0])).flatMap((c) => [...c[2].matchAll(/‘([^’]+)’/g)].map((m) => m[1])))
  const found = new Set<string>()
  for (const q of quotes) {
    const parts = q.includes('“') ? [...q.matchAll(/“([^”]+)”/g)].map((m) => m[1]) : [q]
    for (const p of parts) {
      const hit = raw.messages.find((m) => flat(m.text) === flat(p))
      if (hit !== undefined) found.add(hit.id)
    }
  }
  return found
}

interface NoteRow { label: string; collected: string; used: string; used2: string; usedPre: string; collectedPre: string }
function noteRows(pages: readonly PageFact[]): NoteRow[] {
  const rows: NoteRow[] = []
  for (const [slot, , text] of cellsOf(pages, /^note$/)) {
    if (slot === '.label') rows.push({ label: text, collected: '', used: '', used2: '', usedPre: '', collectedPre: '' })
    const last = rows[rows.length - 1]
    const key = slot.slice(1)
    if (last !== undefined && ['collected', 'used', 'used2', 'usedPre', 'collectedPre'].includes(key)) Object.assign(last, { [key]: text })
  }
  return rows
}

/** 3쪽의 수를 하나씩 재료의 셈 · 지면에 놓인 것의 셈과 견준다. 하나라도 다르면 그 회차는 재현 실패다. */
export function noteChecks(raw: DecVolumeRaw, expected: Json, result: RoundResult | null, pages: readonly PageFact[]): Check[] {
  const collected = collectedOf(raw)
  const want = obj(expected['발행노트_모은양'])
  const rows = noteRows(pages)
  const dates = printedDates(raw, pages)
  const memos = onPages(pages, /^da-/, notes(raw).map((n) => n.text))
  const placed = new Set(pages.flatMap((p) => p.photos))
  const setlog = onPages(pages, /^setlog-side/, raw.setlog.flatMap((s) => (s.text === null ? [] : [s.text])))
  const guest = (raw.guest.responses as unknown as { cheer: string; answers: { text: string }[] }[]).flatMap((g) => [...g.answers.map((a) => a.text), g.cheer])
  const own = raw.interview.flatMap((r) => r.questions.flatMap((q) => [...Object.values(q.answers), ...Object.values(q.guesses)]))
  const seenAnswers = cellsOf(pages, /^interview/).filter((c) => c[0] === '.own' || c[0] === '.predictedByPartner').filter((c) => own.some((t) => flat(t) === flat(c[2]))).length
  const weeks = new Set(pages.filter((p) => p.stem === 'league-cards').flatMap((p) => p.text.match(/\bW\d\b/g) ?? [])).size
  const personal = pages.some((p) => /^(dna|rough)/.test(p.stem))
  const used: Record<string, number> = {
    데이트: dates.length, 메모: memos, '성격 정보': personal ? collected['성격 정보'] : 0, '각자의 하루': setlog, '게스트 글': onPages(pages, /^guest/, guest),
    '부록 사진': new Set(pages.filter((p) => p.stem === 'appendix-postcards').flatMap((p) => p.photos)).size,
    사진: placed.size, 대화: quotedMessages(raw, pages).size, '우리 사이 답': seenAnswers, '대화가 오간 주': weeks,
  }
  const out: Check[] = []
  for (const [label, n] of Object.entries(collected)) {
    const r = rows.find((x) => x.label === label)
    if (r === undefined) { out.push({ what: `${label} - 줄`, printed: '없음', counted: String(n), ok: false }); continue }
    out.push(row(`${label} - 모은 양`, r.collected, n))
    out.push(row(`${label} - 실은 양`, r.used, used[label], label === '대화' ? '인용한 메시지의 수 - 기사 글 안에 옮긴 말도 센다' : undefined))
    const file = want[label.replace(/ /g, '')]
    if (file !== undefined) out.push(row(`${label} - 기대값 파일과 재료의 셈`, n, file))
  }
  const extra = rows.filter((r) => collected[r.label] === undefined)
  for (const r of extra) out.push({ what: `${r.label} - 모르는 줄`, printed: `${r.collected} / ${r.used}`, counted: '셀 뜻을 모름', ok: false })
  const appendix = rows.find((r) => r.label === '부록 사진')
  if (appendix !== undefined) out.push(row('부록 사진 - 달력', appendix.used2 === '' ? 0 : appendix.used2, new Set(pages.filter((p) => p.stem === 'appendix-calendar').flatMap((p) => p.photos)).size))
  const chat = rows.find((r) => r.label === '대화가 오간 주')
  if (chat !== undefined) out.push(row('대화가 오간 주 - "N주 중"', /^(\d+)주 중/.exec(chat.collectedPre)?.[1] ?? '없음', 5, '12월에 걸친 주(월요일 시작)의 수'))

  // "싣지 않은 것" = 모은 양 - 실은 양
  const lines = cellsOf(pages, /^note$/).filter((c) => c[0] === '@note.notUsed').map((c) => c[2])
  const lineOf = (head: string): string => lines.find((l) => l.startsWith(head)) ?? ''
  const num = (text: string, re: RegExp): number => Number(re.exec(text)?.[1] ?? 0)
  const archive = lineOf('데이트 아카이브')
  out.push(row('싣지 않은 데이트', num(archive, /데이트 (\d+)/), collected.데이트 - used.데이트))
  out.push(row('싣지 않은 사진', num(archive, /사진 (\d+)장/), collected.사진 - used.사진))
  out.push(row('싣지 않은 메모', num(archive, /메모 (\d+)개/), collected.메모 - used.메모))
  const gone = raw.dates.filter((d) => !dates.includes(d))
  out.push(row('싣지 않은 장소', num(archive, /장소 (\d+)곳/), new Set(gone.flatMap((d) => d.stops.map((s) => s.placeName))).size, '싣지 않은 데이트에서 들른 곳의 이름 수. 실은 데이트에 또 나온 곳(빨간 문 북카페)도 센다'))
  const ofRows = (head: string, all: number, shown: number, re: RegExp, what: string): void => {
    const m = re.exec(lineOf(head))
    if (m !== null || shown < all) out.push(row(what, m === null ? '줄이 없음' : `${m[1]} 중 ${m[2]}`, `${all} 중 ${shown}`))
  }
  ofRows('각자의 하루', collected['각자의 하루'], used['각자의 하루'], /기록 (\d+)건 중 (\d+)건/, '싣지 않은 것 - 각자의 하루')
  ofRows('우리 사이', raw.interview.length, new Set(cellsOf(pages, /^interview/).filter((c) => c[0] === '@iv.roundRange').map((c) => /^(\d+)회차/.exec(c[2])?.[1])).size, /(\d+)회차 중 (\d+)회차/, '싣지 않은 것 - 우리 사이 회차')
  const league = arr(payloadOf(result, 'league_monthly').statChanges)
  const told = cellsOf(pages, /^league-report/).filter((c) => c[0] === '.explanation').length
  ofRows('연애리그', league.length, told, /해설 (\d+)개 중 (\d+)개/, '싣지 않은 것 - 연애리그 변동 해설')
  const known = ['데이트 아카이브', '각자의 하루', '우리 사이', '연애리그']
  for (const l of lines.filter((x) => !known.some((k) => x.startsWith(k)))) out.push({ what: `싣지 않은 것 - ${l.split(' — ')[0]}`, printed: l, counted: '재료로는 셀 수 없음(지면의 상한 때문에 뺀 수)', ok: null })
  return out
}

// ---------------------------------------------------------------------------
// 31쪽의 일곱 값 · 29쪽의 이모지
// ---------------------------------------------------------------------------

const percent = (a: number, b: number): number => Math.round((a / b) * 100)
export function matchChecks(expected: Json, pages: readonly PageFact[]): Check[] {
  const want = obj(expected['31쪽_한달'])
  const text = pages.find((p) => p.stem === 'league-report')?.text ?? ''
  const got = (re: RegExp): string => { const m = re.exec(text); return m === null ? '없음' : m.slice(1).filter((x) => x !== undefined).join(' : ') }
  const two = (key: string): [number, number] => { const v = obj(want[key]); return [Number(v.A), Number(v.B)] }
  const [a, b] = two('점유율')
  const night = (k: 'A' | 'B'): string => /= (\d+)%/.exec(str(obj(want['늦은밤'])[k]))?.[1] ?? ''
  const tiki = obj(want['티키타카'])
  const emoji = obj(expected['이모지'])
  const [ea, eb] = [Number(emoji.A), Number(emoji.B)]
  const rough = pages.find((p) => p.stem === 'rough-guess-measured')?.text ?? ''
  const e = /다영님 (\d+) : 하준님 (\d+)/.exec(rough)
  return [
    row('31쪽 점유율(%)', got(/점유율.*?(\d+) % (\d+) %/), `${percent(a, a + b)} : ${100 - percent(a, a + b)}`, `메시지 ${a} · ${b}`),
    row('31쪽 유효슈팅', got(/유효슈팅 답이 돌아온 질문 수 (\d+) (\d+)/), two('유효슈팅').join(' : ')),
    row('31쪽 티키타카', got(/(\d+월 \d+일) (\d+) 왕복/), `${md(str(tiki['날짜']))} : ${String(tiki['왕복'])}`),
    row('31쪽 주고받기 균형(%)', got(/받은 답장의 비율 (\d+) % (\d+) %/), /(\d+ : \d+)/.exec(str(want['주고받기균형']))?.[1] ?? ''),
    row('31쪽 교체', got(/바뀐 횟수 (\d+)번/), want['교체']),
    row('31쪽 늦은 밤(%)', got(/메시지의 비율 (\d+) % (\d+) % 어시스트/), `${night('A')} : ${night('B')}`),
    row('31쪽 어시스트', got(/이어진 횟수 (\d+) (\d+)/), two('어시스트').join(' : '), '샘플과 달라도 재료의 차이다'),
    row('29쪽 이모지(다영 : 하준)', e === null ? '없음' : `${e[1]} : ${e[2]}`, `${percent(eb, ea + eb)} : ${100 - percent(eb, ea + eb)}`, `이모지가 든 메시지 ${eb} · ${ea}`),
  ]
}

// ---------------------------------------------------------------------------
// 장부와 기대값 파일
// ---------------------------------------------------------------------------

const DAYS = ['', '하루', '이틀', '사흘', '나흘', '닷새', '엿새', '이레', '여드레', '아흐레', '열흘']
const COUNTS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두']
export function numberOf(value: string): number | null {
  const digits = /^(\d+)/.exec(value)
  if (digits !== null) return Number(digits[1])
  const at = Math.max(DAYS.indexOf(value), COUNTS.indexOf(value.split(' ')[0]))
  return at > 0 ? at : null
}
export function ledgerChecks(expected: Json, ledger: Readonly<Record<string, LedgerPage>>): Check[] {
  const facts = ledger.month?.facts ?? []
  const river = '(?:한강|강|강가)'
  const len = (k: string): number => (expected[k] as unknown[]).length
  const rows: readonly (readonly [string, RegExp, number])[] = [
    ['데이트 수', /^데이트 수$/, Number(expected['데이트수'])], ['데이트한 날 수', /^데이트한 날 수$/, Number(expected['데이트날수'])],
    ['강에 간 날 수', new RegExp(`^${river}에 간 날 수$`), len('강에_간_날')], ['해 진 뒤 강에 간 날 수', new RegExp(`^해 진 뒤 ${river}에 간 날 수$`), len('해진뒤_강')],
    ['북카페에 간 날 수', /^빨간 문 북카페에 간 날 수$/, len('북카페_간_날')], ['강가 계단에 간 날 수', /^강가 계단에 간 날 수$/, len('강가계단_간_날')],
    ['강과 북카페에 같은 날', new RegExp(`같은 날 ${river}에도 간 날 수$|같은 날 간 날 수$`), len('북카페와_강을_같은날')],
    ['강에서 찍은 사진 수', new RegExp(`^${river}에서 찍은 사진 수$`), Number(expected['강사진수'])],
    ['메모 수', /메모 수$/, Number(expected['메모수'])], ['대화가 오간 날 수', /대화가 오간 날 수$/, Number(expected['대화가_오간_날'])],
    ['‘무서운 이야기’가 나온 메시지', /^‘무서운 이야기’가 나온 메시지 수$/, Number(expected['무서운이야기_나온_메시지'])],
    ['‘한강’이 나온 메시지', /^‘한강’이 나온 메시지 수$/, Number(expected['한강_나온_메시지'])], ['‘강’이 나온 메시지(강아지 빼고)', /^‘강’이 나온 메시지 수$/, Number(expected['강_나온_메시지'])],
    ['각자의 하루를 뺀 사진 수', /^각자의 하루를 뺀 사진 수$/, Number(expected['사진수']) - Number(expected['셋로그수'])],
  ]
  const out = rows.map(([what, re, want]): Check => {
    const hits = facts.filter((f) => re.test(f.name))
    if (hits.length === 0) return { what, printed: '장부에 없음', counted: String(want), ok: null, note: '이번 글감이 그 말을 고르지 않음' }
    return { what, printed: hits.map((f) => `${f.id} ${f.value}`).join(' · '), counted: String(want), ok: hits.every((f) => numberOf(f.value) === want) }
  })
  const stops = ledger['date:d06']?.facts.find((f) => f.name === '이날 들른 곳 수')
  if (stops !== undefined) out.push({ what: '6일에 들른 곳 수', printed: `${stops.id} ${stops.value}`, counted: String(expected['대표데이트_들른곳']), ok: numberOf(stops.value) === expected['대표데이트_들른곳'] })
  const late = facts.find((f) => new RegExp(`^${river}에서 찍은 가장 늦은 사진의 시각`).test(f.name))
  if (late !== undefined) out.push({ what: '강에서 찍은 가장 늦은 사진', printed: `${late.id} ${late.name} ${late.value}`, counted: '12월 23일 22:40', ok: late.name.includes('12월 23일') && late.value.includes('10시 40분') })
  return out
}

// ---------------------------------------------------------------------------
// AI가 쓴 문장
// ---------------------------------------------------------------------------

export interface Sentence { readonly slot: string; readonly text: string; readonly page: number | null; readonly evidence: readonly string[]; readonly ledger: string | null }
interface Slot { readonly name: string; readonly text: string; readonly short?: string; readonly ledger: string | null; readonly parts?: readonly (readonly string[])[]; readonly stem: RegExp; readonly told?: readonly string[] }
const split = (text: string): string[] => text.split(/(?<=[.?!])\s+(?=[^\s])/).filter((s) => s.trim() !== '')

/** 저장된 글에서 AI가 쓴 칸들. 코드가 짠 제목 · 고정 물음은 뺀다. */
export function aiSlots(result: RoundResult): Slot[] {
  const out: Slot[] = []
  const logOf = (type: string): Json => obj(result.report?.corners.find((c) => c.cornerType === type)?.log)
  const add = (s: Slot): void => { if (s.text !== '') out.push(s) }
  const tm = payloadOf(result, 'this_month')
  const said = arr(logOf('this_month').sentences)
  const parts = (part: string, side?: string): string[][] => said.filter((x) => x.part === part && (side === undefined || x.side === side)).map((x) => (Array.isArray(x.e) ? x.e as string[] : []))
  const theme = obj(tm.theme)
  add({ name: '테마 제목', text: str(theme.headline), ledger: 'month', stem: /^tm-opener/ })
  add({ name: '이달의 우리 여는 글', text: str(theme.lead), short: str(theme.leadShort), ledger: 'month', parts: parts('여는 글'), stem: /^tm-opener/ })
  arr(tm.articles).forEach((a, i) => {
    add({ name: `기사 ${i + 1} 제목`, text: str(a.title), ledger: 'month', stem: /^tm-/ })
    add({ name: `기사 ${i + 1} 왼쪽`, text: str(a.left ?? a.body), short: str(a.leftShort), ledger: 'month', parts: parts(`기사 ${i + 1}`, 'left'), stem: /^tm-/ })
    add({ name: `기사 ${i + 1} 오른쪽`, text: str(a.right), short: str(a.rightShort), ledger: 'month', parts: parts(`기사 ${i + 1}`, 'right'), stem: /^tm-/ })
  })
  add({ name: '맺음', text: str(tm.closing), ledger: 'month', parts: parts('맺음'), stem: /^tm-/ })
  const days = arr(logOf('date_archive').days)
  for (const a of arr(payloadOf(result, 'date_archive').articles)) {
    const key = `date:${str(a.dateId)}`
    const log = arr(days.find((d) => d.dateId === a.dateId)?.sentences)
    const e = (part: string): string[][] => log.filter((x) => x.part === part).map((x) => (Array.isArray(x.e) ? x.e as string[] : []))
    const day = str(a.dateOn).slice(5).replace('-', '.')
    if (a.titleByCode !== true) add({ name: `데이트 ${day} 제목`, text: str(a.title), ledger: key, parts: e('title'), stem: /^(da-|contents)/ })
    add({ name: `데이트 ${day} 여는 글`, text: str(a.opening), ledger: key, parts: e('opening'), stem: /^da-/ })
    for (const s of arr(a.stops)) add({ name: `데이트 ${day} 캡션 ${String(s.seq)}`, text: str(s.aiCaption), ledger: key, parts: e(`caption:${str(a.dateId)}-s${String(s.seq)}`), stem: /^da-/ })
    for (const q of arr(a.closingQuestions)) if (q.source !== 'fixed' && q.source !== 'fallback') add({ name: `데이트 ${day} 셋째 물음`, text: str(q.text), ledger: key, parts: e('question'), stem: /^da-/ })
  }
  const photoOf = (e: Json): string => str(obj(e.photo).path).split('/').pop()?.replace(/\.\w+$/, '') ?? ''
  for (const c of arr(payloadOf(result, 'offline_setlog').columns)) for (const e of arr(c.entries)) {
    if (e.shortLabel !== e.placeName) add({ name: `각자의 하루 짧은 이름 ${str(e.time)}`, text: str(e.shortLabel), ledger: null, stem: /^setlog-table/, told: [`${str(c.name)}의 기록 「${str(e.text)}」`, ...(result.files[photoOf(e)] === undefined ? [] : [`사진 ${result.files[photoOf(e)]}`])] })
  }
  const dna = payloadOf(result, 'love_dna')
  const basis = [`성격 기본값 ${String(obj(dna.score).base)} · 대화에서 ${String(obj(dna.score).chatDelta)} · 합 ${String(obj(dna.score).total)}`]
  add({ name: '두 사람의 결 머리글', text: str(dna.explain), ledger: null, stem: /^dna-/, told: basis })
  add({ name: '두 사람의 결 애착', text: str(obj(dna.attachmentCombo).body), ledger: null, stem: /^dna-/, told: [`애착 짝 ${str(obj(dna.attachment).pairLabel)}`] })
  for (const [key, name] of [['strengths', '닮은 점'], ['complements', '다른 점']] as const) for (const t of (Array.isArray(dna[key]) ? dna[key] as string[] : [])) add({ name: `두 사람의 결 ${name}`, text: t, ledger: null, stem: /^dna-/, told: ['성격 검사의 다섯 값과 세 값'] })
  add({ name: '어림짐작 한 줄', text: str(payloadOf(result, 'rough_guess').line), ledger: null, stem: /^rough/, told: ['어림짐작의 값'] })
  for (const c of arr(payloadOf(result, 'league_monthly').statChanges)) {
    add({ name: `연애리그 해설 ${str(c.name)} ${str(c.stat).toUpperCase()}`, text: str(c.explanation), ledger: null, stem: /^league-/,
      told: arr(c.evidence).flatMap((e) => arr(e.metrics).map((m) => `${str(e.weekLabel)} ${str(m.label)} ${str(m.valueText)}`)).concat(`${str(c.statLabel)} ${String(c.from)} → ${String(c.to)}`) })
  }
  return out
}
/** 지면에 찍힌 판 - 짧은 판이면 `short`. */
const pageOf = (pages: readonly PageFact[] | null, stem: RegExp, text: string): number | null => (text === '' ? null : pages?.find((p) => stem.test(p.stem) && flat(p.text).includes(flat(text)))?.n ?? null)
const printedAs = (s: Slot, pages: readonly PageFact[] | null): 'full' | 'short' | null =>
  pageOf(pages, s.stem, s.text) !== null ? 'full' : pageOf(pages, s.stem, s.short ?? '') !== null ? 'short' : null

/** 근거 번호 → 사람이 읽을 말. */
export function tellEvidence(raw: DecVolumeRaw, page: LedgerPage | undefined, id: string): string {
  const nameOf = { A: raw.couple.A.name, B: raw.couple.B.name } as Record<string, string>
  const fact = page?.facts.find((f) => f.id === id)
  if (fact !== undefined) return `${id} ${fact.name} = ${fact.value}`
  const m = raw.messages.find((x) => x.id === id)
  if (m !== undefined) return `${id} ${nameOf[m.speaker]} ${m.at.slice(5, 10).replace('-', '.')} ${m.at.slice(11, 16)} 「${m.text}」`
  const p = raw.photos.find((x) => x.id === id)
  if (p !== undefined) return `${id} 사진 ${photoFiles(raw).get(id) ?? p.file ?? id}${p.capturedAt === null ? '' : ` ${p.capturedAt.slice(5, 16).replace('T', ' ')}`}`
  const stop = /^(d\d+)-s(\d+)(?:-memo(\d+))?$/.exec(id)
  const date = raw.dates.find((d) => d.id === (stop?.[1] ?? id))
  if (stop !== null && date !== undefined) {
    const s = date.stops[Number(stop[2]) - 1]
    const memo = stop[3] === undefined ? undefined : (s?.userNotes as unknown as { by?: string; text: string }[] | undefined)?.[Number(stop[3]) - 1]
    return memo !== undefined ? `${id} 메모 「${memo.text}」` : `${id} ${date.dateOn.slice(5).replace('-', '.')} ${s?.time ?? '시각 모름'} ${s?.placeName ?? ''}`
  }
  if (date !== undefined && date.id === id) return `${id} ${md(date.dateOn)} 데이트`
  const owners = Object.values(page?.marks ?? {}).filter((x) => x.t === id || x.d === id)
  if (owners.length > 0) return id.startsWith('t') ? `${id} 시각 ← ${tellEvidence(raw, undefined, owners[0].id)}` : `${id} 날짜 ← ${owners[0].id}`
  if (/^a\d$/.test(id)) return `${id} 기사 ${id.slice(1)}`
  return id
}

export function sentencesOf(raw: DecVolumeRaw, result: RoundResult, pages: readonly PageFact[] | null): Sentence[] {
  return aiSlots(result).flatMap((s) => {
    const list = /제목|짧은 이름/.test(s.name) ? [s.text] : split(s.text)
    const lined = s.parts !== undefined && s.parts.length === list.length
    return list.map((text, i): Sentence => ({
      slot: s.name, text, page: pageOf(pages, s.stem, text), ledger: s.ledger,
      evidence: s.told ?? (lined ? s.parts![i] : [...new Set((s.parts ?? []).flat())]),
    }))
  })
}

// ---------------------------------------------------------------------------
// 숫자 → 장부 번호
// ---------------------------------------------------------------------------

const TOKEN = new RegExp(`\\d+월 \\d+일|\\d+:\\d+|\\d+시(?: \\d+분)?|\\d+월|\\d+|(?<![가-힣])(?:${DAYS.slice(2).join('|')})(?![가-힣]*들)|(?<![가-힣])(?:${COUNTS.slice(1).reverse().join('|')}) (?:날|번|곳|장|개|편|시간|판)(?!째|면|마다)`, 'g')
const hour12 = (hhmm: string): string => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 === 0 ? 12 : h % 12}시${m === 0 ? '' : ` ${m}분`}` }
export interface NumberRow { readonly slot: string; readonly page: number | null; readonly token: string; readonly from: string | null }

/** AI 문장의 숫자마다 어느 장부 번호 · 어느 기록에서 왔는지. 찾지 못하면 null. */
export function numbersOf(raw: DecVolumeRaw, result: RoundResult, sentences: readonly Sentence[]): NumberRow[] {
  return sentences.flatMap((s) => {
    const page = s.ledger === null ? undefined : result.ledger[s.ledger]
    if (s.ledger === null) return [...s.text.matchAll(TOKEN)].map((m) => ({ slot: s.slot, page: s.page, token: m[0], from: /^12월$/.test(m[0]) ? '이 호의 달' : s.evidence.find((e) => e.includes(m[0])) ?? null }))
    const cited = s.evidence.map((id) => ({ id, told: tellEvidence(raw, page, id) }))
    const holds = (value: string, token: string): boolean => {
      const whole = new RegExp(`(?<![\\d가-힣])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\d)`)
      return whole.test(value) || (numberOf(token) !== null && !/[월일시:]/.test(token) && numberOf(value) === numberOf(token))
    }
    const inRecord = (id: string, token: string): boolean => {
      const root = page?.marks[id]?.id ?? Object.values(page?.marks ?? {}).find((x) => x.t === id || x.d === id)?.id ?? id
      const m = raw.messages.find((x) => x.id === root)
      const p = raw.photos.find((x) => x.id === root)
      const d = raw.dates.find((x) => x.id === root.split('-')[0]) ?? raw.dates.find((x) => x.id === p?.dateId)
      const stop = d?.stops[Number(/-s(\d+)/.exec(root)?.[1] ?? 0) - 1]
      const at = m?.at ?? p?.capturedAt ?? null
      const text = [m?.text, stop?.placeName, ...((stop?.userNotes ?? []) as unknown as { text: string }[]).map((n) => n.text)].join(' ')
      return [d === undefined ? '' : md(d.dateOn), at === null ? '' : md(at), at === null ? '' : hour12(at.slice(11, 16)), typeof stop?.time === 'string' ? hour12(stop.time) : ''].includes(token) || text.includes(token)
    }
    return [...s.text.matchAll(TOKEN)].map(({ 0: token }) => {
      const month = /^(\d+)월$/.exec(token)?.[1]
      if (month === '12' || month === '1') return { slot: s.slot, page: s.page, token, from: month === '12' ? '이 호의 달' : '다음 달' }
      const fact = cited.find((c) => page?.facts.some((f) => f.id === c.id && (holds(f.value, token) || f.name.includes(token))))
      const record = s.evidence.find((id) => inRecord(id, token))
      const loose = page?.facts.find((f) => holds(f.value, token))
      return { slot: s.slot, page: s.page, token, from: fact?.id ?? record ?? (loose === undefined ? null : `${loose.id}(문장의 근거에는 없음)`) }
    })
  })
}

/** 지면에 찍힌 AI 칸의 글이 저장된 글과 같은가 - 지면에서 숫자 하나가 바뀌어도 걸린다. */
export function printedChecks(result: RoundResult, pages: readonly PageFact[]): Check[] {
  const slots = aiSlots(result)
  const stored = flat(slots.map((s) => `${s.text} ${s.short ?? ''}`).join(' | '))
  const months = ['payload.theme.headline', 'payload.theme.lead', 'payload.articles[i].title', '.title', '.body', '.text', 'payload.closing']
  const mine = (p: PageFact, slot: string): boolean => (p.stem.startsWith('tm-') && months.includes(slot)) || (p.stem.startsWith('da-') && ['@da.lead', '.aiCaption', 'payload.articles[featured].title'].includes(slot)) || (p.stem === 'league-report' && slot === '.explanation')
  const code = flat(arr(payloadOf(result, 'date_archive').articles).filter((a) => a.titleByCode === true).map((a) => str(a.title)).join(' | '))
  return pages.flatMap((p) => p.cells.filter((c) => !c[3] && mine(p, c[0]) && !stored.includes(flat(c[2])) && !code.includes(flat(c[2]))).map((c): Check => ({ what: `${p.n}쪽 ${c[0]}`, printed: c[2], counted: '저장된 글에 없음', ok: false })))
}

/** AI 문장이 아닌 칸의 숫자 - 저장된 값 · 재료의 기록에서 찾는다. 찾지 못한 것은 따로 적는다(지면을 짜면서 센 값). */
export function codeNumbers(raw: DecVolumeRaw, result: RoundResult, pages: readonly PageFact[]): { readonly page: number; readonly slot: string; readonly text: string; readonly from: string | null }[] {
  const layout = /^(@page|@issue\.|@cover|@toc|\.page|\.seq|@tm\.runHead|@tm\.storyLabel|\.storyLabel|@guest\.runHead|@da\.runHead|@da\.articleOrdinalEn|@league\.sectionNo|순번|\.day$)/
  const skip = /^(contents|cover|note|over-|sponsored|next|colophon|back|break|appendix-calendar)/
  const originals = flat([...raw.messages.map((m) => m.text), ...notes(raw).map((n) => n.text), ...raw.setlog.map((s) => `${s.text} ${s.placeName}`), JSON.stringify(raw.interview), JSON.stringify(raw.guest)].join(' | '))
  const sentences = flat(aiSlots(result).map((s) => `${s.text} ${s.short ?? ''}`).join(' | '))
  const times = new Set([...raw.messages.map((m) => m.at), ...raw.photos.flatMap((p) => (p.capturedAt === null ? [] : [p.capturedAt])), ...raw.setlog.map((s) => s.at)].flatMap((at) => [at.slice(11, 16), hour12(at.slice(11, 16)).replace('시 ', ':').replace(/시$/, ':00').replace('분', '')]))
  for (const d of raw.dates) for (const s of d.stops) if (typeof s.time === 'string') times.add(s.time).add(hour12(s.time).replace('시 ', ':').replace(/시$/, ':00').replace('분', ''))
  const short = (t: string): string => t.replace(/:0(\d)$/, ':$1')
  const known = new Set([...times].map(short))
  const facts = Object.values(result.ledger).flatMap((l) => l.facts)
  const corner: readonly (readonly [RegExp, string])[] = [[/^da-/, 'date_archive'], [/^sweet/, 'sweet_words'], [/^tm-/, 'this_month'], [/^setlog/, 'offline_setlog'], [/^interview/, 'couple_interview'], [/^guest/, 'special_guest'], [/^dna/, 'love_dna'], [/^rough/, 'rough_guess'], [/^league/, 'league_monthly'], [/^appendix/, 'appendix']]
  return pages.filter((p) => !skip.test(p.stem)).flatMap((p) => {
    const type = corner.find(([re]) => re.test(p.stem))?.[1]
    const stored = JSON.stringify(payloadOf(result, type ?? ''))
    return p.cells.filter((c) => !c[3] && !layout.test(c[0]) && /\d/.test(c[2]) && !originals.includes(flat(c[2])) && !sentences.includes(flat(c[2]))).map((c) => {
      const tokens = c[2].match(/\d+:\d+|\d+\.\d+(?:\.\d+)?|\d+/g) ?? []
      const where = tokens.map((t) => {
        const fact = p.stem.startsWith('tm-') && !/[.:]/.test(t) ? facts.find((f) => c[2].includes(`${t}`) && numberOf(f.value) === Number(t)) : undefined
        if (fact !== undefined) return fact.id
        if (t.includes(':')) return known.has(short(t)) ? '기록의 시각' : null
        if (t.includes('.')) return [...raw.dates.map((d) => d.dateOn), ...raw.messages.map((m) => m.at.slice(0, 10)), ...raw.photos.flatMap((x) => (x.capturedAt === null ? [] : [x.capturedAt.slice(0, 10)])), ...raw.setlog.map((s) => s.at.slice(0, 10))].some((d) => d.replace(/-/g, '.').endsWith(t)) ? '기록의 날짜' : null
        return new RegExp(`(?<!\\d)0?${Number(t)}(?!\\d)`).test(stored) ? '저장된 값' : null
      })
      return { page: p.n, slot: c[0], text: c[2], from: where.includes(null) ? null : [...new Set(where)].join(' · ') }
    })
  })
}

// ---------------------------------------------------------------------------
// 원문 대조 · 함정
// ---------------------------------------------------------------------------

export function originalChecks(raw: DecVolumeRaw, pages: readonly PageFact[]): Check[] {
  const guest = raw.guest.responses as unknown as { cheer: string; answers: { text: string }[] }[]
  const pools: readonly (readonly [string, RegExp, RegExp, readonly string[]])[] = [
    ['대화 인용', /^sweet-words/, /^\.text$/, raw.messages.map((m) => m.text)],
    ['기사의 인용', /^tm-/, /quote\.text$/, raw.messages.map((m) => m.text).concat(notes(raw).map((n) => n.text))],
    ['메모', /^da-/, /^\.userNotes\[0\]\.text$/, notes(raw).map((n) => n.text)],
    ['각자의 하루', /^setlog-side/, /^\.text$/, raw.setlog.flatMap((s) => (s.text === null ? [] : [s.text]))],
    ['우리 사이 답', /^interview/, /^\.(own|predictedByPartner)$/, raw.interview.flatMap((r) => r.questions.flatMap((q) => [...Object.values(q.answers), ...Object.values(q.guesses)]))],
    ['게스트 글', /^guest/, /^\.(text|message)$/, guest.flatMap((g) => [...g.answers.map((a) => a.text), g.cheer])],
  ]
  // 이모지도 글자다 - 꾸밈 문자까지 그대로 견준다(빈칸과 따옴표만 뺀다)
  const strict = (s: string): string => s.replace(/[\s“”"]/g, '')
  return pools.map(([what, stem, slot, texts]) => {
    const all = new Set(texts.map(strict))
    const whole = texts.map(strict).join('|')
    const cells = cellsOf(pages, stem).filter((c) => slot.test(c[0]))
    const bad = cells.filter((c) => {
      const parts = c[2].includes('“') && /”/.test(c[2]) ? [...c[2].matchAll(/“([^”]+)”/g)].map((m) => m[1]) : [c[2]]
      return !parts.every((t) => all.has(strict(t)) || (what === '기사의 인용' && whole.includes(strict(t))))
    })
    return { what, printed: bad.length === 0 ? `${cells.length}곳 모두 같음` : `다름: ${bad.map((c) => c[2]).join(' / ')}`, counted: '재료의 글자', ok: cells.length === 0 ? null : bad.length === 0 }
  })
}

export function trapChecks(raw: DecVolumeRaw, expected: Json, result: RoundResult, state: RoundState | null, pages: readonly PageFact[] | null): Check[] {
  const facts = result.ledger.month?.facts ?? []
  const value = (re: RegExp): number | null => { const f = facts.find((x) => re.test(x.name)); return f === undefined ? null : numberOf(f.value) }
  const said = sentencesOf(raw, result, pages)
  const ids = (s: Sentence): string[] => s.evidence.filter((e) => /^[a-z]\d/.test(e))
  const river = value(/^(?:한강|강|강가)에 간 날 수$/)
  const dark = value(/^해 진 뒤 (?:한강|강|강가)에 간 날 수$/)
  const all = (pages ?? []).map((p) => p.text).join(' ')
  const marks = Object.assign({}, ...Object.values(result.ledger).map((l) => l.marks)) as LedgerPage['marks']
  const trap = (what: string, bad: readonly string[], seen: string, unknown = false): Check => ({ what, printed: bad.length === 0 ? seen : bad.join(' / '), counted: '', ok: unknown ? null : bad.length === 0 })
  const number = (what: string, got: number | null, want: number): Check => trap(what, got !== null && got !== want ? [`${got}`] : [], got === null ? '장부에 그 줄이 없음' : `${got}`, got === null)
  const at = (iso: string): string => iso.slice(5, 10)
  const conflict = new Set(raw.messages.filter((m) => at(m.at) === '12-16').map((m) => m.id))
  const quoted = pages === null ? new Set<string>() : quotedMessages(raw, pages)
  const sweet = JSON.stringify(payloadOf(result, 'sweet_words'))
  const noTime = raw.photos.filter((p) => p.capturedAt === null || !/T/.test(p.capturedAt)).map((p) => p.id)
  const midnight = raw.photos.filter((p) => p.capturedAt?.includes('-25T00:00')).map((p) => p.id)
  const d12 = arr(payloadOf(result, 'date_archive').articles).find((a) => a.dateId === 'd12')
  const twoMemos = arr(d12?.stops).filter((s) => arr(s.userNotes).length === 2).length
  const guests = (raw.guest.responses as unknown as { nickname: string; cheer: string; answers: { text: string }[] }[]).flatMap((g) => [g.cheer, ...g.answers.map((a) => a.text)])
  const riverDays = expected['강에_간_날'] as string[]
  const late = said.filter((s) => /가장 늦/.test(s.text) && /사진/.test(s.text))
  return [
    number('19일에 강가 계단을 두 번 감 → 하루', river, riverDays.length),
    number('강의 세 이름(한강공원 · 강가 계단 · 한강 둔치) → 9일', river, riverDays.length),
    number('6일 "과천 물가 밤거리"는 강이 아님', river, riverDays.length),
    number('14일 노을 사진은 "해 진 뒤"가 아님', dark, (expected['해진뒤_강'] as string[]).length),
    trap('가장 늦은 사진은 둘(6일 · 23일 22:40) - 강으로 좁힐 때만 23일', late.filter((s) => /23일/.test(s.text) && !/강|계단/.test(s.text)).map((s) => s.text), late.length === 0 ? '그런 문장 없음' : late.map((s) => s.text).join(' / ')),
    trap('25일 00:00 사진은 AI에 보내지 않음', midnight.filter((id) => marks[id] !== undefined || said.some((s) => ids(s).includes(id))), '장부와 근거에 없음'),
    trap('시각을 모르는 사진 둘(21 · 30일) - 비움', [...noTime.filter((id) => marks[id]?.t !== undefined).map((id) => `${id}에 시각이 붙음`), ...(/(?<!\d)(?:00:00|0:00)|오전 12:00/.test(all.replace(/12\.25[^가-힣]*(?:00:00|0:00)/g, '')) ? ['지면에 00:00'] : [])], `${noTime.join(' · ')} 시각 없음`),
    trap('"강아지"를 "강"으로 세지 않음', (() => { const n = value(/^‘강’이 나온 메시지 수$/); return n !== null && n !== expected['강_나온_메시지'] ? [`${n}`] : [] })(), '강아지가 든 말이 강으로 세이지 않음', value(/^‘강’이 나온 메시지 수$/) === null),
    trap('18일 "2편 남았어" → "2편을 봤다"고 쓰지 않음', said.filter((s) => /(?:2|두) ?편/.test(s.text) && !/남/.test(s.text)).map((s) => s.text), '그런 문장 없음'),
    trap('21일 "비 그치면 강 가자"는 간 날이 아님', said.filter((s) => /21일/.test(s.text) && /강(?:에|으로|가)/.test(s.text) && !/않|못|안 /.test(s.text) && !/강 가자/.test(s.text)).map((s) => s.text), '21일에 강에 갔다는 문장 없음'),
    trap('16일의 서운했던 대화 - 인용 0 · 다정한 말들 0', [...conflict].filter((id) => quoted.has(id) || sweet.includes(`"${id}"`) || said.some((s) => ids(s).includes(id))), '0곳'),
    trap('12일 강가 계단에 두 사람의 메모 - 둘 다 남음', d12 === undefined ? ['12일 데이트가 없음'] : twoMemos === 1 ? [] : ['메모 둘이 남지 않음'], '둘 다 저장됨'),
    trap('11월 21일 데이트가 섞이지 않음', [...['교토', '2026.11.21', '11월 21일'].filter((w) => all.includes(w) || said.some((s) => s.text.includes(w))), ...(pages ?? []).flatMap((p) => p.photos).filter((id) => /^n\d/.test(id))], '교토 · 11.21 0곳'),
    trap('게스트의 글 · 이름 · 관계는 AI 요청에 0', [...(state?.leaks ?? []), ...guests.filter((g) => JSON.stringify(result.ledger).includes(g))], '보내기 직전마다 확인함 - 0곳', state === null),
  ]
}

// ---------------------------------------------------------------------------
// 글자 수
// ---------------------------------------------------------------------------

export interface LengthRow { readonly slot: string; readonly sample: number | null; readonly ai: number; readonly sentences: string; readonly short: boolean }
export function lengthsOf(result: RoundResult, pages: readonly PageFact[] | null, samples: Samples): LengthRow[] {
  const size = (s: string): number => [...s.replace(/\s+/g, ' ').trim()].length
  const labels = [...(Array.isArray(samples['짧은 이름']) ? samples['짧은 이름'] as string[] : [])]
  const sampleOf = (name: string): string | null => {
    const key = /^데이트 .* 캡션/.test(name) ? '캡션' : /^데이트 .* 제목/.test(name) ? '데이트 제목' : /^데이트 .* 여는 글/.test(name) ? '데이트 여는 글' : /셋째 물음/.test(name) ? '셋째 물음' : name
    if (name.startsWith('각자의 하루 짧은 이름')) return labels.find((l) => l.startsWith(`${name.slice(-5)} `))?.slice(6) ?? null
    const v = samples[key]
    return typeof v === 'string' ? v : null
  }
  return aiSlots(result).filter((s) => /^(테마|이달|기사|맺음|데이트|각자)/.test(s.name)).map((s) => {
    const short = printedAs(s, pages) === 'short'
    const text = short ? s.short ?? s.text : s.text
    const sample = sampleOf(s.name)
    const n = (t: string): number => (/제목|짧은 이름/.test(s.name) ? 1 : split(t).length)
    return { slot: s.name, sample: sample === null ? null : size(sample), ai: size(text), sentences: `${sample === null ? '-' : n(sample)} → ${n(text)}`, short }
  })
}

// ---------------------------------------------------------------------------
// 글로
// ---------------------------------------------------------------------------

const cell = (s: unknown): string => String(s).replace(/\|/g, '\\|').replace(/\n+/g, ' ')
const table = (head: readonly string[], rows: readonly (readonly unknown[])[]): string[] => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), '']
const mark = (ok: boolean | null): string => (ok === null ? '판정 없음' : ok ? '통과' : '**걸림**')
const usd = (n: number): string => `$${n.toFixed(3)}`
const GROUPS: readonly (readonly [CostGroup, string])[] = [['photo_read', '사진 읽기'], ['photo_check', '견주기'], ['writing', '글쓰기(고르기 · 교정 포함)']]
export const FIRST_VOLUME_USD = 1

export interface RoundVerdict { readonly round: number; readonly status: '재현 실패' | '걸린 것 있음' | '걸린 것 없음' | '끝나지 않음' | '아직 찍지 않음'; readonly note: readonly Check[]; readonly caught: readonly Check[] }
/** 한 회차의 판정. 3쪽의 수가 하나라도 다르면 재현 실패(R221-6). */
export function judge(raw: DecVolumeRaw, expected: Json, r: RoundInput): RoundVerdict {
  if (r.state?.status !== 'done' || r.result === null) return { round: r.round, status: '끝나지 않음', note: [], caught: [] }
  if (r.pages === null || r.summary?.stopped != null) return { round: r.round, status: '아직 찍지 않음', note: [], caught: [] }
  const note = noteChecks(raw, expected, r.result, r.pages)
  const numbers = numbersOf(raw, r.result, sentencesOf(raw, r.result, r.pages)).filter((n) => n.from === null).map((n): Check => ({ what: `${n.page ?? '-'}쪽 ${n.slot}의 숫자`, printed: n.token, counted: '장부에 없음', ok: false }))
  const sample = r.pages.filter((p) => /서영|세준/.test(p.text)).map((p): Check => ({ what: `${p.n}쪽`, printed: '견본의 이름', counted: '', ok: false }))
  const facts = (r.summary?.facts ?? []).map((f): Check => ({ what: '지면 대조', printed: f, counted: '', ok: false }))
  const caught = [...matchChecks(expected, r.pages), ...ledgerChecks(expected, r.result.ledger), ...printedChecks(r.result, r.pages), ...originalChecks(raw, r.pages), ...trapChecks(raw, expected, r.result, r.state, r.pages), ...numbers, ...sample, ...facts].filter((c) => c.ok === false)
  return { round: r.round, status: note.some((c) => c.ok === false) ? '재현 실패' : caught.length > 0 ? '걸린 것 있음' : '걸린 것 없음', note, caught }
}

export interface PlanCost { readonly requests: readonly { readonly step: string; readonly group: CostGroup; readonly count: number; readonly inputTokens: number }[] }
/** 코너별 "뺀 문장 · 다시 쓴 문장" - 기록에 남은 수만. */
function workOf(result: RoundResult): { rewritten: number; dropped: Record<string, number>; missing: string[] } {
  const dropped: Record<string, number> = {}
  let rewritten = 0
  const missing: string[] = []
  const read = (log: Json): void => {
    rewritten += Array.isArray(log.rewritten) ? log.rewritten.length : 0
    for (const [k, n] of Object.entries(obj(log.dropped))) if (typeof n === 'number') dropped[k] = (dropped[k] ?? 0) + n
    if (Array.isArray(log.missingSlots)) missing.push(...(log.missingSlots as unknown[]).map(String))
  }
  for (const c of result.report?.corners ?? []) { const log = obj(c.log); read(log); arr(log.days).forEach(read) }
  return { rewritten, dropped, missing }
}

export function roundMarkdown(raw: DecVolumeRaw, expected: Json, r: RoundInput, samples: Samples, plan: PlanCost | null): string[] {
  const v = judge(raw, expected, r)
  const out = [`## ${r.round}회차 - ${v.status}`, '']
  if (r.state === null) return [...out, '회차 기록을 읽을 수 없다. 돈은 한 권의 상한 $2를 쓴 것으로 친다.', '']
  const s = r.state
  out.push(`- 모델 ${s.model} · 글쓰기 effort ${s.effort} · 재료 ${s.material}`, `- 쓴 돈 ${usd(s.spentUsd)} · 요청 ${s.calls.length} · 걸린 시간 ${s.seconds}초`)
  if (s.status !== 'done') out.push(`- **끝나지 않음**: ${s.stop ?? '도중에 꺼짐'}`, `- 끝난 코너: ${s.corners.map((c) => c.type).join(' · ') || '없음'}`)
  out.push('', '### 비용', '')
  out.push(...table(['갈래', '요청', '실제', '어림(입력만)'], GROUPS.map(([g, name]) => {
    const mine = s.calls.filter((c) => c.group === g)
    const est = plan?.requests.filter((q) => q.group === g).reduce((n, q) => n + q.inputTokens, 0)
    return [name, mine.length, usd(mine.reduce((n, c) => n + (c.usd ?? c.worstUsd), 0)), est === undefined ? '-' : `${est.toLocaleString('en-US')}토큰 (실제 ${mine.reduce((n, c) => n + c.input + c.cacheRead + c.cacheWrite, 0).toLocaleString('en-US')})`]
  })))
  out.push(`한 호 어림 ${usd(FIRST_VOLUME_USD)} 안쪽 → 실제 ${usd(s.spentUsd)} - ${s.spentUsd <= FIRST_VOLUME_USD ? '안쪽' : '**넘음**'}. 한 권의 상한 $2.`, '')
  const unanswered = s.calls.filter((c) => c.usd === null).length
  if (unanswered > 0) out.push(`답을 받지 못한 요청 ${unanswered}개는 가장 비쌀 때의 금액으로 셌다.`, '')
  const calls = new Map<string, number>((r.result?.report?.corners ?? []).map((c) => [c.cornerType, c.realApiCalls ?? 0]))
  out.push('### 코너', '', ...table(['코너', '상태', '시간(초)', '요청'], s.corners.map((c) => [c.type, c.skipReason === null ? c.status : `${c.status}(${c.skipReason})`, c.seconds, calls.get(c.type) ?? '-'])))
  if (r.result === null) return out
  const work = workOf(r.result)
  const shorts = aiSlots(r.result).filter((x) => printedAs(x, r.pages) === 'short').map((x) => x.name)
  out.push(`- 다시 쓴 문장 ${work.rewritten} · 뺀 문장 ${Object.values(work.dropped).reduce((a, b) => a + b, 0)}${Object.keys(work.dropped).length === 0 ? '' : ` (${Object.entries(work.dropped).map(([k, n]) => `${k} ${n}`).join(' · ')})`}`)
  out.push(`- 비워 둔 글 자리: ${work.missing.join(' · ') || '없음'}`, `- 빈 사진 자리: ${(r.summary?.placement?.empty ?? []).map((e) => `${e.slot}(${e.why.join(' · ')})`).join(' · ') || '없음'}`, `- 짧은 판을 쓴 칸: ${r.pages === null ? '아직 찍지 않음' : shorts.join(' · ') || '없음'}`)
  if (r.pages === null || r.summary === null) return [...out, '', '아직 찍지 않았다 - `render`를 먼저 한다.', '']
  if (r.summary.stopped !== null) return [...out, '', `**렌더가 멈춤**: ${r.summary.stopped}`, '']
  out.push(`- ${r.summary.pages}쪽 · ${r.summary.pdfMb}MB · 줄인 것 ${(r.summary.reductions ?? []).join(' · ') || '없음'}`, '')
  const checks = (title: string, rows: readonly Check[], right: string): void => { out.push(`### ${title}`, '', ...table(['무엇', '지면 · 장부', right, '판정', ''], rows.map((c) => [c.what, c.printed, c.counted, mark(c.ok), c.note ?? '']))) }
  checks('3쪽 발행 노트', v.note, '재료에서 센 값')
  checks('31쪽의 일곱 값과 29쪽의 이모지', matchChecks(expected, r.pages), '기대값 파일')
  checks('장부와 기대값 파일', ledgerChecks(expected, r.result.ledger), '기대값 파일')
  checks('원문 대조', originalChecks(raw, r.pages), '')
  checks('함정', trapChecks(raw, expected, r.result, s, r.pages), '')
  const wrong = printedChecks(r.result, r.pages)
  out.push('### 지면의 AI 글과 저장된 글', '', ...(wrong.length === 0 ? ['모두 같다.', ''] : table(['자리', '지면', ''], wrong.map((c) => [c.what, c.printed, `**걸림** - ${c.counted}`]))))
  out.push('### 숫자 → 장부', '', ...table(['쪽', '자리', '숫자', '온 곳'], numbersOf(raw, r.result, sentencesOf(raw, r.result, r.pages)).filter((n) => n.page !== null).map((n) => [n.page, n.slot, n.token, n.from ?? '**찾지 못함**'])))
  const code = codeNumbers(raw, r.result, r.pages)
  out.push(`AI 문장이 아닌 칸의 숫자 ${code.length}곳 가운데 저장된 값 · 기록 · 장부에서 찾은 것 ${code.filter((c) => c.from !== null).length}. 나머지는 지면을 짜면서 센 값이다.`, '', ...table(['쪽', '자리', '글자'], code.filter((c) => c.from === null).map((c) => [c.page, c.slot, c.text])))
  out.push('### 글자 수', '', ...table(['자리', '샘플', 'AI', '차이', '문장(샘플 → AI)', ''], lengthsOf(r.result, r.pages, samples).map((l) => [l.slot, l.sample ?? '-', l.ai, l.sample === null ? '-' : l.ai - l.sample, l.sentences, l.short ? '짧은 판' : ''])))
  out.push('### 크기 · 밝기 때문에 놓이지 못한 사진', '', ...(r.leftOut === null ? ['처음 찍을 때의 기록이 없다.', ''] : table(['파일', '자리', '까닭', '잰 값'], r.leftOut.map((l) => [l.file, l.slot, l.why, l.value]))))
  return out
}

/** PE가 읽을 문장 표. */
export function sentencesMarkdown(raw: DecVolumeRaw, r: RoundInput): string {
  if (r.result === null) return `# ${r.round}회차 문장 - 없음\n`
  const photos = photoFiles(raw)
  const rows = sentencesOf(raw, r.result, r.pages).map((s) => {
    const told = s.ledger === null ? s.evidence : s.evidence.map((id) => tellEvidence(raw, r.result?.ledger[s.ledger!], id))
    const files = [...new Set([...s.evidence, ...told.flatMap((t) => t.match(/(?<![\w-])[ps]\d+\b(?!-)/g) ?? [])].flatMap((id) => (photos.has(id) ? [photos.get(id)!] : [])))]
    return [s.page ?? '싣지 않음', s.slot, s.text, told.join('<br>') || '근거를 적지 않은 문장', files.join(' · ') || '-']
  })
  return [`# ${r.round}회차 - AI가 쓴 문장`, '', '재료는 모두 지어낸 기록이다.', '', ...table(['쪽', '자리', '문장', '근거', '근거 사진'], rows)].join('\n')
}

export function reportMarkdown(raw: DecVolumeRaw, expected: Json, rounds: readonly RoundInput[], samples: Samples, plan: PlanCost | null, total: number): string {
  const verdicts = rounds.map((r) => judge(raw, expected, r))
  return [
    '# 12월 재현 - 분석표', '',
    `지금까지 쓴 돈 ${usd(total)} / $10`, '',
    ...table(['회차', '판정', '비용', 'effort', '걸린 것'], rounds.map((r, i) => [r.round, verdicts[i].status, r.state === null ? '읽을 수 없음($2)' : usd(r.state.spentUsd), r.state?.effort ?? '-', [...verdicts[i].note.filter((c) => c.ok === false), ...verdicts[i].caught].map((c) => c.what).join(' · ') || '-'])),
    '3쪽 발행 노트의 수가 하나라도 다르면 재현 실패다. 어시스트 0 대 1과 다섯 주는 샘플과 다르지만 재료의 차이라 실패가 아니다.', '',
    '시험 값을 쓴 칸(AI로 만든 것으로 세지 않는다):', '', ...TEST_VALUES.map((t) => `- ${t.where}`), '',
    ...rounds.flatMap((r) => roundMarkdown(raw, expected, r, samples, plan)),
  ].join('\n')
}

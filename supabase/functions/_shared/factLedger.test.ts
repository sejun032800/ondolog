/// <reference types="jest" />
/**
 * I2 가 사실 장부 - 장부 · 번호 바꾸기 · 숫자 직접 쓰기 검사(위임 `phase-7/m20-i2a-dispatch-fact-ledger.md`).
 * 합성 한 달치를 **입력 조립(`assembleCornerInput`)에 넣어** 그 결과를 장부에 그대로 넘긴다. 답은 손으로 센 표다(코드로 만들지 않음).
 */

import { assembleCornerInput, type AssembledInput, type AssemblyRow } from './inputAssembly.ts'
import { TIME_OF_DAY_LABELS } from './timeOfDayLabel.ts'
import { fakeClient } from './testFixtures/inputAssemblyFake.ts'
import type { ChatEvent } from '../../../src/engine/chatMetrics'
import { computeChatMetrics } from '../../../src/engine/chatMetrics'
import { dnaChatFacts } from '../../../src/engine/dnaChat'
import { splitLeagueWeeks } from '../../../src/engine/leagueSeason'
import {
  buildFactLedger, evidenceFactLine, factListText, factValueText, subtitleFactLine,
  type FactLedger, type LedgerOptions, type LedgerSource,
} from '../../../src/engine/corners/factLedger'
import { resolveFactText, type FactTextResult } from '../../../src/engine/corners/factText'
import { countText, daySpanText, findMentions } from '../../../src/engine/corners/koreanCount'
import { isAfterDark, seoulSunsetMinute } from '../../../src/engine/corners/sunset'
import { JOSA_PAIRS, pickJosa } from '../../../src/utils/josa'

// ---------------------------------------------------------------------------
// 합성 한 달(2026년 12월) - 가람 · 나래
// ---------------------------------------------------------------------------

const COUPLE = 'couple-ledger'
const at = (day: string, clock: string): string => `2026-12-${day}T${clock}:00+09:00`

const dateRow = (day: string): AssemblyRow => ({ id: `D${day}`, couple_id: COUPLE, date_on: `2026-12-${day}`, region: '연희동', photo_count: 0, last_featured_at: null, deleted_at: null })
const stop = (day: string, seq: number, place: string | null, clock: string, arrivedDay = day): AssemblyRow =>
  ({ id: `s${day}-${seq}`, couple_id: COUPLE, date_id: `D${day}`, seq, arrived_at: at(arrivedDay, clock), place_name: place, lat: null, lng: null })
const entry = (id: string, over: AssemblyRow): AssemblyRow => ({
  id, couple_id: COUPLE, author_id: 'u1', date_id: null, date_stop_id: null, entry_type: 'photo', storage_path: `p/${id}.jpg`, thumb_path: null, width: 100, height: 80,
  text_content: null, drawing_path: null, captured_at: null, created_at: at('01', '09:00'), access_locked: false, deleted_at: null, ...over,
})
const photo = (id: string, stopId: string | null, captured: string | null): AssemblyRow => entry(id, { date_stop_id: stopId, date_id: stopId === null ? null : `D${stopId.slice(1, 3)}`, captured_at: captured })
const memo = (id: string, day: string, stopId: string | null, text: string): AssemblyRow => entry(id, { entry_type: 'memo', date_id: `D${day}`, date_stop_id: stopId, text_content: text, storage_path: null })
const msg = (id: string, day: string, clock: string, sender: 'u1' | 'u2', body: string, over: AssemblyRow = {}): AssemblyRow =>
  ({ id, couple_id: COUPLE, sender_id: sender, body, sent_at: at(day, clock), deleted_at: null, ...over })

const TABLES: Record<string, AssemblyRow[]> = {
  couples: [{ id: COUPLE, subscription_tier: 'free' }],
  profiles: [{ id: 'u1', display_name: '가람' }, { id: 'u2', display_name: '나래' }],
  dates: ['02', '05', '06', '12', '19', '24', '25'].map(dateRow),
  date_stops: [
    stop('02', 0, '소담 서점', '14:00'), stop('02', 1, '둑길', '17:00'),
    stop('05', 0, '소담 서점', '15:00'), stop('05', 1, '둑길 벤치', '19:00'),
    stop('06', 0, '소담 서점', '13:00'), stop('06', 1, '소담 서점', '20:00'), // 같은 날 두 번
    stop('12', 0, '둑길', '16:00'), stop('12', 1, '소담 서점', '18:30'),
    stop('19', 0, '둑길 벤치', '18:00'), stop('19', 1, '카페 1988', '20:30'),
    stop('24', 0, '둑길', '21:30'), stop('24', 1, '둑길 벤치', '00:20', '25'), // 자정을 넘은 데이트
    stop('25', 0, '둑길 벤치', '11:00'),
  ],
  data_entries: [
    photo('p01', 's02-1', at('02', '17:10')), photo('p02', 's02-1', at('02', '18:05')),
    photo('p03', 's05-1', at('05', '19:20')), photo('p04', 's06-0', at('06', '13:05')),
    photo('p05', 's12-0', null), // 촬영 시각 없음 - 조립은 00:00을 넣는다
    photo('p06', 's12-1', at('12', '22:40')),
    photo('p07', 's24-1', at('25', '00:30')), photo('p08', 's24-0', at('24', '21:45')), photo('p09', 's25-0', at('25', '11:10')),
    photo('p10', null, at('09', '08:15')), photo('p11', null, at('09', '23:00')),
    photo('p12', null, at('10', '00:00')), // 정말 자정에 찍음
    memo('n01', '12', 's12-0', '돌다리를 7번 건넜다'), memo('n02', '19', null, '목도리 두고 옴'),
  ],
  messages: [
    msg('m1', '03', '09:00', 'u1', '국수 먹자 오늘'), msg('m2', '03', '09:05', 'u2', '국수집 어때'),
    msg('m3', '08', '20:00', 'u2', '오늘은 국수가 좋아 진짜 국수!'), msg('m4', '08', '20:03', 'u1', '칼국수 말고'),
    msg('m5', '15', '21:00', 'u1', '이번 달에 본 영상은 모두 11편이야'), msg('m6', '15', '21:02', 'u2', '벌써 스물세 번 봤어, 9시 30분에 또 보자'),
    msg('m7', '20', '22:00', 'u1', '12편이라고 했잖아'),
    msg('m8', '21', '10:00', 'u2', '13편 남았어', { deleted_at: at('21', '10:05') }),
  ],
}
const CONTEXT = { coupleId: COUPLE, period: { start: new Date('2026-12-01T00:00:00+09:00'), end: new Date('2027-01-01T00:00:00+09:00') } } as Parameters<typeof assembleCornerInput>[1]
const OPTIONS: LedgerOptions = { month: '2026-12', timeBands: TIME_OF_DAY_LABELS, words: ['국수'] }
const SETLOG = [{ id: 'set1', at: at('17', '12:00'), text: '옥상에서 점심', placeName: '옥상 정원' }]
const WATERSIDE = {
  name: '물가',
  stopIds: ['s02-1', 's05-1', 's12-0', 's19-0', 's24-0', 's24-1', 's25-0'],
}
const BENCH = ['s05-1', 's19-0', 's24-1', 's25-0']

let input: AssembledInput
let source: LedgerSource
let ledger: FactLedger
beforeAll(async () => {
  input = await assembleCornerInput(fakeClient(TABLES), CONTEXT, 'issue-ledger')
  source = { ...input, setlog: SETLOG }
  ledger = build(source)
})
function build(src: LedgerSource, over: Partial<LedgerOptions> = {}): FactLedger {
  const r = buildFactLedger(src, { ...OPTIONS, ...over })
  if (!r.ok) throw new Error(r.problems.join('\n'))
  return r.ledger
}
const table = (l: FactLedger): Record<string, string> => Object.fromEntries(l.facts.map((f) => [f.key, factValueText(f, 'body', l.timeBands)]))
const fid = (l: FactLedger, key: string): string => {
  const f = l.facts.find((x) => x.key === key)
  if (f === undefined) throw new Error(`장부에 ${key}가 없다`)
  return f.id
}

/** 장소마다 손으로 센 답. */
const BOOKSTORE = {
  'visitDays|소담 서점': '나흘', 'afterDark|소담 서점': '이틀', 'band:낮|소담 서점': '사흘', 'band:저녁|소담 서점': '이틀', 'band:밤|소담 서점': '하루',
  'photos|소담 서점': '2장', 'latestPhoto|소담 서점': '밤 10시 40분', 'firstDay|소담 서점': '12월 2일', 'lastDay|소담 서점': '12월 12일',
  'gap:2026-12-02|소담 서점': '사흘', 'gap:2026-12-05|소담 서점': '하루', 'gap:2026-12-06|소담 서점': '6일', 'run|소담 서점': '이틀',
}
const CAFE = { 'visitDays|카페 1988': '하루', 'afterDark|카페 1988': '하루', 'band:저녁|카페 1988': '하루', 'onlyDay|카페 1988': '12월 19일' }
const MONTH = {
  dateCount: '일곱 번', dateDays: '일곱 날', photoCount: '12장', memoCount: '2개', talkDays: '사흘', 'word|국수': '2개', 'wordFirst|국수': '12월 3일',
  'dayFirst|2026-12-02': '저녁 5시 10분', 'dayLast|2026-12-02': '저녁 6시 5분', 'daySpan|2026-12-02': '55분',
  'dayFirst|2026-12-09': '아침 8시 15분', 'dayLast|2026-12-09': '밤 11시', 'daySpan|2026-12-09': '14시간 45분',
  // 25일은 0시 30분 사진이 있어 "첫 사진"과 "사이"를 만들지 않는다
  'dayLast|2026-12-25': '낮 11시 10분', 'stopSpan|s02-1': '55분',
}

describe('① 장부 - 손으로 센 답과 견주기', () => {
  it('한 달치 전체가 손으로 센 표와 같다(있는 것도 없는 것도)', () => {
    expect(table(ledger)).toEqual({
      ...BOOKSTORE, ...CAFE, ...MONTH, placeCount: '네 곳',
      'visitDays|둑길': '사흘', 'afterDark|둑길': '이틀', 'band:낮|둑길': '하루', 'band:저녁|둑길': '하루', 'band:밤|둑길': '하루',
      'photos|둑길': '4장', 'latestPhoto|둑길': '밤 9시 45분', 'firstDay|둑길': '12월 2일', 'lastDay|둑길': '12월 24일',
      'gap:2026-12-02|둑길': '10일', 'gap:2026-12-12|둑길': '12일',
      // 12월 24일의 정류장은 자정을 넘겼고 사진은 25일 0시 30분 - 모르는 날이 끼어 해 진 뒤 · 시간대를 만들지 않고(R218-2), "가장 늦은 사진"도 정하지 않는다
      'visitDays|둑길 벤치': '나흘',
      'photos|둑길 벤치': '3장', 'firstDay|둑길 벤치': '12월 5일', 'lastDay|둑길 벤치': '12월 25일',
      'gap:2026-12-05|둑길 벤치': '14일', 'gap:2026-12-19|둑길 벤치': '5일', 'gap:2026-12-24|둑길 벤치': '하루', 'run|둑길 벤치': '이틀',
      'sameDay|둑길|소담 서점': '이틀', 'aThenB|둑길|소담 서점': '하루', 'bThenA|둑길|소담 서점': '하루',
      'sameDay|둑길 벤치|소담 서점': '하루', 'bThenA|둑길 벤치|소담 서점': '하루',
      'sameDay|둑길|둑길 벤치': '하루', 'aThenB|둑길|둑길 벤치': '하루',
    })
  })

  it('근거는 세는 데 쓴 기록 전부다', () => {
    const f = ledger.facts.find((x) => x.key === 'afterDark|둑길')
    expect(f?.evidence).toEqual(['D02', 'D24', 'p02', 'p08', 's24-0'])
    expect(f?.dates).toEqual(['2026-12-02', '2026-12-24'])
  })

  it('촬영 시각 없는 사진: 조립은 날짜만 넣고 모른다고 표시한다 · 정말 자정에 찍은 사진은 안다', () => {
    const timeOf = (id: string): string | undefined => input.photos.find((p) => p.id === id)?.source.at.slice(11, 16)
    expect([timeOf('p05'), input.photoTimeKnown.p05]).toEqual(['', false])
    expect([timeOf('p12'), input.photoTimeKnown.p12]).toEqual(['00:00', true])
    expect(ledger.refs.p05).toEqual({ d: ledger.refs.D12.d })
    expect(ledger.refs.p12.t).toBeDefined()
    // 표시가 없는 사진은 모르는 것으로 본다
    expect(Object.values(build({ ...source, photoTimeKnown: {} }).refs).filter((r) => r.t !== undefined)).toHaveLength(input.messages.length + 13)
  })

  it('정류장이나 메모의 id가 없으면 장부를 만들지 않는다', () => {
    const [d, ...rest] = source.dates
    const cut = (over: object): LedgerSource => ({ ...source, dates: [{ ...d, source: { ...d.source, stops: [{ ...d.source.stops[0], ...over }] } }, ...rest] })
    for (const over of [{ id: undefined }, { userNotes: [{ type: 'memo', text: '메모' }] }]) {
      const r = buildFactLedger(cut(over), OPTIONS)
      expect(r.ok ? '' : r.problems.join()).toContain('id가 없음')
    }
  })

  it('시각을 하나도 모르는 날이 끼면 해 진 뒤 · 시간대만 없어진다 · 사진 시각이 하나라도 있으면 아는 날이다(R218-2)', () => {
    const timeless = (photos: LedgerSource['dates'][number]['source']['stops'][number]['photos']): LedgerSource['dates'][number] =>
      ({ id: 'D28', source: { dateOn: '2026-12-28', stops: [{ id: 's28-0', seq: 0, placeName: '소담 서점', photos, userNotes: [] }] } })
    const l = build({ ...source, dates: [...source.dates, timeless([])] })
    const keys = Object.keys(table(l)).filter((k) => k.endsWith('|소담 서점') && /^(?:visitDays|afterDark|band)/.test(k))
    expect([keys, table(l)['visitDays|소담 서점']]).toEqual([['visitDays|소담 서점'], '다섯 날'])
    const known = build({ ...source, dates: [...source.dates, timeless([{ path: 'q1.jpg' }])], photos: [...source.photos, { id: 'q1', source: { path: 'q1.jpg', at: '2026-12-28T19:00:00+09:00' } }], photoTimeKnown: { ...source.photoTimeKnown, q1: true } })
    expect(table(known)['afterDark|소담 서점']).toBe('사흘')
  })

  it('크기를 모르는 사진은 장부의 수에만 든다 · 만료된 스토리는 크기가 있어도 어디에도 없다', async () => {
    const extra = [photo('p90', 's02-1', at('02', '18:30')), photo('p91', 's02-1', at('02', '19:00')), photo('p92', null, at('02', '20:00'))]
    const tables = { ...TABLES, data_entries: [...TABLES.data_entries, { ...extra[0], width: null, height: null }, extra[1], extra[2]],
      stories: [{ id: 'st1', couple_id: COUPLE, archived_entry_id: 'p91' }, { id: 'st2', couple_id: COUPLE, archived_entry_id: 'p92' }, { id: 'st3', couple_id: COUPLE, archived_entry_id: null }] }
    const got = await assembleCornerInput(fakeClient(tables), CONTEXT, 'issue-ledger')
    expect(got.photos.map((p) => p.id)).toEqual(input.photos.map((p) => p.id))
    expect(got.sizeLessPhotos).toEqual([{ id: 'p90', at: at('02', '18:30'), timeKnown: true, dateId: 'D02', stopId: 's02-1' }])
    const t = table(build({ ...got, setlog: SETLOG }))
    expect([t.photoCount, t['photos|둑길'], t['dayLast|2026-12-02'], t['stopSpan|s02-1']]).toEqual(['13장', '5장', '저녁 6시 30분', '1시간 20분'])
  })

  it('새벽 사진이 없으면 그달의 가장 늦은 사진이 있다', () => {
    const l = build({ ...source, photos: source.photos.filter((p) => p.id !== 'p07' && p.id !== 'p12') })
    expect(l.facts.find((f) => f.key === 'latestPhoto')).toMatchObject({ name: '이달 가장 늦은 사진의 시각(12월 9일)', value: { minute: 23 * 60 } })
  })

  it('각자의 하루에만 나온 장소와 재소환 데이트는 세지 않는다', () => {
    expect(factListText(ledger)).not.toContain('옥상')
    expect(ledger.refs.set1).toEqual({ d: expect.stringMatching(/^d\d+$/) })
    const [d] = input.dates
    const recalled = { ...d, id: 'OLD', recalled: true, source: { ...d.source, dateOn: '2025-12-02' } }
    const l = build({ ...source, dates: [...source.dates, recalled] })
    expect(l).toEqual(ledger)
  })

  it('기록 0인 달은 사실 0', () => {
    const l = build({ messages: [], photos: [], dates: [], photoTimeKnown: {} }, { received: undefined })
    expect([l.facts, l.refs, factListText(l)]).toEqual([[], {}, ''])
  })

  it('입력 순서를 섞어도 번호와 값이 같다', () => {
    const flip = <T,>(xs: readonly T[]): T[] => [...xs].reverse()
    const shuffled: LedgerSource = {
      ...source, messages: flip(source.messages), photos: flip(source.photos),
      dates: flip(source.dates).map((d) => ({ ...d, source: { ...d.source, stops: flip(d.source.stops).map((s) => ({ ...s, photos: flip(s.photos) })) } })),
    }
    expect(build(shuffled)).toEqual(ledger)
    expect(build(shuffled, { groups: [{ ...WATERSIDE, stopIds: flip(WATERSIDE.stopIds) }] })).toEqual(build(source, { groups: [WATERSIDE] }))
  })

  it('받은 답장의 몫(R214-2) - 7 대 3으로 기운 달에 25쪽과 같은 값 · 같은 방향', () => {
    // 묶음 40개(하루 둘 · 6시간 넘게 띄움) - 열에 일곱은 가람이 말을 걸고 나래가 답한다. 말을 건 쪽의 답은 없다
    const events: ChatEvent[] = Array.from({ length: 40 }).flatMap((_, i) => {
      const [first, other] = i % 10 < 7 ? ['u1', 'u2'] : ['u2', 'u1']
      const day = String(Math.floor(i / 2) + 1).padStart(2, '0')
      const h = i % 2 === 0 ? '08' : '20'
      return [{ id: `${i}a`, senderId: first, sentAt: at(day, `${h}:00`), kind: 'text' as const, text: '말' }, { id: `${i}b`, senderId: other, sentAt: at(day, `${h}:02`), kind: 'text' as const, text: '답' }]
    })
    const people = ['u1', 'u2'] as const
    const chat = dnaChatFacts(computeChatMetrics(events, people), splitLeagueWeeks('2026-12-01', '2027-01-01', 'production'), events, people)
    expect(chat?.received).toEqual({ a: 70, b: 30 })
    const l = build(source, { received: { names: ['가람', '나래'], ...(chat?.received as { a: number; b: number }) } })
    expect(l.facts.filter((f) => f.key.startsWith('received')).map((f) => `${f.name} ${factValueText(f, 'body', l.timeBands)}`)).toEqual(['가람이 받은 답장의 몫 70%', '나래가 받은 답장의 몫 30%'])
  })
})

describe('② 해 진 뒤', () => {
  // timeanddate.com 서울 2026년 일몰표(https://www.timeanddate.com/sun/south-korea/seoul?month=12&year=2026 외 3 · 6 · 9월, 2026-12-24 열람)
  it.each([
    ['2026-03-01', '18:25'], ['2026-03-10', '18:34'], ['2026-03-21', '18:44'], ['2026-03-31', '18:53'],
    ['2026-06-01', '19:47'], ['2026-06-10', '19:52'], ['2026-06-21', '19:56'], ['2026-06-30', '19:57'],
    ['2026-09-01', '19:01'], ['2026-09-10', '18:48'], ['2026-09-21', '18:31'], ['2026-09-30', '18:17'],
    ['2026-12-01', '17:14'], ['2026-12-10', '17:13'], ['2026-12-21', '17:17'], ['2026-12-31', '17:23'],
  ])('%s 일몰 %s와 3분 안', (date, clock) => {
    const [h, m] = clock.split(':').map(Number)
    expect(Math.abs(seoulSunsetMinute(date) - (h * 60 + m))).toBeLessThanOrEqual(3)
  })
  it('일몰 30분 뒤부터 · 6월 저녁 7시는 낮 · 자정 뒤는 넣지 않는다', () => {
    expect([isAfterDark('2026-12-21', 17 * 60 + 40), isAfterDark('2026-12-21', 17 * 60 + 55), isAfterDark('2026-06-21', 19 * 60), isAfterDark('2026-12-21', 30)]).toEqual([false, true, false, false])
  })
})

describe('③ 묶어서 다시 세기 · 낱말', () => {
  it('묶기 전에는 1등이 둘이라 없고, 묶으면 하나 · 장소에 관한 모든 사실을 다시 센다', () => {
    expect(table(ledger).topPlace).toBeUndefined()
    const l = build(source, { groups: [WATERSIDE] })
    expect(table(l)).toEqual({
      ...BOOKSTORE, ...CAFE, ...MONTH, placeCount: '세 곳', topPlace: '물가',
      'visitDays|물가': '여섯 날', 'afterDark|물가': '나흘', 'band:낮|물가': '이틀', 'band:저녁|물가': '사흘', 'band:밤|물가': '하루',
      'photos|물가': '7장', 'firstDay|물가': '12월 2일', 'lastDay|물가': '12월 25일',
      'gap:2026-12-02|물가': '사흘', 'gap:2026-12-05|물가': '7일', 'gap:2026-12-12|물가': '7일', 'gap:2026-12-19|물가': '5일', 'gap:2026-12-24|물가': '하루', 'run|물가': '이틀',
      'sameDay|물가|소담 서점': '사흘', 'aThenB|물가|소담 서점': '하루', 'bThenA|물가|소담 서점': '이틀',
    })
    expect(factListText(l)).not.toMatch(/둑길/)
  })
  it('묶음에서 장소 하나를 빼고 다시 부르면 처음부터 그렇게 묶은 것과 같다', () => {
    const less = { name: '물가', stopIds: WATERSIDE.stopIds.filter((id) => !BENCH.includes(id)) }
    const l = build(source, { groups: [less] })
    expect(table(l)['visitDays|물가']).toBe('사흘')
    expect(table(l)['visitDays|둑길 벤치']).toBe('나흘')
  })
  it.each([
    ['없는 정류장(다른 커플 · 다른 달도 같다)', [{ name: '물가', stopIds: [...WATERSIDE.stopIds, 'OTHER#0'] }], '이번 입력에 없는 정류장'],
    ['두 묶음에 든 정류장', [WATERSIDE, { name: '산책', stopIds: ['s02-1'] }], '두 묶음에 있음'],
    ['일부만 묶은 장소', [{ name: '물가', stopIds: ['s02-1'] }], '일부만 묶임'],
    ['묶이지 않은 장소와 같은 이름', [{ name: '둑길', stopIds: BENCH }], '같은 이름의 장소'],
    ['빈 묶음', [{ name: '물가', stopIds: [] }], '비었음'],
  ])('실패: %s', (_n, groups, message) => {
    const r = buildFactLedger(source, { ...OPTIONS, groups })
    expect(r.ok ? '' : r.problems.join()).toContain(message)
  })
  it('낱말은 뒤가 비었거나 조사일 때만', () => {
    const yes = ['강', '강에서도 봤어', '오늘 강은 추웠어', '(강이야)', '강!', '그 강까지는']
    const no = ['강아지', '한강', '강가', '강남', '강릉까지']
    expect(yes.filter((t) => findMentions(t, '강').length === 0)).toEqual([])
    expect(no.filter((t) => findMentions(t, '강').length > 0)).toEqual([])
    expect(findMentions('무서운 이야기를 또 했다', '무서운 이야기')).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------
// ④
// ---------------------------------------------------------------------------

const ALL = ['D02', 'D05', 'D06', 'D12', 'D19', 'D24', 'D25']
const run = (text: string, evidence: readonly string[] = ALL, position: 'body' | 'caption' = 'body', blocked: string[] = []): FactTextResult =>
  resolveFactText(ledger, { text, position, evidence, blockedIds: new Set(blocked) })
const clean = (text: string, evidence?: readonly string[], position?: 'body' | 'caption'): string => {
  const r = run(text, evidence, position)
  if (r.status !== 'clean') throw new Error(JSON.stringify(r))
  return r.text
}
const failure = (text: string, evidence?: readonly string[], blocked?: string[]): string => {
  const r = run(text, evidence, 'body', blocked)
  return r.status === 'failed' ? r.failures.join(' / ') : `걸리지 않음(${r.status})`
}

describe('④ 번호 바꾸기', () => {
  it('수 읽기 - 본문은 열까지 우리말 · 부제와 근거 줄은 늘 숫자', () => {
    expect([1, 2, 3, 10, 11].map((n) => countText(n, '날', 'body'))).toEqual(['하루', '이틀', '사흘', '열 날', '11일'])
    expect([1, 10, 11].map((n) => countText(n, '번', 'body'))).toEqual(['한 번', '열 번', '11번'])
    expect([countText(3, '곳', 'body'), countText(12, '곳', 'body'), countText(4, '사람', 'body'), countText(12, '사람', 'body')]).toEqual(['세 곳', '12곳', '네 사람', '12명'])
    expect([countText(3, '장', 'body'), countText(1, '편', 'body'), countText(5, '날', 'caption'), countText(1, '날', 'caption')]).toEqual(['3장', '1편', '5번', '1번'])
    expect([3, 4, 5, 7, 11].map((n) => daySpanText(n, 'body'))).toEqual(['사흘', '나흘', '5일', '7일', '11일'])
    expect([daySpanText(3, 'caption'), countText(9, '날', 'caption'), countText(11, '날', 'caption')]).toEqual(['3일', '9번', '11번'])
  })

  it('조사 여섯 쌍 × 받침 있는 말 · 없는 말 · ㄹ · 숫자 · 이름 · 영문', () => {
    const forms = (w: string): string[] => JOSA_PAIRS.map((p) => pickJosa(w, p))
    const coda = ['은', '이', '을', '과', '으로', '이었']
    const open = ['는', '가', '를', '와', '로', '였']
    const rieul = ['은', '이', '을', '과', '로', '이었']
    for (const w of ['세 번', '세준', 'Jun', '10', '13', '16']) expect([w, forms(w)]).toEqual([w, coda])
    for (const w of ['하루', '지호', 'Amy', 'Chris', '2', '14', '25', '49', '70%']) expect([w, forms(w)]).toEqual([w, open])
    for (const w of ['이틀', '아홉 날', 'Paul', '11', '7', '8', '12월 3일']) expect([w, forms(w)]).toEqual([w, rieul])
  })

  it('글 속에서 조사를 맞춘다', () => {
    const run2 = fid(ledger, 'visitDays|카페 1988')
    const four = fid(ledger, 'visitDays|소담 서점')
    expect(clean(`카페 1988에 간 날은 {${run2}}이었습니다.`)).toBe('카페 1988에 간 날은 하루였습니다.')
    expect(clean(`소담 서점에서 보낸 {${four}}는 모두 낮에 시작했습니다.`)).toBe('소담 서점에서 보낸 나흘은 모두 낮에 시작했습니다.')
    expect(clean(`소담 서점에 {${four}}으로 이어졌습니다.`)).toBe('소담 서점에 나흘로 이어졌습니다.')
    expect(clean(`소담 서점에 간 날 {${four}}`, ALL, 'caption')).toBe('소담 서점에 간 날 4번')
  })

  it('d · t · m의 모든 꼴', () => {
    const d = ledger.refs.D02.d
    const t = ledger.refs.p02.t as string
    const morning = ledger.refs.p10.t as string
    expect(clean(`{${d}}, 두 사람은 서점에 갔습니다.`)).toBe('12월 2일, 두 사람은 서점에 갔습니다.')
    expect(clean(`{${d}:요일}는 맑았습니다.`)).toBe('12월 2일 수요일은 맑았습니다.')
    expect(clean(`{${d}:요일만}이었습니다.`)).toBe('수요일이었습니다.')
    expect(clean(`{${t}}와 {${t}:오후}`)).toBe('저녁 6시 5분과 오후 6시 5분')
    expect(clean('{m}의 끝과 {m:다음}의 시작')).toBe('12월의 끝과 1월의 시작')
    expect(failure(`{${morning}:오후}`, ['p10'])).toContain('오전 시각')
    for (const bad of [`{${d}:날짜}`, `{${t}:오전}`, '{m:지난}', '{f}', '{ f1 }', '{f1', 'f1', '{x3}', '{f1:요일}']) expect(failure(`${bad} 갔습니다.`)).not.toContain('걸리지 않음')
  })

  it('근거 밖의 날짜 · 시각 번호, 장부에 없는 번호는 실패', () => {
    expect(failure(`{${ledger.refs.D24.d}}에 갔습니다.`, ['D02'])).toContain('근거와 상관없는 날짜')
    expect(failure(`{${ledger.refs.p08.t}}에 찍었습니다.`, ['D02'])).toContain('근거와 상관없는 시각')
    expect(failure('{f999}')).toContain('장부에 없는')
    expect(failure('{d99}')).toContain('없는 날짜')
  })

  it('목록에서 잘린 사실의 번호는 실패', () => {
    const dates = Array.from({ length: 28 }, (_, i) => ({ id: `X${i}`, source: { dateOn: `2026-12-${String(i + 1).padStart(2, '0')}`, stops: [{ id: `S${i}`, seq: 0, time: '12:00', placeName: `가게${String.fromCharCode(0xac00 + i * 28)}`, photos: [], userNotes: [] }] } }))
    const big = build({ messages: [], photos: [], photoTimeKnown: {}, dates })
    expect(big.facts.length).toBeGreaterThan(60)
    expect(factListText(big).split('\n')).toHaveLength(60)
    const r = resolveFactText(big, { text: `{f61}`, position: 'body', evidence: [] })
    expect(r.status === 'failed' && r.failures[0]).toContain('장부에 없는 번호')
  })

  it('번호 뒤에 세는 말을 겹쳐 쓰면 실패', () => {
    expect(failure(`소담 서점에 {${fid(ledger, 'visitDays|소담 서점')}} 번 갔습니다.`)).toContain('겹쳐 쓴')
  })
})

describe('④ q - 두 사람이 직접 말한 수', () => {
  const settled = (text: string, evidence: string[]): string => {
    const r = run(text, evidence)
    if (r.status !== 'suspect') throw new Error(JSON.stringify(r))
    return r.settle(Object.fromEntries(r.suspects.map((s) => [s.index, '맞다']))).text
  }
  it('맞는 수는 원문 그대로 바뀌고 늘 의심 목록에 든다', () => {
    expect(settled('본 영상은 {q:m5:11편}였습니다.', ['m5'])).toBe('본 영상은 11편이었습니다.')
    expect(settled('돌다리를 {q:n01:7번} 건넜습니다.', ['D12'])).toBe('돌다리를 7번 건넜습니다.')
    expect(settled('벌써 {q:m6:스물세 번} 보았습니다.', ['m6'])).toBe('벌써 스물세 번 보았습니다.')
  })
  it.each([
    ['틀린 수', '{q:m5:10편}', ['m5'], []],
    ['다른 메시지에만 있는 수', '{q:m6:11편}', ['m5', 'm6'], []],
    ['숨긴 메시지', '{q:m8:13편}', ['m8'], []],
    ['쓸 수 없는 메시지', '{q:m7:12편}', ['m7'], ['m7']],
    ['쓸 수 없는 데이트의 메모', '{q:n01:7번}', ['D12'], ['D12']],
    ['근거에 없는 메시지', '{q:m5:11편}', ['m6'], []],
    ['앞이 잘린 수', '{q:m5:1편}', ['m5'], []],
    ['앞이 잘린 우리말 수', '{q:m6:세 번}', ['m6'], []],
    ['시각', '{q:m6:9시}', ['m6'], []],
    ['시각의 분', '{q:m6:30분}', ['m6'], []],
    ['우리말 시각', '{q:m6:아홉 시}', ['m6'], []],
    ['수가 없는 말', '{q:m5:모두}', ['m5'], []],
    ['세는 말이 없는 수', '{q:m5:11}', ['m5'], []],
    ['열 글자 넘음', '{q:m5:영상은 모두 11편이야}', ['m5'], []],
  ])('실패: %s', (_n, token, evidence, blocked) => {
    expect(failure(`본 것은 ${token}입니다.`, evidence, blocked)).not.toContain('걸리지 않음')
  })
})

describe('④ 의심 문장', () => {
  it('센 것이 문장과 앞 문장에 없으면 의심 · "맞다"만 남고 나머지는 빠진다', () => {
    const text = `두 사람은 자주 걸었습니다. 바다에 간 날은 {${fid(ledger, 'visitDays|소담 서점')}}입니다. 눈이 왔습니다.`
    const r = run(text)
    if (r.status !== 'suspect') throw new Error(JSON.stringify(r))
    expect(r).not.toHaveProperty('text')
    expect(r.suspects.map((s) => [s.index, s.sentence])).toEqual([[1, '바다에 간 날은 나흘입니다.']])
    expect(r.settle({ 1: '맞다' }).text).toBe('두 사람은 자주 걸었습니다. 바다에 간 날은 나흘입니다. 눈이 왔습니다.')
    for (const v of ['아니다', '모름', undefined, true, '맞다.']) expect(r.settle({ 1: v })).toEqual({ text: '두 사람은 자주 걸었습니다. 눈이 왔습니다.', dropped: [1], usedIds: [] })
    expect(r.settle({}).dropped).toEqual([1])
  })
  it('앞 문장에 센 것이 있으면 의심이 아니다 · 앞 문장이 빠지면 함께 빠진다', () => {
    const night = fid(ledger, 'afterDark|둑길')
    expect(clean(`둑길을 걸었습니다. 그중 {${night}}은 해가 진 뒤였습니다.`)).toBe('둑길을 걸었습니다. 그중 이틀은 해가 진 뒤였습니다.')
    const r = run(`둑길에서 영상 {q:m5:11편}을 보았습니다. 그중 {${night}}은 해가 진 뒤였습니다. 눈이 왔습니다.`, [...ALL, 'm5'])
    expect(r.status === 'suspect' && r.settle({})).toEqual({ text: '눈이 왔습니다.', dropped: [0, 1], usedIds: [] })
  })
  it('이름이 겹치는 장소: "둑길 벤치"만 말한 문장에 둑길의 수를 붙이면 의심', () => {
    expect(run(`둑길 벤치에 간 날은 {${fid(ledger, 'visitDays|둑길')}}입니다.`).status).toBe('suspect')
    expect(clean(`둑길 벤치에 간 날은 {${fid(ledger, 'visitDays|둑길 벤치')}}입니다.`)).toBe('둑길 벤치에 간 날은 나흘입니다.')
  })
  it('사실이 센 날이 아닌 날짜와 함께 쓰면 의심', () => {
    const r = run(`{${ledger.refs.D25.d}}, 소담 서점에 간 날은 {${fid(ledger, 'visitDays|소담 서점')}}이 되었습니다.`)
    expect(r.status === 'suspect' && r.suspects[0].reasons.join()).toContain('센 날이 아닌')
  })
})

const BAD: readonly string[] = [
  '이번 달 사진은 34장입니다.', '전시를 ３번 보았습니다.', '첫눈은 12월 3일에 내렸습니다.', '두 사람은 21:30에 헤어졌습니다.', '답장의 50%가 저녁에 왔습니다.',
  '서점에 세 번 들렀습니다.', '함께 걸은 아홉 날이 있습니다.', '이틀 뒤에 다시 만났습니다.', '사흘을 내리 걸었습니다.', '사진 삼십 장이 남았습니다.',
  '둑길에서 두 번째 데이트를 했습니다.', '그날 다녀온 곳은 네 곳이었습니다.', '벤치에서 한 시간을 보냈습니다.', '저녁 일곱 시에 만났습니다.', '자정이 넘어 돌아왔습니다.',
  '토요일에 만났습니다.', '두 사람은 매일 걸었습니다.', '매주 서점에 갔습니다.', '데이트의 대부분은 저녁이었습니다.', '사진의 절반은 물가에서 찍었습니다.',
  '가장 많이 간 곳은 서점입니다.', '서점에 간 날은 하루였습니다.', '하루 만에 다시 갔습니다.', '한 번도 비가 오지 않았습니다.', '열흘이 지나 다시 갔습니다.',
  '십이월 이십사일에 만났습니다.', '메시지 스물세 개가 오갔습니다.', '두어 번 길을 잃었습니다.', '수십 장의 사진이 남았습니다.', '“서른 번 걸었다”고 적었습니다.',
]
const good = (l: FactLedger): readonly string[] => {
  const f = (key: string): string => `{${fid(l, key)}}`
  const d = (id: string): string => `{${l.refs[id].d}}`
  return [
    '두 사람은 서점에서 만났습니다.', '한 사람은 책을 고르고 한 사람은 창밖을 보았습니다.', '둘이 나란히 앉았습니다.', '둘 다 우산이 없었습니다.', '첫 장면은 서점입니다.',
    '그 한 장면이 오래 남았습니다.', '둑길을 한 번 더 걸었습니다.', '메모 한 줄이 남았습니다.', '그 하루는 서점에서 시작했습니다.', '한강 쪽으로 바람이 불었습니다.',
    '“돌다리를 7번 건넜다”는 메모가 남았습니다.', '카페 1988에서 저녁을 먹었습니다.', '강아지와 나란히 걸었습니다.', '조용한 하루였습니다.', '다시 한번 같은 길로 돌아왔습니다.',
    '사회 이야기를 하다가 걸음을 멈췄습니다.', '메뉴판의 구분이 어려웠습니다.', '한편 비는 그치지 않았습니다.', '네 말이 맞다는 듯 고개를 끄덕였습니다.', '눈이 천천히 내렸습니다.',
    `소담 서점에 간 날은 ${f('visitDays|소담 서점')}입니다.`, `둑길에서 찍은 사진은 ${f('photos|둑길')}입니다.`, `${d('D02')}, 두 사람은 둑길을 걸었습니다.`, `{${l.refs.D05.d}:요일}에는 벤치에 앉았습니다.`, `‘국수’가 나온 메시지는 ${f('word|국수')}입니다.`,
    `소담 서점에서 찍은 가장 늦은 사진은 ${f('latestPhoto|소담 서점')}입니다.`, `둑길에 간 날은 ${f('visitDays|둑길')}, 그중 ${f('afterDark|둑길')}은 해가 진 뒤였습니다.`, `{m}에는 데이트가 ${f('dateCount')} 있었습니다.`, '{m:다음}에는 어디를 걷게 될까요.', `${d('D25')} 낮에는 벤치에 볕이 들었습니다.`,
  ]
}
describe('④ 숫자를 직접 쓴 문장', () => {
  it.each(BAD.map((s) => [s]))('걸림: %s', (s) => {
    expect(failure(s)).not.toContain('걸리지 않음')
  })
  it('좋은 문장 30개는 하나도 걸리지 않는다', () => {
    const sentences = good(ledger)
    expect(sentences).toHaveLength(30)
    expect(BAD).toHaveLength(30)
    expect(sentences.flatMap((s) => { const r = run(s); return r.status === 'clean' ? [] : [[s, JSON.stringify(r)]] })).toEqual([])
  })
  it('평일 · 주말은 근거 날짜가 모두 맞을 때만', () => {
    expect(clean('주말에 서점에 갔습니다.', ['D05', 'D06'])).toContain('주말')
    expect(failure('주말에 서점에 갔습니다.', ['D05', 'D02'])).toContain('주말')
  })
})

describe('⑤ 목록 · 사실 줄', () => {
  it('목록 한 줄의 꼴', () => {
    expect(factListText(ledger).split('\n')).toContain(`${fid(ledger, 'visitDays|소담 서점')} | 소담 서점에 간 날 수 | 나흘`)
  })
  it('부제 - 기사 근거와 가장 겹치는 사실 · 없으면 비움', () => {
    expect(subtitleFactLine(ledger, ['D02', 'D24', 'p02', 'p08'])).toBe('12월, 해 진 뒤 둑길에 간 날 2번')
    expect(subtitleFactLine(ledger, ['m5'])).toBeNull()
  })
  it('근거 줄 - 쓴 번호의 날짜와 수 · 그 날짜들에서 센 수만 날짜에 붙인다', () => {
    const [d02, d12, d24] = ['D02', 'D12', 'D24'].map((x) => ledger.refs[x].d)
    const river = fid(ledger, 'photos|둑길')
    const word = fid(ledger, 'word|국수')
    expect(evidenceFactLine(ledger, [d02, d12, d24, river, word])).toBe('12.02 · 12.12 · 12.24 둑길 사진 4장 · 대화 속 ‘국수’가 나온 메시지 2개')
    expect(evidenceFactLine(ledger, [d02, river])).toBe('12.02 · 둑길 사진 4장')
    expect(evidenceFactLine(ledger, ALL.map((x) => ledger.refs[x].d))).toBe('12.02 · 12.05 · 12.06 외 4일')
    expect(evidenceFactLine(ledger, [])).toBeNull()
  })
})

describe('데이트 하나의 장부(I2 나 11절)', () => {
  const stop = (id: string, seq: number, placeName: string | null, photos: number) => ({ id, seq, time: `1${seq}:00`, placeName, photos: Array.from({ length: photos }, (_x, i) => ({ path: `${id}-${i}` })), userNotes: [] })
  const facts = (stops: ReturnType<typeof stop>[], day: { photos: boolean }, sizeLess = 0): string[] => {
    const r = buildFactLedger({
      messages: [], dates: [{ id: 'a', source: { dateOn: '2026-12-06', stops } }], photoTimeKnown: {},
      photos: stops.flatMap((s) => s.photos.map((p) => ({ id: p.path, source: { path: p.path, at: '2026-12-06' } }))),
      sizeLessPhotos: Array.from({ length: sizeLess }, (_x, i) => ({ id: `z${i}`, at: '2026-12-06', timeKnown: false, dateId: 'a', stopId: 's1' })),
    }, { month: '2026-12', timeBands: [], day })
    if (!r.ok) throw new Error(r.problems.join())
    return r.ledger.facts.map((f) => `${f.name}=${f.value.kind === 'count' ? f.value.n : ''}`)
  }
  it('들른 곳 수 · 정류장마다 사진 수(크기를 모르는 사진까지) · 그날의 사진 수만 센다', () => {
    expect(facts([stop('s1', 1, '강', 2), stop('s2', 2, '카페', 0), stop('s3', 3, '공방', 1)], { photos: true }, 1)).toEqual(['이날 들른 곳 수=3', '강에서 찍은 사진 수=3', '공방에서 찍은 사진 수=1', '이날 데이트의 사진 수=4'])
  })
  it('이름 없는 곳이 있거나 같은 곳을 두 번 갔으면 몇 곳인지 말하지 않는다 · 같은 곳은 몇 번째인지 가른다', () => {
    expect(facts([stop('s1', 1, '강', 1), stop('s2', 2, null, 1)], { photos: true })).toEqual(['강에서 찍은 사진 수=1', '이날 데이트의 사진 수=2'])
    expect(facts([stop('s1', 1, '강', 2), stop('s2', 2, '카페', 0), stop('s3', 3, '강', 1)], { photos: true })).toEqual(['1번째 들른 강에서 찍은 사진 수=2', '2번째 들른 강에서 찍은 사진 수=1', '이날 데이트의 사진 수=3'])
  })
  it('사진을 다 세지 못한 날이면 장수를 만들지 않는다', () => {
    expect(facts([stop('s1', 1, '강', 2), stop('s2', 2, '카페', 0)], { photos: false })).toEqual(['이날 들른 곳 수=2'])
  })
})

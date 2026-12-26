/// <reference types="jest" />
/**
 * I2 나 0-1 - 지어낸 12월 재료(`fixtures/dec2026`)를 입력 조립에 넣어 만든 장부. 기대값은 손으로 센 `dec2026_expected_counts.json`에서 온다.
 */
import { assembleCornerInput, type AssembledInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { TIME_OF_DAY_LABELS } from '../../supabase/functions/_shared/timeOfDayLabel.ts'
import { FACT_LIST_MAX, buildFactLedger, factListText, factValueText, type FactLedger, type LedgerFocus, type LedgerSource } from '../../src/engine/corners/factLedger'
import { buildDecTables } from './fixtures/dec2026/tables.ts'
import { COUPLE_ID } from './fixtures/m1-month/dataset.ts'
import { memoryStore } from './opsMemoryStore.ts'

const RIVER = ['강가 계단', '한강공원', '한강 둔치']
const PERIOD = { start: new Date('2026-12-01T00:00:00+09:00'), end: new Date('2027-01-01T00:00:00+09:00') }

let source: AssembledInput
beforeAll(async () => {
  const store = memoryStore({ tables: buildDecTables(), couple: { id: COUPLE_ID, status: 'active', nickname: 'test', members: [] } })
  source = await assembleCornerInput(store.assemblyClient, { coupleId: COUPLE_ID, cadence: 'monthly', period: PERIOD }, 'issue-1')
})
const riverStops = (src: LedgerSource): string[] =>
  src.dates.flatMap((d) => d.source.stops).filter((s) => RIVER.includes(s.placeName ?? '')).map((s) => s.id as string)
function build(src: LedgerSource, focus?: LedgerFocus): FactLedger {
  const r = buildFactLedger(src, { month: '2026-12', timeBands: TIME_OF_DAY_LABELS, words: ['무서운 이야기'], groups: [{ name: '강', stopIds: riverStops(src) }], focus })
  if (!r.ok) throw new Error(r.problems.join('\n'))
  return r.ledger
}
const read = (l: FactLedger, key: string): string | undefined => {
  const f = l.facts.find((x) => x.key === key)
  return f && factValueText(f, 'body', l.timeBands)
}

it('60개 안에 있어야 하는 일곱(R218-3) - 값과 목록에서의 순번', () => {
  const l = build(source)
  const pair = l.facts.find((f) => f.key.startsWith('sameDay|') && f.key.includes('북카페') && /[|]강([|]|$)/.test(f.key)) as { key: string }
  const [, a] = pair.key.split('|')
  const want: [string, string][] = [
    ['visitDays|강', '아홉 날'], ['afterDark|강', '다섯 날'], ['photos|강', '15장'], ['latestPhoto|강', '밤 10시 40분'],
    ['visitDays|빨간 문 북카페', '다섯 날'], [pair.key.replace('sameDay', a === '빨간 문 북카페' ? 'aThenB' : 'bThenA'), '나흘'], ['word|무서운 이야기', '8개'],
  ]
  expect(want.map(([key]) => [key, read(l, key)])).toEqual(want)
  expect(l.facts.find((f) => f.key === 'latestPhoto|강')?.dates).toEqual(['2026-12-23'])
  const ranks = want.map(([key]) => l.facts.findIndex((f) => f.key === key) + 1)
  expect({ total: l.facts.length, ranks }).toEqual({ total: 141, ranks: [2, 4, 15, 22, 3, 7, 5] })
  expect(factListText(l).split('\n')).toHaveLength(FACT_LIST_MAX)
})

it('기사에 맞춘 차례(고침 2) - 일곱이 앞에, 고른 기사의 날과 곳이 그다음, "다시 가기까지"는 맨 뒤. 값은 같다', () => {
  const plain = build(source)
  const stopIds = new Set(['d09-s1', 'd14-s1', 'd14-s2', 'd23-s1'])
  const l = build(source, { stopIds, dates: ['2026-12-14', '2026-12-09', '2026-12-23'] })
  const names = factListText(l).split('\n')
  expect(names).toHaveLength(FACT_LIST_MAX)
  const at = (key: string): number => l.facts.findIndex((f) => f.key === key) + 1
  const seven = ['visitDays|강', 'afterDark|강', 'photos|강', 'latestPhoto|강', 'visitDays|빨간 문 북카페', 'bThenA|강|빨간 문 북카페', 'word|무서운 이야기']
  expect(seven.map(at).filter((n) => n >= 1 && n <= 30)).toHaveLength(7)
  expect([read(l, 'stopSpan|d14-s2'), read(l, 'stopSpan|d23-s1')]).toEqual(['11분', '1시간 22분'])
  for (const key of ['stopSpan|d14-s2', 'stopSpan|d23-s1', 'dayFirst|2026-12-14', 'dayLast|2026-12-23', 'lastDay|강']) expect(at(key)).toBeLessThanOrEqual(FACT_LIST_MAX)
  expect(at('dayLast|2026-12-14')).toBeLessThan(at('dayLast|2026-12-09'))
  expect(at('lastDay|강')).toBeLessThan(at('dayFirst|2026-12-14')) // 마지막으로 간 날(12/30)이 근거 밖이어도 기사가 다루는 곳의 사실이다
  const gaps = l.facts.filter((f) => f.key.startsWith('gap:')).length
  expect(l.facts.slice(-gaps).every((f) => f.key.startsWith('gap:'))).toBe(true)
  expect(names.filter((n) => n.includes('다시 가기까지'))).toEqual([])
  const table = (x: FactLedger): string[] => x.facts.map((f) => `${f.key}=${read(x, f.key)}`).sort()
  expect(table(l)).toEqual(table(plain))
})

it('시각 없는 사진이 한 장 있는 12월 30일은 그대로 아는 날 · 시각을 하나도 모르는 날이 더해지면 "해 진 뒤"만 없어진다(R218-2)', () => {
  const day = { id: 'dx', source: { dateOn: '2026-12-29', stops: [{ id: 'dx-s1', seq: 1, placeName: '한강공원', photos: [], userNotes: [] }] } }
  const l = build({ ...source, dates: [...source.dates, day] })
  expect([read(l, 'afterDark|강'), read(l, 'visitDays|강')]).toEqual([undefined, '열 날'])
})

/** I2 나 3절 - 각자의 하루 짧은 이름: 고르기 · 낱말 검사 · 대체. */
import * as fs from 'fs'
import * as path from 'path'
import { SETLOG_TABLE_MAX, fallbackSetlogLabel, isGroundedLabel, setlogTableEntries } from '../../../src/engine/corners/setlogLabel'

const UMBRELLA = { text: '비가 와서 우산을 두 개 챙겼다', timeband: '아침' }

describe('isGroundedLabel', () => {
  it.each(['아침 우산', '우산', '비', '우산 두 개'])('%s: 기록에 있는 낱말 -> 받는다', (label) => expect(isGroundedLabel(label, UMBRELLA)).toBe(true))
  it.each([
    ['비슷한 말로 바꿈', '아침 장우산'], ['새 낱말', '우산 준비'], ['다른 시간대', '저녁 우산'], ['낱말의 한 조각', '챙'], ['한 글자 넘김', '아침 우산을 우산 두'],
    ['부호', '아침, 우산'], ['빈 이름', ' '], ['줄바꿈', '아침\n우산'],
  ])('%s -> 버린다', (_n, label) => expect(isGroundedLabel(label, UMBRELLA)).toBe(false))
  it('장소의 낱말도 된다 · 이름 쪽의 조사는 떼고 본다', () => {
    expect(isGroundedLabel('작업실 테스트', { text: '같은 화면을 띄워 놓고 테스트.', place: '작업실', timeband: '낮' })).toBe(true)
    expect(isGroundedLabel('우산과 비', UMBRELLA)).toBe(true)
  })
})

it('대체: 장소(10자 이하) → 시간대 기록', () => {
  expect(fallbackSetlogLabel({ ...UMBRELLA, place: '학교 도서관' })).toBe('학교 도서관')
  expect(fallbackSetlogLabel({ ...UMBRELLA, place: '아주 멀리 있는 도서관' })).toBe('아침 기록')
  expect(fallbackSetlogLabel(UMBRELLA)).toBe('아침 기록')
})

it('표에 실리는 기록 - 많은 사람 6 · 다른 사람 3 · 같으면 이름 차례 · 렌더러의 수와 같다', () => {
  const entries = (n: number, who: string) => Array.from({ length: n }, (_, i) => ({ id: `${who}${i}`, time: `${String(8 + i).padStart(2, '0')}:00` }))
  const ids = (a: number, b: number) => setlogTableEntries([{ name: '나래', entries: entries(a, 'n') }, { name: '가람', entries: entries(b, 'g') }]).map((e) => e.id)
  expect(ids(2, 8)).toHaveLength(8)
  expect(ids(2, 8).filter((x) => x.startsWith('g'))).toHaveLength(6)
  expect(ids(4, 4).map((x) => x[0]).join('')).toBe('ggggnnn')
  const ink = fs.readFileSync(path.resolve(__dirname, '../../../render/ink_compose.py'), 'utf8')
  expect(/SETLOG_A_MAX, SETLOG_B_MAX = (\d+), (\d+)/.exec(ink)?.slice(1).map(Number)).toEqual([...SETLOG_TABLE_MAX])
})

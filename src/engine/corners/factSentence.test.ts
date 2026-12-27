/// <reference types="jest" />
/** 코드가 만드는 여는 글 · 맺음의 문장 꼴(R219-8). 순수 - 네트워크 0. */
import { codeClosing, codeLead } from './factSentence'
import type { Fact, FactLedger } from './factLedger'

const count = (key: string, n: number, unit: string): Fact => ({ key, value: { kind: 'count', n, unit } }) as unknown as Fact
const top = (name: string): Fact => ({ key: 'topPlace', value: { kind: 'place', name } }) as unknown as Fact
const ledgerOf = (facts: readonly Fact[], month = '2026-12'): FactLedger => ({ month, facts }) as unknown as FactLedger

it('가장 자주 간 곳 - 사진 수와 간 날 수, 날 수는 숫자', () => {
  expect(codeLead(ledgerOf([top('강'), count('visitDays|강', 9, '날'), count('photos|강', 15, '장'), count('visitDays|카페', 5, '날'), count('dateCount', 11, '번')])))
    .toBe('12월, 두 사람이 가장 자주 간 곳은 강이었습니다. 강에서 찍은 사진 15장, 강에 간 날 9일.')
})

it('조사는 받침에 맞추고, 사진이 0장이거나 수를 모르면 사진 부분을 뺀다', () => {
  expect(codeLead(ledgerOf([top('카페'), count('visitDays|카페', 3, '날')], '2027-01'))).toBe('1월, 두 사람이 가장 자주 간 곳은 카페였습니다. 카페에 간 날 3일.')
})

it('하나로 정해지지 않으면 데이트의 수, 그것도 없으면 달의 기록', () => {
  expect(codeLead(ledgerOf([count('visitDays|강', 2, '날'), count('visitDays|카페', 2, '날'), count('dateCount', 11, '번')]))).toBe('12월, 두 사람의 데이트는 11번이었습니다.')
  expect(codeLead(ledgerOf([]))).toBe('12월의 기록입니다.')
})

it('맺음은 늘 다음 달의 물음 · 12월호는 1월', () => {
  expect(codeClosing(ledgerOf([]))).toBe('1월의 두 사람은 어디에 가게 될까요.')
  expect(codeClosing(ledgerOf([top('강')], '2027-01'))).toBe('2월의 두 사람은 어디에 가게 될까요.')
})

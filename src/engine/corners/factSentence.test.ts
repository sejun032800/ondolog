/// <reference types="jest" />
/** 코드가 만드는 여는 글 · 맺음의 문장 꼴(I2 나 고침 4). 순수 - 네트워크 0. */
import { codeClosing, codeLead, factSentences } from './factSentence'
import type { Fact, FactLedger } from './factLedger'

const ledgerOf = (rows: readonly [string, string, number, string][]): FactLedger => {
  const facts = rows.map(([key, name, n, unit], i) => ({ id: `f${i + 1}`, key, name, value: { kind: 'count', n, unit } }) as unknown as Fact)
  return { month: '2026-12', timeBands: [], facts, shown: new Set(facts.map((f) => f.id)) } as unknown as FactLedger
}
const FULL = ledgerOf([
  ['visitDays|강', '강에 간 날 수', 9, '날'], ['photoCount', '각자의 하루를 뺀 사진 수', 34, '장'], ['afterDark|강', '해 진 뒤 강에 간 날 수', 5, '날'], ['photos|강', '강에서 찍은 사진 수', 15, '장'],
  ['received|a', '하준이 받은 답장의 몫', 52, '%'], ['word|무서운 이야기', '‘무서운 이야기’가 나온 메시지 수', 8, '개'], ['placeCount', '이름을 적어 둔 간 곳 수', 14, '곳'],
  ['dateCount', '데이트 수', 11, '번'], ['dateDays', '데이트한 날 수', 11, '날'], ['memoCount', '데이트에 남긴 메모 수', 8, '개'], ['talkDays', '글로 대화가 오간 날 수', 31, '날'], ['band:저녁|강', '저녁에 강에 간 날 수', 5, '날'],
])

it('"수는"이 없고, 운영에서 쓰는 말과 몫은 쓰지 않는다', () => {
  expect(factSentences(FULL)).toEqual([
    '강에 간 날은 아홉 날입니다.', '해 진 뒤 강에 간 날은 다섯 날입니다.', '강에서 찍은 사진은 15장입니다.', '‘무서운 이야기’가 나온 메시지는 8개입니다.',
    '이달의 데이트는 11번입니다.', '데이트한 날은 11일입니다.', '데이트에 남긴 메모는 8개입니다.', '글로 대화가 오간 날은 31일입니다.', '저녁에 강에 간 날은 다섯 날입니다.',
  ])
})

it('여는 글 셋 · 맺음 하나 · 같은 문장이 되면 맺음은 달의 기록', () => {
  expect([codeLead(FULL), codeClosing(FULL, codeLead(FULL))]).toEqual(['강에 간 날은 아홉 날입니다. 해 진 뒤 강에 간 날은 다섯 날입니다. 강에서 찍은 사진은 15장입니다.', '‘무서운 이야기’가 나온 메시지는 8개입니다.'])
  const few = ledgerOf([['dateCount', '데이트 수', 1, '번']])
  expect(codeClosing(few, codeLead(few))).toBe('12월의 기록입니다.')
  expect(codeClosing(few, 'AI가 쓴 여는 글입니다.')).toBe('이달의 데이트는 한 번입니다.')
  expect(codeLead(ledgerOf([]))).toBe('12월의 기록입니다.')
})

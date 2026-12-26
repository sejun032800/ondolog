/**
 * AI가 여는 글이나 맺음을 쓰지 못했을 때 장부의 사실로 만드는 문장. 말은 PM이 정한다 - 문장의 꼴은 모두 이 파일에 있다. 순수 함수.
 */
import { pickJosa } from '../../utils/josa'
import { factValueText, type Fact, type FactLedger } from './factLedger'

/**
 * 사실의 갈래(`key`의 앞부분) → "은/는 {값}입니다." 앞에 오는 말. 여기 없는 갈래는 이 문장에 쓰지 않는다
 * (받은 답장의 몫 · 사진 전체의 수 · 간 곳 수처럼 운영에서 쓰는 말이나, 날짜와 시각).
 */
const SUBJECT_OF: Readonly<Record<string, (name: string) => string>> = {
  visitDays: (name) => name, // 강에 간 날은 아홉 날입니다.
  afterDark: (name) => name, // 해 진 뒤 강에 간 날은 다섯 날입니다.
  band: (name) => name, // 저녁에 강에 간 날은 다섯 날입니다.
  photos: (name) => name, // 강에서 찍은 사진은 15장입니다.
  run: (name) => name, // 강에 가장 길게 연달아 간 날은 이틀입니다.
  sameDay: (name) => name, // 강과 북카페에 같은 날 간 날은 나흘입니다.
  aThenB: (name) => name, // 북카페에 간 뒤 같은 날 강에도 간 날은 나흘입니다.
  bThenA: (name) => name,
  word: (name) => name, // ‘무서운 이야기’가 나온 메시지는 8개입니다.
  dateCount: () => '이달의 데이트', // 이달의 데이트는 11번입니다.
  dateDays: (name) => name, // 데이트한 날은 11일입니다.
  memoCount: (name) => name, // 데이트에 남긴 메모는 8개입니다.
  talkDays: (name) => name, // 글로 대화가 오간 날은 31일입니다.
}

function sentenceOf(ledger: FactLedger, f: Fact): string | null {
  const subject = SUBJECT_OF[f.key.split(/[|:]/)[0]]?.(f.name.replace(/ 수$/, ''))
  return subject === undefined || f.value.kind !== 'count' ? null : `${subject}${pickJosa(subject, ['은', '는'])} ${factValueText(f, 'body', ledger.timeBands)}입니다.`
}

/** 목록에 보이는 사실로 만들 수 있는 문장 전부, 중요한 순서. */
export function factSentences(ledger: FactLedger): string[] {
  return ledger.facts.flatMap((f) => (ledger.shown.has(f.id) ? sentenceOf(ledger, f) ?? [] : []))
}

/** 여는 글 = 앞의 셋. 맺음 = 그다음 하나, 없으면 첫 문장. 여는 글에 이미 있는 문장이면 "12월의 기록입니다." */
export function codeLead(ledger: FactLedger): string {
  return factSentences(ledger).slice(0, 3).join(' ') || monthSentence(ledger)
}
export function codeClosing(ledger: FactLedger, lead: string): string {
  const all = factSentences(ledger)
  const one = all[3] ?? all[0]
  return one === undefined || lead.includes(one) ? monthSentence(ledger) : one
}
const monthSentence = (ledger: FactLedger): string => `${Number(ledger.month.slice(5, 7))}월의 기록입니다.`

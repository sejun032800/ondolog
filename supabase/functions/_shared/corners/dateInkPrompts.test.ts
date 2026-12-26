/// <reference types="jest" />
/** I2 나 3부 - 데이트 지시문(11절)의 예문을 우리 검사에 넣어 본다. "예문 베낌" 검사만 뺀다. 출력 예가 응답 꼴에 맞는지도 본다. */
import { DATE_BLOCK, DATE_EXAMPLE_TEXTS } from './dateInkPrompts.ts'
import { dateCaption, dateDesk, dateQuestion, dateSentences, dateTitle, dateWriteSchema, type DateDesk, type DateInkInput } from './dateArchiveInk.ts'
import type { DateRecord } from './cornerCommon.ts'
import { checkSentences } from '../inkSentence.ts'
import { dateTitleProblems, questionProblems } from '../../../../src/engine/corners/dateInk'

const PLACES: readonly [string, string, number][] = [['온실', '13:10', 1], ['호숫가', '15:20', 3], ['버스 정류장', '22:40', 1]]
const date = {
  id: 'x1', coupleId: 'c', kind: 'date', recalled: false, occurredAt: new Date('2026-05-09T00:00:00+09:00'),
  source: {
    dateOn: '2026-05-09', region: '경기', recallReason: null, dateLevel: { photos: [], userNotes: [] },
    stops: PLACES.map(([placeName, time, n], i) => ({ id: `x1-s${i + 1}`, seq: i + 1, time, placeName, lat: null, lng: null, userNotes: [], photos: Array.from({ length: n }, (_x, k) => ({ path: `c/${i}-${k}.jpg`, width: 1, height: 1, capturedAt: `2026-05-09T${time}:0${k}+09:00` })) })),
  },
} as unknown as DateRecord
const input = { source: { messages: [], setlog: [], photos: [], dates: [date], photoTimeKnown: {}, sizeLessPhotos: [] }, names: ['가온', '나리'], whoOf: new Map(), sizeLessSomewhere: false } as unknown as DateInkInput

let desk: DateDesk
beforeAll(() => {
  const r = dateDesk(input, date)
  if (!r.ok) throw new Error(r.detail)
  desk = r.desk
})
const factId = (key: string): string => desk.book.ledger.facts.find((f) => f.key === key)?.id as string
/** 예문의 번호를 이 장부의 번호로 넣고 코드 검사(6절)를 돌린다. */
function checked(x: string, e: string[], stopId?: string): { text: string; why?: string }[] {
  const own = (t: string): string => t.replace('f1', factId('dayStops|x1')).replace('f4', factId('stopPhotos|x1-s2')).replace('t3', desk.book.ledger.refs['x1-s2'].t as string)
  const r = checkSentences({
    book: desk.book, evidence: desk.records, known: (id) => desk.given.has(id), blocked: new Set(), quotable: new Set(), bigQuotes: new Set(), examples: [],
    ...(stopId === undefined ? {} : { stopId }),
  }, [{ side: 'left', raw: { x: own(x), e: e.map(own), k: 1 } }])
  return r.lines.map((l) => ({ text: l.text, ...(l.why === undefined ? {} : { why: l.why }) }))
}

it('좋은 예 - 제목 · 여는 글 · 캡션이 하나도 걸리지 않는다', () => {
  for (const x of DATE_EXAMPLE_TEXTS.slice(1)) expect(DATE_BLOCK.text).toContain(x)
  expect(DATE_BLOCK.text).toContain('["수목원 온실에서", "막차 버스까지"]')
  expect(dateTitleProblems(['수목원 온실에서', '막차 버스까지'], [], false)).toEqual([])
  expect(checked(DATE_EXAMPLE_TEXTS[1], ['f1'])).toEqual([{ text: '온실 문 앞에서 시작해 버스 정류장까지, 세 곳을 들렀습니다.' }])
  expect(checked(DATE_EXAMPLE_TEXTS[2], ['t3', 'f4'], 'x1-s2')).toEqual([{ text: '온실을 나와 낮 3시 20분에 호숫가로 옮겼습니다. 이곳에서 사진 3장을 남겼습니다.' }])
})

it('캡션 - 그 정류장에서 센 값이면 "센 곳이 없음"을 묻지 않고, 다른 정류장에서 센 값이면 묻는다(고침 5)', () => {
  const look = (stopId: string): readonly string[] => checkSentences({
    book: desk.book, evidence: desk.records, known: () => true, blocked: new Set(), quotable: new Set(), bigQuotes: new Set(), examples: [], stopId,
  }, [{ side: 'left', raw: { x: `이곳에서 사진 {${factId('stopPhotos|x1-s2')}}을 남겼습니다.`, e: ['x1'], k: 1 } }]).lines[0].look
  expect(look('x1-s2')).toEqual([])
  expect(look('x1-s1').join()).toContain('호숫가')
})

it('출력 예는 줄임표째로 읽힌다', () => {
  const sample = DATE_BLOCK.text.split('\n').pop() as string
  const r = dateWriteSchema.parse(JSON.parse(sample)) as { title: unknown; opening: unknown; captions: unknown[]; question: unknown }
  expect([dateTitle.safeParse(r.title), dateSentences.safeParse(r.opening), dateCaption.safeParse(r.captions[0]), dateQuestion.safeParse(r.question)].every((x) => x.success)).toBe(true)
})

it('물음의 꼴 - 해요체 한 문장', () => {
  expect([questionProblems('다음에는 호숫가를 한 바퀴 걸어 볼까요?', []), questionProblems('다음에는 호숫가를 한 바퀴 걸어 볼까요.', [])]).toEqual([[], []])
  expect(questionProblems('다음에는 호숫가를 한 바퀴 걸을까?', [])).not.toEqual([])
})

/// <reference types="jest" />
/**
 * I2 나 2부 - 지시문의 예문을 우리 검사에 넣어 본다. 좋은 예가 걸리면 AI가 예문을 따라 쓴 글이 모두 버려진다. "예문 베낌" 검사만 뺀다.
 * 예문은 다른 커플의 5월이라 5월 재료의 장부를 지어 넣는다.
 */
import { EXAMPLE_TEXTS, PICK_BLOCK, REVIEW_BLOCK, CHECK_BLOCK, WRITE_BLOCK } from './monthInkPrompts.ts'
import { articleSchema, checkSchema, pickSchema, reviewSchema, writeSchema } from './thisMonthInk.ts'
import { TIME_OF_DAY_LABELS } from '../timeOfDayLabel.ts'
import { buildFactLedger, type FactLedger, type LedgerSource } from '../../../../src/engine/corners/factLedger'
import { resolveFactText } from '../../../../src/engine/corners/factText'
import { bannedIn, isAsking, titleProblems, toneOk } from '../../../../src/engine/corners/monthInk'

const at = (day: number, time: string): string => `2026-05-${String(day).padStart(2, '0')}T${time}:00+09:00`
const VISITS: readonly [number, string][] = [[2, '14:00'], [9, '13:20'], [16, '15:00'], [23, '19:30']]
const source = {
  messages: [], photoTimeKnown: Object.fromEntries(VISITS.map(([d]) => [`p${d}`, true])), sizeLessPhotos: [], setlog: [],
  photos: VISITS.map(([d, t]) => ({ id: `p${d}`, source: { at: at(d, t), path: `x/p${d}.jpg` } })),
  dates: VISITS.map(([d, t]) => ({
    id: `d${d}`,
    source: {
      dateOn: at(d, t).slice(0, 10), region: '서울',
      stops: [{ id: `s${d}`, seq: 1, time: t, placeName: '골목 빵집', photos: [{ path: `x/p${d}.jpg` }], userNotes: d === 9 ? [{ id: 'memo9', authorId: 'a', authorName: '가', type: 'memo', text: '창가에 앉아 식빵이 나오기를 기다렸다.' }] : [] }],
    },
  })),
} as unknown as LedgerSource

let ledger: FactLedger
beforeAll(() => {
  const r = buildFactLedger(source, { month: '2026-05', timeBands: TIME_OF_DAY_LABELS })
  if (!r.ok) throw new Error(r.problems.join('\n'))
  ledger = r.ledger
})
const factId = (key: RegExp): string => ledger.facts.find((f) => key.test(f.key))?.id as string
/** 예문의 번호를 이 장부의 번호로. */
const own = (x: string): string => x
  .replace('{f2}', `{${factId(/^visitDays\|골목 빵집/)}}`).replace('{f3}', `{${factId(/^bandDays\|.*낮|^band.*낮/)}}`)
  .replace('{d2}', `{${ledger.refs.p9.d}}`).replace('{t4}', `{${ledger.refs.p9.t}}`)
/** 코드 검사(6절)가 이 문장을 막는 까닭. 의심 표시는 막는 것이 아니라 교정으로 보내는 것이다. */
function stopped(x: string, previous: string | null = null): string[] {
  const r = resolveFactText(ledger, {
    text: own(x), position: 'body', evidence: ['p9', 'd9', 's9', 'memo9'],
    ink: { people: ['가온', '나리'], quotable: new Set(), bigQuotes: new Set(), previous: previous === null ? null : { text: previous, dateIds: [] } },
  })
  if (r.status === 'failed') return r.failures.map((f) => `번호: ${f.replace(/「[^」]*」/g, '')}`)
  const text = r.status === 'clean' ? r.text : r.settle(Object.fromEntries(r.suspects.map((s) => [s.index, '맞다']))).text
  return [...(toneOk(text, false) ? [] : ['말투']), ...bannedIn(text, ['골목 빵집'])]
}

describe('쓰기 지시문(8-4)의 예문', () => {
  it('좋은 예 - 제목과 세 문장이 하나도 걸리지 않는다', () => {
    expect(WRITE_BLOCK.text).toContain('["식빵을 기다린", "골목"]')
    expect(titleProblems(['식빵을 기다린', '골목'], { at: 'headline', mayLike: false }, [])).toEqual([])
    const good = EXAMPLE_TEXTS.slice(1, 4)
    for (const x of good) expect(WRITE_BLOCK.text).toContain(x)
    expect([stopped(good[0]), stopped(good[1], '5월에 골목 빵집에 간 날은 나흘입니다.'), stopped(good[2])]).toEqual([[], [], []])
  })

  it('나쁜 예 - 감상 · 까닭 짐작 · 직접 쓴 숫자는 코드가 막는다', () => {
    for (const x of ['빵 냄새처럼 따뜻한 시간이었습니다', '늦잠을 잔 탓에 늦게 도착했습니다', '세 번이나 갔습니다']) {
      expect(WRITE_BLOCK.text).toContain(x)
      expect([x, stopped(x).length > 0]).toEqual([x, true])
    }
  })

  it('나쁜 예 가운데 하나("기록에 없는 일")는 코드가 가릴 수 없다 - 교정의 몫이다', () => {
    expect(stopped('아침 일찍 문 앞에서 기다렸습니다')).toEqual([])
    expect(REVIEW_BLOCK.text).toContain('함께 적힌 기록이나 사실에 있는가')
  })

  it('맺음의 묻는 꼴', () => {
    expect([isAsking('6월에는 어디에서 만날까요.'), isAsking('6월에는 어디에서 만나겠습니까.'), isAsking('6월에는 어디에서 만날까요?')]).toEqual([true, false, false])
  })
})

describe('출력 예가 응답 꼴에 맞는가', () => {
  const sample = (text: string, starts: string): string => {
    const from = text.indexOf(starts)
    return text.slice(from).split('\n')[0]
  }
  it('확인 · 교정의 출력 예는 그대로 읽힌다', () => {
    expect(checkSchema.safeParse(JSON.parse(sample(CHECK_BLOCK.text, '{"places"'))).success).toBe(true)
    expect(reviewSchema.safeParse(JSON.parse(sample(REVIEW_BLOCK.text, '{"checks"'))).success).toBe(true)
  })

  it('고르기의 출력 예는 기사 하나만 보인다 - 둘째를 더하면 읽힌다', () => {
    const one = JSON.parse(sample(PICK_BLOCK.text, '{"kind":"theme"')) as { articles: object[] }
    expect(pickSchema.safeParse(one).success).toBe(false)
    expect(pickSchema.safeParse({ ...one, articles: [one.articles[0], { ...one.articles[0], slot: 2 }] }).success).toBe(true)
    expect(pickSchema.safeParse({ kind: 'none' }).success).toBe(true)
  })

  it('쓰기의 출력 예는 [...] 줄임표를 문장으로 채우면 읽힌다', () => {
    const line = '[{"x":"...","e":["..."],"k":1}]'
    const r = writeSchema.safeParse(JSON.parse(sample(WRITE_BLOCK.text, '{"headline"').split('[...]').join(line)))
    expect(r.success && r.data.articles?.map((a) => articleSchema.safeParse(a).success)).toEqual([true])
  })
})

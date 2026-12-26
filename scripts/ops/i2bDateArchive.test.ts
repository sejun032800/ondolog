/// <reference types="jest" />
/**
 * I2 나 3부 - ink에 맞춘 데이트 아카이브의 쓰기 · 검사 · 교정(위임 m20-i2b 10 · 11절). 지어낸 12월 재료와 지어낸 응답 - 네트워크 0 · LLM 0.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { assembleCornerInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { validateCornerResponse } from '../../supabase/functions/_shared/cornerPipeline.ts'
import { assembleIssueExtras } from '../../supabase/functions/_shared/extrasAssembly.ts'
import { runDateArchiveInk, type DateInkResult } from '../../supabase/functions/_shared/dateArchiveInkRun.ts'
import { dateArchiveAnswer, dateArchiveInkSpec, type DateInkInput } from '../../supabase/functions/_shared/corners/dateArchiveInk.ts'
import type { DateRecord } from '../../supabase/functions/_shared/corners/cornerCommon.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import type { LlmResult } from '../../supabase/functions/_shared/llmClient.ts'
import type { DateArchivePayload } from '../../src/types/corners/storedContent.ts'
import { CAPTION_LIMIT, DATE_FALLBACK_QUESTION, OPENING_LIMIT, QUESTION_LIMIT, codeDateTitle, leadDate, secondDate } from '../../src/engine/corners/dateInk.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from './fixtures/m1-month/dataset.ts'
import { DEC_LAT, buildDecTables, decSecrets } from './fixtures/dec2026/tables.ts'
import { inkResponder, type DatePatch, type DateReply } from './fixtures/dec2026/dateInkReplies.ts'
import type { MonthAsk } from './fixtures/dec2026/monthInkReplies.ts'
import { whoWrote } from './monthInkInput.ts'
import { memoryStore } from './opsMemoryStore.ts'

const CONTEXT = { coupleId: COUPLE_ID, cadence: 'monthly' as const, edition: 'ink' as const, period: { start: new Date('2026-12-01T00:00:00+09:00'), end: new Date('2027-01-01T00:00:00+09:00') } }
let base: DateInkInput
beforeAll(async () => {
  const store = memoryStore({ tables: buildDecTables(), couple: { id: COUPLE_ID, status: 'active', nickname: 'test', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: null })) } as never })
  const assembled = await assembleCornerInput(store.assemblyClient, CONTEXT, 'issue-1')
  const extras = await assembleIssueExtras(store.assemblyClient, CONTEXT, assembled.photos.map((p) => p.id))
  base = { source: { ...assembled, setlog: [] }, names: extras.names, whoOf: whoWrote(assembled, extras), sizeLessSomewhere: assembled.exclusions.photosWithoutSize > 0 }
})

interface Ran { readonly result: DateInkResult; readonly steps: string[]; readonly asks: MonthAsk[]; readonly input: DateInkInput }
async function run(patch: DatePatch = {}, over: Partial<DateInkInput> = {}, down?: string): Promise<Ran> {
  const reply = inkResponder({ date: patch })
  const input = { ...base, ...over }
  const [steps, asks]: [string[], MonthAsk[]] = [[], []]
  const result = await runDateArchiveInk(input, {
    call: async (request: LlmRequest): Promise<LlmResult> => {
      const ask = { system: request.system.map((b) => b.text).join('\n\n'), user: request.user.map((b) => b.text).join('\n\n') }
      const r = reply(ask)
      asks.push(ask)
      steps.push(r?.step.slice(5) ?? '?')
      return (r?.step === `date:${down}` ? { ok: false, detail: 'timeout' } : { ok: true, text: r?.text ?? '{}' }) as unknown as LlmResult
    },
  } as never)
  return { result, steps, asks, input }
}
function saved(r: Ran): DateArchivePayload {
  if (r.result.outcome !== 'success') throw new Error(JSON.stringify(r.result))
  const input = { dates: r.input.source.dates }
  const v = validateCornerResponse(JSON.stringify(dateArchiveAnswer(input, r.result.leadId, r.result.texts)), dateArchiveInkSpec(input, CONTEXT, r.result.texts), CONTEXT, input.dates)
  if (!v.ok) throw new Error(v.detail)
  return (v.content as unknown as { payload: DateArchivePayload }).payload
}
const articleOf = (r: Ran, id: string) => {
  const a = saved(r).articles.find((x) => x.dateId === id)
  if (a === undefined) throw new Error(id)
  return a
}
const suggestion = (r: Ran, id = 'd06') => articleOf(r, id).closingQuestions.find((q) => q.type === 'suggestion')
const onlyLead = (edit: (r: DateReply, round: number) => DateReply | string): DatePatch => ({ write: (r, date, round) => (date === 'd06' ? edit(r, round) : r) })
/** 재료를 바꾼 데이트 하나. */
const dateLike = (id: string, dateOn: string, stops: { photos?: number; notes?: number; time?: string; place?: string | null }[], recalled = false): DateRecord =>
  ({
    id, coupleId: COUPLE_ID, kind: 'date', recalled, occurredAt: new Date(`${dateOn}T00:00:00+09:00`),
    source: {
      dateOn, region: null, recallReason: recalled ? 'anniversary' : null, dateLevel: { photos: [], userNotes: [] },
      stops: stops.map((s, i) => ({
        id: `${id}-s${i + 1}`, seq: i + 1, ...(s.time === undefined ? {} : { time: s.time }), placeName: s.place === undefined ? `곳${i + 1}` : s.place, lat: null, lng: null,
        photos: Array.from({ length: s.photos ?? 0 }, (_x, k) => ({ path: `${COUPLE_ID}/${id}-${i}-${k}.jpg`, width: 10, height: 10, capturedAt: `${dateOn}T12:0${k}:00+09:00` })),
        userNotes: Array.from({ length: s.notes ?? 0 }, (_x, k) => ({ id: `${id}-n${i}${k}`, authorId: SEJUN_ID, authorName: '하준', type: 'memo' as const, text: '메모' })),
      })),
    },
  }) as unknown as DateRecord

describe('부르는 범위(10절)', () => {
  it('대표와 둘째만 · 데이트 하나에 두 번 · 나머지는 코드의 글', async () => {
    const r = await run()
    expect(r.steps).toEqual(['d06:write', 'd06:review', 'd12:write', 'd12:review'])
    const p = saved(r)
    expect(p.articles).toHaveLength(11)
    expect(p.articles.filter((a) => a.featured).map((a) => a.dateId)).toEqual(['d06'])
    expect(p.articles.filter((a) => a.opening !== undefined).map((a) => a.dateId)).toEqual(['d06', 'd12'])
    for (const a of p.articles.filter((x) => !['d06', 'd12'].includes(x.dateId))) {
      expect(a.titleByCode).toBe(true)
      expect(a.stops.every((s) => s.aiCaption === null)).toBe(true)
      expect(a.closingQuestions.map((q) => q.source)).toEqual(['fixed', 'fixed', 'fallback'])
    }
    expect(p.summary.dateCount).toBe(11)
    expect(p.mapInfographic?.pins.length).toBeGreaterThan(11)
  })

  it('저장된 글 · 렌더 시험이 쓰는 견본과 같다 · 운영 기록에 문장이 없다', async () => {
    const r = await run()
    const a = articleOf(r, 'd06')
    expect([a.title, a.titleLines, a.titleByCode]).toEqual(['놀이공원의 오전에서 작은 술집의 밤까지', ['놀이공원의 오전에서', '작은 술집의 밤까지'], undefined])
    expect(a.opening).toBe('놀이공원 광장에서 시작해 작은 술집까지, 두 사람은 여섯 곳을 들렀습니다.')
    expect(a.stops.map((s) => s.aiCaption)).toEqual([null, '놀이공원 광장에서 나와 낮 12시 40분에 단지 산책길로 갔습니다. 이곳에서 찍은 사진은 1장입니다.', null, null, null, null])
    expect(a.closingQuestions[2]).toEqual({ type: 'suggestion', text: '다 마른 그림을 찾으러 갈 때는 어디에 들러 볼까요?', basis: '그림 공방에 남긴 메모', source: 'ai' })
    expect(JSON.stringify(r.result.outcome === 'success' && r.result.log)).not.toMatch(/습니다|까요|놀이공원|술집/)
    const sample = JSON.parse(readFileSync(join(__dirname, '../../render/tests/i2b_date_content.json'), 'utf8')) as unknown
    expect(sample).toEqual(JSON.parse(JSON.stringify(saved(r))))
  })

  it('대표 - 이번 달 먼저 → 구간 사진 수 → 기록이 있는 구간 수 → 시각 폭 → 이른 날짜. 순서를 섞어도 같다', () => {
    const pick = (...d: DateRecord[]): (string | undefined)[] => [leadDate(d)?.id, leadDate([...d].reverse())?.id]
    const same = (id: string): string[] => [id, id]
    expect(pick(dateLike('a', '2026-12-01', [{ photos: 1 }]), dateLike('r', '2025-12-01', [{ photos: 9 }], true))).toEqual(same('a'))
    expect(pick(dateLike('a', '2026-12-01', [{ photos: 1, notes: 3 }]), dateLike('b', '2026-12-02', [{ photos: 2 }]))).toEqual(same('b'))
    expect(pick(dateLike('a', '2026-12-01', [{ photos: 2, notes: 5 }, {}]), dateLike('b', '2026-12-02', [{ photos: 2, notes: 1 }, { notes: 1 }]))).toEqual(same('b'))
    expect(pick(dateLike('a', '2026-12-01', [{ time: '10:00' }, { time: '12:00' }]), dateLike('b', '2026-12-02', [{ time: '20:00' }, { time: '00:30' }]))).toEqual(same('b')) // 자정을 넘긴 네 시간 반
    expect(pick(dateLike('b', '2026-12-02', [{}]), dateLike('a', '2026-12-01', [{}]))).toEqual(same('a'))
    expect(leadDate([])).toBeNull()
  })

  it('둘째 - 대표가 아닌 이번 달 데이트 가운데 재료가 가장 많은 날. 지난 데이트는 아니다', () => {
    const [a, b, c] = [dateLike('a', '2026-12-01', [{ photos: 5 }]), dateLike('b', '2026-12-02', [{}, {}, { notes: 1 }]), dateLike('c', '2026-12-03', [{ photos: 3 }])]
    const old = dateLike('r', '2025-12-01', [{ photos: 9 }], true)
    expect(secondDate([c, b, a, old], a)?.id).toBe('b')
    expect(secondDate([a, old], a)).toBeNull()
  })

  it('데이트 하나뿐이면 두 번 · 하나도 없으면 부르지 않는다', async () => {
    const one = await run({}, { source: { ...base.source, dates: base.source.dates.filter((d) => d.id === 'd06') } })
    expect(one.steps).toEqual(['d06:write', 'd06:review'])
    const none = await run({}, { source: { ...base.source, dates: [] } })
    expect([none.result.outcome, none.steps]).toEqual(['none', []])
  })
})

describe('보내는 것', () => {
  it('그 데이트 하나만 - 다른 날 · 대화 · 좌표 · 파일 이름 · 게스트의 글이 없고 정류장마다 id가 있다', async () => {
    const { asks } = await run()
    const all = JSON.stringify(asks)
    expect(decSecrets().filter((s) => all.includes(s))).toEqual([])
    expect(all).not.toMatch(new RegExp(`${DEC_LAT}|\\.jpg|"m\\d{3}"`))
    expect(asks[0].user).not.toContain('d12')
    const line = asks[0].user.split('\n').find((l) => l.startsWith('{')) as string
    const sent = JSON.parse(line) as { recalled: boolean; stops: { id: string; time: string; photoCount: number }[] }
    expect(sent.recalled).toBe(false)
    expect(sent.stops.map((s) => s.id)).toEqual(['d06-s1', 'd06-s2', 'd06-s3', 'd06-s4', 'd06-s5', 'd06-s6'])
    expect(asks[0].user).toContain('f1 | 이날 들른 곳 수 | 여섯 곳')
    expect(asks[0].user).toContain('단지 산책길에서 찍은 사진 수 | 1장')
  })

  it('교정에는 그날의 기록이 함께 간다 · 물음에는 ask', async () => {
    const { asks } = await run()
    const rows = asks[1].user.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as { part: string; ask?: number; records: { stops: unknown[] }[] })
    expect(rows.map((r) => r.part)).toEqual(['제목', '여는 글', '캡션(단지 산책길)', '캡션(단지 산책길)', '물음', '물음의 근거'])
    expect(rows.every((r) => r.records.length === 1 && r.records[0].stops.length === 6)).toBe(true)
    expect(rows.map((r) => r.ask)).toEqual([undefined, undefined, undefined, undefined, 1, undefined])
  })
})

describe('검사 · 교정 · 한 번만 다시', () => {
  it('걸린 자리만 다시 묻고 확인된 자리는 처음 글 그대로다', async () => {
    const r = await run(onlyLead((w, n) => (n === 1 ? { ...w, opening: [{ x: '여섯 곳을 6번 들른 아주 긴 하루였습니다.', e: ['d06'] }] } : { ...w, title: { lines: ['바뀐 제목의', '다른 하루'], e: ['d06'] } })))
    expect(r.steps.slice(0, 4)).toEqual(['d06:write', 'd06:review', 'd06:write', 'd06:review'])
    expect(r.asks[2].user).toMatch(/\n- opening: 최소 길이보다 짧음/)
    expect(r.asks[2].user).not.toMatch(/\n- (title|question|captions)/)
    expect([articleOf(r, 'd06').titleLines?.[0], articleOf(r, 'd06').opening]).toEqual(['놀이공원의 오전에서', '놀이공원 광장에서 시작해 작은 술집까지, 두 사람은 여섯 곳을 들렀습니다.'])
  })

  it('두 번 다 못 쓰면 코드 제목 · 여는 글과 캡션은 비움 · 대체 물음. 호는 멈추지 않는다', async () => {
    const r = await run(onlyLead(() => 'JSON이 아님'))
    expect(r.steps).toEqual(['d06:write', 'd06:write', 'd12:write', 'd12:review'])
    const a = articleOf(r, 'd06')
    expect([a.titleLines, a.titleByCode, a.opening]).toEqual([['놀이공원 광장에서', '작은 술집까지'], true, undefined])
    expect(a.stops.every((s) => s.aiCaption === null)).toBe(true)
    expect(suggestion(r)).toEqual({ type: 'suggestion', text: DATE_FALLBACK_QUESTION, source: 'fallback' })
  })

  it.each(['no', 'unknown', '', 'YES'])('교정이 "%s"면 아무 글도 남지 않는다', async (v) => {
    const r = await run({ review: (c) => ({ checks: c.checks.map((x) => ({ ...x, v })) }) })
    expect(r.steps).toHaveLength(8) // 데이트 하나에 많아야 네 번
    expect(saved(r).articles.every((a) => a.titleByCode && a.opening === undefined && a.stops.every((s) => s.aiCaption === null))).toBe(true)
    expect([suggestion(r)?.source, suggestion(r, 'd12')?.source]).toEqual(['fallback', 'fallback'])
  })

  it('교정이 고쳐 쓴 글을 돌려줘도 저장하지 않는다', async () => {
    const r = await run({ review: (c) => ({ checks: c.checks.map((x) => ({ ...x, text: '지어낸 문장입니다.' })) }) })
    expect(JSON.stringify(saved(r))).not.toContain('지어낸')
  })

  const opening = (x: string, e = ['d06']) => (w: DateReply): DateReply => ({ ...w, opening: [{ x, e }] })
  it.each([
    ['직접 쓴 숫자', opening('놀이공원 광장에서 시작해 작은 술집까지 6곳을 들렀습니다.')],
    ['직접 쓴 우리말 수', opening('놀이공원 광장에서 시작해 작은 술집까지 여섯 곳을 들렀습니다.')],
    ['없는 번호', opening('놀이공원 광장에서 시작해 작은 술집까지 {f99}을 들렀습니다.')],
    ['주지 않은 id', opening('놀이공원 광장에서 시작해 작은 술집까지 갔습니다.', ['d12'])],
    ['근거 없음', opening('놀이공원 광장에서 시작해 작은 술집까지 갔습니다.', [])],
    ['반말', opening('놀이공원 광장에서 시작해 작은 술집까지 갔다.')],
    ['감상', opening('놀이공원 광장에서 시작해 작은 술집까지 행복한 하루였습니다.')],
    ['원문 옮김', opening('이날 두 사람이 본 광장이 텅 비어 있었다고 합니다. 하늘이 너무 파래서 사진을 찍으면 달랐습니다.')],
    ['예문 베낌', opening('온실 문 앞에서 시작해 버스 정류장까지, {f1}을 들렀습니다.', ['f1'])],
    ['열쇠 더함', (w: DateReply): DateReply => ({ ...w, opening: [{ x: '놀이공원 광장에서 시작해 작은 술집까지 갔습니다.', e: ['d06'], note: 1 } as never] })],
    ['너무 긴 글', opening('놀이공원 광장에서 시작해 단지 산책길과 빨간 문 북카페와 그림 공방과 과천 물가 밤거리를 지나 작은 술집까지 갔습니다.')],
  ])('나쁜 여는 글(%s)은 지면에 가지 않는다', async (_n, edit) => {
    expect(articleOf(await run(onlyLead(edit)), 'd06').opening).toBeUndefined()
  })

  it('같은 꼴의 바른 글은 모두 남는다(위의 나쁜 글이 다른 까닭으로 걸린 것이 아니다)', async () => {
    const a = articleOf(await run(onlyLead((w) => titled('놀이공원 광장의', '파란 오전')(opening('놀이공원 광장에서 시작해 작은 술집까지 갔습니다.')(w)))), 'd06')
    expect([a.opening, a.titleByCode]).toEqual(['놀이공원 광장에서 시작해 작은 술집까지 갔습니다.', undefined])
  })

  const titled = (...lines: string[]) => (w: DateReply): DateReply => ({ ...w, title: { lines, e: ['d06'] } })
  it.each([
    ['"~다"로 끝남', titled('광장에서 시작해', '술집에서 끝났다')], ['한 줄 14자', titled('가나다라마바사아자차카타파하', '밤')], ['세 줄', titled('광장', '공방', '술집')],
    ['평가', titled('두 사람의', '완벽한 하루')], ['한 사람을 부름', titled('하준이 걸은', '광장과 산책길')], ['조사만 다음 줄', titled('놀이공원 광장', '에서 술집까지')],
    ['예문', titled('수목원 온실에서', '막차 버스까지')], ['직접 쓴 숫자', titled('여섯 곳을 지난', '하루의 끝')], ['근거 없음', (w: DateReply): DateReply => ({ ...w, title: { lines: ['광장에서', '술집까지'], e: [] } })],
  ])('나쁜 제목(%s)은 코드 제목이 된다', async (_n, edit) => {
    expect(articleOf(await run(onlyLead(edit)), 'd06')).toMatchObject({ titleByCode: true, titleLines: ['놀이공원 광장에서', '작은 술집까지'] })
  })

  const asked = (x: string) => (w: DateReply): DateReply => ({ ...w, question: { x, basis: '그림 공방', e: [] } })
  it.each([
    ['합니다체', asked('다음에는 그림 공방에 다시 가겠습니까?')], ['반말', asked('다음에는 그림 공방에 다시 가 볼까?')], ['점수', asked('그림 공방에서 보낸 시간은 몇 점인가요?')],
    ['가장 좋았던 것', asked('이날 간 곳 가운데 가장 좋은 곳은 어디인가요?')], ['까닭', asked('그림 공방에서 왜 파스텔을 섞었나요?')], ['한 사람의 행동', asked('다영 씨는 다음에 무엇을 그려 볼까요?')],
    ['두 문장', asked('그림을 찾으러 가요. 어디에 들러 볼까요?')], ['너무 짧음', asked('또 가 볼까요?')], ['너무 긺', asked('다음에 그림 공방에 그림을 찾으러 갈 때는 놀이공원 광장에도 들러서 산책해 볼까요?')],
  ])('나쁜 물음(%s)은 대체 문구가 된다', async (_n, edit) => {
    expect(suggestion(await run(onlyLead(edit)))).toEqual({ type: 'suggestion', text: DATE_FALLBACK_QUESTION, source: 'fallback' })
  })

  it('물음은 e가 비어도 남고, 근거 칸만 걸리면 그 칸만 비운다', async () => {
    expect(suggestion(await run(onlyLead(asked('다음에는 그림 공방에서 무엇을 그려 볼까요?'))))).toEqual({ type: 'suggestion', text: '다음에는 그림 공방에서 무엇을 그려 볼까요?', basis: '그림 공방', source: 'ai' })
    const r = await run({ review: (c, _d, _n, ask) => ({ checks: c.checks.map((x, i) => ({ ...x, v: ask.user.split('\n').filter((l) => l.startsWith('{'))[i].includes('"part":"물음의 근거"') ? 'no' : 'yes' })) }) })
    expect(suggestion(r)).toEqual({ type: 'suggestion', text: '다 마른 그림을 찾으러 갈 때는 어디에 들러 볼까요?', source: 'ai' })
    expect(r.steps).toHaveLength(4)
  })

  it('캡션 - 두 사람의 글이 있는 곳 · 이름 없는 곳 · 모르는 곳에는 싣지 않고 다시 묻지도 않는다', async () => {
    const line = { x: '앞의 곳을 나와 {T:d06-s2}에 이곳으로 옮겨 왔습니다.', e: ['T:d06-s2'] }
    const r = await run(onlyLead((w) => ({ ...w, captions: [{ stopId: 'd06-s1', s: [line] }, { stopId: '없는곳', s: [line] }] })))
    expect(r.steps).toHaveLength(4)
    expect(articleOf(r, 'd06').stops.every((s) => s.aiCaption === null)).toBe(true)
    const nameless = base.source.dates.map((d) => (d.id !== 'd06' ? d : { ...d, source: { ...d.source, stops: d.source.stops.map((s) => (s.seq === 2 ? { ...s, placeName: null } : s)) } }))
    const q = await run(onlyLead((w) => ({ ...w, captions: [{ stopId: 'd06-s2', s: [line] }], opening: [{ x: '놀이공원 광장에서 시작해 작은 술집까지 갔습니다.', e: ['d06'] }] })), { source: { ...base.source, dates: nameless } })
    expect(q.steps).toHaveLength(4)
    expect(articleOf(q, 'd06').stops[1].aiCaption).toBeNull()
    expect(q.asks[0].user).not.toContain('이날 들른 곳 수') // 이름 없는 곳이 있으면 몇 곳인지 말하지 않는다
  })

  it('첫 문장이 빠지면 거기 기댄 문장도 빠진다', async () => {
    const r = await run({ review: (c, d, _n, ask) => ({ checks: c.checks.map((x, i) => ({ ...x, v: d === 'd06' && ask.user.split('\n').filter((l) => l.startsWith('{'))[i].includes('단지 산책길로 갔습니다') ? 'no' : 'yes' })) }) })
    expect(articleOf(r, 'd06').stops[1].aiCaption).toBeNull()
  })
})

describe('지난 데이트가 대표일 때', () => {
  const recalled = (): DateRecord[] => base.source.dates.filter((d) => d.id === 'd06').map((d) => ({ ...d, recalled: true, occurredAt: new Date('2025-12-06T00:00:00+09:00'), source: { ...d.source, dateOn: '2025-12-06', recallReason: 'anniversary' } }))
  it('같은 방식으로 쓰고 recalled를 알린다 · 이번 달 요약에는 세지 않는다', async () => {
    const r = await run({}, { source: { ...base.source, photos: [], dates: recalled() } })
    expect(r.steps).toEqual(['d06:write', 'd06:review'])
    expect(r.asks[0].user).toContain('"recalled":true')
    expect(r.asks[0].user).toContain('단지 산책길에서 찍은 사진 수 | 1장')
    expect(articleOf(r, 'd06')).toMatchObject({ recalled: true, featured: true, opening: expect.any(String) })
    expect(saved(r).summary.dateCount).toBe(0)
  })
  it('다 세지 못한 사진이 있을 수 있으면 장수를 주지 않는다 · "그때"는 걸린다', async () => {
    const r = await run(onlyLead((w) => ({ ...w, opening: [{ x: '그때 놀이공원 광장에서 시작해 작은 술집까지 갔습니다.', e: ['d06'] }] })), { sizeLessSomewhere: true, source: { ...base.source, photos: [], dates: recalled() } })
    expect(r.asks[0].user).not.toContain('사진 수 |')
    expect(articleOf(r, 'd06').opening).toBeUndefined()
  })
})

describe('호출 실패', () => {
  it.each(['d06:write', 'd06:review', 'd12:write', 'd12:review'])('%s가 실패하면 멈춘다', async (down) => {
    const r = await run({}, {}, down)
    expect(r.result).toMatchObject({ outcome: 'halted', stage: `${down.slice(4)}_failed` })
    expect(r.steps[r.steps.length - 1]).toBe(down)
  })
})

describe('코드 제목 · 대체 문구', () => {
  it('첫 장소와 마지막 장소 · 같은 곳이면 하나 · 이름을 모르거나 길면 날짜', () => {
    const t = (...places: (string | null)[]): string[] => codeDateTitle(dateLike('a', '2026-12-06', places.map((place) => ({ place }))))
    expect([t('북카페', '강', '술집'), t('북카페'), t('북카페', '강', '북카페')]).toEqual([['북카페에서', '술집까지'], ['북카페'], ['북카페']])
    expect([t('북카페', null), t(), t('아주아주긴이름의박물관이층', '강')]).toEqual([['12월 6일'], ['12월 6일'], ['12월 6일']])
  })
  it('대체 문구도 물음의 길이와 말투에 맞는다', () => {
    const n = Array.from(DATE_FALLBACK_QUESTION).length
    expect(n >= QUESTION_LIMIT.min && n <= QUESTION_LIMIT.max).toBe(true)
    expect([OPENING_LIMIT, CAPTION_LIMIT, QUESTION_LIMIT]).toEqual([{ goal: 47, min: 20, max: 55 }, { goal: 60, min: 15, max: 115 }, { goal: 30, min: 10, max: 36 }])
  })
})

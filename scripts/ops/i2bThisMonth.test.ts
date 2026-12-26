/// <reference types="jest" />
/**
 * I2 나 2부 - ink 이달의 우리(위임 `phase-7/m20-i2b-dispatch-writing.md` 4 ~ 9절, 시험 1 ~ 5 · 7). 지어낸 12월 재료 + 지어낸 응답 - 네트워크 0 · LLM 0.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { assembleIssueExtras } from '../../supabase/functions/_shared/extrasAssembly.ts'
import { assembleCornerInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import type { LlmResult } from '../../supabase/functions/_shared/llmClient.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import type { MonthInkInput } from '../../supabase/functions/_shared/corners/thisMonthInk.ts'
import { runThisMonthInk, type MonthInkResult } from '../../supabase/functions/_shared/thisMonthInkRun.ts'
import { ThisMonthPayloadSchema, type ThisMonthPayload } from '../../src/types/corners/storedContent.ts'
import { monthInkResponder, monthStepOf, rowsOf, type MonthAsk, type MonthPatch, type MonthStep, type Sentence, type WriteReply } from './fixtures/dec2026/monthInkReplies.ts'
import { buildDecTables, decSecrets } from './fixtures/dec2026/tables.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from './fixtures/m1-month/dataset.ts'
import { monthInkInput } from './monthInkInput.ts'
import { memoryStore } from './opsMemoryStore.ts'

const PERIOD = { start: new Date('2026-12-01T00:00:00+09:00'), end: new Date('2027-01-01T00:00:00+09:00') }
let base: MonthInkInput
beforeAll(async () => {
  const store = memoryStore({ tables: buildDecTables(), couple: { id: COUPLE_ID, status: 'active', nickname: 'test', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: null })) } as never })
  const context = { coupleId: COUPLE_ID, cadence: 'monthly' as const, period: PERIOD }
  const assembled = await assembleCornerInput(store.assemblyClient, context, 'issue-1')
  const extras = await assembleIssueExtras(store.assemblyClient, context, assembled.photos.map((p) => p.id))
  base = monthInkInput({ assembled, extras, setlog: [], recent: [], usedQuotes: new Set(), periodStart: '2026-12-01', periodEndExclusive: '2027-01-01' })
})

interface Ran { readonly result: MonthInkResult; readonly asks: { step: MonthStep; ask: MonthAsk }[] }
/** `down` = 그 단계의 몇 번째 부름을 실패시키는가(호출 실패 · 시간 초과 · 거절은 클라이언트가 같은 `ok: false`로 알린다). */
async function run(patch: MonthPatch = {}, over: Partial<MonthInkInput> = {}, down?: MonthStep): Promise<Ran> {
  const reply = monthInkResponder(patch)
  const asks: Ran['asks'] = []
  const result = await runThisMonthInk({ ...base, ...over }, {
    call: async (request: LlmRequest): Promise<LlmResult> => {
      const ask = { system: request.system.map((b) => b.text).join('\n\n'), user: request.user.map((b) => b.text).join('\n\n') }
      const step = monthStepOf(ask) as MonthStep
      asks.push({ step, ask })
      if (step === down) return { ok: false, detail: 'timeout' } as unknown as LlmResult
      return { ok: true, text: reply(ask) } as unknown as LlmResult
    },
  } as never)
  return { result, asks }
}
function saved(r: Ran): ThisMonthPayload {
  if (r.result.outcome !== 'success') throw new Error(JSON.stringify(r.result))
  return ThisMonthPayloadSchema.parse(r.result.payload)
}
const steps = (r: Ran): string => r.asks.map((a) => a.step).join(' ')
const printed = (p: ThisMonthPayload): string =>
  [p.theme.headline, p.theme.lead, p.theme.leadShort, p.closing, p.closingShort, ...p.articles.flatMap((a) => [a.title, a.body, a.leftShort, a.rightShort, a.quote?.text, a.quote?.second?.text])].filter((x) => x !== undefined).join('\n')
const photoIds = (a: ThisMonthPayload['articles'][number]): string[] => a.evidence.flatMap((e) => (e.type === 'photo' ? [/(p\d+)\.jpg/.exec(e.photoPath)?.[1] ?? ''] : []))
const article = (w: WriteReply, slot: number) => (w.articles ?? []).find((a) => a.slot === slot)
const text = (x: string, e: string[], k = 0): Sentence => ({ x, e, k })

/** 근거를 줄여도 쓸 수 있는 둘째 기사 - 대화만 근거로 삼는다. */
const LONG_LEFT = [text('아침에는 {p2}가 전시 시각을 확인했고, {p1}는 여의도 역에서 만나자고 답했습니다.', ['m117', 'm118'], 1), text('두 사람은 전시를 보러 가는 길에도 시각과 만날 곳을 대화로 나누어 정했습니다.', ['m117', 'm118'], 1)]
const LONG_RIGHT = [text('밤에는 {p1}가 {p2}에게 추천받은 노래를 들었다고 적었습니다.', ['m119'], 1), text('{p2}는 노을을 볼 때 듣기 좋은 노래라고 답했습니다.', ['m120'], 1), text('두 사람은 그 노래를 두고 대화를 이어 갔습니다.', ['m119', 'm120'], 1)]

describe('처음부터 끝까지(12월 재료)', () => {
  it('네 번 부르고 네 편을 저장한다 · 렌더 시험이 쓰는 견본과 같다', async () => {
    const r = await run()
    expect(steps(r)).toBe('pick check write review')
    const p = saved(r)
    expect(p.articles.map((a) => a.title)).toEqual(['강가 계단의 무서운 이야기', '전시장에서 강으로 간 날', '빨간 문 북카페의 창가', '비 온 날의 학교 앞'])
    expect(p.articles.map((a) => a.quote?.attribution)).toEqual(['12.09 — 다영 · 하준', '12.14 — 하준의 메모', '12.07 — 하준', undefined])
    expect(p.articles.map((a) => a.evidenceLine === undefined)).toEqual([false, true, true, true])
    expect(p.quotedMessageIds).toEqual(['m055', 'm068', 'm069', 'm162'])
    expect(p.articles[3].left).toContain('하준 씨가 ‘비 그치면 강 가자’라고 적었습니다.')
    expect(p.articles[0].evidence).toContainEqual({ type: 'photo', at: '2026-12-09T18:57:00+09:00', photoPath: `${COUPLE_ID}/issue-1/p10.jpg`, placeName: '강가 계단', takenBy: '다영' })
    // 고침 1 - 첫 기사는 강 · 셋째는 북카페의 사진만. 하루인 기사는 그날 모두. 본문이 말한 가장 늦은 사진(p28)이 든다
    expect(p.articles.map(photoIds)).toEqual([['p10', 'p11', 'p21', 'p27', 'p28', 'p30'], ['p17', 'p18', 'p19'], ['p01', 'p06', 'p23', 'p29'], ['p25', 'p26']])
    // 고침 2 · 3 - AI 3의 사실 목록
    const [toPick, , toWrite] = r.asks.map((a) => a.ask.user)
    for (const fact of ['강에 간 날 수 | 아홉 날', '해 진 뒤 강에 간 날 수 | 다섯 날', '강에서 찍은 사진 수 | 15장', '강에서 찍은 가장 늦은 사진의 시각(12월 23일) | 밤 10시 40분', '빨간 문 북카페에 간 날 수 | 다섯 날',
      '빨간 문 북카페에 간 뒤 같은 날 강에도 간 날 수 | 나흘', '‘무서운 이야기’가 나온 메시지 수 | 8개', '12월 14일 강에서 찍은 첫 사진과 마지막 사진 사이 | 11분', '12월 23일 강에서 찍은 첫 사진과 마지막 사진 사이 | 1시간 22분', '데이트한 날 수 | 11일', '글로 대화가 오간 날 수 | 31일']) expect(toWrite).toContain(` | ${fact}\n`)
    expect([toWrite.includes('다시 가기까지'), toPick.includes('다시 가기까지')]).toEqual([false, true])
    expect(r.asks[3].ask.user).toMatch(/기사 1이 다루는 것: .*기사 2가 다루는 것: .*기사 3이 다루는 것: .*기사 4가 다루는 것: /)
    const sample = JSON.parse(readFileSync(join(__dirname, '../../render/tests/i2b_month_content.json'), 'utf8')) as unknown
    expect(sample).toEqual(JSON.parse(JSON.stringify(p)))
  })

  it('근거의 사진 - 통째로 고른 데이트는 그날의 정류장 모두 · 짚은 정류장이 있으면 그곳만 · 자정을 넘긴 사진과 정류장 없는 사진은 뺀다', async () => {
    const photos = async (evidence: string[], over: Partial<MonthInkInput> = {}): Promise<string[]> => {
      const p = saved(await run({ pick: (x) => { x.articles[1].evidence = [...evidence, 'm117', 'm118', 'm119', 'm120', 'd14']; if (!evidence.includes('d14')) x.articles[1].evidence.pop(); x.articles[1].quoteIds = []; return x },
        write: (w) => { const a = article(w, 2); if (a !== undefined) Object.assign(a, { left: LONG_LEFT, right: LONG_RIGHT }); return w } }, over))
      return photoIds(p.articles[1])
    }
    expect(await photos(['d14'])).toEqual(['p17', 'p18', 'p19'])
    expect(await photos(['d14-s1'])).toEqual(['p17'])
    expect(await photos(['p18'])).toEqual(['p18', 'p19'])
    expect(await photos(['d14', 'd14-s1'])).toEqual(['p17'])
    const late = { ...base.source, photos: base.source.photos.map((p) => (p.id === 'p19' ? { ...p, source: { ...p.source, at: '2026-12-15T00:20:00+09:00' } } : p)) }
    expect(await photos(['d14'], { source: late })).toEqual(['p17', 'p18'])
  })

  it('여러 날을 다루는 기사 - 곳을 정할 수 없으면 문장이 가리킨 정류장의 사진만 · 날마다 고르게 · 묶이지 않은 곳도 같다', async () => {
    // 두 곳의 사실을 하나씩만 쓰면 같은 수라 정할 수 없다
    const tie = await run({ write: (w) => { const a = article(w, 3); if (a) a.left = [
      text('두 사람이 {m}에 빨간 문 북카페와 강에 같은 날 간 날은 {F:강과 빨간 문 북카페에 같은 날 간 날 수}입니다.', ['F:강과 빨간 문 북카페에 같은 날 간 날 수'], 1),
      text('{D:d20} {T:d20-s1}에는 창가 자리에 앉아 피자와 파스타를 먹었습니다.', ['d20', 'T:d20-s1'], 1),
      text('{D:d27} {T:d27-s1}에도 두 사람은 같은 곳에 들렀고 밤에는 계단으로 갔습니다.', ['d27', 'T:d27-s1'], 1)]; return w } })
    expect(photoIds(saved(tie).articles[2])).toEqual(['p23', 'p29'])
    // 강 사진이 여섯 장보다 많다 - 이른 날이 자리를 다 차지하지 않는다
    const many = await run({ pick: (p) => { p.articles[0].evidence.push('d05', 'd12', 'd14', 'd30'); return p } })
    const got = photoIds(saved(many).articles[0])
    expect(got).toHaveLength(6)
    expect(got).toContain('p28')
    expect(new Set(got.map((id) => base.source.photos.find((x) => x.id === id)?.source.at.slice(0, 10))).size).toBe(6)
  })

  it('여는 글과 맺음을 쓰지 못하면 장부의 사실로 만들고, 코드가 만들었다고 적는다 · 다음 호의 말이 없다', async () => {
    const p = saved(await run({ write: (w) => ({ ...w, ...(w.lead === undefined ? {} : { lead: [text('행복한 달이었습니다.', ['m001'])] }), ...(w.closing === undefined ? {} : { closing: [text('다음 호에서 만납니다.', [])] }) }) }))
    expect(p.theme.leadByCode).toBe(true)
    expect(p.closingByCode).toBe(true)
    expect(p.theme.lead).toBe('강에 간 날은 아홉 날입니다. 빨간 문 북카페에 간 날은 다섯 날입니다. 해 진 뒤 강에 간 날은 다섯 날입니다.')
    expect(p.closing).toBe('‘무서운 이야기’가 나온 메시지는 8개입니다.')
    expect(`${p.theme.lead} ${p.closing}`).not.toMatch(/다음|까요|바랍/)
    const ok = saved(await run())
    expect([ok.theme.leadByCode, ok.closingByCode]).toEqual([undefined, undefined])
  })

  it('과천의 물가는 확인에서 빠지고 강은 아홉 날 그대로 · 확인 호출이 실패하면 묶음 0 · 인용 0으로 이어 간다', async () => {
    const ok = await run()
    expect(ok.asks[2].ask.user).toMatch(/\| 강에 간 날 수 \| 아홉 날/)
    expect(ok.result.log.groups).toEqual({ offered: 1, checked: 1, kept: 1, placesDropped: 1 })
    const failed = await run({}, {}, 'check')
    expect(failed.asks[2].ask.user).not.toMatch(/\| 강에 간 날 수 \|/)
    expect(failed.result.log.checkFailed).toBe(true)
    expect(failed.asks[2].ask.user.match(/\{"quotes":\[\]\}/g)).toHaveLength(4)
  })
})

describe('보내지 않는 것(시험 1)', () => {
  it('게스트의 글 · 좌표 · 파일 이름 · 지난달 기록 · 가짜 00:00이 네 요청에 0 · 다툼은 고르기에만', async () => {
    const { asks } = await run()
    const all = JSON.stringify(asks)
    expect(decSecrets().filter((s) => all.includes(s))).toEqual([])
    for (const { ask } of asks.slice(2)) for (const said of ['오늘 왜 답이 없었어', '하루 종일 걱정했는데', '나도 미안']) expect(ask.user).not.toContain(said)
    expect(rowsOf(asks[0].ask).find((r) => r.id === 'p25')).toEqual({ id: 'p25', d: 'd21', photo: 1, date: '2026-12-21', weekday: '월요일', place: '다영 학교 앞', stop: 'd21-s1', by: 'p2' })
  })
})

describe('다툼이 오간 대화(4절)', () => {
  it('구간의 메시지를 근거 · 인용으로 골라도 빠진다', async () => {
    const r = await run({ pick: (p) => { p.articles[3].evidence.push('m131'); p.articles[3].quoteIds = [['m132']]; p.articles[3].shortIds = ['m134']; return p } })
    expect(r.asks[2].ask.user).not.toContain('m131')
    expect(JSON.stringify(saved(r))).not.toMatch(/걱정이 앞섰어|한 줄이라도|제일 먼저 말하고/)
  })

  it('놓친 구간의 인용 후보는 앞뒤 대화와 함께 확인에 간다 - "yes"가 아니면 실리지 않는다', async () => {
    const r = await run({
      pick: (p) => ({ ...p, conflicts: [], articles: p.articles.map((a) => (a.slot === 4 ? { ...a, quoteIds: [], shortIds: ['m134'] } : a.slot === 3 ? { ...a, shortIds: [] } : a)) }),
      check: (c, _n, ask) => ({ ...c, quotes: c.quotes.map((q) => ({ ...q, v: JSON.stringify(rowsOf(ask).find((x) => x.n === q.n && x.quote !== undefined)).includes('미안') ? 'no' : 'yes' })) }),
      write: (w) => { const a = article(w, 4); if (a) a.left[3] = text('밤에는 {p1}가 {w:m134}라고 적었습니다.', ['d21']); return w },
    })
    expect(JSON.stringify(rowsOf(r.asks[1].ask))).toContain('나도 미안')
    expect(printed(saved(r))).not.toContain('먼저 말하고')
  })

  it('conflicts 칸이 없으면 형식 오류 - 한 번 더 묻고 또 없으면 멈춘다', async () => {
    const once = await run({ pick: (p, n) => { if (n === 1) delete p.conflicts; return p } })
    expect(steps(once)).toBe('pick pick check write review')
    expect(once.asks[1].ask.user).toContain('앞의 답을 쓰지 못한 까닭:')
    const twice = await run({ pick: (p) => { delete p.conflicts; return p } })
    expect([steps(twice), twice.result]).toMatchObject(['pick pick', { outcome: 'halted', stage: 'pick_invalid' }])
  })

  it('첫 메시지부터 끝 메시지까지를 구간으로 내면 한 번 더 묻는다 - 또 같으면 그대로 따르고 기록한다', async () => {
    const wide = [{ from: 'm001', to: 'm205' }]
    const once = await run({ pick: (p, n) => (n === 1 ? { ...p, conflicts: wide } : p) })
    expect(once.asks[1].ask.user).toContain('구간이 너무 넓음')
    expect(saved(once).articles).toHaveLength(4)
    const twice = await run({ pick: (p) => ({ ...p, conflicts: wide, articles: p.articles.map((a) => ({ ...a, evidence: [...a.evidence, 'd12', 'd30'] })) }) })
    expect(twice.result.log.conflicts).toEqual({ spans: 1, longestDays: 31, share: 1, tooWide: true })
    expect(rowsOf(twice.asks.find((a) => a.step === 'write')?.ask as MonthAsk).filter((x) => /^m\d/.test(String(x.id)))).toEqual([])
  })
})

/** 기사 1 왼쪽의 넷째 문장(남겨도 되고 빠져도 되는 자리)을 나쁜 문장으로 바꾼다. */
const badLine = (x: string, e: string[] = ['m067']): MonthPatch => ({ write: (w) => { const a = article(w, 1); if (a) a.left[3] = text(x, e); return w } })
describe('나쁜 응답 묶음(시험 3) - 지면에 간 것 0', () => {
  it.each<[string, string, string[], string]>([
    ['직접 쓴 숫자', '두 사람은 핫팩을 세 개 샀다고 알렸습니다.', ['m067'], '세 개'],
    ['없는 번호', '핫팩은 {f999}였습니다.', ['m067'], 'f999'],
    ['다른 날의 날짜 번호', '{D:d30}에 {p2}는 핫팩을 샀다고 알렸습니다.', ['m067'], '12월 30일에'],
    ['자른 수', '{p2}는 핫팩을 {q:m067:두} 개 샀다고 알렸습니다.', ['m067'], '두 개 샀다고'],
    ['원문 옮김', '{p2}는 무서운 이야기 보러 가서 강만 본 사람이라고 적었습니다.', ['m072'], '강만 본 사람'],
    ['고르지 않은 원문', '{p2}는 {w:m067}라고 알렸습니다.', ['m067'], '핫팩 두 개 샀어'],
    ['반말', '{p2}는 핫팩을 샀다고 알렸다.', ['m067'], '알렸다.'],
    ['감상', '핫팩이 있어 행복한 저녁이었습니다.', ['m067'], '행복'],
    ['다음 호 약속', '이 이야기는 다음 호에서 이어집니다.', ['m067'], '다음 호'],
    ['까닭 짐작', '추운 날씨 탓에 {p2}는 핫팩을 샀다고 알렸습니다.', ['m067'], '탓에'],
    ['모르는 id', '{p2}는 핫팩을 샀다고 조용히 알렸습니다.', ['m999'], '조용히'],
    ['이름을 직접 씀', '다영 씨는 핫팩을 샀다고 조용히 알렸습니다.', ['m067'], '조용히'],
    ['근거 없음', '{p2}는 핫팩을 샀다고 조용히 알렸습니다.', [], '조용히'],
  ])('%s', async (_n, x, e, gone) => {
    const r = await run(badLine(x, e))
    expect(printed(saved(r))).not.toContain(gone)
  })

  const w4 = (id: string, tail: string, pickShort: string[] = [id]): MonthPatch => ({
    pick: (p) => { p.articles[3].shortIds = pickShort; p.articles[3].evidence.push(id); return p },
    write: (w) => { const a = article(w, 4); if (a) { a.left[2] = { ...a.left[2], k: 1 }; a.left[3] = text(`밤에는 {p1}가 {w:${id}}${tail} 적었습니다.`, [id]) } return w },
  })
  it.each<[string, MonthPatch, string]>([
    ['21자가 넘는 원문', w4('m091', '라고'), '첫눈 오면'],
    ['뒤에 "이라고"', w4('m162', '이라고'), '비 그치면'],
    ['이어지지 않은 두 메시지', { pick: (p) => { p.articles[0].quoteIds = [['m068', 'm070']]; return p } }, '여기서 들으면'],
    ['다정한 말들에 실린 원문', {}, '맥주는 강에서'],
  ])('%s', async (name, patch, gone) => {
    const r = await run(patch, name.startsWith('다정한') ? { usedQuotes: new Set(['m055']) } : {})
    expect(printed(saved(r))).not.toContain(gone)
  })

  it('다른 사람의 말로 적은 {w}는 교정에 말한 사람과 함께 간다', async () => {
    const r = await run({ write: (w) => { const a = article(w, 4); if (a) a.left[3] = text('밤에는 {p2}가 {w:m162}라고 적었습니다.', ['m162']); return w } })
    const item = rowsOf(r.asks[3].ask).find((x) => String(x.text).includes('비 그치면'))
    expect(item).toMatchObject({ text: '밤에는 다영 씨가 ‘비 그치면 강 가자’라고 적었습니다.', records: [{ who: '하준 씨', text: '비 그치면 강 가자' }] })
    expect(item?.look).toBeDefined()
  })

  it('예문 베낌 · 열쇠 더함 · 셋째의 right → 그 자리만 한 번 다시 쓴다', async () => {
    const copied = await run({ write: (w, n) => { const a = article(w, 2); if (n === 1 && a) a.left[0] = text('{D:d14}에는 {T:d14-s1}에 첫 사진이 남았고, {p1}은 창가에서 식빵이 나오기를 기다렸다고 적었습니다.', ['d14']); return w } })
    expect(steps(copied)).toBe('pick check write review write review')
    expect(copied.asks[4].ask.user).toContain('- articles의 slot 2: 지시문의 예문과 같은 글')
    expect(copied.asks[4].ask.user).not.toContain('- articles의 slot 1')
    expect(printed(saved(copied))).not.toContain('식빵')
    const extra = await run({ write: (w, n) => { const a = article(w, 3); if (n === 1 && a) a.right = a.left; return w } })
    expect(extra.result.log.rewritten).toEqual(['기사 3'])
    const key = await run({ write: (w, n) => (n === 1 ? { ...w, note: '설명' } : w) })
    expect(key.result.log.rewritten).toHaveLength(7)
    expect(saved(key).articles).toHaveLength(4)
  })

  it('지난 호의 첫 문장이나 제목과 같으면 다시 쓰거나 코드 제목으로 바꾼다', async () => {
    const first = (await run()).result.outcome === 'success' ? saved(await run()) : null
    const recent = [{ headline: '두 사람이 좋아한 밤의 강', articles: [{ title: '비 온 날의 학교 앞', first: first?.articles[1].left?.split('. ')[0] + '.' }] }]
    const r = await run({}, { recent })
    expect(r.result).toMatchObject({ outcome: 'halted', stage: 'article_missing' }) // 둘째 기사가 두 번 모두 같은 첫 문장
    const t = await run({}, { recent: [{ headline: recent[0].headline, articles: [{ title: '비 온 날의 학교 앞', first: '다른 문장입니다.' }] }] })
    expect(t.result.log.rewritten).toEqual([]) // 제목만 걸린 것은 다시 부를 까닭이 아니다
    expect([saved(t).theme.headline, saved(t).theme.headlineByCode, saved(t).articles[3].title]).toEqual(['강', true, '다영 학교 앞'])
  })
})

/** 문장에 그 글자가 든 것만 답을 바꾼다. */
const judge = (needle: string, v: string | null): MonthPatch['review'] => (r, _n, ask) => {
  const hit = new Set(rowsOf(ask).filter((x) => String(x.text).includes(needle)).map((x) => x.n))
  return { checks: r.checks.flatMap((c) => (!hit.has(c.n) ? [c] : v === null ? [] : [{ ...c, v, r: 1 }])) }
}
describe('교정(시험 4)', () => {
  it.each(['no', 'unknown', '맞음', null])('답이 %s이면 그 문장이 빠지고 까닭이 갈래로만 남는다', async (v) => {
    const r = await run({ review: judge('핫팩을', v) })
    expect(printed(saved(r))).not.toContain('핫팩을')
    expect(JSON.stringify(r.result.log)).not.toContain('핫팩')
    expect(Object.keys(r.result.log.dropped).some((k) => k.startsWith('교정'))).toBe(true)
  })

  it('같은 번호가 두 번이면 답이 없는 것 · 고쳐 쓴 문장은 무시한다', async () => {
    const twice = await run({ review: (r) => ({ checks: [...r.checks, { n: 5, v: 'yes', r: 0 }] }) })
    expect(Object.values(twice.result.log.dropped).reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
    const wrote = await run({ review: (r) => ({ checks: r.checks.map((c) => ({ ...c, x: '새로 쓴 문장입니다.' })) }) })
    expect(printed(saved(wrote))).not.toContain('새로 쓴')
  })

  it('뺀 문장을 가리키는 바로 뒤 문장도 빠진다', async () => {
    const r = await run({ review: judge('두 사람이 12월에 강에 간 날은', 'no') })
    expect(saved(r).articles[0].left).not.toMatch(/그중 해가 진 뒤/)
  })

  it('깨진 JSON이면 확인된 것이 없다 - 다시 쓰고도 같으면 저장 0', async () => {
    const r = await run({ review: () => '{"checks":[' })
    expect([steps(r), r.result]).toMatchObject(['pick check write review write review', { outcome: 'halted', stage: 'article_missing' }])
  })

  it('묻는 문장은 e가 비어도 남고 ask로 간다 · 예측이나 물음표면 빠진다', async () => {
    const ok = await run()
    expect(rowsOf(ok.asks[3].ask).filter((x) => x.ask === 1).map((x) => x.text)).toEqual(['1월에는 어디에서 만날까요.'])
    for (const x of ['{m:다음}에도 강에 갈 것입니다.', '{m:다음}에는 어디에서 만날까요?', '{m:다음}에는 어디로 가겠습니까.']) {
      const r = await run({ write: (w) => { if (w.closing) w.closing[1] = text(x, [], 1); return w } })
      expect(saved(r).closing).toBe('12월에 강에 마지막으로 간 날은 12월 30일입니다.')
    }
  })

  it('제목이 걸려도 기사와 코너는 남고 코드 제목이 들어간다', async () => {
    const p = saved(await run({ review: judge('강가 계단의 무서운', 'no') }))
    expect([p.articles[0].title, p.articles[0].titleByCode, p.articles[1].titleByCode]).toEqual(['강가 계단', true, undefined])
  })

  it('"좋아한"은 가장 자주 간 곳이 subject일 때만', async () => {
    expect(saved(await run()).theme.headlineLines).toEqual(['두 사람이 좋아한', '밤의 강'])
    const r = await run({ pick: (p) => ({ ...p, subject: '빨간 문 북카페' }), write: (w) => (w.headline ? { ...w, headline: ['두 사람이 좋아한', '빨간 문 북카페'] } : w) })
    expect(saved(r).theme).toMatchObject({ headline: '빨간 문 북카페', headlineByCode: true })
  })
})

describe('빠진 기사 · 짧은 기사 · 호출 실패', () => {
  const only = (slot: number, keep: number): MonthPatch => ({ write: (w) => { const a = article(w, slot); if (a) { a.left = a.left.slice(0, keep).map((x) => ({ ...x, k: 1 })) } return w } })
  it.each([1, 2])('기사 %i번을 못 쓰면 호를 멈춘다 - 뒤 기사가 앞으로 오지 않는다', async (slot) => {
    const r = await run({ write: (w) => { const a = article(w, slot); if (a) a.right = [text('두 사람은 행복했습니다.', ['d14'])]; return w } })
    expect(r.result).toMatchObject({ outcome: 'halted', stage: 'article_missing', detail: `기사 ${slot}번을 쓰지 못함` })
  })

  it('셋째만 빠지면 넷째가 그 자리에 서고 여는 글의 예고 문장이 함께 빠진다', async () => {
    const r = await run(only(3, 2))
    expect(steps(r)).toBe('pick check write review write review')
    expect(saved(r).articles.map((a) => [a.seq, a.title])).toEqual([[0, '강가 계단의 무서운 이야기'], [1, '전시장에서 강으로 간 날'], [2, '비 온 날의 학교 앞']])
    expect(saved(r).theme.lead).not.toContain('차례로 담았습니다')
    expect(r.result.log.missingSlots).toEqual([3])
  })

  it('다시 쓴 뒤에도 짧지만 확인된 문장이 셋이면 싣는다', async () => {
    const r = await run({ write: (w) => { const a = article(w, 4); if (a) { a.left = a.left.filter((_x, i) => i !== 2); a.left[1] = text('{p1}가 {p2}의 학교 앞으로 갔습니다.', ['d21', 'm159'], 1) } return w } })
    expect(steps(r)).toBe('pick check write review write review')
    expect(saved(r).articles[3].left).toBe('12월 21일 월요일에는 비가 와서 강에 가지 않았습니다. 하준 씨가 다영 씨의 학교 앞으로 갔습니다. 밤에는 하준 씨가 ‘비 그치면 강 가자’라고 적었습니다.')
  })

  it.each<[MonthStep, string]>([['pick', 'pick_failed'], ['write', 'write_failed'], ['review', 'review_failed']])('%s 호출이 실패하면 저장할 것이 없다', async (step, stage) => {
    expect((await run({}, {}, step)).result).toMatchObject({ outcome: 'halted', stage })
  })

  it('재료가 모자라면(kind none) 이 코너만 없다', async () => {
    expect((await run({ pick: () => ({ kind: 'none' }) })).result.outcome).toBe('none')
  })
})

describe('두 판(시험 7)', () => {
  it('짧은 판 = k 1인 문장만 · 앞 문장이 빠지면 "그중" 문장도 짧은 판에서 빠진다', async () => {
    const p = saved(await run({ write: (w) => { const a = article(w, 1); if (a) a.left[0].k = 0; return w } }))
    expect(p.articles[0].left).toContain('그중 해가 진 뒤')
    expect(p.articles[0].leftShort).not.toContain('그중 해가 진 뒤')
    expect(p.articles[0].leftShort?.startsWith('12월 9일')).toBe(true)
  })

  it('최대를 넘으면 k 0인 문장을 뒤에서부터 뺀다', async () => {
    const more = text('{p1}는 {p2}가 산 핫팩을 받아 들고 강가 계단에 앉아 있었다고 적었습니다.', ['m067', 'd09'])
    const r = await run({ write: (w) => { const a = article(w, 1); if (a) a.left.push(more, more); return w } })
    expect(Array.from(saved(r).articles[0].left ?? '').length).toBeLessThanOrEqual(305)
    expect(r.result.log.dropped['길이']).toBeGreaterThan(0)
  })
})

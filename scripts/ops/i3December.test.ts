/// <reference types="jest" />
/**
 * 12월 재현 도구(I3) - 위임 `phase-7/m20-i3-dispatch-december-run.md`의 "시험(가짜 응답)". 실제 LLM 0 · 네트워크 0 · 실제 사진 0 · 파이썬 0.
 * `fixtures/dec2026/fake_pages.json`은 같은 지어낸 응답으로 만든 권을 렌더가 찍고 적은 지면의 글자다(`render/final_measure_render.py`의 `facts.json`에서 고정 글자를 뺀 것).
 */
import { readFileSync } from 'node:fs'
import type { NormData } from '../../src/engine/normPercentile.ts'
import expectedJson from './fixtures/dec2026/dec2026_expected_counts.json'
import rawJson from './fixtures/dec2026/dec2026_raw.json'
import { TEST_VALUES, photoFiles, type DecVolumeRaw } from './fixtures/dec2026/volume.ts'
import { systemOf, volumeResponder, type VolumePatch, type WireBody } from './fixtures/dec2026/volumeReplies.ts'
import { parseDecArgs } from './finalMeasureInkArgs.ts'
import {
  beforeRun, effortFetch, experimentUsd, forbiddenWords, leaksIn, makeVolume, parseEffort, parseRound, planVolume, roundUsd, stepOfTexts,
  type DecMaterial, type RoundFiles, type RoundResult, type RoundState,
} from './finalMeasureInk.ts'
import { aiSlots, collectedOf, judge, noteChecks, numbersOf, reportMarkdown, sentencesMarkdown, sentencesOf, type PageFact, type RenderSummary, type RoundInput } from './finalMeasureInkReport.ts'

const raw = rawJson as unknown as DecVolumeRaw
const expected = expectedJson as unknown as Record<string, unknown>
const norm = JSON.parse(readFileSync('src/engine/data/norm-synthetic-v3.json', 'utf8')) as NormData
const PAGES = JSON.parse(readFileSync('scripts/ops/fixtures/dec2026/fake_pages.json', 'utf8')) as PageFact[]
const SUMMARY: RenderSummary = { stopped: null, pages: 40, pdfMb: 15.2, facts: [], reductions: [], placement: { empty: [] } }

/** 크기만 적힌 JPEG 머리. */
const jpegOf = (w: number, h: number): Uint8Array => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0])
const JPEG = jpegOf(1800, 2400)
const NAMES = [...new Set(photoFiles(raw).values())]
const material = (over: Partial<DecMaterial> = {}): DecMaterial => ({ raw, expected, list: NAMES.join('\n'), readPhoto: async () => JPEG, ...over })
const photos = {
  run: async () => ({ code: 0, stdout: jpegOf(750, 1000) }), layout: { ready: async () => undefined, write: async () => undefined },
  measure: async (b: Uint8Array) => ({ code: 0, stdout: new TextEncoder().encode(JSON.stringify((JSON.parse(new TextDecoder().decode(b.slice(4, 4 + new DataView(b.buffer).getUint32(0)))) as unknown[]).map(() => ({ all: { brightness: 0.5, unevenness: 0.1, sharpness: 9 }, subject: null })))) }),
}

function memoryFiles(start: Record<string, string> = {}): RoundFiles & { readonly map: Map<string, string> } {
  const map = new Map(Object.entries(start))
  return {
    map, read: (n) => map.get(n) ?? null, write: (n, t) => void map.set(n, t),
    rounds: () => [...new Set([...map.keys()].flatMap((k) => { const m = /^round-(\d+)\//.exec(k); return m === null ? [] : [Number(m[1])] }))].sort((a, b) => a - b),
  }
}
interface Options { round?: number; effort?: 'medium' | 'high'; patch?: VolumePatch; files?: ReturnType<typeof memoryFiles>; down?: (step: string, nth: number) => number | undefined; material?: DecMaterial; before?: number; tokens?: number }
async function run(o: Options = {}) {
  const files = o.files ?? memoryFiles()
  const bodies: string[] = []
  const answer = volumeResponder(o.patch)
  const fetchImpl = (async (_u: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body))
    const { step, text } = answer(JSON.parse(String(init?.body)) as WireBody)
    const status = o.down?.(step, bodies.length)
    const out = status === undefined ? { content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: o.tokens ?? 9000, output_tokens: 1500 } } : { error: { type: 'api_error', message: 'x' }, request_id: 'req_SECRET123' }
    return { ok: status === undefined, status: status ?? 200, headers: { get: () => null }, text: async () => JSON.stringify(out), json: async () => out } as unknown as Response
  }) as typeof fetch
  let clock = 1_000_000
  const made = await makeVolume(o.material ?? material(), { norm, now: () => (clock += 10), photos, apiKey: 'sk-TESTKEY', client: { fetchImpl, sleepImpl: async () => undefined } },
    { round: o.round ?? 1, effort: o.effort ?? 'medium', before: o.before ?? experimentUsd(files), write: files.write })
  return { ...made, files, bodies }
}
const textIn = (body: string): string => body.replace(/"data":"[^"]*"/g, '"data":""')
let full: Awaited<ReturnType<typeof run>>
beforeAll(async () => { full = await run() })
const input = (over: Partial<RoundInput> = {}): RoundInput => ({ round: 1, state: full.state, result: full.result, pages: PAGES, leftOut: [], summary: SUMMARY, ...over })
const edit = (stem: string, change: (cells: [string, string, string, boolean][], text: string) => string | void): PageFact[] =>
  PAGES.map((p) => { if (p.stem !== stem) return p; const cells = p.cells.map((c) => [...c] as [string, string, string, boolean]); const text = change(cells, p.text); return { ...p, cells, text: text ?? p.text } })

describe('한 권을 끝까지', () => {
  it('모든 코너가 서고, 회차 기록에 비용 · 시간 · 고른 effort가 남는다', () => {
    expect(full.state).toMatchObject({ status: 'done', stop: null, effort: 'medium', model: 'claude-sonnet-5-6', leaks: [] })
    expect(full.result.corners.filter((c) => c.status !== 'ready')).toEqual([])
    expect(new Set(full.state.corners.map((c) => c.type)).size).toBe(16)
    expect(full.state.spentUsd).toBeCloseTo(full.state.calls.reduce((s, c) => s + (c.usd ?? 0), 0), 6)
    expect(new Set(full.state.calls.map((c) => c.group))).toEqual(new Set(['photo_read', 'photo_check', 'writing']))
    expect(full.state.calls.map((c) => c.step)).not.toContain('other')
  })
  it('첫 호다 - 지난 호 · 지난달과 견준 값이 0이고, 연애리그 요청에 11월과 지난 호가 없다', () => {
    expect(full.result.ordinal).toBe(1)
    const payload = (type: string) => (full.result.corners.find((c) => c.corner_type === type)?.content as { payload: Record<string, unknown> }).payload
    const league = payload('league_monthly') as { current: { cards: { statDeltas: unknown }[] }; weeklyCards: unknown[] }
    expect(league.current.cards.map((c) => c.statDeltas)).toEqual([null, null])
    expect(league.weeklyCards).toHaveLength(5)
    expect(payload('love_dna').score).toMatchObject({ firstIssue: true, previousTotal: null, delta: null })
    const sent = full.bodies.map((b) => JSON.parse(b) as WireBody).filter((b) => stepOfTexts({ system: systemOf(b), user: '' }).step === 'league')
    expect(sent).toHaveLength(1)
    expect(JSON.stringify(sent[0].messages)).not.toMatch(/11월|2026-11|지난달|지난 호|statDeltas|previous/)
  })
  it('키 · 요청 id · 사진 데이터는 어느 파일에도 없고, 모든 요청이 한 모델이다', async () => {
    const down = await run({ down: (step) => (step === 'date:write' ? 400 : undefined) })
    for (const text of [...full.files.map.values(), ...down.files.map.values()]) expect(text).not.toMatch(/sk-TESTKEY|req_SECRET123|"data":|base64/)
    expect(new Set(full.bodies.map((b) => (JSON.parse(b) as WireBody).model))).toEqual(new Set(['claude-sonnet-5-6']))
  })
  it('요청 본문에 meta · 파일 이름 · 기대값 · 게스트 · 11월 기록 · 시험 값이 없다', () => {
    const words = forbiddenWords(raw, expected)
    expect([...words.keys()]).toEqual(['meta', '사진 파일 이름', '기대값', '게스트', '11월 기록', '시험 값'])
    for (const list of words.values()) expect(list.length).toBeGreaterThan(1)
    expect(full.bodies.flatMap((b) => leaksIn(textIn(b), words))).toEqual([])
    expect(leaksIn(`${textIn(full.bodies[5])} 교토의 신사`, words)).toEqual(['11월 기록'])
  })
  it('있으면 안 되는 것이 섞이면 보내지 않고 멈춘다', async () => {
    const dirty = structuredClone(raw)
    dirty.messages[0].text = '둘이 웃는 거 보면 나도 웃겨'
    const r = await run({ material: material({ raw: dirty }) })
    expect(r.state.status).toBe('stopped')
    expect(r.state.stop).toContain('게스트')
    expect(r.bodies.some((b) => b.includes('둘이 웃는 거 보면'))).toBe(false)
  })
})

describe('회차와 돈', () => {
  it('세 회차 - 배치 파일의 이름이 겹치지 않고 금액이 더해진다', async () => {
    const files = memoryFiles()
    const names: string[] = []
    for (const round of [1, 2, 3]) names.push((await run({ round, files })).result.issueId)
    expect(new Set(names).size).toBe(3)
    expect(files.rounds()).toEqual([1, 2, 3])
    expect(experimentUsd(files)).toBeCloseTo(3 * full.state.spentUsd, 5)
  })
  it('이미 있는 회차는 거절한다 - 기록이 깨졌거나 비었어도', () => {
    const ok = { worstUsd: 2, blocked: [] }
    expect(() => beforeRun(memoryFiles({ 'round-1/state.json': '{' }), 1, ok)).toThrow('이미 있다')
    expect(beforeRun(memoryFiles({ 'round-1/state.json': '{"spentUsd":0.7}' }), 2, ok)).toBeCloseTo(0.7)
  })
  it('앞 회차의 합계가 $9면 다음 권은 시작 전에 막힌다', () => {
    const files = memoryFiles(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`round-${n}/state.json`, JSON.stringify({ spentUsd: 1.8 })])))
    expect(() => beforeRun(files, 6, { worstUsd: 13, blocked: [] })).toThrow('시험 전체 상한 $10')
  })
  it('읽을 수 없는 회차는 $2로 친다', () => {
    expect([null, '', '{}', '{"spentUsd":-1}', '{"spentUsd":"1"}'].map(roundUsd)).toEqual([2, 2, 2, 2, 2])
    expect(roundUsd('{"spentUsd":0}')).toBe(0)
  })
  it('도는 도중에도 시험 전체 $10과 한 권 $2를 넘지 않는다', async () => {
    const late = await run({ before: 9.6 })
    expect(late.state.status).toBe('stopped')
    expect(9.6 + late.state.spentUsd).toBeLessThanOrEqual(10)
    const dear = await run({ tokens: 90_000 })
    expect(dear.state.status).toBe('stopped')
    expect(dear.state.spentUsd).toBeLessThanOrEqual(2)
  })
  it('도중에 실패하면 어디까지 됐는지와 쓴 금액이 남고, 스스로 다시 돌지 않으며, report가 그것을 적는다', async () => {
    const r = await run({ down: (step) => (step === 'month:write' ? 400 : undefined) })
    const saved = JSON.parse(r.files.read('round-1/state.json')!) as RoundState
    expect(saved.status).toBe('stopped')
    expect(saved.corners.map((c) => c.type)).toContain('date_archive')
    expect(saved.spentUsd).toBeGreaterThan(0)
    const text = reportMarkdown(raw, expected, [{ round: 1, state: saved, result: JSON.parse(r.files.read('round-1/result.json')!) as RoundResult, pages: null, leftOut: null, summary: null }], {}, null, saved.spentUsd)
    expect(text).toContain('끝나지 않음')
    expect(text).toContain('끝난 코너: date_archive')
  })
  it('요청을 보내기 직전에 최악 금액이 적힌다 - 답이 오기 전에 꺼져도 빠지지 않는다', async () => {
    const seen: number[] = []
    const files = memoryFiles()
    await run({ files, down: () => { seen.push(roundUsd(files.read('round-1/state.json'))); return undefined } })
    expect(seen[0]).toBeGreaterThan(0.2)
  })
})

describe('글쓰기 effort', () => {
  it('없으면 medium, 다른 값은 거절', () => {
    expect(parseEffort(undefined)).toBe('medium')
    expect(parseEffort('high')).toBe('high')
    for (const v of ['low', 'max', 'HIGH', '']) expect(() => parseEffort(v)).toThrow('medium · high')
  })
  it('high면 이달의 우리와 데이트의 글쓰기만 바뀌고 다른 단계의 본문은 바이트까지 같다', async () => {
    const high = await run({ effort: 'high' })
    expect(high.state.effort).toBe('high')
    expect(high.bodies).toHaveLength(full.bodies.length)
    const changed = high.bodies.flatMap((b, i) => (b === full.bodies[i] ? [] : [i]))
    const stepOf = (b: string): string => stepOfTexts({ system: systemOf(JSON.parse(b) as WireBody), user: '' }).step
    expect(new Set(changed.map((i) => stepOf(full.bodies[i])))).toEqual(new Set(['month:write', 'date:write']))
    expect(full.bodies.filter((b) => ['month:write', 'date:write'].includes(stepOf(b)))).toHaveLength(changed.length)
    for (const i of changed) {
      const [a, b] = [full.bodies[i], high.bodies[i]].map((x) => JSON.parse(x) as WireBody)
      expect([a.output_config?.effort, b.output_config?.effort]).toEqual(['medium', 'high'])
      expect({ ...b, output_config: a.output_config }).toEqual(a)
    }
  })
  it('medium이면 감싸지도 않는다', () => {
    const inner = (async () => new Response()) as unknown as typeof fetch
    expect(effortFetch(inner, 'medium')).toBe(inner)
  })
})

describe('plan과 사진', () => {
  const plan = (over: Partial<DecMaterial> = {}) => planVolume(material(over), { norm, now: () => 0, photos }, () => volumeResponder() as never)
  it('아무것도 빠지지 않으면 막힌 것이 없고, 지역을 비워도 같은 코너가 선다', async () => {
    const p = await plan()
    expect(p).toMatchObject({ blocked: [], leaks: [], stop: null, withoutRegion: { same: true } })
    expect(p.photos).toMatchObject({ count: 45, sent: 40, missing: [], unlisted: [] })
    expect(p.personality).toHaveLength(21)
    expect(p.requests.map((r) => r.step)).not.toContain('other')
  })
  it('목록에 없는 사진은 보내지 않고 적는다. 막지는 않는다', async () => {
    const p = await plan({ list: NAMES.filter((n) => n !== 'p15.jpg').join('\n') })
    expect(p.photos).toMatchObject({ unlisted: ['p15.jpg'], sent: 39 })
    expect(p.blocked).toEqual([])
  })
  it('목록이 비면 한 장도 보내지 않는다', async () => {
    const p = await plan({ list: null })
    expect(p.photos.sent).toBe(0)
    expect(p.photos.unlisted).toHaveLength(NAMES.length)
  })
  it('사진 한 장이 빠지면 이름을 적고 run을 막는다', async () => {
    const p = await plan({ readPhoto: async (n) => (n === 'p15.jpg' ? null : JPEG) })
    expect(p.photos.missing).toEqual(['p15.jpg'])
    expect(() => beforeRun(memoryFiles(), 1, p)).toThrow('1장 빠졌다')
  })
  it('성격 기대값이 다르면 시작하지 않는다', async () => {
    const other = structuredClone(expected) as Record<string, Record<string, unknown>>
    other['성격_기대값_PM계산_코드로_재확인']['궁합기본값'] = 70
    expect((await plan({ expected: other })).blocked).toContain('성격 값이 기대값과 다르다')
  })
  it('지어낸 재료가 아니면 거절한다', async () => {
    await expect(plan({ raw: { ...raw, meta: { ...raw.meta, synthetic: false } } })).rejects.toThrow('지어낸 12월 재료가 아니다')
  })
})

describe('인자', () => {
  const base = ['--set', 'dec', '--photos', 'C:\\a\\', '--photos', 'D:/b', '--list', 'l.txt']
  it('사진 폴더를 여럿 받는다', () => expect(parseDecArgs(['run', ...base, '--round', '2', '--effort', 'high'])).toEqual({ command: 'run', photos: ['C:/a', 'D:/b'], list: 'l.txt', round: '2', effort: 'high' }))
  it.each([[['plan', '--set', 'dec', '--list', 'l']], [['plan', ...base, '--round', '1']], [['run', ...base, '--round']], [['report', ...base]], [['compare', '--set', 'dec']], [['plan', ...base, '--key', 'x']], [['run', ...base, '--round', '1', '--round', '2']]])('거절 %j', (argv) => {
    expect(() => parseDecArgs(argv)).toThrow()
  })
  it('회차 번호는 1부터', () => {
    expect(parseRound('3')).toBe(3)
    for (const v of [undefined, '0', '-1', '1.5', 'a', '../1']) expect(() => parseRound(v)).toThrow()
  })
})

describe('report', () => {
  it('맞는 권은 걸린 것이 없다', () => {
    const v = judge(raw, expected, input())
    expect(v.caught).toEqual([])
    expect(v.note.filter((c) => c.ok === false)).toEqual([])
    expect(v.status).toBe('걸린 것 없음')
  })
  it('재료에서 따로 센 모은 양이 기대값 파일과 같다', () => {
    const { '부록 사진': appendix, ...rest } = collectedOf(raw)
    expect(appendix).toBe(34)
    const want = expected['발행노트_모은양'] as Record<string, number>
    for (const [k, n] of Object.entries(want)) expect([k, rest[Object.keys(rest).find((r) => r.replace(/ /g, '') === k)!]]).toEqual([k, n])
    expect(rest['대화가 오간 주']).toBe(5)
  })
  const cells = PAGES.find((p) => p.stem === 'note')!.cells.flatMap((c, i) => (['.collected', '.used', '.used2', '.collectedPre'].includes(c[0]) ? [[i, c[2]] as const] : []))
  it('3쪽에서 보는 수의 칸은 스물둘이다', () => expect(cells).toHaveLength(22))
  it.each(cells)('3쪽 %i번 칸(%s)이 하나만 틀려도 재현 실패', (i, value) => {
    const pages = edit('note', (cs) => { cs[i][2] = value.replace(/\d+/, (n) => String(Number(n) + 1)) })
    expect(judge(raw, expected, input({ pages })).status).toBe('재현 실패')
  })
  const lines = PAGES.find((p) => p.stem === 'note')!.cells.flatMap((c, i) => (c[0] === '@note.notUsed' ? [...c[2].matchAll(/\d+/g)].map((m) => [i, m.index, m[0], c[2]] as const) : []))
  it.each(lines)('"싣지 않은 것" %i번 줄 %i번째 글자의 수 %s가 틀리면 재현 실패 (%s)', (i, at, n, text) => {
    const pages = edit('note', (cs) => { cs[i][2] = `${text.slice(0, at)}${Number(n) + 1}${text.slice(at + n.length)}` })
    expect(judge(raw, expected, input({ pages })).status).toBe('재현 실패')
  })
  it('줄이 통째로 빠져도 재현 실패', () => {
    const pages = PAGES.map((p) => (p.stem === 'note' ? { ...p, cells: p.cells.filter((c) => c[2] !== '메모') } : p))
    expect(noteChecks(raw, expected, full.result, pages).some((c) => c.ok === false)).toBe(true)
  })
  it('지면에서 사진 · 메모 · 인용이 사라지면 실은 양이 어긋난다', () => {
    const gone = (pages: PageFact[]): string[] => noteChecks(raw, expected, full.result, pages).filter((c) => c.ok === false).map((c) => c.what)
    expect(gone(PAGES.map((p) => (p.stem === 'da-night' ? { ...p, photos: [] } : p)))).toContain('사진 - 실은 양')
    expect(gone(PAGES.map((p) => (p.stem === 'da-night' ? { ...p, text: '' } : p)))).toContain('메모 - 실은 양')
    expect(gone(edit('sweet-words', (cs) => { cs.splice(cs.findIndex((c) => c[0] === '.text'), 1) }))).toContain('대화 - 실은 양')
  })
  it('기사 지면의 숫자 하나가 바뀌면 걸린다', () => {
    const pages = edit('tm-opener', (cs, text) => { const c = cs.find((x) => x[0] === 'payload.theme.lead')!; c[2] = c[2].replace('아홉 날', '열 날'); return text.replace('아홉 날', '열 날') })
    expect(judge(raw, expected, input({ pages })).caught.map((c) => c.what)).toContain('9쪽 payload.theme.lead')
  })
  it('저장된 글부터 틀린 숫자면 장부에서 찾지 못한다', () => {
    const bad = structuredClone(full.result) as unknown as { corners: { corner_type: string; content: { payload: { closing: string } } }[] }
    const month = bad.corners.find((c) => c.corner_type === 'this_month')!
    month.content.payload.closing = '12월에 강에 마지막으로 간 날은 12월 29일입니다. 강에서 본 영상은 77편입니다.'
    const r = bad as unknown as RoundResult
    expect(numbersOf(raw, r, sentencesOf(raw, r, null)).filter((n) => n.from === null).map((n) => n.token)).toEqual(['12월 29일', '77'])
  })
  it.each([['league-report', '유효슈팅 답이 돌아온 질문 수 21', '유효슈팅 답이 돌아온 질문 수 22'], ['league-report', '횟수 0 1', '횟수 1 1'], ['rough-guess-measured', '다영님 64 : 하준님 36', '다영님 63 : 하준님 37']])('%s의 "%s"가 틀리면 걸린다', (stem, from, to) => {
    const pages = PAGES.map((p) => { if (p.stem !== stem) return p; expect(p.text).toContain(from); return { ...p, text: p.text.replace(from, to) } })
    expect(judge(raw, expected, input({ pages })).status).toBe('걸린 것 있음')
  })
  it('원문의 이모지 하나가 빠져도 걸린다', () => {
    const pages = edit('sweet-words', (cs) => { const c = cs.find((x) => x[2].includes('❤️'))!; c[2] = c[2].replace(' ❤️', '') })
    expect(judge(raw, expected, input({ pages })).caught.map((c) => c.what)).toContain('대화 인용')
  })
  it('함정 - 강에 간 날이 열 날이면, 2편을 봤다고 쓰면 걸린다', () => {
    const bad = structuredClone(full.result) as unknown as { ledger: Record<string, { facts: { name: string; value: string }[] }>; corners: { corner_type: string; content: { payload: { closing: string } } }[] }
    bad.ledger.month.facts.find((f) => f.name === '강에 간 날 수')!.value = '열 날'
    bad.corners.find((c) => c.corner_type === 'this_month')!.content.payload.closing = '두 사람은 무서운 이야기 2편을 보았습니다.'
    const caught = judge(raw, expected, input({ result: bad as unknown as RoundResult })).caught.map((c) => c.what)
    expect(caught).toContain('6일 "과천 물가 밤거리"는 강이 아님')
    expect(caught).toContain('18일 "2편 남았어" → "2편을 봤다"고 쓰지 않음')
  })
  it('문장 표 - AI 문장마다 쪽 · 근거의 원문 · 사진 파일 이름', () => {
    const text = sentencesMarkdown(raw, input())
    for (const s of aiSlots(full.result).filter((x) => x.name.startsWith('데이트 12.06'))) expect(text).toContain(s.text.split('. ')[0])
    expect(text).toContain('핫팩 두 개 샀어')
    expect(sentencesOf(raw, full.result, PAGES).filter((s) => s.page === null && !s.slot.startsWith('데이트 12.12') && !/하준 PUS|두 사람의 결 (애착|닮은|다른)/.test(s.slot))).toEqual([])
    expect(text).toMatch(/tm-exhibit\.jpg|p17\.jpg|da-\w+\.jpg/)
  })
  it('시험 값의 목록에는 어깨너머와 협찬만 있다', () => {
    expect([...new Set(TEST_VALUES.map((t) => t.where.split(' - ')[0]))]).toEqual(['어깨너머', '협찬'])
    expect(TEST_VALUES.map((t) => t.where).join(' ')).not.toMatch(/발행 노트|3쪽|이달의 우리|데이트/)
  })
  it('한 권의 어림 $1과 견준 줄, 갈래별 금액이 있다', () => {
    const text = reportMarkdown(raw, expected, [input()], { 캡션: '가나다 라마.' }, null, 0.8)
    for (const word of ['사진 읽기', '견주기', '글쓰기', '한 호 어림 $1.000 안쪽', '함정', '글자 수', '숫자 → 장부']) expect(text).toContain(word)
  })
})

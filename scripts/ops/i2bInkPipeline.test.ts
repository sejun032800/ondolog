/// <reference types="jest" />
/**
 * I2 나 1부 - `--edition ink` 생성 길(위임 `phase-7/m20-i2b-dispatch-writing.md` 0-2 · 1 · 2 · 3절, 시험 1 · 6 · 8 · 9).
 * 지어낸 12월 재료를 메모리 저장소에 넣고 `generateIssue`를 그대로 돌린다. 클라이언트는 진짜 `createLlmClient` + 가짜 fetch - 네트워크 0 · LLM 0.
 */
import { assembleCornerInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { DateArchiveStoredSchema, OfflineSetlogStoredSchema, ThisMonthStoredSchema } from '../../src/types/corners/storedContent.ts'
import expected from './fixtures/dec2026/dec2026_expected_counts.json'
import { DEC_RAW, buildDecTables, decSecrets } from './fixtures/dec2026/tables.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from './fixtures/m1-month/dataset.ts'
import { CORNER_TABLE, INK_CALL_BUDGETS, generateIssue, type GenerateParams, type LiveClientConfig, type LiveDeps } from './generateIssue.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'
import { inkResponder } from './fixtures/dec2026/dateInkReplies.ts'
import type { MonthAsk } from './fixtures/dec2026/monthInkReplies.ts'

const AGREED = '2026-01-01T00:00:00+09:00'
const BASIC: GenerateParams = { coupleId: COUPLE_ID, periodStart: '2026-12-01', periodEndExclusive: '2027-01-01', cadence: 'monthly', mode: 'live' }
const INK: GenerateParams = { ...BASIC, edition: 'ink' }
const couple = { id: COUPLE_ID, status: 'active', nickname: 'test-i2b', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: AGREED })) }
const LABEL_ASK = '각자의 하루 기록마다 표에 넣을 짧은 이름을 하나씩 붙인다.'

interface Body { model: string; max_tokens: number; system?: { text: string }[]; messages: { content: { text: string }[] }[]; output_config?: unknown }
type Reply = { status?: number; text?: string; stop?: string }

function world(model = 'claude-sonnet-5-5') {
  const tables = buildDecTables()
  const store = memoryStore({ tables, couple, llmProvider: { provider: 'anthropic', model } })
  const media = memoryMedia(tables.data_entries.filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  return { tables, store, media }
}

async function run(params: GenerateParams, labelReply: (body: Body) => Reply = () => ({ text: '{"labels":[]}' }), w = world(), inkDown?: (step: string) => Reply | false) {
  const context = { coupleId: COUPLE_ID, cadence: 'monthly' as const, period: { start: new Date('2026-12-01T00:00:00+09:00'), end: new Date('2027-01-01T00:00:00+09:00') } }
  const assembled = await assembleCornerInput(w.store.assemblyClient, context, 'issue-1')
  const samples = CORNER_TABLE.map((e) => JSON.stringify(e.sampleOf(e.inputOf(assembled))))
  const bodies: Body[] = []
  const configs: LiveClientConfig[] = []
  const ink = inkResponder()
  const steps: string[] = []
  let clock = 1_000_000
  const live: LiveDeps = {
    now: () => clock,
    seedCoupleIds: new Set([COUPLE_ID]),
    createClient: (config) => {
      const nth = configs.push(config) - 1
      return createLlmClient({
        apiKey: 'fake-key-for-test-only', ...config, sleepImpl: () => Promise.resolve(), nowImpl: () => clock, setTimerImpl: () => ({}), clearTimerImpl: () => undefined,
        fetchImpl: (async (_u: unknown, init?: RequestInit) => {
          const body = JSON.parse(String(init?.body)) as Body
          bodies.push(body)
          clock += 1000
          const ask = askOf(body)
          const mine = ink(ask)
          if (mine !== null) steps.push(mine.step)
          const down = mine !== null && inkDown?.(mine.step)
          const r: Reply = isLabelAsk(body) ? labelReply(body) : down ? down : { text: mine?.text ?? samples[nth] ?? '{}' }
          const out = { content: [{ type: 'thinking', thinking: '생각' }, { type: 'text', text: r.text ?? '' }], stop_reason: r.stop ?? 'end_turn', usage: { input_tokens: 1000, output_tokens: 200 } }
          const status = r.status ?? 200
          return { ok: status === 200, status, text: async () => JSON.stringify(out), json: async () => out } as unknown as Response
        }) as typeof fetch,
      })
    },
  }
  const report = await generateIssue({ store: w.store, media: w.media, live }, params)
  const row = (type: string) => w.store.corners.find((c) => c.corner_type === type)
  return { ...w, report, bodies, configs, row, steps }
}
const askOf = (b: Body): MonthAsk => ({ system: (b.system ?? []).map((x) => x.text).join('\n\n'), user: b.messages.flatMap((m) => m.content.map((c) => c.text)).join('\n\n') })
const isLabelAsk = (b: Body): boolean => b.system?.[0]?.text.startsWith(LABEL_ASK) === true
const userText = (b: Body): string => b.messages.flatMap((m) => m.content.map((c) => c.text)).join('\n')
const lineOf = (b: Body, id: string): Record<string, unknown> | undefined =>
  userText(b).split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.id === id)
const setlogOf = (row: { content?: unknown } | undefined) => OfflineSetlogStoredSchema.parse(row?.content).payload

describe('보내지 않는 것(시험 1) - 12월 재료의 요청 본문', () => {
  it.each([['ink', INK], ['v2.2.0', BASIC]] as const)('%s: 게스트의 글 · 파일 이름 · 지난달 데이트 · 좌표 · 기대값 파일의 말이 0', async (_n, params) => {
    const { bodies } = await run(params)
    const all = JSON.stringify(bodies)
    expect(bodies.length).toBeGreaterThanOrEqual(3)
    expect(decSecrets().filter((s) => all.includes(s))).toEqual([])
    expect(Object.keys(expected).filter((k) => k.includes('_') && all.includes(k))).toEqual([])
    expect(all).toContain(DEC_RAW.messages[0].text) // 재료가 실제로 실렸는지
  })

  it.each([['ink', INK], ['v2.2.0', BASIC]] as const)('%s: 시각을 모르는 사진은 날짜만 · 정말 자정에 찍은 사진은 00:00 그대로', async (_n, params) => {
    const { bodies } = await run(params)
    if (_n === 'ink') return expect(JSON.stringify(bodies.filter((b) => inkResponder()(askOf(b)) !== null))).not.toMatch(/T00:00|2026-12-21T/) // ink의 꼴은 `i2bThisMonth.test.ts`가 본다
    const month = bodies.find((b) => lineOf(b, 'p25') !== undefined) as Body
    expect(lineOf(month, 'p25')).toEqual({ id: 'p25', date: '2026-12-21', weekday: '월요일' })
    expect(lineOf(month, 'p33')).toEqual({ id: 'p33', date: '2026-12-30', weekday: '수요일' })
    expect(lineOf(month, 'p34')).toEqual({ id: 'p34', at: '2026-12-25T00:00:00+09:00', weekday: '금요일' })
    expect(JSON.stringify(bodies).match(/T00:00/g)).toHaveLength(1)
  })
})

describe('ink 길의 모델 · 상한 · 저장', () => {
  it('설정이 5.5여도 모든 호출이 5.6 · 호출 180초 · 코너마다의 호출 예산 · 저장에 edition', async () => {
    const { bodies, configs, row, report } = await run(INK)
    expect(new Set(bodies.map((b) => b.model))).toEqual(new Set(['claude-sonnet-5-6']))
    expect(bodies.every((b) => b.max_tokens === 20_000 && JSON.stringify(b.output_config) === '{"effort":"medium"}')).toBe(true)
    expect(configs.every((c) => c.callTimeoutMs === 180_000)).toBe(true)
    expect(configs.slice(0, 3).map((c) => c.callBudget)).toEqual([13, undefined, 12])
    expect(INK_CALL_BUDGETS).toEqual({ this_month: 12, date_archive: 13, photo_reading: 17 })
    expect(report.model).toBe('claude-sonnet-5-6')
    expect(DateArchiveStoredSchema.parse(row('date_archive')?.content).edition).toBe('ink')
    expect(ThisMonthStoredSchema.parse(row('this_month')?.content).edition).toBe('ink')
    expect(JSON.stringify(row('sweet_words')?.content)).not.toContain('edition')
  })

  it('--edition 없이: 5.5 요청 넷만 · 시간 · 예산은 기본 · 저장에 edition · 짧은 이름 0 · 짧은 이름 호출 0', async () => {
    const { bodies, configs, store } = await run(BASIC)
    for (const b of bodies) expect(Object.keys(b).sort()).toEqual(['max_tokens', 'messages', 'model', 'system'])
    expect(configs.every((c) => c.callTimeoutMs === undefined && c.callBudget === undefined)).toBe(true)
    expect(bodies.some(isLabelAsk)).toBe(false)
    expect(JSON.stringify(store.corners)).not.toMatch(/"edition"|shortLabel/)
  })

  it('설정이 5.6인데 --edition이 없으면 · 설정이 꺼져 있으면 요청 0 · 호 행 0', async () => {
    for (const [params, model] of [[BASIC, 'claude-sonnet-5-6'], [INK, 'tbd'], [INK, 'claude-opus-5-6']] as const) {
      const w = world(model)
      await expect(run(params, undefined, w)).rejects.toThrow('거부 코드')
      expect(w.store.issues).toHaveLength(0)
    }
  })
})

describe('각자의 하루 짧은 이름(3절 · 시험 8)', () => {
  const ids = ['s3', 's4', 's5', 's6', 's7', 's8', 's9']

  it('표에 실리는 기록만 한 번에 · 보내는 것은 id · text · place · timeband', async () => {
    const { bodies } = await run(INK)
    const asks = bodies.filter(isLabelAsk)
    expect(asks).toHaveLength(1)
    const lines = userText(asks[0]).split('\n').map((l) => JSON.parse(l) as Record<string, string>)
    expect(lines.map((l) => l.id)).toEqual(ids)
    for (const l of lines) expect(Object.keys(l)).toEqual(['id', 'text', 'place', 'timeband'])
    expect(lines[0]).toEqual({ id: 's3', text: DEC_RAW.setlog[2].text, place: '집', timeband: '아침' })
  })

  it('기록에 있는 말만 받고 하나씩 버린다 · 버린 것은 장소 → 시간대 기록', async () => {
    const labels = [
      { id: 's3', label: '아침 샌드위치' }, { id: 's4', label: '행복한 점심' }, { id: 's5', label: '버그 세 개' }, { id: 's6', label: null },
      { id: 's7', label: '프렌치토스트' }, { id: 's8', label: '태극기' }, { id: 's9', label: '콩이 방석' }, { id: 's1', label: '우유' },
    ]
    const { row, report } = await run(INK, () => ({ text: JSON.stringify({ labels }) }))
    const p = setlogOf(row('offline_setlog'))
    expect(p.columns.map((c) => c.entries.map((e) => e.shortLabel))).toEqual([['아침 샌드위치', '회사 앞 식당', '버그 세 개', '베란다'], ['프렌치토스트', '태극기', '콩이 방석']])
    expect(report.corners.find((c) => c.cornerType === 'offline_setlog')).toMatchObject({ outcome: 'ready', realApiCalls: 1, detail: '짧은 이름: AI 5 · 대체 2' })
    expect(row('offline_setlog')?.llm_usage).toMatchObject({ model: 'claude-sonnet-5-6', attempts: 1, output: 200, failure: null })
  })

  it.each([
    ['거절', { stop: 'refusal', text: '{"labels":[]}' }], ['깨진 JSON', { text: '{"labels":' }], ['통신 장애', { status: 529 }], ['빈 글', { text: '' }],
  ])('%s: 모두 대체 이름 · 코너와 호는 그대로 · 이 코너의 경보 0', async (_n, reply) => {
    const { row, report, store } = await run(INK, () => reply)
    expect(setlogOf(row('offline_setlog')).columns.map((c) => c.entries.map((e) => e.shortLabel))).toEqual([['집', '회사 앞 식당', '작업실', '베란다'], ['집', '서대문형무소역사관', '본가']])
    expect(row('offline_setlog')?.status).toBe('ready')
    expect(row('publication_note')?.status).toBe('ready')
    expect(store.alerts.some((a) => a.corner_id === row('offline_setlog')?.id)).toBe(false)
    expect(report.corners.find((c) => c.cornerType === 'offline_setlog')?.outcome).toBe('ready')
  })
})

const MONTH_STEPS = ['month:pick', 'month:check', 'month:write', 'month:review']
const DATE_STEPS = ['date:d06:write', 'date:d06:review', 'date:d12:write', 'date:d12:review']

describe('데이트 아카이브(3부) - 생성 길', () => {
  const dates = (r: { report: { corners: readonly { cornerType: string }[] } }) => r.report.corners.find((c) => c.cornerType === 'date_archive')

  it('대표와 둘째만 네 번 부르고 모든 데이트를 저장한다 · 쓴 데이트 id와 토큰이 남고 기록에 문장이 없다', async () => {
    const { steps, row, report } = await run(INK)
    expect(steps).toEqual([...DATE_STEPS, ...MONTH_STEPS])
    expect(row('date_archive')).toMatchObject({ status: 'ready', generation_attempts: 4, llm_usage: { attempts: 4, output: 800, failure: null } })
    const { payload } = DateArchiveStoredSchema.parse(row('date_archive')?.content)
    expect([payload.articles.length, payload.articles.filter((a) => a.opening !== undefined).map((a) => a.dateId)]).toEqual([11, ['d06', 'd12']])
    expect(row('date_archive')?.source_date_ids).toHaveLength(11)
    expect(JSON.stringify(dates({ report }))).not.toMatch(/습니다|놀이공원/)
  })

  it.each(['date:d06:write', 'date:d06:review', 'date:d12:write', 'date:d12:review'])('%s 호출이 실패하면 호를 멈춘다 - 저장 0 · 경보 하나 · 다시 실행하면 이어진다', async (step) => {
    const w = world()
    const halted = await run(INK, undefined, w, (s) => (s === step ? { stop: 'refusal', text: '{}' } : false))
    expect(dates(halted)).toMatchObject({ outcome: 'halted_pending', status: 'pending' })
    expect(halted.row('date_archive')?.content).toEqual({})
    expect(halted.steps.some((s) => s.startsWith('month:'))).toBe(false)
    expect(w.store.alerts).toHaveLength(1)
    expect(JSON.stringify(w.store.alerts[0].detail)).toContain('date_archive:')
    for (const a of w.store.alerts) (a as { resolved_at?: string }).resolved_at = '2027-01-01T00:00:00+09:00'
    expect((await run(INK, undefined, w)).steps).toEqual([...DATE_STEPS, ...MONTH_STEPS])
  })
})

describe('이달의 우리(2부) - 생성 길', () => {
  const month = (r: { report: { corners: readonly { cornerType: string }[] } }) => r.report.corners.find((c) => c.cornerType === 'this_month')

  it('네 번 부르고 저장한다 · 부른 수와 토큰이 코너에 남고 기록에 문장이 없다', async () => {
    const { steps, row, report } = await run(INK)
    expect(steps.filter((s) => s.startsWith('month:'))).toEqual(MONTH_STEPS)
    expect(row('this_month')).toMatchObject({ status: 'ready', generation_attempts: 4, llm_usage: { attempts: 4, output: 800, failure: null } })
    const content = ThisMonthStoredSchema.parse(row('this_month')?.content)
    expect(content.payload.articles).toHaveLength(4)
    expect(JSON.stringify(month({ report }))).not.toMatch(/습니다|강가/)
  })

  it.each([['고르기', 'pick', 2], ['쓰기', 'write', 2], ['교정', 'review', 2]] as const)('%s 호출이 실패하면 호를 멈춘다 - 경보 하나 · 다시 실행하면 끝난 코너는 부르지 않는다', async (_n, step) => {
    const w = world()
    const halted = await run(INK, undefined, w, (s) => (s === `month:${step}` ? { stop: 'refusal', text: '{}' } : false))
    expect(month(halted)).toMatchObject({ outcome: 'halted_pending', status: 'pending' })
    expect(halted.row('this_month')?.content).toEqual({})
    expect(w.store.alerts).toHaveLength(1)
    expect(JSON.stringify(w.store.alerts[0].detail)).toContain('this_month:')
    expect(halted.row('offline_setlog')).toBeUndefined() // 뒤의 코너로 가지 않는다
    for (const a of w.store.alerts) (a as { resolved_at?: string }).resolved_at = '2027-01-01T00:00:00+09:00'
    const again = await run(INK, undefined, w)
    expect(month(again)).toMatchObject({ outcome: 'ready' })
    expect(again.steps).toEqual(MONTH_STEPS)
    expect(again.bodies).toHaveLength(5) // 이달의 우리 넷 + 짧은 이름 하나
  })

  it('멈춘 호를 다시 돌리면 앞선 실행의 사용량에 더한다 - 이달의 우리 · 데이트 · 호 합계(고침 B)', async () => {
    const costs = (r: Awaited<ReturnType<typeof run>>): number => r.store.corners.reduce((s, c) => s + ((c.llm_usage as { costUsd?: number } | undefined)?.costUsd ?? 0), 0)
    const w = world()
    const reopen = (): void => { for (const a of w.store.alerts) (a as { resolved_at?: string }).resolved_at = '2027-01-01T00:00:00+09:00' }
    const one = await run(INK, undefined, w, (s) => (s === 'date:d12:write' ? { stop: 'refusal', text: '{}' } : false))
    expect(one.row('date_archive')?.llm_usage).toMatchObject({ attempts: 3, output: 600 })
    reopen()
    const two = await run(INK, undefined, w, (s) => (s === 'month:review' ? { stop: 'refusal', text: '{}' } : false))
    expect(two.row('date_archive')?.llm_usage).toMatchObject({ attempts: 7, output: 1400, failure: null })
    expect(two.row('this_month')?.llm_usage).toMatchObject({ attempts: 4, output: 800, failure: 'review_failed' })
    reopen()
    const three = await run(INK, undefined, w)
    expect(three.row('this_month')?.llm_usage).toMatchObject({ attempts: 8, output: 1600, failure: null })
    expect(three.report.issueCostUsd).toBeCloseTo(one.report.costUsd + two.report.costUsd + three.report.costUsd, 12)
    expect(three.report.issueCostUsd).toBeCloseTo(costs(three), 12)
  })

  it('운영자가 적었을 때만 이달의 우리 없이 이어 간다 · ink가 아니면 거절', async () => {
    const { steps, row, report } = await run({ ...INK, withoutThisMonth: true })
    expect(steps.some((s) => s.startsWith('month:'))).toBe(false)
    expect([row('this_month')?.status, row('publication_note')?.status]).toEqual(['failed', 'ready'])
    expect(month({ report })).toMatchObject({ outcome: 'failed', detail: 'operator_without_this_month' })
    await expect(run({ ...BASIC, withoutThisMonth: true })).rejects.toThrow('--edition ink에서만')
  })
})

it('멈춘 호를 다시 돌리면 경보를 닫는 SQL과 다음에 칠 명령을 함께 알린다', async () => {
  const w = await run(INK)
  await w.store.insertAlert({ kind: 'corner_failed', issue_id: 'issue-1', corner_id: null, couple_id: COUPLE_ID, detail: {} } as never)
  await expect(run(INK, undefined, w)).rejects.toThrow(/set resolved_at = now\(\) where id in \('.+'\);\n.*--edition ink를 빼지 않는다/)
})

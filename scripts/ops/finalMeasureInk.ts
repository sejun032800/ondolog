/**
 * 12월 재현(I3) - ink 한 권을 만드는 몸통(Deno · Node 둘 다. 파일 · 시계 · 네트워크는 주입). 명령은 `finalMeasureCli.ts --set dec`.
 *
 * - 생성 코드는 고치지 않는다. 지어낸 재료의 DB 행을 메모리 저장소에 넣고 `generateIssue`를 그대로 부른다. DB 접속 0.
 * - 돈: 한 권 $2 · 이 시험 전체 $10. 앞 회차의 금액을 모두 더하고, 읽을 수 없는 회차는 $2로 친다. 요청을 보내기 직전에 최악 금액을 적어 두므로
 *   도중에 꺼져도 금액이 빠지지 않는다.
 * - 회차 기록: 코너 하나가 끝날 때마다 `result.json`, 요청마다 `state.json`. 키 · 요청 id · 사진 데이터 · 사진 설명은 어느 파일에도 없다.
 */
import { createLlmClient, type LlmClient, type LlmClientConfig, type LlmResponseInfo } from '../../supabase/functions/_shared/llmClient.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import { estimateRequestTokens } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { PHOTO_CHECK_TEXT, PHOTO_READ_TEXT } from '../../supabase/functions/_shared/corners/photoPrompts.ts'
import { HARNESS_BUDGET_USD, INK_LLM_MODEL, ISSUE_BUDGET_USD, SAFETY_STOP, usageCostUsd, worstCallCostUsd } from '../../src/engine/corners/llmSafety.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from './fixtures/m1-month/dataset.ts'
import { PREVIOUS_LEAGUE_STATS, decVolumeTables, personalityCheck, photoFiles, withOverShoulderBars, type CheckRow, type DecVolumeRaw, type Size } from './fixtures/dec2026/volume.ts'
import { INK_CALL_BUDGETS, generateIssue, type GenerateReport, type LiveClientConfig } from './generateIssue.ts'
import { materialsOf } from './finalMeasureCore.ts'
import { OpsStopError } from './opsGuards.ts'
import { jpegSize } from './photoCopy.ts'
import { parsePhotoList, photoReplay, type PhotoReplay } from './photoReplay.ts'
import type { PhotoDeps } from './photoStage.ts'

export const DEC_MODEL = INK_LLM_MODEL
export const EXPERIMENT_BUDGET_USD = HARNESS_BUDGET_USD
export const VOLUME_BUDGET_USD = ISSUE_BUDGET_USD
export type Effort = 'medium' | 'high'
export const EFFORTS: readonly Effort[] = ['medium', 'high']

export function parseEffort(value: string | undefined): Effort {
  if (value === undefined) return 'medium'
  if (!(EFFORTS as readonly string[]).includes(value)) throw new OpsStopError(`--effort는 ${EFFORTS.join(' · ')}만 받는다`)
  return value as Effort
}
export function parseRound(value: string | undefined): number {
  if (value === undefined || !/^[1-9]\d?$/.test(value)) throw new OpsStopError('--round에 회차 번호(1부터)를 적는다')
  return Number(value)
}

// ---------------------------------------------------------------------------
// 요청의 갈래
// ---------------------------------------------------------------------------

export type CostGroup = 'photo_read' | 'photo_check' | 'writing'
export interface StepOf { readonly step: string; readonly group: CostGroup }
type Texts = { readonly system: string; readonly user: string }
const WRITE_STEPS: readonly string[] = ['month:write', 'date:write']
const SYSTEM_STEPS: readonly (readonly [string, string])[] = [
  ['코너: 이달의 우리 (1단계', 'month:pick'], ['코너: 이달의 우리 (2단계', 'month:write'], ['코너: 데이트 아카이브', 'date:write'], ['기록을 견주어 두 가지를 확인한다', 'month:check'],
  ['잡지에 실릴 문장을 기록과 견주어', 'review'], ['코너: 다정한 말들', 'sweet_words'], ['코너: 두 사람의 결', 'love_dna'], ['코너: 어림짐작', 'rough_guess'], ['코너: 연애리그', 'league'], ['표에 넣을 짧은 이름', 'setlog:label'],
]
export function stepOfTexts({ system, user }: Texts): StepOf {
  if (user.includes(PHOTO_READ_TEXT)) return { step: 'photo:read', group: 'photo_read' }
  if (user.includes(PHOTO_CHECK_TEXT)) return { step: 'photo:check', group: 'photo_check' }
  return { step: SYSTEM_STEPS.find(([mark]) => system.includes(mark))?.[1] ?? 'other', group: 'writing' }
}
const textsOf = (r: LlmRequest): Texts => ({ system: r.system.map((b) => b.text).join('\n\n'), user: r.user.map((b) => b.text).join('\n\n') })

/** 이달의 우리와 데이트의 **글쓰기** 요청만 effort를 바꾼다. `medium`이면 어느 본문도 건드리지 않는다. */
export function effortFetch(inner: typeof fetch, effort: Effort): typeof fetch {
  if (effort === 'medium') return inner
  return ((url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { system?: { text: string }[]; messages: { content: { text?: string }[] }[]; output_config?: { effort?: string } }
    const texts = { system: (body.system ?? []).map((b) => b.text).join('\n\n'), user: body.messages.flatMap((m) => m.content).map((b) => b.text ?? '').join('\n\n') }
    if (!WRITE_STEPS.includes(stepOfTexts(texts).step)) return inner(url, init)
    if (body.output_config?.effort === undefined) throw new Error('요청에 effort 칸이 없다')
    return inner(url, { ...init, body: JSON.stringify({ ...body, output_config: { ...body.output_config, effort } }) })
  }) as typeof fetch
}

// ---------------------------------------------------------------------------
// 회차 기록과 돈
// ---------------------------------------------------------------------------

/** 산출 폴더 하나 - 이름은 `round-1/state.json` 꼴. 요청 직전에 적어야 하므로 모두 동기다. */
export interface RoundFiles {
  readonly read: (name: string) => string | null
  readonly write: (name: string, text: string) => void
  /** 회차 폴더의 번호들(안이 비었거나 깨졌어도). */
  readonly rounds: () => readonly number[]
}

export interface CallRow {
  readonly step: string; readonly group: CostGroup
  /** null = 답을 받지 못했다 - 최악 금액을 쓴 것으로 친다. */
  usd: number | null
  readonly worstUsd: number
  input: number; output: number; cacheRead: number; cacheWrite: number; latencyMs: number; status: number | null
}
export interface CornerDone { readonly type: string; readonly status: string; readonly skipReason: string | null; readonly seconds: number }
export interface RoundState {
  readonly round: number; readonly effort: Effort; readonly model: string; readonly material: string
  status: 'running' | 'done' | 'stopped'
  /** 쓴 금액(답을 받지 못한 요청은 최악으로). 아직 답이 없는 요청도 들어 있다. */
  spentUsd: number
  readonly calls: CallRow[]
  readonly corners: CornerDone[]
  seconds: number
  stop: string | null
  /** 실제로 보내려던 요청에서 나온 "있으면 안 되는 것"의 갈래. 하나라도 있으면 그 요청은 보내지 않는다. */
  readonly leaks: string[]
}
export const stateName = (n: number): string => `round-${n}/state.json`
export const resultName = (n: number): string => `round-${n}/result.json`

/** 회차 하나에 쓴 금액. 읽을 수 없으면 한 권의 상한 $2. */
export function roundUsd(text: string | null): number {
  try {
    const usd = (JSON.parse(text ?? '') as { spentUsd?: unknown }).spentUsd
    return typeof usd === 'number' && Number.isFinite(usd) && usd >= 0 ? usd : VOLUME_BUDGET_USD
  } catch {
    return VOLUME_BUDGET_USD
  }
}
export const experimentUsd = (files: RoundFiles): number => files.rounds().reduce((sum, n) => sum + roundUsd(files.read(stateName(n))), 0)

const costOfCall = (c: CallRow): number => c.usd ?? c.worstUsd
const round6 = (n: number): number => Number(n.toFixed(6))

/** 이 회차의 요청을 하나씩 적는 클라이언트. 생성 코드의 상한은 그대로 두고, 그 앞에서 회차 $2와 시험 전체 $10을 한 번 더 본다. */
function meteredClient(config: LiveClientConfig, o: { apiKey: string; effort: Effort; before: number; state: RoundState; save: () => void; ledger: Record<string, LedgerPage>; forbidden: ReadonlyMap<string, readonly string[]>; client?: Partial<LlmClientConfig> }): LlmClient {
  let open: CallRow | null = null
  const lost = (): void => { open = null }   // 답이 없던 요청은 `usd: null`로 남는다 - 최악 금액으로 센다
  const inner = createLlmClient({
    apiKey: o.apiKey, ...config, ...o.client,
    fetchImpl: effortFetch(o.client?.fetchImpl ?? fetch, o.effort),
    beforeAttempt: (request) => {
      lost()
      const texts = textsOf(request)
      const found = leaksIn(`${texts.system}\n${texts.user}`, o.forbidden)
      if (found.length > 0) {
        o.state.leaks.push(...found)
        o.save()
        throw new OpsStopError(`요청 본문에 있으면 안 되는 것이 있어 보내지 않았다 - ${found.join(' · ')}`)
      }
      const worst = worstCallCostUsd(DEC_MODEL, estimateRequestTokens(request, 'high'))
      const now = o.state.calls.reduce((s, c) => s + costOfCall(c), 0)
      if (now + worst > VOLUME_BUDGET_USD || o.before + now + worst > EXPERIMENT_BUDGET_USD) return { ok: false, stop: SAFETY_STOP.cost }
      const passed = config.beforeAttempt(request)
      if (!passed.ok) return passed
      open = { ...stepOfTexts(texts), usd: null, worstUsd: round6(worst), input: 0, output: 0, cacheRead: 0, cacheWrite: 0, latencyMs: 0, status: null }
      o.state.calls.push(open)
      readLedger(open.step, texts.user, o.ledger)
      o.save()
      return passed
    },
    onResponse: (info: LlmResponseInfo) => {
      if (open !== null) {
        const u = info.usage
        Object.assign(open, { status: info.status, latencyMs: info.latencyMs, ...(u === null ? {} : u), usd: u !== null ? round6(usageCostUsd(DEC_MODEL, u)) : info.status === 200 ? null : 0 })
        open = null
      }
      o.save()
      config.onResponse(info)
    },
  })
  return { call: (request) => inner.call(request).finally(lost) }
}

// ---------------------------------------------------------------------------
// 장부 - 글쓰기 요청에 실린 번호표(지면의 숫자가 어느 번호에서 왔는지 보고에 적는다)
// ---------------------------------------------------------------------------

export interface LedgerPage { readonly facts: { readonly id: string; readonly name: string; readonly value: string }[]; readonly marks: Record<string, { id: string; d?: string; t?: string }> }
export function readLedger(step: string, user: string, into: Record<string, LedgerPage>): void {
  if (!WRITE_STEPS.includes(step)) return
  const rows = user.split('\n').filter((l) => l.startsWith('{"id":')).flatMap((l) => { try { return [JSON.parse(l) as Record<string, unknown>] } catch { return [] } })
  const key = step === 'month:write' ? 'month' : `date:${String(rows[0]?.id)}`
  if (into[key] !== undefined) return
  const marks: LedgerPage['marks'] = {}
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk)
    if (v === null || typeof v !== 'object') return
    const r = v as Record<string, unknown>
    if (typeof r.id === 'string') marks[r.id] = { id: r.id, ...(typeof r.d === 'string' ? { d: r.d } : {}), ...(typeof r.t === 'string' ? { t: r.t } : {}) }
    Object.values(r).forEach(walk)
  }
  rows.forEach(walk)
  into[key] = { facts: user.split('\n').flatMap((l) => { const m = /^(f\d+) \| (.+) \| (.+)$/.exec(l); return m === null ? [] : [{ id: m[1], name: m[2], value: m[3] }] }), marks }
}

// ---------------------------------------------------------------------------
// 재료 넣기
// ---------------------------------------------------------------------------

export interface DecMaterial {
  readonly raw: DecVolumeRaw
  readonly expected: Record<string, unknown>
  /** "보내도 되는 사진 목록"의 글. 없으면 null. */
  readonly list: string | null
  /** 사진 폴더(여럿)에서 이름으로 찾는다. 앞 폴더가 먼저다. */
  readonly readPhoto: (name: string) => Promise<Uint8Array | null>
  readonly region?: boolean
}
export interface PhotoCheckup { readonly missing: string[]; readonly unlisted: string[]; readonly unreadable: string[]; readonly small: string[]; readonly count: number }
export const PERIOD = { start: '2026-12-01', end: '2027-01-01' } as const
export const issueIdOf = (round: number): string => `dec2026-r${round}`

/** 재료 → 저장소. 사진의 크기는 파일에서 읽는다(없는 사진은 크기가 비어 조립에서 빠진다). */
export async function decReplay(m: DecMaterial, round: number): Promise<{ replay: PhotoReplay; tables: Record<string, readonly Record<string, unknown>[]>; photos: PhotoCheckup }> {
  if (m.raw.meta?.synthetic !== true || m.raw.meta.month !== '2026-12') throw new OpsStopError('지어낸 12월 재료가 아니다(meta.synthetic · month)')
  const files = photoFiles(m.raw)
  const listed = parsePhotoList(m.list)
  const sizes = new Map<string, Size>()
  const photos: PhotoCheckup = { missing: [], unlisted: [], unreadable: [], small: [], count: files.size }
  for (const [id, name] of files) {
    if (!listed.has(name)) photos.unlisted.push(name)
    const bytes = await m.readPhoto(name)
    if (bytes === null) { photos.missing.push(name); continue }
    const size = jpegSize(bytes)
    if (size === null) { photos.unreadable.push(name); continue }
    sizes.set(id, size)
    if (Math.max(size.width, size.height) <= 1152) photos.small.push(`${name} ${size.width}×${size.height}`)
  }
  const tables = decVolumeTables(m.raw, { sizes, ...(m.region === undefined ? {} : { region: m.region }) })
  const replay = photoReplay({
    tables, fileOf: files,
    couple: { id: COUPLE_ID, status: 'active', nickname: 'test', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: '2026-10-01T00:00:00+09:00' })) },
  }, m.list, m.readPhoto)
  const { store } = replay
  // 회차마다 다른 호 번호표 - 배치 임시 파일의 이름이 회차끼리 겹치지 않게
  const insert = store.insertIssue.bind(store)
  store.insertIssue = async (row) => {
    const made = await insert(row)
    const issue = { ...made, id: issueIdOf(round) }
    store.issues[store.issues.indexOf(made)] = issue
    return issue
  }
  // 시험 값 - 11월 호의 리그 카드(연애리그의 ▲▼). 다른 코너는 넣지 않는다
  const last = await insert({ couple_id: COUPLE_ID, issue_type: 'monthly', period_start: '2026-11-01', period_end: '2026-11-30', publish_mode: 'compressed' })
  store.issues[0] = { ...last, published_at: '2026-12-01T09:00:00+09:00' }
  const card = await store.insertCorner({ couple_id: COUPLE_ID, issue_id: last.id, corner_type: 'league_monthly', seq: 7, period_start: '2026-11-01', period_end: '2026-11-30' })
  store.corners[store.corners.indexOf(card)] = { ...card, status: 'published', content: { payload: { current: { cards: PREVIOUS_LEAGUE_STATS.map((stats) => ({ stats })) } } } }
  return { replay, tables, photos }
}

// ---------------------------------------------------------------------------
// 한 권
// ---------------------------------------------------------------------------

/** 하나라도 빠지면 재현을 시작하지 않는 코너(25 ~ 31쪽). */
export const NEEDED: readonly string[] = ['love_dna', 'rough_guess', 'league_monthly']

export interface VolumeDeps {
  readonly norm: NormData
  readonly now: () => number
  readonly photos: Omit<PhotoDeps, 'replay'>
  readonly apiKey: string
  /** 시험과 `plan`만 - 가짜 fetch · 가짜 시계. */
  readonly client?: Partial<LlmClientConfig>
}
export interface CornerOut { readonly corner_type: string; readonly status: string; readonly skip_reason: string | null; readonly seq: number | null; readonly generation_attempts: number; readonly content: unknown; readonly llm_usage: unknown }
export interface RoundResult {
  readonly round: number; readonly issueId: string; readonly coupleId: string; readonly names: readonly string[]; readonly ordinal: number
  readonly firstDay: string; readonly periodStart: string; readonly periodEnd: string
  readonly corners: readonly CornerOut[]
  readonly materials: ReturnType<typeof materialsOf>
  /** `data_entries`의 id → 사진 파일 이름(저장소 밖 폴더의 파일). */
  readonly files: Record<string, string>
  /** 마지막에만 있다 - 도중에 멈춘 회차는 null. */
  readonly report: GenerateReport | null
  readonly ledger: Record<string, LedgerPage>
}

/** 한 권을 끝까지 만든다. 멈춰도 던지지 않고 그때까지의 것을 적는다. 다시 돌지 않는다. */
export async function makeVolume(m: DecMaterial, d: VolumeDeps, o: { round: number; effort: Effort; before: number; write: (name: string, text: string) => void }): Promise<{ state: RoundState; result: RoundResult; photos: PhotoCheckup }> {
  const { replay, tables, photos } = await decReplay(m, o.round)
  const { store } = replay
  const started = d.now()
  const state: RoundState = { round: o.round, effort: o.effort, model: DEC_MODEL, material: (m.raw.meta as { version?: string }).version ?? '', status: 'running', spentUsd: 0, calls: [], corners: [], seconds: 0, stop: null, leaks: [] }
  const ledger: Record<string, LedgerPage> = {}
  let report: GenerateReport | null = null
  const result = (): RoundResult => ({
    round: o.round, issueId: issueIdOf(o.round), coupleId: COUPLE_ID, names: [m.raw.couple.A.name, m.raw.couple.B.name], ordinal: store.issues.length, firstDay: m.raw.couple.firstDay, periodStart: PERIOD.start, periodEnd: '2026-12-31',
    corners: store.corners.filter((c) => c.issue_id === issueIdOf(o.round)).map((c) => ({ corner_type: c.corner_type, status: c.status, skip_reason: c.skip_reason, seq: c.seq, generation_attempts: c.generation_attempts, content: c.corner_type === 'over_shoulder' ? withOverShoulderBars(c.content) : c.content, llm_usage: c.llm_usage ?? null })),
    materials: materialsOf(tables, { periodStart: PERIOD.start, periodEndExclusive: PERIOD.end }), files: Object.fromEntries(photoFiles(m.raw)), report, ledger,
  })
  const saveState = (): void => {
    state.spentUsd = round6(state.calls.reduce((s, c) => s + costOfCall(c), 0))
    state.seconds = Math.round((d.now() - started) / 1000)
    o.write(stateName(o.round), JSON.stringify(state, null, 1) + '\n')
  }
  const saveResult = (): void => o.write(resultName(o.round), JSON.stringify(result(), null, 1) + '\n')
  // 코너가 저장될 때마다 - 저장소의 쓰기를 한 겹 싼다
  let mark = started
  const table = store.cornersTable
  Object.assign(store, { cornersTable: { from: (name: string) => ({ update: (patch: Record<string, unknown>) => ({ eq: async (column: string, value: string) => {
    const done = await (table as { from: (n: string) => { update: (p: unknown) => { eq: (c: string, v: string) => Promise<{ error: { message: string } | null }> } } }).from(name).update(patch).eq(column, value)
    const row = store.corners.find((c) => c.id === value)
    if (row !== undefined && typeof patch.status === 'string') {
      state.corners.push({ type: row.corner_type, status: row.status, skipReason: row.skip_reason, seconds: Math.round((d.now() - mark) / 100) / 10 })
      mark = d.now()
      saveState()
      saveResult()
    }
    return done
  } }) }) } })
  saveState()
  try {
    report = await generateIssue({
      store, media: replay.media, league: { norm: d.norm },
      live: { now: d.now, seedCoupleIds: new Set([COUPLE_ID]), createClient: (config) => meteredClient(config, { apiKey: d.apiKey, effort: o.effort, before: o.before, state, save: saveState, ledger, forbidden: forbiddenWords(m.raw, m.expected, true), ...(d.client === undefined ? {} : { client: d.client }) }) },
      photos: { ...d.photos, replay },
    }, { coupleId: COUPLE_ID, periodStart: PERIOD.start, periodEndExclusive: PERIOD.end, cadence: 'monthly', mode: 'live', edition: 'ink' })
    const halted = report.corners.find((c) => c.outcome === 'halted_pending')
    state.stop = state.leaks.length > 0 ? `요청 본문에 있으면 안 되는 것이 있어 멈춤 - ${[...new Set(state.leaks)].join(' · ')}` : halted === undefined ? null : `${halted.cornerType}에서 멈춤 - ${halted.detail ?? '까닭 없음'}`
  } catch (e) {
    state.stop = (e instanceof Error ? e.message : String(e)).replace(/req_[A-Za-z0-9]+/g, 'req_[지움]').slice(0, 300)
  }
  state.status = state.stop === null ? 'done' : 'stopped'
  saveState()
  saveResult()
  return { state, result: result(), photos }
}

// ---------------------------------------------------------------------------
// plan - 지어낸 응답으로 같은 길을 끝까지
// ---------------------------------------------------------------------------

export interface PlanCornerRow { readonly corner: string; readonly made: boolean; readonly why: string }
export interface PlanRequest { readonly step: string; readonly group: CostGroup; readonly count: number; readonly max: number | null; readonly inputTokens: number; readonly worstUsd: number }
export interface DecPlan {
  readonly personality: readonly CheckRow[]
  readonly corners: readonly PlanCornerRow[]
  readonly withoutRegion: { readonly same: boolean; readonly stop: string | null }
  readonly photos: PhotoCheckup & { readonly sent: number }
  readonly requests: readonly PlanRequest[]
  readonly inputUsd: number
  readonly worstUsd: number
  /** 요청 본문에 있으면 안 되는 말 가운데 나온 것(말이 아니라 갈래와 수). */
  readonly leaks: readonly string[]
  readonly stop: string | null
  /** 이 까닭이 하나라도 있으면 `run`을 시작하지 않는다. */
  readonly blocked: readonly string[]
}

/** 요청에 있으면 안 되는 것 - 갈래 → 말. `run`은 AI의 글도 다시 보내므로 우연히 나올 수 있는 흔한 말(게스트의 관계)은 빼고 본다. */
export function forbiddenWords(raw: DecVolumeRaw, expected: Record<string, unknown>, live = false): ReadonlyMap<string, readonly string[]> {
  const meta = raw.meta as unknown as Record<string, unknown>
  return new Map([
    ['meta', [meta.version, meta.note, meta.timezone].filter((x): x is string => typeof x === 'string')],
    ['사진 파일 이름', [...new Set(photoFiles(raw).values())].concat('.jpg', 'capturedAt')],
    ['기대값', Object.keys(expected).filter((k) => /[_수]/.test(k) && k.length >= 5)],
    ['게스트', (raw.guest.responses as { nickname: string; relation: string; cheer: string; answers: { text: string }[] }[]).flatMap((r) => [r.nickname, ...(live ? [] : [r.relation]), r.cheer, ...r.answers.map((a) => a.text)])],
    ['11월 기록', raw.previousMonth.dates.flatMap((x) => [x.dateOn, x.region, ...x.stops.map((s) => s.placeName)])],
    ['시험 값', ['11월 호', '한쌍 주얼리', '1,284', 'over_shoulder']],
  ])
}

export const leaksIn = (text: string, forbidden: ReadonlyMap<string, readonly string[]>): string[] => [...forbidden].filter(([, words]) => words.some((w) => text.includes(w))).map(([kind]) => kind)

const SKIP_WORDS: Readonly<Record<string, string>> = { insufficient_input: '재료가 없음', generation_failed: '글을 만들지 못함' }
/** 재료의 12월 기록으로 만들 수 있는 코너 - `plan`이 이 가운데 무엇이 빠지는지 적는다. */
const ALL_CORNERS: readonly string[] = ['date_archive', 'sweet_words', 'this_month', 'love_dna', 'rough_guess', 'league_monthly', 'offline_setlog', 'couple_interview', 'special_guest', 'over_shoulder', 'sponsored', 'appendix', 'photo_break', 'next_month', 'colophon', 'publication_note']

/** `fake` = 지어낸 응답(요청 본문 → 답). 요청 본문은 실제로 보낼 것과 같은 글자다. */
export async function planVolume(m: DecMaterial, d: Omit<VolumeDeps, 'apiKey' | 'client'>, fake: () => (body: never) => { readonly text: string }): Promise<DecPlan> {
  const forbidden = forbiddenWords(m.raw, m.expected)
  const leaks = new Map<string, number>()
  const rehearse = async (region: boolean, photos: Omit<PhotoDeps, 'replay'>) => {
    const answer = fake()
    const fetchImpl = (async (_u: unknown, init?: RequestInit) => {
      const body = String(init?.body)
      const plain = body.replace(/"data":"[A-Za-z0-9+/=]*"/g, '"data":""')
      for (const [kind, words] of forbidden) { const n = words.filter((w) => plain.includes(w)).length; if (n > 0) leaks.set(kind, (leaks.get(kind) ?? 0) + n) }
      const out = { content: [{ type: 'text', text: answer(JSON.parse(body) as never).text }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } }
      return { ok: true, status: 200, text: async () => JSON.stringify(out), json: async () => out } as unknown as Response
    }) as typeof fetch
    return makeVolume({ ...m, region }, { ...d, photos, apiKey: 'plan', client: { fetchImpl, sleepImpl: async () => undefined } }, { round: 0, effort: 'medium', before: 0, write: () => undefined })
  }
  const main = await rehearse(true, d.photos)
  const bare = await rehearse(false, d.photos)
  const madeOf = (r: typeof main): PlanCornerRow[] => ALL_CORNERS.map((type) => {
    const c = r.result.corners.find((x) => x.corner_type === type)
    const made = c?.status === 'ready'
    return { corner: type, made, why: made ? '' : c === undefined ? (type === 'photo_break' ? '실을 사진이 없음' : '행이 만들어지지 않음') : c.status === 'pending' ? '앞에서 멈춤' : SKIP_WORDS[c.skip_reason ?? ''] ?? c.skip_reason ?? c.status }
  })
  const corners = madeOf(main)
  const budgetOf = (step: string): string => (step === 'photo:read' ? 'photo_reading' : step.startsWith('month') ? 'this_month' : step.startsWith('date') ? 'date_archive' : step)
  const requests: PlanRequest[] = []
  for (const c of main.state.calls) {
    const at = requests.findIndex((r) => r.step === c.step)
    const est = Math.round((c.worstUsd - worstCallCostUsd(DEC_MODEL, 0)) / (worstCallCostUsd(DEC_MODEL, 1e6, 0) / 1e6))
    const was = requests[at] ?? { step: c.step, group: c.group, count: 0, max: null, inputTokens: 0, worstUsd: 0 }
    const next = { ...was, count: was.count + 1, inputTokens: was.inputTokens + est, worstUsd: Math.max(was.worstUsd, c.worstUsd) }
    if (at < 0) requests.push(next)
    else requests[at] = next
  }
  // 최악 = 코너마다 요청 수의 상한 × 그 코너에서 가장 비싼 요청. 교정과 견주기는 이달의 우리와 데이트가 함께 쓰는 갈래라 두 코너의 상한에 이미 들어 있다
  const worstOf = (steps: readonly string[]): number => Math.max(0, ...requests.filter((r) => steps.includes(r.step)).map((r) => r.worstUsd))
  const shared = ['review', 'photo:check']
  const budget = (key: string): number => INK_CALL_BUDGETS[key] ?? 3
  const worst = budget('photo_reading') * worstOf(['photo:read']) + budget('this_month') * worstOf(['month:pick', 'month:check', 'month:write', ...shared]) + budget('date_archive') * worstOf(['date:write', ...shared])
    + ['sweet_words', 'love_dna', 'rough_guess', 'league', 'setlog:label'].reduce((s, k) => s + 3 * worstOf([k]), 0)
  const personality = personalityCheck(m.raw, m.expected)
  const dropped = corners.filter((c) => NEEDED.includes(c.corner) && !c.made)
  return {
    personality, corners,
    withoutRegion: { same: JSON.stringify(madeOf(bare)) === JSON.stringify(corners), stop: bare.state.stop },
    photos: { ...main.photos, sent: main.result.report?.photos?.log?.sent ?? 0 },
    requests: requests.map((r) => ({ ...r, max: shared.includes(r.step) ? null : budget(budgetOf(r.step)) })),
    inputUsd: requests.reduce((s, r) => s + worstCallCostUsd(DEC_MODEL, r.inputTokens, 0), 0),
    worstUsd: worst, leaks: [...leaks].map(([k, n]) => `${k} ${n}곳`), stop: main.state.stop,
    blocked: [
      ...(personality.every((r) => r.same) ? [] : ['성격 값이 기대값과 다르다']),
      ...dropped.map((c) => `${c.corner}이(가) 빠진다 - ${c.why}`),
      ...(main.photos.missing.length === 0 ? [] : [`사진 파일이 ${main.photos.missing.length}장 빠졌다`]),
      ...(main.photos.unreadable.length === 0 ? [] : [`열지 못한 사진이 ${main.photos.unreadable.length}장 있다`]),
      ...(main.state.stop === null ? [] : [`지어낸 응답으로도 끝까지 가지 못했다 - ${main.state.stop}`]),
      ...(leaks.size === 0 ? [] : ['요청 본문에 있으면 안 되는 것이 있다']),
    ],
  }
}

/** 시작해도 되는가 - 회차가 이미 있거나 돈이 모자라면 멈춘다. 돌려주는 값은 앞 회차에 쓴 금액. */
export function beforeRun(files: RoundFiles, round: number, plan: Pick<DecPlan, 'worstUsd' | 'blocked'>): number {
  if (files.rounds().includes(round)) throw new OpsStopError(`${round}회차가 이미 있다 - 덮어쓰지 않는다. 다른 번호를 적는다`)
  if (plan.blocked.length > 0) throw new OpsStopError(`재현을 시작하지 않는다: ${plan.blocked.join(' · ')}`)
  const before = experimentUsd(files)
  const need = Math.min(VOLUME_BUDGET_USD, plan.worstUsd)
  if (before + need > EXPERIMENT_BUDGET_USD) throw new OpsStopError(`시험 전체 상한 $${EXPERIMENT_BUDGET_USD} - 앞 회차에 $${before.toFixed(2)}를 썼고 이 권이 많으면 $${need.toFixed(2)}라 시작하지 않는다`)
  return before
}

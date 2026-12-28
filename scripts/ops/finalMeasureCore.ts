/**
 * 2.0-X 마지막 실측(ROADMAP r170 R170-7 · 위임 `m20-x-dispatch-final-measurement.md`) - 실행 몸통(Deno · Node 둘 다 - 파일 · 네트워크 0).
 *
 * 하는 일: 합성 world(`fixtures/m20x-final/worlds.ts`)마다 메모리 저장소 하나 → (실제 모드면) 그 호 앞 회차의 Q4 생성(`interviewQ4.ts` 길 그대로)
 *   → 호 생성(`generateIssue.ts` 길 그대로 - 3코너 · 두 사람의 결 · 어림짐작 · 리그 · 참여 · 바깥 · 부록) → 호마다 산출 한 묶음(코너 행 · 보고 · 비용).
 * 하지 않는 일: 프롬프트 · 검사 규칙 · 계수 · 엔진 수정, DB 접속. LLM 클라이언트 · 시계는 주입(CLI가 실제 · 시험이 가짜).
 *
 * 비용 상한(위임 · 기획서 4절): 호 1권 $2(`generateIssue` 안 CostMeter) · Q4 회차마다 $2(`interviewQ4.ts`) · **명령 전체 $10**(여기 - 다음 단계 전에
 *   "지금까지 + 그 단계 최악(상한 $2와 계획 최악 중 작은 쪽)"이 넘으면 그 단계부터 하지 않는다).
 */
import { assembleCornerInput, type InputAssemblyClient } from '../../supabase/functions/_shared/inputAssembly.ts'
import type { CornerContext } from '../../supabase/functions/_shared/cornerPipeline.ts'
import type { DateRecord } from '../../supabase/functions/_shared/corners/cornerCommon.ts'
import type { LlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import { estimateRequestTokens, INPUT_TOKEN_STOP_BAND } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { interviewQ4Module } from '../../supabase/functions/_shared/corners/interviewQ4.ts'
import { HARNESS_BUDGET_USD, ISSUE_BUDGET_USD, worstCallCostUsd, type AllowedLlmModel } from '../../src/engine/corners/llmSafety.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { generateIssue, type GenerateReport, type LiveClientConfig } from './generateIssue.ts'
import { generateInterviewQ4, INTERVIEW_Q4_BUDGET_USD, type InterviewQ4ClientConfig } from './interviewQ4.ts'
import { memoryMedia, memoryStore, type MemoryStore } from './opsMemoryStore.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { AGREED, MEASURE_COUPLE_ID, MEASURE_MEMBERS, measureWorlds, type MeasureIssue, type MeasureWorld, type Tables } from './fixtures/m20x-final/worlds.ts'

/** 실측 모델 - 기본 Sonnet 5.5(CLAUDE.md 환경 · `app_config.llm_provider` 기본과 같음). 메모리 저장소의 설정 행으로 넘긴다(허용 목록 밖이면 생성이 멈춤). */
export const MEASURE_MODEL: AllowedLlmModel = 'claude-sonnet-5-5'
export const MEASURE_BUDGET_USD = HARNESS_BUDGET_USD

export interface MeasureDeps {
  readonly mode: 'sample' | 'live'
  readonly norm: NormData
  readonly now: () => number
  /** 실제 모드만 - 키는 CLI가 쥔다(이 파일은 키를 모른다). */
  readonly createClient?: (config: LiveClientConfig | InterviewQ4ClientConfig) => LlmClient
  readonly say?: (line: string) => void
}

export interface Q4Outcome {
  readonly roundId: string
  readonly weekStart: string
  readonly reason: string
  readonly question: { readonly text: string; readonly basis: string; readonly sourceRef: string } | null
  readonly realApiCalls: number
  readonly costUsd: number
}

export interface IssueOutcome {
  readonly world: string
  readonly key: string
  readonly covers: readonly string[]
  readonly periodStart: string
  readonly periodEndExclusive: string
  readonly theme: string
  readonly names: readonly [string, string]
  readonly q4: readonly Q4Outcome[]
  readonly report: GenerateReport | null
  readonly stop: string | null
  /** 이 호의 코너 행(렌더 입력 - `render/final_measure_render.py`). */
  readonly corners: readonly { corner_type: string; status: string; skip_reason: string | null; seq: number | null; generation_attempts: number; content: unknown; llm_usage: unknown }[]
  readonly costUsd: number
  /** 발행 노트 "모은 양"(렌더러 `render_issue.collect_materials`와 같은 조건 - 유료 커플 · 미삭제). */
  readonly materials: { readonly messages: number; readonly dates: number; readonly photos: number; readonly memos: number }
}

/** `render_issue.collect_materials`와 같은 셈 - 기간 KST [시작, 끝) · 미삭제 · 본문 있는 대화 · 그 기간 데이트 · 촬영 시각 사진 ∪ 데이트/구간 묶인 사진 · 묶인 메모. */
export function materialsOf(tables: Tables, issue: Pick<MeasureIssue, 'periodStart' | 'periodEndExclusive'>): IssueOutcome['materials'] {
  const lo = Date.parse(`${issue.periodStart}T00:00:00+09:00`)
  const hi = Date.parse(`${issue.periodEndExclusive}T00:00:00+09:00`)
  const inRange = (v: unknown) => typeof v === 'string' && Date.parse(v) >= lo && Date.parse(v) < hi
  const live = (r: Record<string, unknown>) => r.deleted_at === null || r.deleted_at === undefined
  const messages = (tables.messages ?? []).filter((m) => live(m) && m.body !== null && m.body !== undefined && inRange(m.sent_at)).length
  const end = new Date(hi - 86400_000 + 9 * 3600_000).toISOString().slice(0, 10)
  const dates = (tables.dates ?? []).filter((d) => live(d) && String(d.date_on) >= issue.periodStart && String(d.date_on) <= end)
  const dateIds = new Set(dates.map((d) => String(d.id)))
  const stopIds = new Set((tables.date_stops ?? []).filter((s) => dateIds.has(String(s.date_id))).map((s) => String(s.id)))
  const entries = (tables.data_entries ?? []).filter(live)
  const linked = entries.filter((e) => dateIds.has(String(e.date_id)) || stopIds.has(String(e.date_stop_id)))
  const photos = new Set([...entries.filter((e) => e.entry_type === 'photo' && inRange(e.captured_at)), ...linked.filter((e) => e.entry_type === 'photo')].map((e) => String(e.id)))
  const memos = new Set(linked.filter((e) => e.entry_type === 'memo').map((e) => String(e.id)))
  return { messages, dates: dates.length, photos: photos.size, memos: memos.size }
}

function storeOf(world: MeasureWorld, tables: Tables): { store: MemoryStore; media: ReturnType<typeof memoryMedia> } {
  const store = memoryStore({
    tables,
    couple: { id: MEASURE_COUPLE_ID, status: 'active', nickname: world.nickname, members: MEASURE_MEMBERS.map((id) => ({ id, ai_usage_agreed_at: AGREED })) },
    llmProvider: { provider: 'anthropic', model: MEASURE_MODEL },
  })
  const media = memoryMedia((tables.data_entries ?? []).filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  return { store, media }
}

const monthContext = (issue: MeasureIssue): CornerContext => ({
  coupleId: MEASURE_COUPLE_ID, cadence: 'monthly',
  period: { start: new Date(`${issue.periodStart}T00:00:00+09:00`), end: new Date(`${issue.periodEndExclusive}T00:00:00+09:00`) },
})

/** Q4 입력 = 그 주(월요일 KST부터 7일)의 데이트 기록 - 그달 입력 조립(`assembleCornerInput`)에서 고른다(재소환 기록 제외). */
export async function q4InputOf(client: InputAssemblyClient, issue: MeasureIssue, weekStart: string): Promise<{ weekStart: string; dates: DateRecord[] }> {
  const assembled = await assembleCornerInput(client, monthContext(issue), `q4-${weekStart}`)
  const from = Date.parse(`${weekStart}T00:00:00+09:00`)
  const to = from + 7 * 86400_000
  const dates = assembled.dates.filter((d) => d.recalled !== true && d.occurredAt.getTime() >= from && d.occurredAt.getTime() < to)
  return { weekStart, dates: [...dates] }
}

/** 계획 표 한 줄 - 이 호에서 LLM이 부를 코너와 요청마다 최악 비용(입력 추정 상한 · 출력 16,000 · 다시 받기 1회 포함). */
export interface PlanCall {
  readonly what: string
  readonly inputTokensHigh: number
  readonly worstUsd: number
  /** 다시 받기까지 포함한 최대 요청 수. */
  readonly maxRequests: number
}

/** 출력 상한은 그 모델 요청의 `max_tokens`(`requestRulesOf`)와 같은 값 하나에서 온다. */
const worst = (input: number) => worstCallCostUsd(MEASURE_MODEL, input)

export async function planQ4(client: InputAssemblyClient, issue: MeasureIssue, rounds: readonly { id: string; period_start: string }[]): Promise<PlanCall[]> {
  const out: PlanCall[] = []
  for (const id of issue.q4Rounds) {
    const r = rounds.find((x) => x.id === id)
    if (r === undefined) throw new Error(`Q4 회차가 없다 (${id})`)
    const input = await q4InputOf(client, issue, r.period_start)
    if (!interviewQ4Module.hasMaterial(input)) continue
    const tokens = estimateRequestTokens(interviewQ4Module.buildRequest(input, monthContext(issue)) as LlmRequest, INPUT_TOKEN_STOP_BAND)
    out.push({ what: `Q4 ${r.period_start}`, inputTokensHigh: tokens, worstUsd: worst(tokens), maxRequests: 2 })
  }
  return out
}

/** 호 생성 보고의 코너 줄 → 계획 줄(재료가 있는 LLM 코너만 - 추정 입력 토큰이 있는 것). */
export function planOfReport(report: GenerateReport): PlanCall[] {
  return report.corners
    .filter((c) => typeof c.estimatedInputTokens === 'number' && c.estimatedInputTokens > 0)
    .map((c) => ({ what: c.cornerType, inputTokensHigh: c.estimatedInputTokens as number, worstUsd: worst(c.estimatedInputTokens as number), maxRequests: 2 }))
}

/** 단계 최악 = min(상한, Σ 요청 최악 × 최대 요청 수). */
export function stepWorst(calls: readonly PlanCall[], cap: number): number {
  return Math.min(cap, calls.reduce((s, c) => s + c.worstUsd * c.maxRequests, 0))
}

/**
 * world 하나를 차례로 돈다. `mode`가 sample이면 LLM 0(Q4 생성 0 · 코너는 샘플 응답) - 계획 · 경로 확인용.
 * `spent`는 명령 전체 누적(호출부가 넘기고 돌려받는다) - 다음 단계 최악까지 더해 $10을 넘으면 그 단계부터 멈춘다.
 */
export async function runWorld(world: MeasureWorld, deps: MeasureDeps, spent: { usd: number }, planned: ReadonlyMap<string, readonly PlanCall[]> = new Map()): Promise<IssueOutcome[]> {
  const tables: Record<string, Record<string, unknown>[]> = Object.fromEntries(Object.entries(world.tables).map(([k, v]) => [k, v.map((r) => ({ ...r }))]))
  const { store, media } = storeOf(world, tables)
  const outcomes: IssueOutcome[] = []
  const names = (tables.profiles ?? []).map((p) => String(p.display_name)) as unknown as [string, string]
  for (const issue of world.issues) {
    const q4: Q4Outcome[] = []
    let stop: string | null = null
    // ① Q4 - 실제 모드만(샘플 Q4 응답은 없다 - 회차 질문은 비워 둔다)
    if (deps.mode === 'live') {
      for (const id of issue.q4Rounds) {
        const r = (tables.interview_rounds ?? []).find((x) => x.id === id) as Record<string, unknown> | undefined
        if (r === undefined) throw new Error(`Q4 회차가 없다 (${id})`)
        const input = await q4InputOf(store.assemblyClient, issue, String(r.period_start))
        const stepCap = stepWorst((planned.get(`${issue.key}:q4`) ?? []).filter((c) => c.what === `Q4 ${r.period_start}`), INTERVIEW_Q4_BUDGET_USD) || INTERVIEW_Q4_BUDGET_USD
        if (spent.usd + stepCap > MEASURE_BUDGET_USD) {
          stop = `명령 상한 $${MEASURE_BUDGET_USD} - Q4 ${r.period_start} 앞에서 멈춤`
          break
        }
        const res = await generateInterviewQ4({ llmProvider: { provider: 'anthropic', model: MEASURE_MODEL }, createClient: deps.createClient as (c: InterviewQ4ClientConfig) => LlmClient, now: deps.now }, input, monthContext(issue))
        spent.usd += res.costUsd
        q4.push({ roundId: id, weekStart: String(r.period_start), reason: res.reason, question: res.question, realApiCalls: res.realApiCalls, costUsd: res.costUsd })
        if (res.question !== null) r.generated_question = res.question
        deps.say?.(`Q4 ${r.period_start}: ${res.reason} · 호출 ${res.realApiCalls} · $${res.costUsd.toFixed(4)}`)
      }
    }
    // ② 호 생성
    let report: GenerateReport | null = null
    if (stop === null) {
      const cap = deps.mode === 'live' ? stepWorst(planned.get(issue.key) ?? [], ISSUE_BUDGET_USD) || ISSUE_BUDGET_USD : 0
      if (spent.usd + cap > MEASURE_BUDGET_USD) {
        stop = `명령 상한 $${MEASURE_BUDGET_USD} - ${issue.key} 앞에서 멈춤`
      } else {
        report = await generateIssue(
          {
            store, media, league: { norm: deps.norm },
            live: deps.mode === 'live'
              ? { createClient: deps.createClient as (c: LiveClientConfig) => LlmClient, now: deps.now, seedCoupleIds: new Set([MEASURE_COUPLE_ID]) }
              : undefined,
          },
          { coupleId: MEASURE_COUPLE_ID, periodStart: issue.periodStart, periodEndExclusive: issue.periodEndExclusive, cadence: 'monthly', mode: deps.mode },
        )
        spent.usd += report.costUsd ?? 0
        deps.say?.(`${issue.key}: 실제 호출 ${report.realApiCalls} · $${(report.costUsd ?? 0).toFixed(4)}`)
      }
    }
    const issueRow = report === null ? null : store.issues.find((i) => i.id === report?.issueId) ?? null
    const corners = issueRow === null
      ? []
      : store.corners.filter((c) => c.issue_id === issueRow.id).map((c) => ({
          corner_type: c.corner_type, status: c.status, skip_reason: c.skip_reason, seq: c.seq, generation_attempts: c.generation_attempts, content: c.content, llm_usage: c.llm_usage ?? null,
        }))
    outcomes.push({
      world: world.name, key: issue.key, covers: issue.covers, periodStart: issue.periodStart, periodEndExclusive: issue.periodEndExclusive,
      theme: 'basic', names, q4, report, stop, corners,
      costUsd: q4.reduce((s, x) => s + x.costUsd, 0) + (report?.costUsd ?? 0),
      materials: materialsOf(tables, issue),
    })
    if (stop !== null) break
  }
  return outcomes
}

export { measureWorlds }

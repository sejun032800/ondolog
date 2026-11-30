/**
 * 2.0-B 우리 사이 Q4 - 회차마다 한 번(주 1회) 부르는 운영 길(위임 `m20-b` ② · LLM 경로 두 곳 중 ops 쪽 · R132-1).
 *
 * **이번 단계에서는 실제로 부르지 않는다**(가짜 응답 시험만). 운영에서 켜는 것은 마지막 실측(R135) - 서버 함수 · cron 배포는 사람(2.0-C 운영 묶음).
 * - 모델 fail-closed(R21-1): `app_config.llm_provider`가 허용 목록 밖이면 **호출 0으로 null**(→ 회차는 3문항 · MASTER 17-6 "데이터 부족 시").
 * - 재료(그 주 데이트)가 없으면 클라이언트를 만들지 않고 null.
 * - CostMeter: 주 1회 호출(`INTERVIEW_Q4_CALLS_PER_WEEK`) · 시도 직전마다 최악 비용 · 상한은 호 1권과 같은 $2(`ISSUE_BUDGET_USD`) - 짧은 요청이라 넉넉한 쪽.
 *   시간: 코너 8분(`CORNER_TIME_LIMIT_MS`). 요청 본문 4키 · 재요청 1회는 공통 클라이언트 · 골격 그대로.
 * - 돌려주는 값 = 회차 `generated_question`에 넣을 `{text, basis, sourceRef}` 또는 null. DB에 쓰는 것은 부르는 쪽(배포 뒤) 몫이다.
 */

import { runCornerModule, type CornerContext } from '../../supabase/functions/_shared/cornerPipeline.ts'
import type { BeforeAttemptResult, LlmClient, LlmResponseInfo } from '../../supabase/functions/_shared/llmClient.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import { estimateRequestTokens } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { interviewQ4Module, type InterviewQ4Input, type InterviewQ4Stored } from '../../supabase/functions/_shared/corners/interviewQ4.ts'
import {
  CORNER_TIME_LIMIT_MS,
  CostMeter,
  ISSUE_BUDGET_USD,
  SAFETY_STOP,
  callBudgetMs,
  resolveLlmModel,
  worstCallCostUsd,
  type AllowedLlmModel,
} from '../../src/engine/corners/llmSafety.ts'

/** 주 1회(회차마다 한 번). 호당 4 ~ 5회(기획서 4절 "인터뷰 Q4 주 1회(호당 4~5)"). */
export const INTERVIEW_Q4_CALLS_PER_WEEK = 1
export const INTERVIEW_Q4_BUDGET_USD = ISSUE_BUDGET_USD

export interface InterviewQ4ClientConfig {
  readonly model: AllowedLlmModel
  readonly beforeAttempt: (request: LlmRequest) => BeforeAttemptResult
  readonly onResponse: (info: LlmResponseInfo) => void
}

export interface InterviewQ4Deps {
  /** `app_config.llm_provider` 값(호출부가 읽어 넘긴다). */
  readonly llmProvider: unknown
  readonly createClient: (config: InterviewQ4ClientConfig) => LlmClient
  readonly now: () => number
}

export interface InterviewQ4Result {
  readonly question: InterviewQ4Stored | null
  /** 'ok' | 'llm_off'(모델 설정 거부) | 'no_material' | 실패 사유 코드 - 숫자 · 코드만. */
  readonly reason: string
  readonly realApiCalls: number
  readonly costUsd: number
}

export async function generateInterviewQ4(deps: InterviewQ4Deps, input: InterviewQ4Input, context: CornerContext): Promise<InterviewQ4Result> {
  const resolution = resolveLlmModel(deps.llmProvider)
  if (!resolution.ok) return { question: null, reason: 'llm_off', realApiCalls: 0, costUsd: 0 }
  if (!interviewQ4Module.hasMaterial(input)) return { question: null, reason: 'no_material', realApiCalls: 0, costUsd: 0 }
  const model = resolution.model
  const meter = new CostMeter(model, INTERVIEW_Q4_BUDGET_USD)
  const deadline = { startedAtMs: deps.now(), limitMs: CORNER_TIME_LIMIT_MS, stop: SAFETY_STOP.cornerTime }
  let calls = 0
  const client = deps.createClient({
    model,
    beforeAttempt: (request) => {
      if (!meter.canAfford(worstCallCostUsd(model, estimateRequestTokens(request, 'high')))) return { ok: false, stop: SAFETY_STOP.cost }
      const budget = callBudgetMs([deadline], deps.now())
      if (!budget.ok) return { ok: false, stop: budget.stop }
      calls += 1
      return { ok: true, timeoutMs: budget.timeoutMs }
    },
    onResponse: (info) => {
      if (info.usage !== null) meter.record(info.usage)
    },
  })
  const result = await runCornerModule(interviewQ4Module, { input, context, llmClient: client })
  if (result.outcome === 'success') return { question: result.content as InterviewQ4Stored, reason: 'ok', realApiCalls: calls, costUsd: meter.spentUsd() }
  return { question: null, reason: result.outcome === 'failure' ? result.reason : result.haltedFor, realApiCalls: calls, costUsd: meter.spentUsd() }
}

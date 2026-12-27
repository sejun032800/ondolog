/**
 * LLM 호출 — 코너 생성 파이프라인이 LLM을 부르는 **유일한** 경로
 * (docs/ONDOLOG_MASTER.md Part 17-0-3 규칙 C, 17-0-5-C).
 *
 * 위임 프롬프트: .claude/state/prompts/phase-7/20-engine-dev-pipeline-r3.md
 *
 * ── 경로 계약 ─────────────────────────────────────────────────────────
 * 이 파일의 경로(`supabase/functions/_shared/llmClient.ts`)는
 * `__tests__/engine/cornerPipelineStaticRules.test.ts`의 `LLM_CALL_MODULE`
 * 상수와 정확히 같아야 한다(그 상수가 경로 계약의 원본, Part 17-0-3-A
 * r21). 이 경로 밖에서 LLM SDK를 import하거나 이 파일에 있는 엔드포인트
 * 호스트 문자열을 그대로 쓰면 정적 규칙 C에 걸린다.
 *
 * ── 왜 fetch를 직접 쓰는가 (SDK 미사용) ───────────────────────────────
 * Deno 런타임에서 `@anthropic-ai/sdk` 같은 npm 패키지를 쓰려면
 * `npm:` 스펙파이어가 필요하고, `ambient.d.ts`가 그런 import를 `any`로
 * 취급하게 해 두긴 했지만(17-0-3-A r24) — SDK를 아예 안 쓰면 그 감가
 * (외부 모듈 타입 검사 상실)를 피할 수 있고, 규칙 C의 두 판정 기준
 * (SDK import·엔드포인트 호스트 문자열) 중 하나가 자동으로 사라져
 * 검증 표면이 준다. `fetch`는 Deno 전역이라 import가 필요 없다.
 *
 * ── 두 층의 재시도 (Part 17-0-5-C) ────────────────────────────────────
 * 이 모듈이 갖는 것: **코너 1건당 호출 예산(3회)** + **전송 오류
 * 지수 백오프**. Zod도 `FORBIDDEN_KEYS`도 모른다 — HTTP 수준 실패만
 * 안다. 검증 결과(`schema_invalid`·`forbidden_content`)에 따른 재호출
 * 결정은 파이프라인(`cornerPipeline.ts`)의 책임이다.
 *
 * ── 대기는 직전 호출이 전송 실패였을 때만 (17-0-8, r46) ───────────────
 * 이 모듈이 아는 것은 재호출의 이유가 아니라 **자기가 한 직전 호출이 전송 수준에서 실패했는가**다. 그건 자기
 * 호출의 결과라 Zod를 몰라도 안다(층은 그대로 분리된다). 직전 호출이 HTTP로 성공했으면 파이프라인이
 * `schema_invalid`로 다시 부르더라도 기다리지 않는다. 전송 수준 실패는 둘이다 - `fetch`가 던졌거나(네트워크
 * 예외, 본문을 읽다 끊긴 경우 포함), HTTP 상태가 성공(2xx)이 아니다. HTTP 2xx인데 응답에 텍스트 블록이 없는
 * 경우는 전송이 성공한 것이므로 전송 실패가 아니다(예산은 쓰고, 기다리지 않고, 빈 텍스트로 돌려줘 파이프라인이
 * `schema_invalid`로 기록한다 - r47). 연속된 전송 실패 횟수가
 * 지수 백오프의 지수가 되고, 전송이 한 번 성공하면 0으로 돌아간다.
 *
 * ── 예산이 인자로 흘러가지 않는다 ─────────────────────────────────────
 * `createLlmClient()`가 반환하는 클라이언트 인스턴스 **안에** 예산
 * 카운터가 있다. 호출부는 코너 1건마다 `createLlmClient()`를 한 번
 * 호출해 그 인스턴스를 재사용해야 한다 — 새 인스턴스를 계속 만들면
 * 예산이 매번 리셋되어 상한이 무의미해진다(이건 이 모듈이 막을 수
 * 없는 오용이므로, 호출부 계약으로 문서화한다).
 *
 * ── 요청 모양과 프롬프트 캐싱 (Part 17-0-5-F, #14 3단계) ───────────────
 * `call()`은 벤더 중립 `LlmRequest`(`llmRequest.ts`)를 받는다. 코너가 블록에
 * 표시한 `cacheBreakpoint`를 전송 형식의 `cache_control`로 옮기는 것은
 * **이 파일 한 곳뿐**이다 - 코너와 파이프라인은 그 이름을 모른다. 표시는
 * 그 블록 끝까지를 캐시하라는 뜻이고, 가변 입력은 표시 뒤에 있어야 한다
 * (그 배치는 코너가 지킨다). 표시 개수 상한은 `MAX_CACHE_BREAKPOINTS`다.
 * 캐시 최소 길이·유효 시간 같은 수치는 여기서 정하지 않는다(API 기본 동작에 맡긴다).
 *
 * ── 84-a 안전장치 (ROADMAP r124 R124-2 · R124-3) ───────────────────────
 * - ~~temperature 명시~~ - R131-1로 철회(84-a2). 아래 "84-a2" 참고.
 * - 호출 1번의 시간 상한(기본 120초): 중단 신호로 끊고 **전송 실패**로 본다 - 기존 재시도·대기 그대로.
 * - `beforeAttempt`: HTTP 시도 **직전마다** 호출부가 시간(코너 8분 · 1호 20분)과 비용(누적 + 이번 최악)을 본다.
 *   막히면 네트워크 요청 없이 `generation_failed` + `stop`(정지 사유 코드)로 돌려준다. 예산(3회)은 쓰지 않는다.
 * - `onResponse`: HTTP 응답마다 상태 · 사용량(`usage`) · `stop_reason` · 지연을 알린다(비용 누적 · `llm_usage` 기록용). 문장은 넘기지 않는다.
 * - 시계 · 타이머는 주입할 수 있다(시험은 실제 시계 0).
 *
 * ── 84-a2 요청 · 재요청 · 응답 읽기 (ROADMAP r131 R131-1~2) ─────────────
 * 근거: https://platform.claude.com/docs/en/models/opus-5-5/migration-guide ·
 *       https://platform.claude.com/docs/en/build-with-claude/thinking
 * - 요청 본문 키는 `REQUEST_BODY_KEYS` 넷뿐: model · max_tokens · system(있을 때) · messages(user 하나).
 *   샘플링 값(`temperature` · `top_p` · `top_k`) 0 · 끝의 assistant prefill 0 · `thinking` 0(기본 adaptive) ·
 *   effort(`output_config`) 0(기본값 - 바꿀지는 PM). 형식은 시스템 프롬프트 지시 + 파이프라인의 형식 검사가 맡는다.
 * - 재요청: 응답 없음(시간 초과 · 네트워크 예외) · 408 · 429 · 5xx만 기존 규칙(대기 뒤 다시). 그 밖의 비성공 상태
 *   (400 · 401 · 403 · 404 등)는 **다시 보내지 않고 바로 실패** - 같은 요청은 같은 거절을 받는다.
 * - 응답: `type === "text"` 블록만 순서대로 이어 붙인다(앞에 `thinking` 블록이 올 수 있음 - 첫 블록 가정 0).
 *   text 블록이 없거나 `stop_reason`이 `max_tokens`(잘림)이면 빈 텍스트 = 형식 오류(`schema_invalid`, 지면에 싣지 않음).
 * - 오류 본문은 `error.type` · `error.message`만 남긴다(요청 id 등은 버림 - 파일 · 로그 · 보고에 넣지 않음).
 *
 * ── I2 나 Sonnet 5.6 (위임 `m20-i2b` 1절) ───────────────────────────────
 * 모델마다 다른 것은 `llmSafety.ts` `requestRulesOf` 표 하나에서 읽는다(5.5의 요청은 한 글자도 바뀌지 않는다).
 * - 5.6 요청 = 위의 넷 + `output_config`(안에는 `effort`만). `thinking`은 여전히 0 - 5.6은 끄거나 예산을 주면 400이다.
 * - 5.6 응답은 `stop_reason`이 `end_turn`일 때만 읽는다. 다른 값(`refusal` · `max_tokens` · `model_context_window_exceeded` · 모르는 값)은
 *   다시 부르지 않고 `generation_failed`. 생각 조각의 글은 읽지도, 알리지도 않는다.
 *
 * ── I2 다 사진이 든 요청 (위임 `m20-i2c` ①) ─────────────────────────────
 * - 사진은 요청 안에 담아(base64) 보낸다. Files API는 쓰지 않는다. `INK_LLM_MODEL`이 아니면 보내지 않고 던진다(R192-4).
 * - 실패 상세에는 종류와 HTTP 상태만 남긴다 - 서버의 오류 문장이나 예외의 글에 사진 자료나 사진 설명이 섞여 있을 수 있다.
 *   사진 없이 사진 설명만 든 요청(`aboutPhotos`)도 같다.
 */

import type { LlmRequest, PromptBlock } from './llmRequest.ts'
import { INK_LLM_MODEL, LLM_CALL_TIMEOUT_MS, requestRulesOf, type LlmUsage, type SafetyStop } from '../../../src/engine/corners/llmSafety.ts'

/** 이 모듈 안에만 있는 엔드포인트 상수 (정적 규칙 C가 지키는 값). */
const LLM_ENDPOINT_HOST = 'api.anthropic.com'
const LLM_ENDPOINT_URL = `https://${LLM_ENDPOINT_HOST}/v1/messages`

/** 코너 1건당 총 LLM 호출(HTTP 시도) 상한의 기본값. Part 17-0-5-A "최대 3회". 한 번의 `call` 안에서 다시 보내는 상한도 이 값이다. */
export const CORNER_LLM_CALL_BUDGET = 3

/** 요청 하나에 실을 수 있는 캐시 표시 개수 상한(전송 쪽이 허용하는 수). 넘으면 요청을 만들지 않는다. */
export const MAX_CACHE_BREAKPOINTS = 4

/**
 * 요청 자체가 잘못됐다(프로그래밍 오류) - 빈 블록, 사용자 블록 없음, 캐시 표시 초과. 전송 실패가
 * 아니므로 `generation_failed`로 기록하지 않고 던진다. 네트워크 요청과 예산 소모는 일어나지 않는다.
 */
export class InvalidLlmRequestError extends Error {
  constructor(message: string) {
    super(message)
    Object.setPrototypeOf(this, new.target.prototype)
    this.name = 'InvalidLlmRequestError'
  }
}

export interface LlmCallSuccess {
  readonly ok: true
  readonly text: string
}

export interface LlmCallFailure {
  readonly ok: false
  readonly reason: 'generation_failed'
  readonly detail: string
  /** 84-a: 시간 · 비용 상한으로 시도 전에 멈췄으면 그 사유 코드(전송 실패와 구별). */
  readonly stop?: SafetyStop
  /** 응답은 왔는데 `stop_reason`이 읽을 수 없는 값이었으면 그 값(아는 것만). 사진이 든 요청에만 적는다 - 사진 읽기가 거절(`refusal`)을 통신 실패와 가른다. */
  readonly stopReason?: string
}

/** 84-a: HTTP 응답 한 번의 숫자 정보(문장 0). */
export interface LlmResponseInfo {
  readonly status: number
  readonly latencyMs: number
  readonly usage: LlmUsage | null
  readonly stopReason: string | null
}

/** 84-a: 시도 직전 판정 - 통과면 이번 시도에 줄 시간(ms, 없으면 기본 상한), 아니면 정지 사유. */
export type BeforeAttemptResult = { readonly ok: true; readonly timeoutMs?: number } | { readonly ok: false; readonly stop: SafetyStop }

export type LlmCallResult = LlmCallSuccess | LlmCallFailure

export interface LlmClient {
  /**
   * 요청 1건을 LLM에 보낸다. 파이프라인이 `schema_invalid` 재시도를
   * 결정하면 같은 클라이언트 인스턴스에 다시 호출한다 — 예산은
   * 인스턴스가 기억한다. 요청이 잘못됐으면 `InvalidLlmRequestError`로 거부된다.
   */
  call(request: LlmRequest): Promise<LlmCallResult>
}

export interface LlmClientConfig {
  /** Edge Function 환경변수에서 읽어 전달한다(CLAUDE.md 절대 규칙 7 — 이 모듈은 환경변수를 직접 읽지 않는다). */
  apiKey: string
  /** 실제 API가 받는 모델 식별자. 하드코딩 금지(CLAUDE.md "config화 필수") — 호출부가 app_config 등에서 정해 넘긴다. */
  model: string
  /** 없으면 그 모델의 값(`requestRulesOf`) - 최악 비용 계산도 같은 값을 읽는다. */
  maxTokens?: number
  /** 이 클라이언트가 보낼 HTTP 시도의 총수. 기본 `CORNER_LLM_CALL_BUDGET`(3). ink의 여러 단계 코너만 크게 준다. */
  callBudget?: number
  /** 테스트 주입용. 기본값은 전역 `fetch`(Deno 전역, 이 파일은 import하지 않는다). */
  fetchImpl?: typeof fetch
  /** 테스트 주입용 지연 함수. 기본은 실제 `setTimeout` 기반 대기. */
  sleepImpl?: (ms: number) => Promise<void>
  /** 84-a: 호출 1번의 시간 상한(ms). 기본 `LLM_CALL_TIMEOUT_MS`(120초). */
  callTimeoutMs?: number
  /** 84-a: HTTP 시도 직전마다 - 시간 · 비용 상한. 없으면 늘 통과. */
  beforeAttempt?: (request: LlmRequest) => BeforeAttemptResult
  /** 84-a: HTTP 응답마다(성공 · 실패 상태 모두, 예외로 응답이 없으면 부르지 않음). */
  onResponse?: (info: LlmResponseInfo) => void
  /** 84-a 시험 주입용 시계 · 타이머. 기본은 실제 것. */
  nowImpl?: () => number
  setTimerImpl?: (fn: () => void, ms: number) => unknown
  clearTimerImpl?: (handle: unknown) => void
}

/** 전송 형식의 텍스트 블록. 캐시 표시는 `cache_control`로 옮겨진다 - 이 이름을 아는 곳은 이 파일뿐이다. */
interface WireTextBlock {
  readonly type: 'text'
  readonly text: string
  readonly cache_control?: { readonly type: 'ephemeral' }
}

interface WireImageBlock {
  readonly type: 'image'
  readonly source: { readonly type: 'base64'; readonly media_type: 'image/jpeg'; readonly data: string }
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function toWireBlocks(blocks: readonly PromptBlock[]): (WireTextBlock | WireImageBlock)[] {
  return blocks.flatMap((block): (WireTextBlock | WireImageBlock)[] => [
    block.cacheBreakpoint === true
      ? { type: 'text', text: block.text, cache_control: { type: 'ephemeral' } }
      : { type: 'text', text: block.text },
    ...(block.image === undefined ? [] : [{ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: toBase64(block.image.jpeg) } }]),
  ])
}

const hasImage = (request: LlmRequest): boolean => request.user.some((b) => b.image !== undefined)
const quiet = (request: LlmRequest): boolean => request.aboutPhotos === true || hasImage(request)

function assertValidRequest(request: LlmRequest, model: string): void {
  if (request.system.some((b) => b.image !== undefined)) throw new InvalidLlmRequestError('사진은 user 블록에만 둔다')
  if (hasImage(request)) {
    if (model !== INK_LLM_MODEL) throw new InvalidLlmRequestError(`사진은 ${INK_LLM_MODEL}에만 보낸다`)
    if (request.user.some((b) => b.image !== undefined && (b.cacheBreakpoint === true || b.image.jpeg.length === 0))) {
      throw new InvalidLlmRequestError('사진 블록이 비었거나 캐시 표시가 있다')
    }
  }
  if (request.user.length === 0) {
    throw new InvalidLlmRequestError('LLM 요청에 user 블록이 없다')
  }
  for (const block of [...request.system, ...request.user]) {
    if (block.text.trim().length === 0) {
      throw new InvalidLlmRequestError('LLM 요청에 빈 텍스트 블록이 있다')
    }
  }
  const breakpoints = [...request.system, ...request.user].filter((b) => b.cacheBreakpoint === true).length
  if (breakpoints > MAX_CACHE_BREAKPOINTS) {
    throw new InvalidLlmRequestError(`캐시 표시가 ${breakpoints}개다 - 상한은 ${MAX_CACHE_BREAKPOINTS}개`)
  }
}

/** 84-a2: 요청 본문에 들어가도 되는 키 전부(시험이 이 목록 밖의 키가 없음을 단언한다). */
export const REQUEST_BODY_KEYS = ['model', 'max_tokens', 'system', 'messages'] as const

/** 모델마다의 요청 본문 키(R131). effort를 직접 보내는 모델만 `output_config`가 하나 더 있다. */
export function requestBodyKeysOf(model: string): readonly string[] {
  return requestRulesOf(model).effort === null ? REQUEST_BODY_KEYS : [...REQUEST_BODY_KEYS, 'output_config']
}

/** 실패 상세에 적어도 되는 멈춤 이유(그 밖은 "모르는 값"으로만 적는다 - 응답의 글을 기록에 옮기지 않는다). */
const KNOWN_STOP_REASONS: readonly string[] = ['end_turn', 'max_tokens', 'stop_sequence', 'tool_use', 'pause_turn', 'refusal', 'model_context_window_exceeded']

/**
 * 84-a2: 다시 보내도 되는 HTTP 상태인가 - 408(시간 초과) · 429 · 5xx만. 그 밖(400 · 401 · 403 · 404 등)은 같은
 * 요청이 같은 거절을 받으므로 바로 실패한다.
 */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/**
 * 84-a2: 응답 content에서 `type === "text"` 블록만 순서대로 이어 붙인다. 블록 순서를 가정하지 않는다(앞에 `thinking`
 * 블록이 올 수 있음). text 블록이 하나도 없으면 null.
 */
export function extractResponseText(content: unknown): string | null {
  if (!Array.isArray(content)) return null
  const parts: string[] = []
  for (const block of content) {
    if (block !== null && typeof block === 'object' && (block as { type?: unknown }).type === 'text') {
      const text = (block as { text?: unknown }).text
      if (typeof text === 'string') parts.push(text)
    }
  }
  return parts.length > 0 ? parts.join('') : null
}

/**
 * 84-a2: 오류 응답 본문 -> `error.type: error.message`만. 요청 id 등 나머지 칸은 버린다. JSON이 아니면 요청 id 모양을
 * 지우고 앞 200자만.
 */
export function summarizeErrorBody(bodyText: string): string {
  try {
    const j = JSON.parse(bodyText) as { error?: { type?: unknown; message?: unknown } }
    const type = typeof j?.error?.type === 'string' ? j.error.type : null
    const message = typeof j?.error?.message === 'string' ? j.error.message : null
    if (type !== null || message !== null) return [type, message].filter((s) => s !== null).join(': ')
  } catch {
    // JSON이 아니면 아래
  }
  return bodyText.replace(/req_[A-Za-z0-9]+/g, 'req_[지움]').slice(0, 200)
}

/** 응답 `usage` -> 네 값(없으면 null). 숫자가 아닌 칸은 0. `output`은 생각 토큰을 포함한 청구 출력 수 그대로(84-a2 ④-b). */
function usageOf(raw: Record<string, unknown> | undefined): LlmUsage | null {
  if (raw === undefined || raw === null || typeof raw !== 'object') return null
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  return {
    input: n(raw.input_tokens),
    output: n(raw.output_tokens),
    cacheWrite: n(raw.cache_creation_input_tokens),
    cacheRead: n(raw.cache_read_input_tokens),
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 지수 백오프 지연(ms) - 연속된 전송 실패가 1번이면 500, 2번이면 1000. 전송 실패가 없었으면 0(기다리지 않는다). */
function backoffDelayMs(consecutiveTransportFailures: number): number {
  if (consecutiveTransportFailures <= 0) return 0
  return 500 * 2 ** (consecutiveTransportFailures - 1)
}

/**
 * 시도 하나의 결과. `transport`: 실패가 전송 수준(예외·비성공 HTTP 상태)인가 - 대기 여부를 정한다.
 * `retryable`(84-a2): 다시 보내도 되는가 - 아니면 남은 예산과 상관없이 바로 실패한다.
 */
type AttemptResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly detail: string; readonly transport: boolean; readonly retryable: boolean; readonly stopReason?: string }

/**
 * 코너 1건에 묶이는 LLM 클라이언트를 만든다. 반환된 인스턴스가 호출
 * 횟수 예산(`callBudget`, 기본 `CORNER_LLM_CALL_BUDGET`)을 스스로 들고 있다 — 파이프라인이
 * 몇 번을 다시 부르든, 예산을 소진하면 네트워크 요청 없이 즉시 거부한다.
 */
export function createLlmClient(config: LlmClientConfig): LlmClient {
  const fetchFn = config.fetchImpl ?? fetch
  const sleepFn = config.sleepImpl ?? defaultSleep
  const rules = requestRulesOf(config.model)
  const maxTokens = config.maxTokens ?? rules.maxTokens
  const callBudget = config.callBudget ?? CORNER_LLM_CALL_BUDGET
  const callTimeoutMs = config.callTimeoutMs ?? LLM_CALL_TIMEOUT_MS
  const now = config.nowImpl ?? (() => Date.now())
  const setTimer = config.setTimerImpl ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearTimer = config.clearTimerImpl ?? ((h: unknown) => clearTimeout(h as number))

  let callsUsed = 0
  /** 자기 직전 호출 이후 연속된 전송 수준 실패 횟수. 직전 호출이 전송 실패가 아니면 0이다. */
  let consecutiveTransportFailures = 0

  async function attemptOnce(request: LlmRequest, timeoutMs: number): Promise<AttemptResult> {
    // 84-a: 호출 1번의 시간 상한 - 넘으면 중단 신호로 끊는다(fetch가 던짐 -> 전송 실패).
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimer(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const startedAt = now()
    try {
      const response = await fetchFn(LLM_ENDPOINT_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        // 84-a2: 키는 `requestBodyKeysOf` 안의 것만. 샘플링 값 · thinking · assistant prefill 0.
        body: JSON.stringify({
          model: config.model,
          max_tokens: maxTokens,
          ...(request.system.length > 0 ? { system: toWireBlocks(request.system) } : {}),
          messages: [{ role: 'user', content: toWireBlocks(request.user) }],
          ...(rules.effort === null ? {} : { output_config: { effort: rules.effort } }),
        }),
      })

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '')
        config.onResponse?.({ status: response.status, latencyMs: now() - startedAt, usage: null, stopReason: null })
        const summary = bodyText && !quiet(request) ? summarizeErrorBody(bodyText) : ''
        return {
          ok: false,
          detail: `HTTP ${response.status}${summary ? `: ${summary}` : ''}`,
          transport: true,
          retryable: isRetryableStatus(response.status),
        }
      }

      const json = (await response.json()) as {
        content?: unknown
        stop_reason?: unknown
        usage?: Record<string, unknown>
      }
      const stopReason = typeof json.stop_reason === 'string' ? json.stop_reason : null
      config.onResponse?.({
        status: response.status,
        latencyMs: now() - startedAt,
        usage: usageOf(json.usage),
        stopReason,
      })
      if (rules.endTurnOnly && stopReason !== 'end_turn') {
        const named = stopReason === null ? '없음' : KNOWN_STOP_REASONS.includes(stopReason) ? stopReason : '모르는 값'
        return { ok: false, detail: `멈춤 이유: ${named}`, transport: false, retryable: false, ...(hasImage(request) && stopReason !== null && KNOWN_STOP_REASONS.includes(stopReason) ? { stopReason } : {}) }
      }
      // 84-a2: text 블록만 이어 붙인다(thinking 블록은 건너뜀). 잘린 응답(`stop_reason=max_tokens`)은 글이 있어도 버린다.
      const text = stopReason === 'max_tokens' ? null : extractResponseText(json.content)
      // HTTP 2xx인데 텍스트 블록이 없거나 잘렸으면 빈 문자열로 돌려준다 - 파싱할 것이 없는 응답이고, 파이프라인의
      // 1단계(`JSON.parse`)가 실패해 `schema_invalid`가 된다(17-0-8, r47). 전송은 성공했으므로 대기는 없고,
      // 이 호출은 예산 한 번을 쓴다. 재호출 여부는 파이프라인의 정책표가 정한다(여기서 안으로 돌지 않는다).
      return { ok: true, text: text ?? '' }
    } catch (err) {
      // 응답이 없는 실패(시간 초과 · 네트워크 예외)는 다시 보낼 수 있다.
      if (timedOut) return { ok: false, detail: `시간 상한 ${timeoutMs}ms 초과(중단)`, transport: true, retryable: true }
      if (quiet(request)) return { ok: false, detail: '통신 오류', transport: true, retryable: true }
      return { ok: false, detail: err instanceof Error ? err.message : String(err), transport: true, retryable: true }
    } finally {
      clearTimer(timer)
    }
  }

  return {
    async call(request: LlmRequest): Promise<LlmCallResult> {
      // 요청이 잘못됐으면 예산을 쓰지 않고 거부한다(전송 실패가 아니다).
      assertValidRequest(request, config.model)
      let lastDetail = '호출 예산 소진'
      // 총수가 커도 요청 하나를 다시 보내는 것은 지금처럼 3번까지다(통신 장애 때 한 단계가 예산을 다 쓰며 기다리지 않게).
      let attempts = 0

      while (callsUsed < callBudget && attempts < CORNER_LLM_CALL_BUDGET) {
        callsUsed += 1
        attempts += 1

        // 직전 호출이 전송 실패였을 때만 기다린다. HTTP로 성공한 뒤의 재호출(파이프라인의
        // `schema_invalid` 재시도)은 기다리지 않는다.
        if (consecutiveTransportFailures > 0) {
          await sleepFn(backoffDelayMs(consecutiveTransportFailures))
        }

        // 84-a: 시도 직전마다 시간 · 비용 상한(대기 뒤에 본다 - 기다린 시간도 마감에 든다). 막히면 요청 0 · 예산 그대로.
        const gate = config.beforeAttempt?.(request) ?? { ok: true }
        if (!gate.ok) {
          callsUsed -= 1
          return { ok: false, reason: 'generation_failed', detail: `안전 정지: ${gate.stop}`, stop: gate.stop }
        }

        const result = await attemptOnce(request, Math.min(callTimeoutMs, gate.timeoutMs ?? callTimeoutMs))
        consecutiveTransportFailures = !result.ok && result.transport ? consecutiveTransportFailures + 1 : 0
        if (result.ok) {
          return { ok: true, text: result.text }
        }
        lastDetail = result.detail
        // 84-a2: 다시 보내도 같은 거절(400 · 401 · 403 · 404 등) - 남은 예산을 쓰지 않고 바로 실패.
        if (!result.retryable) return { ok: false, reason: 'generation_failed', detail: lastDetail, ...(result.stopReason === undefined ? {} : { stopReason: result.stopReason }) }
      }

      return { ok: false, reason: 'generation_failed', detail: lastDetail }
    },
  }
}

/// <reference types="jest" />
/**
 * 2.0-B Q4 운영 길 - 모델 fail-closed · CostMeter · 재료 없음 · 요청 본문 4키(가짜 fetch · 네트워크 0 · LLM 호출 0).
 */
import { REQUEST_BODY_KEYS, createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { DATE_THIS_1, MONTHLY_CONTEXT } from '../../supabase/functions/_shared/testFixtures/cornerFixtures.ts'
import { INTERVIEW_Q4_BUDGET_USD, INTERVIEW_Q4_CALLS_PER_WEEK, generateInterviewQ4, type InterviewQ4Deps } from './interviewQ4.ts'

const USAGE = { input_tokens: 800, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
const OK = JSON.stringify({ question: '그날 연남동에서 가장 기억에 남는 장면은 뭐예요?', basis: '연남동 데이트 기록', sourceId: DATE_THIS_1.id })
const INPUT = { weekStart: '2026-08-17', dates: [DATE_THIS_1] }

function deps(texts: string[], llmProvider: unknown = { provider: 'anthropic', model: 'claude-sonnet-5-5' }) {
  const bodies: Record<string, unknown>[] = []
  let clock = 5_000_000
  let created = 0
  const d: InterviewQ4Deps = {
    llmProvider,
    now: () => clock,
    createClient: (config) => {
      created += 1
      return createLlmClient({
        apiKey: 'fake-key-for-test-only',
        model: config.model,
        beforeAttempt: config.beforeAttempt,
        onResponse: config.onResponse,
        sleepImpl: () => Promise.resolve(),
        nowImpl: () => clock,
        setTimerImpl: () => ({}),
        clearTimerImpl: () => undefined,
        fetchImpl: (async (_u: unknown, init?: RequestInit) => {
          bodies.push(JSON.parse(String(init?.body)))
          clock += 500
          const body = { content: [{ type: 'text', text: texts[Math.min(bodies.length - 1, texts.length - 1)] }], stop_reason: 'end_turn', usage: USAGE }
          return { ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body } as unknown as Response
        }) as typeof fetch,
      })
    },
  }
  return { d, bodies, created: () => created }
}

describe('우리 사이 Q4 운영 길', () => {
  it('정상 - 1회 · 요청 본문 4키 · CostMeter 비용 > 0 · 상한 안', async () => {
    const t = deps([OK])
    const r = await generateInterviewQ4(t.d, INPUT, MONTHLY_CONTEXT)
    expect(r).toMatchObject({ reason: 'ok', realApiCalls: INTERVIEW_Q4_CALLS_PER_WEEK, question: { sourceRef: DATE_THIS_1.id } })
    expect(t.bodies).toHaveLength(1)
    expect(Object.keys(t.bodies[0]).sort()).toEqual([...REQUEST_BODY_KEYS].sort())
    expect(r.costUsd).toBeGreaterThan(0)
    expect(r.costUsd).toBeLessThan(INTERVIEW_Q4_BUDGET_USD)
  })

  it('LLM 경로가 꺼져 있으면(모델 설정 거부) 호출 0 · 클라이언트 0 → 3문항', async () => {
    for (const cfg of [null, { provider: 'anthropic', model: 'tbd' }, { provider: 'other', model: 'claude-sonnet-5-5' }]) {
      const t = deps([OK], cfg)
      const r = await generateInterviewQ4(t.d, INPUT, MONTHLY_CONTEXT)
      expect(r).toEqual({ question: null, reason: 'llm_off', realApiCalls: 0, costUsd: 0 })
      expect(t.created()).toBe(0)
    }
  })

  it('그 주 데이트가 없으면 호출 0 → 3문항', async () => {
    const t = deps([OK])
    expect(await generateInterviewQ4(t.d, { weekStart: '2026-08-24', dates: [] }, MONTHLY_CONTEXT)).toEqual({ question: null, reason: 'no_material', realApiCalls: 0, costUsd: 0 })
    expect(t.created()).toBe(0)
  })

  it('검사에 두 번 걸리면 null(재요청 1회 포함 2회) → 3문항', async () => {
    const bad = JSON.stringify({ question: '그날 왜 늦었어요?', basis: '연남동 데이트 기록', sourceId: DATE_THIS_1.id })
    const t = deps([bad, bad])
    const r = await generateInterviewQ4(t.d, INPUT, MONTHLY_CONTEXT)
    expect(r.question).toBeNull()
    expect(r.realApiCalls).toBe(2)
  })
})

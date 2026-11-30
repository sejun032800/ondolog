/// <reference types="jest" />
/**
 * 2.0-B 우리 사이 Q4(AI 맞춤 질문) - 가짜 응답 시험만(실제 호출 0 · 위임 `m20-b` ②).
 * 정상 · 추궁형 · 근거 밖 사건 · 길이 초과 · 금지어 · 빈 결과 · 재료 없음(호출 0 → 3문항).
 */
import { runCornerModule } from '../cornerPipeline.ts'
import { DATE_THIS_1, MONTHLY_CONTEXT, scriptedLlmClient } from '../testFixtures/cornerFixtures.ts'
import { INTERVIEW_Q4_BANNED_WORDS, interviewQ4Module, type InterviewQ4Input } from './interviewQ4.ts'

const INPUT: InterviewQ4Input = { weekStart: '2026-08-17', dates: [DATE_THIS_1] }
const run = (texts: string[], input: InterviewQ4Input = INPUT) => {
  const client = scriptedLlmClient(texts)
  return runCornerModule(interviewQ4Module, { input, context: MONTHLY_CONTEXT, llmClient: client }).then((r) => ({ r, calls: client.requests.length }))
}
const ok = { question: '그날 연남동에서 가장 기억에 남는 장면은 뭐예요?', basis: '연남동 데이트 기록', sourceId: DATE_THIS_1.id }

describe('Q4 - 정상', () => {
  it('질문 · 근거 · 근거 id → 회차 generated_question 모양{text, basis, sourceRef} · 호출 1', async () => {
    const { r, calls } = await run([JSON.stringify(ok)])
    expect(calls).toBe(1)
    expect(r.outcome).toBe('success')
    if (r.outcome === 'success') expect(r.content).toEqual({ text: ok.question, basis: ok.basis, sourceRef: DATE_THIS_1.id })
  })

  it('요청 = 그 주 데이트만(채팅 0) · 고정 풀과 같은 질문 규칙 문구', async () => {
    const client = scriptedLlmClient([JSON.stringify(ok)])
    await runCornerModule(interviewQ4Module, { input: INPUT, context: MONTHLY_CONTEXT, llmClient: client })
    const text = JSON.stringify(client.requests[0])
    expect(text).toContain(DATE_THIS_1.id)
    expect(text).not.toContain('"speaker"')
    expect(text).toContain('해요체')
    expect(text).toContain('추궁')
  })
})

describe('Q4 - 걸리면 재요청 1회 → 그래도 걸리면 실패(→ 3문항)', () => {
  const bad = async (llm: Record<string, unknown>) => {
    const { r, calls } = await run([JSON.stringify(llm), JSON.stringify(llm)])
    expect(calls).toBe(2)
    expect(r.outcome).toBe('failure')
    return r
  }

  it('추궁형("왜")', async () => {
    await bad({ ...ok, question: '그날 연남동에서 왜 늦었어요?' })
  })
  it('근거 밖 사건(입력에 없는 데이트 id)', async () => {
    await bad({ ...ok, sourceId: 'd-not-in-week' })
  })
  it('길이 초과(질문 41자)', async () => {
    await bad({ ...ok, question: `${'가'.repeat(37)}뭐예요?` })
  })
  it('금지어(민감 주제 · 비교)', async () => {
    await bad({ ...ok, question: '그날 누가 더 많이 웃었어요?' })
    await bad({ ...ok, question: '그날 연남동에서 돈을 얼마나 썼어요?' })
  })
  it('말투(합니다체 · 반말) · 근거 날짜가 입력에 없음', async () => {
    await bad({ ...ok, question: '그날 연남동에서 가장 좋았던 곳은 어디입니까?' })
    await bad({ ...ok, question: '그날 연남동에서 뭐 먹었어?' })
    await bad({ ...ok, basis: '9월 30일 연남동 기록' })
  })
  it('금지 낱말 표는 풀 규칙 2 · 3의 낱말을 담는다', () => {
    for (const w of ['왜', '누가 더', '서운', '전 애인', '외모', '건강', '가족']) expect(INTERVIEW_Q4_BANNED_WORDS).toContain(w)
  })
})

describe('Q4 - 빈 결과 · 재료 없음은 3문항', () => {
  it('{"question":null} = 명시적 빈 결과(insufficient_input)', async () => {
    const { r, calls } = await run([JSON.stringify({ question: null })])
    expect(calls).toBe(1)
    expect(r).toMatchObject({ outcome: 'failure', reason: 'insufficient_input' })
  })
  it('그 주 데이트가 없으면 호출 0', async () => {
    const { r, calls } = await run([JSON.stringify(ok)], { weekStart: '2026-08-24', dates: [] })
    expect(calls).toBe(0)
    expect(r).toMatchObject({ outcome: 'failure', reason: 'insufficient_input' })
  })
})

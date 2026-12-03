/// <reference types="jest" />
/**
 * 2.0-X 마지막 실측 실행기 - 샘플 응답(LLM 0 · 네트워크 0 · 키 0)으로 네 호가 끝까지 짜지는지, 계획 최악이 명령 상한 안인지,
 * 실측 묶음이 위임 ① 표의 경우를 지나는지 본다. 실제 모델 실행은 사람이 PC에서 한 번(`finalMeasureCli.ts run`).
 */
import * as fs from 'fs'
import * as path from 'path'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { HARNESS_BUDGET_USD, ISSUE_BUDGET_USD } from '../../src/engine/corners/llmSafety.ts'
import { MEASURE_BUDGET_USD, MEASURE_MODEL, materialsOf, measureWorlds, planOfReport, planQ4, runWorld, stepWorst, type IssueOutcome } from './finalMeasureCore.ts'
import { renderMeasureReport } from './finalMeasureReport.ts'
import { memoryStore } from './opsMemoryStore.ts'

const NORM: NormData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/engine/data/norm-synthetic-v3.json'), 'utf8'))

let outcomes: IssueOutcome[] = []
let total = 0

beforeAll(async () => {
  for (const world of measureWorlds()) {
    const res = await runWorld(world, { mode: 'sample', norm: NORM, now: () => 0 }, { usd: 0 })
    outcomes.push(...res)
    const store = memoryStore({ tables: world.tables, couple: null })
    for (const o of res) {
      total += stepWorst(planOfReport(o.report!), ISSUE_BUDGET_USD)
      const issue = world.issues.find((i) => i.key === o.key)!
      for (const c of await planQ4(store.assemblyClient, issue, (world.tables.interview_rounds ?? []) as { id: string; period_start: string }[])) total += stepWorst([c], 2)
    }
  }
}, 120_000)

describe('2.0-X 실측 묶음(샘플 응답 - LLM 0)', () => {
  it('네 호가 끝까지 짜진다 · 실제 호출 0 · 비용 0 · 멈춤 0', () => {
    expect(outcomes.map((o) => o.key)).toEqual(['A-2025-09', 'A-2025-10', 'B-2025-09', 'C-2025-10'])
    for (const o of outcomes) {
      expect(o.stop).toBeNull()
      expect(o.report?.realApiCalls).toBe(0)
      expect(o.costUsd).toBe(0)
      expect(o.q4).toEqual([])
    }
  })

  it('계획 최악 합계 ≤ 명령 상한 $10 · 모델 = 허용 목록 기본', () => {
    expect(MEASURE_BUDGET_USD).toBe(HARNESS_BUDGET_USD)
    expect(MEASURE_MODEL).toBe('claude-sonnet-5-5')
    expect(total).toBeLessThanOrEqual(MEASURE_BUDGET_USD)
  })

  it('경우: 리그 5주 · 2번째 달 ▲▼ · 첫 호 ▲▼ 없음 · 성격 없음 = 리그 · 두 사람의 결 · 어림짐작 빠짐', () => {
    const league = (k: string) => outcomes.find((o) => o.key === k)!.corners.find((c) => c.corner_type === 'league_monthly')!
    const p = (k: string) => (league(k).content as { payload: { season: { weekCount: number }; current: { cards: { statDeltas: unknown }[] } } }).payload
    expect(p('A-2025-09').season.weekCount).toBe(4)
    expect(p('A-2025-09').current.cards.map((c) => c.statDeltas)).toEqual([null, null])
    expect(p('A-2025-10').season.weekCount).toBe(5)
    expect(p('A-2025-10').current.cards.every((c) => c.statDeltas !== null)).toBe(true)
    const b = outcomes.find((o) => o.key === 'B-2025-09')!
    for (const t of ['love_dna', 'rough_guess', 'league_monthly']) expect(b.corners.find((c) => c.corner_type === t)?.status).toBe('skipped')
  })

  it('경우: Q4 회차는 그 주 데이트가 있을 때만 · 인터뷰 회차 많음 · 셋로그 8건 날 · 특별 게스트 기념일 달', async () => {
    const [a] = measureWorlds()
    const store = memoryStore({ tables: a.tables, couple: null })
    const q4 = await planQ4(store.assemblyClient, a.issues[0], (a.tables.interview_rounds ?? []) as { id: string; period_start: string }[])
    expect(q4.map((c) => c.what)).toEqual(['Q4 2025-09-08', 'Q4 2025-09-22'])
    const sep = outcomes.find((o) => o.key === 'A-2025-09')!.report!.magazine20!
    expect(sep.interview.printed).toBeGreaterThanOrEqual(3)
    expect(sep.setlog.entries).toBe(12)
    const oct = outcomes.find((o) => o.key === 'A-2025-10')!
    expect(oct.corners.find((c) => c.corner_type === 'special_guest')?.status).toBe('ready')
  })

  it('재료 수 = 렌더러 collect_materials와 같은 셈(기간 · 미삭제 · 묶인 메모)', () => {
    const [a] = measureWorlds()
    expect(materialsOf(a.tables, a.issues[1])).toEqual(outcomes.find((o) => o.key === 'A-2025-10')!.materials)
    expect(outcomes.find((o) => o.key === 'A-2025-10')!.materials.dates).toBe(1)
  })

  it('실제 모드: 명령 누적이 상한에 닿으면 다음 단계(Q4 · 호)를 부르지 않고 멈춘다 - 클라이언트 0', async () => {
    const [a] = measureWorlds()
    const createClient = () => { throw new Error('부르면 안 된다') }
    const res = await runWorld(a, { mode: 'live', norm: NORM, now: () => 0, createClient }, { usd: MEASURE_BUDGET_USD - 0.01 })
    expect(res).toHaveLength(1)
    expect(res[0].stop).toMatch(/명령 상한 \$10 - Q4 2025-09-08 앞에서 멈춤/)
    expect(res[0].report).toBeNull()
  })

  it('2.0-X2 작은 재실측(R171-11) - B · C 두 호 · C = 10월 5주 첫 호 · 재소환 데이트 · 가장 말이 많은 날 = 이사 이야기 날', async () => {
    const worlds = measureWorlds('x2')
    expect(worlds.map((w) => w.name)).toEqual(['B', 'C'])
    const res = await runWorld(worlds[1], { mode: 'sample', norm: NORM, now: () => 0 }, { usd: 0 })
    expect(res[0].key).toBe('C-2025-10')
    const p = (t: string) => res[0].corners.find((c) => c.corner_type === t)!.content as { payload: Record<string, unknown> }
    expect((p('league_monthly').payload.season as { weekCount: number }).weekCount).toBe(5)
    expect((p('date_archive').payload.articles as { recalled: boolean }[]).some((a) => a.recalled)).toBe(true)
    expect((p('rough_guess').payload.busiestDay as { date: string }).date).toBe('2025-10-08')
  })

  it('분석 표 · PM 원문 파일이 샘플 산출에서도 만들어진다(렌더 요약 없음 = 칸 비움)', () => {
    const { report, originals } = renderMeasureReport(outcomes, null)
    expect(report).toContain('## 1. 비용 · 호출 · 토큰')
    expect(report).toContain('(렌더 요약 없음)')
    expect(report).toContain('| A-2025-10 |')
    expect(originals).toContain('## Q4 질문 전부')
    expect(originals).toContain('### B-2025-09')
  })
})

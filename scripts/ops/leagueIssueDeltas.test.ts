/// <reference types="jest" />
/**
 * 2.0-D6(ROADMAP r170 R170-4) - 리그 1면 ▲▼ `current.cards[].statDeltas` = 이번 호 1면 − 지난 호 1면(저장된 지난 호 리그 콘텐츠).
 * 엔진 `issueStatDeltas`(순수) · 지면 숫자 칸 `leagueFactsPayload` · 지난 호 읽기 `previousLeagueStats`(메모리 저장소 - 원격 0).
 */
import * as fs from 'fs'
import * as path from 'path'
import { LEAGUE_V0, computeLeagueSeason, issueStatDeltas } from '../../src/engine/leagueSeason.ts'
import type { SixStats } from '../../src/engine/leagueStats.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { previousLeagueStats, type GenerateParams } from './generateIssue.ts'
import { leagueFactsPayload } from './leagueInput.ts'
import { memoryStore } from './opsMemoryStore.ts'
import type { CornerRow, IssueRow } from './opsStore.ts'
import { CHAT_DAYS_FOUR_WEEKS, PEOPLE, PROFILE_A, PROFILE_B, septemberEvents } from './fixtures/m20a2-league/leagueFixtures.ts'

const NOW: SixStats = { pus: 60, emp: 55, att: 50, def: 45, tac: 40, rea: 35 }
const ZERO: SixStats = { pus: 0, emp: 0, att: 0, def: 0, tac: 0, rea: 0 }

describe('issueStatDeltas - 지난 호 대비(R170-4)', () => {
  it('증가 · 감소 · 0 - 관측 스탯(v0 = PUS · EMP)만', () => {
    expect(issueStatDeltas(NOW, { ...NOW, pus: 57, emp: 57 }, LEAGUE_V0)).toEqual({ ...ZERO, pus: 3, emp: -2 })
    expect(issueStatDeltas(NOW, NOW, LEAGUE_V0)).toEqual(ZERO)
  })
  it('관측 없는 스탯 넷은 지난 호와 달라도 늘 0(빈 값)', () => {
    expect(issueStatDeltas(NOW, { pus: 60, emp: 55, att: 10, def: 90, tac: 0, rea: 100 }, LEAGUE_V0)).toEqual(ZERO)
  })
  it('첫 호(지난 호 없음) = null · 계수 null(관측 끔) = 여섯 모두 0', () => {
    expect(issueStatDeltas(NOW, null, LEAGUE_V0)).toBeNull()
    expect(issueStatDeltas(NOW, { ...NOW, pus: 1 }, null)).toEqual(ZERO)
  })
  it('같은 입력 → 같은 출력', () => {
    const prev = { ...NOW, pus: 50 }
    expect(issueStatDeltas(NOW, prev, LEAGUE_V0)).toEqual(issueStatDeltas(NOW, prev, LEAGUE_V0))
  })
})

describe('leagueFactsPayload - 1면 카드만 지난 호 대비 · 주마다 카드는 그대로', () => {
  const NORM: NormData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/engine/data/norm-synthetic-v3.json'), 'utf8'))
  const season = computeLeagueSeason({
    profiles: { a: PROFILE_A, b: PROFILE_B }, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS, { gapA: 1, gapB: 3 }),
    periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: LEAGUE_V0,
  })
  if (!season.ok) throw new Error('fixture')
  const last = season.facts.weeklyCards[season.facts.weeklyCards.length - 1].cards
  it('지난 호 없음 → 1면 statDeltas null(첫 호 · 칸째 빠짐)', () => {
    const p = leagueFactsPayload(season.facts)
    expect(p.current.cards.map((c) => c.statDeltas)).toEqual([null, null])
    expect(p.weeklyCards.map((w) => w.cards[0].statDeltas)).toEqual(season.facts.weeklyCards.map((w) => w.cards[0].statDeltas))
  })
  it('지난 호 있음 → 이번 호 1면 − 지난 호 1면', () => {
    const prev: [SixStats, SixStats] = [{ ...last[0].stats, pus: last[0].stats.pus - 4 }, { ...last[1].stats, emp: last[1].stats.emp + 1 }]
    const p = leagueFactsPayload(season.facts, { stats: prev, coefficients: LEAGUE_V0 })
    expect(p.current.cards.map((c) => c.statDeltas)).toEqual([{ ...ZERO, pus: 4 }, { ...ZERO, emp: -1 }])
  })
})

describe('previousLeagueStats - 저장된 지난 호 리그 콘텐츠에서 읽기(다시 계산 0)', () => {
  const COUPLE = 'c-prev'
  const params: GenerateParams = { coupleId: COUPLE, periodStart: '2026-10-01', periodEndExclusive: '2026-11-01', cadence: 'monthly' }
  const issue = (periodStart: string): IssueRow => ({
    id: `i-${periodStart}`, couple_id: COUPLE, issue_type: 'monthly', period_start: periodStart, period_end: periodStart.replace(/-01$/, '-28'),
    issue_number: 1, is_trial: true, published_at: '2026-10-02T00:00:00Z', theme: 'basic', publish_mode: 'compressed', pdf_digital_path: null, page_count: null, cover_path: null,
  })
  const league = (issueId: string, status: string, cards: unknown): CornerRow => ({
    id: `c-${issueId}`, couple_id: COUPLE, issue_id: issueId, corner_type: 'league_monthly', seq: 7, status, skip_reason: null, last_error: null,
    generation_attempts: 1, engine_version: 'x', content: { payload: { current: { cards } } }, source_date_ids: [],
  })
  const world = (rows: { issue?: IssueRow; corner?: CornerRow }) => {
    const store = memoryStore({ tables: {}, couple: null })
    if (rows.issue) store.issues.push(rows.issue)
    if (rows.corner) store.corners.push(rows.corner)
    return store
  }
  const A: SixStats = { pus: 61, emp: 52, att: 40, def: 70, tac: 33, rea: 58 }
  const B: SixStats = { pus: 45, emp: 66, att: 51, def: 49, tac: 62, rea: 47 }

  it('지난달 호의 published 리그 1면 stats', async () => {
    const i = issue('2026-09-01')
    expect(await previousLeagueStats(world({ issue: i, corner: league(i.id, 'published', [{ stats: A }, { stats: B }]) }), params)).toEqual([A, B])
  })
  it('1월호는 지난해 12월호를 본다', async () => {
    const i = issue('2025-12-01')
    const store = world({ issue: i, corner: league(i.id, 'ready', [{ stats: A }, { stats: B }]) })
    expect(await previousLeagueStats(store, { ...params, periodStart: '2026-01-01', periodEndExclusive: '2026-02-01' })).toEqual([A, B])
  })
  it('지난 호 없음 · 리그 빠짐(skipped) · 모양이 다름 → null', async () => {
    const i = issue('2026-09-01')
    expect(await previousLeagueStats(world({}), params)).toBeNull()
    expect(await previousLeagueStats(world({ issue: i }), params)).toBeNull()
    expect(await previousLeagueStats(world({ issue: i, corner: league(i.id, 'skipped', [{ stats: A }, { stats: B }]) }), params)).toBeNull()
    expect(await previousLeagueStats(world({ issue: i, corner: league(i.id, 'published', [{ stats: A }]) }), params)).toBeNull()
    expect(await previousLeagueStats(world({ issue: i, corner: league(i.id, 'published', [{ stats: A }, { stats: { ...B, rea: 1.5 } }]) }), params)).toBeNull()
  })
})

/// <reference types="jest" />
/**
 * 2.0-A2 렌더 fixture(`render/tests/league_fixture.json`) = 엔진 · 검증 길이 만든 content 그대로인지 대조한다(손으로 고친 숫자 0).
 * 합성 입력만(`fixtures/m20a2-league/leagueFixtures.ts`). 다시 만들기: `WRITE_LEAGUE_RENDER_FIXTURE=1 npx jest --watchAll=false scripts/ops/m20a2RenderFixture.test.ts`
 * (Deno 경로 코드 · Node 파일 읽기를 함께 쓰므로 두 tsc 밖인 이 폴더에 둔다)
 *
 * - `prior4`: 채팅 주 4주 · 계수 null(시험 경로 - 관측 끔 · "채팅 반영 전").
 * - `four`: 같은 대화 · v0(league_v0 - r161 기본) - 지금 실제 호가 내는 모양.
 * - `deltas`: `four` + 지난 호 1면 스탯(R170-4 ▲▼ - a PUS ▲3 · EMP ▼2 · b 0 → 빈 값).
 * - `v0preview`: 1주차 빠른 답장 · 3~4주차 느린 답장(변동이 크게) · v0 - 해설은 사실 한 문장 · 인용은 후보 첫 줄(가짜 응답).
 * - `v0long`: 해설 120자 꽉 채움 + 인용 - 해설 면 넘침 → 뒤에서부터 빼기(F4) 시험.
 * - `oneWeek`: 채팅 주 1주 → 빠짐(리그 행 skipped).
 */

import * as fs from 'fs'
import * as path from 'path'
import { validateCornerResponse, type CornerContext } from '../../supabase/functions/_shared/cornerPipeline.ts'
import { leagueResponseSpec } from '../../supabase/functions/_shared/corners/leagueMonthly.ts'
import type { ChatMessageRecord } from '../../supabase/functions/_shared/corners/cornerCommon.ts'
import { leagueInputOf, type LeaguePrevious } from './leagueInput.ts'
import { LEAGUE_V0, computeLeagueSeason, type LeagueCoefficients, type LeagueSeasonResult } from '../../src/engine/leagueSeason.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { CHAT_DAYS_FOUR_WEEKS, CHAT_DAYS_ONE_WEEK, PEOPLE, PROFILE_A, PROFILE_B, septemberEvents } from './fixtures/m20a2-league/leagueFixtures.ts'

const ROOT = path.join(__dirname, '../..')
const NORM: NormData = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/engine/data/norm-synthetic-v3.json'), 'utf8'))
const FIXTURE = path.join(ROOT, 'render/tests/league_fixture.json')
const COUPLE = 'c0000000-0000-4000-8000-0000000000c1'
const CONTEXT: CornerContext = { coupleId: COUPLE, cadence: 'monthly', period: { start: new Date('2026-09-01T00:00:00+09:00'), end: new Date('2026-10-01T00:00:00+09:00') } }

function records(events: ReturnType<typeof septemberEvents>): ChatMessageRecord[] {
  return events.map((e) => ({
    id: e.id,
    coupleId: COUPLE,
    kind: 'message',
    occurredAt: new Date(e.sentAt),
    source: { speaker: e.senderId === PEOPLE[0] ? PROFILE_A.name : PROFILE_B.name, text: e.text ?? '', at: e.sentAt, attribution: { display: '낮', at: e.sentAt, source: 'chat' } },
  }))
}

/** R170-4 `deltas` 견본의 지난 호 1면 스탯 = 이번 호 1면에서 a PUS −3 · EMP +2(▲3 · ▼2) · b 그대로(0 → 빈 값). */
function previousOf(season: LeagueSeasonResult, coeffs: LeagueCoefficients | null): LeaguePrevious | null {
  if (!season.ok) return null
  const cur = season.facts.weeklyCards[season.facts.weeklyCards.length - 1].cards
  return { stats: [{ ...cur[0].stats, pus: cur[0].stats.pus - 3, emp: cur[0].stats.emp + 2 }, { ...cur[1].stats }], coefficients: coeffs }
}

function build(events: ReturnType<typeof septemberEvents>, coeffs: LeagueCoefficients | null, explanation: (week: string, label: string, value: string) => string, withPrevious = false): unknown {
  const season = computeLeagueSeason({ profiles: { a: PROFILE_A, b: PROFILE_B }, people: PEOPLE, events, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', mode: 'production', norm: NORM, coefficients: coeffs })
  if (!season.ok) return { skip: season.skip, chatWeekCount: season.chatWeekCount, weekCount: 4 }
  const input = leagueInputOf(season, PEOPLE, events, records(events), withPrevious ? previousOf(season, coeffs) : null)
  const response = {
    changes: input.changes.map((c) => ({
      key: c.key,
      explanation: explanation(c.evidence.weekLabel, c.evidence.metrics[0].label, c.evidence.metrics[0].valueText),
      excerpt: c.quoteCandidates.length > 0 ? { messageId: c.quoteCandidates[0].id, conflict: false } : null,
    })),
  }
  const v = validateCornerResponse(JSON.stringify(response), leagueResponseSpec(input, CONTEXT), CONTEXT, input.changes.flatMap((c) => c.quoteCandidates))
  if (!v.ok) throw new Error(`fixture 검증 실패: ${v.reason} ${v.detail}`)
  return v.content
}

function fixtureNow(): Record<string, unknown> {
  const four = septemberEvents(CHAT_DAYS_FOUR_WEEKS, { gapA: 1, gapB: 3 })
  const mixed = [...septemberEvents([2, 4], { gapA: 1, gapB: 1 }), ...septemberEvents(CHAT_DAYS_FOUR_WEEKS.slice(2), { gapA: 90, gapB: 150 })]
  const fact = (w: string, l: string, v: string) => `${w}의 ${l}: ${v}입니다.`
  const long = (w: string, l: string, v: string) => {
    const base = `${w}의 ${l}: ${v}입니다. `
    const pad = '그 주에는 두 사람의 대화가 평소와 다른 시간대에 오갔고 주고받는 흐름도 조금 달랐습니다. '
    let s = base
    while ([...(s + pad)].length <= 117) s += pad
    return (s.trim() + ' 사실만 적었습니다.').slice(0, 200)
  }
  const longFit = (w: string, l: string, v: string) => {
    const t = long(w, l, v)
    return [...t].length <= 120 ? t : fact(w, l, v)
  }
  return {
    prior4: build(four, null, fact),
    four: build(four, LEAGUE_V0, fact),
    deltas: build(four, LEAGUE_V0, fact, true),
    v0preview: build(mixed, LEAGUE_V0, fact),
    v0long: build(mixed, LEAGUE_V0, longFit),
    oneWeek: build(septemberEvents(CHAT_DAYS_ONE_WEEK), null, fact),
  }
}

describe('2.0-A2 렌더 fixture = 엔진 결과', () => {
  it('render/tests/league_fixture.json이 지금 엔진 · 검증 길의 결과와 같다', () => {
    const now = fixtureNow()
    if (process.env.WRITE_LEAGUE_RENDER_FIXTURE === '1') fs.writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + '\n', 'utf8')
    expect(JSON.parse(fs.readFileSync(FIXTURE, 'utf8'))).toEqual(JSON.parse(JSON.stringify(now)))
  })
})

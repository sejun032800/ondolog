/**
 * 2.0-A2 연애리그 별지 - 엔진 결과(`src/engine/leagueSeason.ts`) → 코너 입력(`supabase/functions/_shared/corners/leagueMonthly.ts`).
 * 위임: .claude/state/prompts/phase-7/m20-a2-dispatch-league.md ⑥ ⑧. 순수 함수(조회 0).
 *
 * 인용 후보(R158-11): 변동 항목마다 **근거 주 · 그 사람**의 글 메시지(입력 조립이 넘긴 기간 안 메시지 레코드 - 삭제 0) 가운데
 * 길이 상한(`LEAGUE_EXCERPT_MAX_CHARS`) 안의 줄. 많으면 시각 순으로 고르게 `LEAGUE_QUOTE_CANDIDATES_MAX`개(첫 줄 · 끝 줄 포함).
 */

import type { ChatMessageRecord } from '../../supabase/functions/_shared/corners/cornerCommon.ts'
import {
  LEAGUE_EXCERPT_MAX_CHARS,
  LEAGUE_QUOTE_CANDIDATES_MAX,
  type LeagueChangeInput,
  type LeagueFactsPayload,
  type LeagueInput,
} from '../../supabase/functions/_shared/corners/leagueMonthly.ts'
import { codePointLength } from '../../src/types/corners/storedContent.ts'
import type { ChatEvent } from '../../src/engine/chatMetrics.ts'
import { issueStatDeltas, type LeagueCard, type LeagueCoefficients, type LeagueSeasonFacts, type LeagueSeasonResult } from '../../src/engine/leagueSeason.ts'
import type { SixStats } from '../../src/engine/leagueStats.ts'
import { kstDayKey } from '../../src/engine/temperature.ts'

function cardOf(c: LeagueCard) {
  return { name: c.name, ovr: c.ovr, stats: { ...c.stats }, statDeltas: c.statDeltas === null ? null : { ...c.statDeltas }, shrunk: c.shrunk }
}

/**
 * R170-4 - 지난 호 1면 스탯(두 사람 · 카드 차례 a · b). 생성 파이프라인이 **저장된 지난 호 리그 콘텐츠**의 `current.cards[].stats`에서 읽어
 * 넘긴다(`generateIssue.ts` `previousLeagueStats` - 다시 계산 0). 없으면 null(첫 호 · 지난 호 리그 빠짐).
 */
export interface LeaguePrevious {
  readonly stats: readonly [SixStats, SixStats]
  /** 이번 호에 켜진 계수(관측 스탯 = `k`가 있는 것만 ▲▼). */
  readonly coefficients: LeagueCoefficients | null
}

/** 엔진 결과 → 지면 숫자 칸(해설 · 인용 빼고). 1면 카드 `statDeltas` = 지난 호 대비(R170-4 · 첫 호 null) · 주마다 카드는 엔진 값(지난주 대비) 그대로. */
export function leagueFactsPayload(f: LeagueSeasonFacts, previous: LeaguePrevious | null = null): LeagueFactsPayload {
  const last = f.weeklyCards[f.weeklyCards.length - 1]
  const current = last.cards.map((c, i) => ({
    ...cardOf(c),
    statDeltas: previous === null ? null : issueStatDeltas(c.stats, previous.stats[i], previous.coefficients),
  }))
  return {
    season: { label: f.seasonLabel, weekCount: f.weekCount, chatWeekCount: f.chatWeekCount },
    current: { weekLabel: last.weekLabel, cards: current },
    weeklyCards: f.weeklyCards.map((w) => ({ weekLabel: w.weekLabel, chatWeek: w.chatWeek, cards: w.cards.map(cardOf) })),
    matchReport: {
      weekLabel: f.matchReport.weekLabel,
      items: f.matchReport.items.map((x) => ({ key: x.key, term: x.term, label: x.label, valueText: x.valueText, measured: x.measured })),
    },
    statBreakdown: f.statBreakdown.map((r) => ({
      statKey: r.statKey,
      statLabel: r.statLabel,
      a: { value: r.a.value, top: r.a.top },
      b: { value: r.b.value, top: r.b.top },
      parts: { a: r.a.parts.map((p) => ({ ...p })), b: r.b.parts.map((p) => ({ ...p })) },
    })),
    seasonTrend: f.seasonTrend.map((t) => ({ weekLabel: t.weekLabel, chatWeek: t.chatWeek, ovr: [...t.ovr], initiator: t.initiator === null ? null : [...t.initiator] })),
    chatApplied: f.chatApplied,
    coeffVersion: f.coeffVersion,
    normVersion: f.normVersion,
    weeksVersion: f.weeksVersion,
    publishMode: f.publishMode,
  }
}

/** 고르게 뽑기 - n개 중 m개(첫 · 끝 포함, 결정론). */
function spread<T>(items: readonly T[], m: number): T[] {
  if (items.length <= m) return [...items]
  const out: T[] = []
  for (let i = 0; i < m; i += 1) out.push(items[Math.round((i * (items.length - 1)) / (m - 1))])
  return out
}

export function leagueInputOf(
  result: LeagueSeasonResult,
  people: readonly [string, string],
  events: readonly ChatEvent[],
  messages: readonly ChatMessageRecord[],
  previous: LeaguePrevious | null = null,
): LeagueInput {
  if (!result.ok) return { facts: null, changes: [] }
  const f = result.facts
  const byId = new Map(messages.map((m) => [m.id, m] as const))
  const changes: LeagueChangeInput[] = f.statChanges.map((c) => {
    const who = people[c.side === 'a' ? 0 : 1]
    const days = new Set(c.evidence.days)
    const ids = events
      .filter((ev) => ev.senderId === who && ev.kind === 'text' && days.has(kstDayKey(ev.sentAt)))
      .map((ev) => ev.id)
    const pool = ids
      .map((id) => byId.get(id))
      .filter((m): m is ChatMessageRecord => m !== undefined && m.source.text.trim() !== '' && codePointLength(m.source.text) <= LEAGUE_EXCERPT_MAX_CHARS)
      .sort((x, y) => Date.parse(x.source.at) - Date.parse(y.source.at) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
    return {
      key: `${c.side}.${c.stat}`,
      side: c.side,
      name: c.name,
      stat: c.stat,
      statLabel: c.statLabel,
      from: c.from,
      to: c.to,
      delta: c.delta,
      evidence: { weekIndex: c.evidence.weekIndex, weekLabel: c.evidence.weekLabel, days: [...c.evidence.days], metrics: c.evidence.metrics.map((m) => ({ ...m })) },
      // R171-8 - 하락(▼) 해설은 날짜 + 지표만: 근거 고르기 단계에서 인용 후보 0(코너 응답 처리도 하락이면 인용을 null로 고정)
      quoteCandidates: c.delta < 0 ? [] : spread(pool, LEAGUE_QUOTE_CANDIDATES_MAX),
    }
  })
  return { facts: leagueFactsPayload(f, previous), changes }
}

/**
 * 2.0-A2 연애리그 엔진 + ⓪ 앞머리(r160) 시험. 위임: `.claude/state/prompts/phase-7/m20-a2-dispatch-league.md`.
 * 합성 입력만(`scripts/ops/fixtures/m20a2-league/leagueFixtures.ts`) - 실제 사람 · 원문 0.
 */

import * as fs from 'fs'
import * as path from 'path'
import { ATTACHMENT_PAIR_LABELS, BIG_FIVE_AXES } from '../../src/engine/loveDna'
import { LOVE_DNA_JUDGEMENT_WORDS } from '../../src/engine/corners/valueChecks'
import { UNRESOLVED_REGISTRY } from '../../src/engine/constants/unresolved'
import { computeOvrRawScore, mapPercentileToOvr } from '../../src/engine/leagueStats'
import { lookupCompositePercentile, SIX_STAT_KEYS, type NormData } from '../../src/engine/normPercentile'
import {
  LEAGUE_BANNED_DISPLAY_WORDS,
  LEAGUE_COEFFICIENTS,
  LEAGUE_COEFF_VERSION_PRIOR_ONLY,
  LEAGUE_STAT_LABELS,
  LEAGUE_V0_PROPOSAL,
  MATCH_REPORT_BANNED_LABEL_WORDS,
  MATCH_REPORT_ITEMS,
  computeLeagueSeason,
  computeMatchReport,
  isChatWeek,
  ovrOf,
  seasonFromObservationInputs,
  shrinkTowardPrior,
  shrinkageKFromNorm,
  splitLeagueWeeks,
  statBreakdown,
  statChangeFacts,
  weeklyChatMetrics,
  type LeagueWeek,
} from '../../src/engine/leagueSeason'
import {
  CHAT_DAYS_FOUR_WEEKS,
  CHAT_DAYS_ONE_WEEK,
  LEAGUE_PEOPLE,
  NO_CHAT_WEEK,
  PEOPLE,
  PROFILE_A,
  PROFILE_B,
  SAMPLE_DIALOGUE_TYPES,
  septemberEvents,
} from '../../scripts/ops/fixtures/m20a2-league/leagueFixtures'
import { SAMPLE_TABLE_EXPECTED } from '../../scripts/ops/fixtures/m20a2-league/leagueTable'

const NORM: NormData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/engine/data/norm-synthetic-v3.json'), 'utf8'))
const SEPT = { periodStart: '2026-09-01', periodEndExclusive: '2026-10-01' }
const PROFILES = { a: PROFILE_A, b: PROFILE_B }

describe('⓪ r160 앞머리', () => {
  it('0-1 애착 짝 문장 10개 고정 - "회피 + 혼란"만 교체(R160-2)', () => {
    expect(ATTACHMENT_PAIR_LABELS).toEqual({
      'secure+secure': '서로의 속도를 기다려 주는 짝',
      'anxious+secure': '건넨 마음이 든든하게 닿는 짝',
      'avoidant+secure': '각자의 자리를 지켜 주는 짝',
      'fearful+secure': '출렁이는 마음을 함께 건너는 짝',
      'anxious+anxious': '마음을 자주 건네는 짝',
      'anxious+avoidant': '다가가는 마음과 쉬어 가는 마음이 만나는 짝',
      'anxious+fearful': '마음이 크게 오가는 짝',
      'avoidant+avoidant': '혼자의 시간을 서로 아껴 주는 짝',
      'avoidant+fearful': '고요한 마음과 오가는 마음이 만나는 짝',
      'fearful+fearful': '밀물과 썰물을 함께 지나는 짝',
    })
  })

  it('0-4 (가) 빅5 N 표시 이름 = "감정의 진폭" · 키 n 그대로 · 두 사람의 결 문장 검사가 "신경성"을 거른다', () => {
    expect(BIG_FIVE_AXES.find((x) => x.key === 'n')?.label).toBe('감정의 진폭')
    expect(BIG_FIVE_AXES.map((x) => x.label).join(' ')).not.toContain('신경성')
    expect(LOVE_DNA_JUDGEMENT_WORDS).toContain('신경성')
  })
})

describe('① 주 나누기 · 주간 채팅 지표', () => {
  it('2026년 9월 = 4주(1일 화요일 - 첫 주 6일 · 끝 주 28~30일 3일은 앞 주에 붙음)', () => {
    const w = splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')
    expect(w.map((x) => [x.label, x.days[0], x.days[x.days.length - 1], x.days.length])).toEqual([
      ['9월 1주차', '2026-09-01', '2026-09-06', 6],
      ['9월 2주차', '2026-09-07', '2026-09-13', 7],
      ['9월 3주차', '2026-09-14', '2026-09-20', 7],
      ['9월 4주차', '2026-09-21', '2026-09-30', 10],
    ])
  })

  it('달 경계: 첫 주가 3일이면 다음 주에 붙는다 · 모든 날이 한 번씩 · 주 수 4~5', () => {
    // 2026년 11월 1일 일요일 → 11/1 하루짜리 첫 주는 둘째 주에 붙음
    const nov = splitLeagueWeeks('2026-11-01', '2026-12-01', 'production')
    expect(nov[0].days[0]).toBe('2026-11-01')
    expect(nov[0].days.length).toBe(8)
    for (const [s, e] of [['2026-01-01', '2026-02-01'], ['2026-02-01', '2026-03-01'], ['2027-02-01', '2027-03-01'], ['2026-08-01', '2026-09-01'], ['2026-11-01', '2026-12-01']]) {
      const ws = splitLeagueWeeks(s, e, 'production')
      expect(ws.length).toBeGreaterThanOrEqual(4)
      expect(ws.length).toBeLessThanOrEqual(5)
      const all = ws.flatMap((x) => x.days)
      expect(new Set(all).size).toBe(all.length)
      expect(all[0]).toBe(s)
      for (const x of ws) expect(x.days.length).toBeGreaterThanOrEqual(4)
    }
  })

  it('압축 모드(시험 전용) = 하루가 한 주', () => {
    const w = splitLeagueWeeks('2026-09-01', '2026-09-06', 'compressed')
    expect(w.map((x) => x.days)).toEqual([['2026-09-01'], ['2026-09-02'], ['2026-09-03'], ['2026-09-04'], ['2026-09-05']])
  })

  it('빈 주 · 묶음 2개 미만인 주는 "채팅이 있는 주"가 아니다(지표 "없음")', () => {
    const weeks = splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')
    const ev = septemberEvents([2]).filter((e) => e.id.startsWith('m-02-0'))   // 1주차 묶음 1개만
    const m = weeklyChatMetrics(weeks, ev, PEOPLE)
    expect(m.map(isChatWeek)).toEqual([false, false, false, false])
    expect(m[0].sessionCount).toBe(1)
    expect(m[1].messageCount).toBe(0)
    const four = weeklyChatMetrics(weeks, septemberEvents(CHAT_DAYS_FOUR_WEEKS), PEOPLE)
    expect(four.map(isChatWeek)).toEqual([true, true, true, true])
  })

  it('주 경계는 KST 0시 - 일요일 23:59(KST)는 그 주, 월요일 00:00은 다음 주', () => {
    const weeks = splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')
    const ev = [
      { id: 'x1', senderId: PEOPLE[0], sentAt: '2026-09-06T14:59:00Z', kind: 'text' as const, text: 'a' },   // KST 9/6 23:59
      { id: 'x2', senderId: PEOPLE[1], sentAt: '2026-09-06T15:00:00Z', kind: 'text' as const, text: 'b' },   // KST 9/7 00:00
    ]
    const m = weeklyChatMetrics(weeks, ev, PEOPLE)
    expect([m[0].messageCount, m[1].messageCount]).toEqual([1, 1])
  })
})

describe('② 관측 · ③ 수축', () => {
  const four = () => computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS), ...SEPT, mode: 'production', norm: NORM, coefficients: null })

  it('⑨ 승인 전: 켜진 계수 null · UNRESOLVED leagueStats.shrinkage 그대로 · 모든 주 = 사전값 · 변동 0 · 채팅 반영 전', () => {
    expect(LEAGUE_COEFFICIENTS).toBeNull()
    expect(Object.keys(UNRESOLVED_REGISTRY)).toContain('leagueStats.shrinkage')
    const r = four()
    if (!r.ok) throw new Error('재료가 있어야 한다')
    for (const w of r.facts.weeklyCards) {
      expect(w.cards[0].stats).toEqual(r.facts.priors[0])
      expect(w.cards[1].stats).toEqual(r.facts.priors[1])
      expect(w.cards.every((c) => c.shrunk === false)).toBe(true)
    }
    expect(r.facts.statChanges).toEqual([])
    expect(r.facts.chatApplied).toBe(false)
    expect(r.facts.coeffVersion).toBe(LEAGUE_COEFF_VERSION_PRIOR_ONLY)
    expect(r.facts.weeklyCards[1].cards[0].ovrDelta).toBe(0)
    expect(r.facts.weeklyCards[0].cards[0].ovrDelta).toBeNull()
  })

  it('결정론 - 같은 입력 → 같은 출력(입력 순서와 무관)', () => {
    const ev = septemberEvents(CHAT_DAYS_FOUR_WEEKS)
    const p = { profiles: PROFILES, people: PEOPLE, ...SEPT, mode: 'production' as const, norm: NORM, coefficients: LEAGUE_V0_PROPOSAL }
    const x = computeLeagueSeason({ ...p, events: ev })
    const y = computeLeagueSeason({ ...p, events: [...ev].reverse() })
    expect(JSON.stringify(x)).toBe(JSON.stringify(y))
  })

  it('채팅 0이면 v0 안을 켜도 사전값과 같다', () => {
    const inputs = [NO_CHAT_WEEK, NO_CHAT_WEEK, NO_CHAT_WEEK, NO_CHAT_WEEK]
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2', '3', '4'], inputs, NORM, LEAGUE_V0_PROPOSAL)
    for (const w of core.weeks) {
      expect(w.cards[0].stats).toEqual(core.priors[0])
      expect(w.cards[1].stats).toEqual(core.priors[1])
    }
  })

  it('반올림 뒤 OVR = 인쇄 스탯(정수) 평균의 백분위 매핑(17-3 조기 반올림)', () => {
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2', '3'], [SAMPLE_DIALOGUE_TYPES[1].weekly, NO_CHAT_WEEK, SAMPLE_DIALOGUE_TYPES[3].weekly], NORM, LEAGUE_V0_PROPOSAL)
    for (const w of core.weeks) {
      for (const c of w.cards) {
        for (const k of SIX_STAT_KEYS) expect(Number.isInteger(c.stats[k])).toBe(true)
        const mean = SIX_STAT_KEYS.reduce((s, k) => s + c.stats[k], 0) / 6
        expect(computeOvrRawScore(c.stats)).toBe(mean)
        expect(c.ovr).toBe(mapPercentileToOvr(lookupCompositePercentile(mean, NORM)))
        expect(c.ovr).toBe(ovrOf(c.stats, NORM))
      }
    }
  })

  it('관측 표 밖 스탯(ATT · DEF · TAC · REA)은 v0 안을 켜도 사전값', () => {
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2'], [SAMPLE_DIALOGUE_TYPES[2].weekly, SAMPLE_DIALOGUE_TYPES[2].weekly], NORM, LEAGUE_V0_PROPOSAL)
    for (const pi of [0, 1]) for (const k of ['att', 'def', 'tac', 'rea'] as const) expect(core.weeks[1].cards[pi].stats[k]).toBe(core.priors[pi][k])
  })

  it('k = (100²/12) ÷ 규준 sd² - v0 안의 숫자와 같다 · n/(n+k) 꼴', () => {
    expect(shrinkageKFromNorm('pus', NORM)).toBe(LEAGUE_V0_PROPOSAL.k.pus)
    expect(shrinkageKFromNorm('emp', NORM)).toBe(LEAGUE_V0_PROPOSAL.k.emp)
    expect(shrinkTowardPrior(50, [], 3)).toBe(50)
    expect(shrinkTowardPrior(50, [80], 3)).toBeCloseTo(50 + (1 / 4) * 30, 10)
    expect(shrinkTowardPrior(50, [80, 80, 80], 3)).toBeCloseTo(50 + (3 / 6) * 30, 10)
  })

  it('⑨ 견본 표(대화 유형 6 × 관측 1~4주) - fixture에 남긴 값과 같다', () => {
    const rows = SAMPLE_DIALOGUE_TYPES.flatMap((t) =>
      [1, 2, 3, 4].map((n) => {
        const core = seasonFromObservationInputs(LEAGUE_PEOPLE, Array.from({ length: n }, (_, i) => `${i + 1}`), Array(n).fill(t.weekly), NORM, LEAGUE_V0_PROPOSAL)
        const last = core.weeks[n - 1]
        return {
          id: t.id,
          n,
          a: { pus: last.cards[0].stats.pus, emp: last.cards[0].stats.emp, ovr: last.cards[0].ovr },
          b: { pus: last.cards[1].stats.pus, emp: last.cards[1].stats.emp, ovr: last.cards[1].ovr },
        }
      }),
    )
    const prior = seasonFromObservationInputs(LEAGUE_PEOPLE, ['0'], [NO_CHAT_WEEK], NORM, null).weeks[0]
    const table = { prior: { a: { ...prior.cards[0].stats, ovr: prior.cards[0].ovr }, b: { ...prior.cards[1].stats, ovr: prior.cards[1].ovr } }, rows }
    if (process.env.PRINT_LEAGUE_TABLE === '1') console.log(JSON.stringify(table))
    expect(table).toEqual(SAMPLE_TABLE_EXPECTED)
  })
})

describe('④ 매치 리포트 11항목', () => {
  const weeks = (): LeagueWeek[] => splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')

  it('11개 · MASTER 표 순서 · 판정 금지 점검 항목은 ⑨ 전 자리만(라벨 빈 글자 · 값 null · measured false)', () => {
    const r = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS), ...SEPT, mode: 'production', norm: NORM, coefficients: null })
    if (!r.ok) throw new Error('재료')
    const items = r.facts.matchReport.items
    expect(items.map((x) => x.key)).toEqual([
      'possession', 'shots_on_target', 'pass_accuracy', 'fouls', 'yellow_cards', 'final_score', 'substitution', 'late_winner', 'var_review', 'assists', 'offside',
    ])
    const held = items.filter((x) => x.held).map((x) => x.key)
    expect(held).toEqual(['fouls', 'yellow_cards', 'final_score', 'late_winner', 'var_review', 'offside'])
    for (const x of items.filter((i) => i.held)) expect([x.label, x.valueText, x.measured]).toEqual(['', null, false])
    for (const x of items.filter((i) => !i.held)) expect(x.valueText).not.toBeNull()
    expect(r.facts.matchReport.weekLabel).toBe('9월 4주차')
    // 채팅 주 - 점유율 · 티키타카 · 어시스트만 실측(비율만 - 양 0)
    expect(items.filter((x) => x.measured).map((x) => x.key)).toEqual(['possession', 'pass_accuracy', 'assists'])
    expect(items.find((x) => x.key === 'possession')?.valueText).toMatch(/^\d{1,3} : \d{1,3}$/)
  })

  it('채팅 없는 주 = measured 0개(성격 어림만)', () => {
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1'], [NO_CHAT_WEEK], NORM, null)
    const m = computeMatchReport(core.weeks[0], LEAGUE_PEOPLE, { chatWeek: false, messageShare: null, turnTaking: null, emoji: null })
    expect(m.items.filter((x) => x.measured)).toEqual([])
    expect(m.items).toHaveLength(11)
  })

  it('금지 라벨 0 - 지면에 나가는 라벨(held 아님) · 스탯 표시 이름 어디에도 판정 낱말이 없다', () => {
    const shown = MATCH_REPORT_ITEMS.filter((x) => !x.held).map((x) => x.label)
    for (const w of [...MATCH_REPORT_BANNED_LABEL_WORDS, ...LEAGUE_BANNED_DISPLAY_WORDS]) {
      for (const l of [...shown, ...Object.values(LEAGUE_STAT_LABELS)]) expect(l).not.toContain(w)
    }
    // held 항목 가운데 원래 라벨 자체가 금지 낱말에 걸리는 것(점검표가 실제로 거르는지). 오프사이드 · 스코어 · 극장골은 라벨이 아니라 산출 로직이 걸린다(⑨ 보고)
    expect(MATCH_REPORT_ITEMS.filter((x) => x.held && MATCH_REPORT_BANNED_LABEL_WORDS.some((w) => x.label.includes(w))).map((x) => x.key)).toEqual([
      'fouls', 'yellow_cards', 'var_review',
    ])
    void weeks
  })
})

describe('⑤ ATT 표시 이름 = "애정 확인"(R158-10)', () => {
  it('표시 이름 6개 · ATT만 바뀜 · "질투" · "집착" 0', () => {
    expect(LEAGUE_STAT_LABELS).toEqual({ pus: '연애 추진력', emp: '감정 공감력', att: '애정 확인', def: '멘탈 회복력', tac: '밀당 지능', rea: '현실 타협력' })
    const src = fs.readFileSync(path.join(__dirname, '../../src/engine/leagueStats.ts'), 'utf8')
    expect(src).not.toMatch(/질투|집착/)
  })
})

describe('⑥ 변동 근거 · 능력치 배분(결정론)', () => {
  it('v0 안을 켠 시즌: |증감| 큰 순서 · 최대 3 · 근거 = 증감 방향으로 가장 멀리 간 채팅 주 + 지표 값', () => {
    const ws = splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')
    const inputs = [SAMPLE_DIALOGUE_TYPES[3].weekly, NO_CHAT_WEEK, SAMPLE_DIALOGUE_TYPES[4].weekly, SAMPLE_DIALOGUE_TYPES[3].weekly]
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ws.map((w) => w.label), inputs, NORM, LEAGUE_V0_PROPOSAL)
    const ch = statChangeFacts(core, ws, inputs, LEAGUE_PEOPLE)
    expect(ch.length).toBeLessThanOrEqual(3)
    for (let i = 1; i < ch.length; i += 1) expect(Math.abs(ch[i - 1].delta)).toBeGreaterThanOrEqual(Math.abs(ch[i].delta))
    for (const c of ch) {
      expect(['pus', 'emp']).toContain(c.stat)
      expect(c.from).toBe(core.priors[c.side === 'a' ? 0 : 1][c.stat])
      expect(c.evidence.metrics.length).toBeGreaterThan(0)
      expect(inputs[c.evidence.weekIndex - 1].chatWeek).toBe(true)
      expect(c.statLabel).toBe(LEAGUE_STAT_LABELS[c.stat])
    }
    expect(JSON.stringify(statChangeFacts(core, ws, inputs, LEAGUE_PEOPLE))).toBe(JSON.stringify(ch))
  })

  it('배분표: 6줄 · 몫 합 1.0±0.01 · ATT 재료 이름 "감정의 진폭"(신경성 0) · 50%는 "절반"', () => {
    for (const coeffs of [null, LEAGUE_V0_PROPOSAL]) {
      const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2'], [SAMPLE_DIALOGUE_TYPES[0].weekly, SAMPLE_DIALOGUE_TYPES[0].weekly], NORM, coeffs)
      const rows = statBreakdown(core, LEAGUE_PEOPLE)
      expect(rows.map((r) => r.statKey)).toEqual([...SIX_STAT_KEYS])
      for (const r of rows) {
        for (const side of [r.a, r.b]) {
          const sum = side.parts.reduce((s, p) => s + p.share, 0)
          expect(Math.abs(sum - 1)).toBeLessThanOrEqual(0.011)
          expect(side.top).toMatch(/^.+[이가] (\d{1,3}%|절반)$/)
        }
      }
      const text = JSON.stringify(rows)
      expect(text).toContain('감정의 진폭')
      expect(text).not.toContain('신경성')
      if (coeffs !== null) expect(text).toContain('이번 달 대화')
    }
  })

  it('채팅 주가 2주 미만이면 빠짐(little_chat) · 성격 정보(Q1/Q2 포함)가 없으면 no_personality', () => {
    const one = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events: septemberEvents(CHAT_DAYS_ONE_WEEK), ...SEPT, mode: 'production', norm: NORM, coefficients: null })
    expect(one).toEqual({ ok: false, skip: 'little_chat', chatWeekCount: 1 })
    const noQ = computeLeagueSeason({ profiles: { a: { ...PROFILE_A, q1: null }, b: PROFILE_B }, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS), ...SEPT, mode: 'production', norm: NORM, coefficients: null })
    expect(noQ).toEqual({ ok: false, skip: 'no_personality', chatWeekCount: 4 })
  })
})

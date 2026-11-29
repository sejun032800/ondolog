/**
 * 2.0-A2 연애리그 엔진 + ⓪ 앞머리(r160) 시험. 위임: `.claude/state/prompts/phase-7/m20-a2-dispatch-league.md`.
 * 합성 입력만(`scripts/ops/fixtures/m20a2-league/leagueFixtures.ts`) - 실제 사람 · 원문 0.
 */

import * as fs from 'fs'
import * as path from 'path'
import { ATTACHMENT_PAIR_LABELS, BIG_FIVE_AXES } from '../../src/engine/loveDna'
import { LOVE_DNA_JUDGEMENT_WORDS } from '../../src/engine/corners/valueChecks'
import { UNRESOLVED_REGISTRY } from '../../src/engine/constants/unresolved'
import { chatDeltaOf, computeLoveDnaFacts } from '../../src/engine/loveDna'
import { computeOvrRawScore, mapPercentileToOvr } from '../../src/engine/leagueStats'
import { lookupCompositePercentile, SIX_STAT_KEYS, type NormData } from '../../src/engine/normPercentile'
import {
  LEAGUE_BANNED_DISPLAY_WORDS,
  LEAGUE_COEFFICIENTS,
  LEAGUE_COEFF_VERSION_PRIOR_ONLY,
  LEAGUE_STAT_LABELS,
  LEAGUE_V0,
  LATE_NIGHT_KST,
  MATCH_REPORT_BANNED_LABEL_WORDS,
  empObservation,
  lateNightShareOf,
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

describe('R161-8 DNA partners[] - name · bigFive 키 o c e a n(정수)', () => {
  it('엔진 facts partners에 그 사람의 빅5 다섯 정수 · 축 표(bigFive[])와 같은 값 · 이름은 같은 표시 이름', () => {
    const r = computeLoveDnaFacts(PROFILES, null, { replyGap: null, turnTaking: null })
    if (!r.ok) throw new Error('성격 있음')
    const [pa, pb] = r.facts.partners
    expect(pa).toEqual({ name: PROFILE_A.name, labelKo: PROFILE_A.labelKo, bigFive: { o: 60, c: 70, e: 80, a: 50, n: 40 } })
    expect(pb.bigFive).toEqual({ o: 55, c: 40, e: 20, a: 50, n: 45 })
    for (const ax of r.facts.bigFive) {
      expect(pa.bigFive[ax.key]).toBe(ax.a)
      expect(pb.bigFive[ax.key]).toBe(ax.b)
      expect(Number.isInteger(pa.bigFive[ax.key])).toBe(true)
    }
    expect(Object.keys(pa.bigFive)).toEqual(['o', 'c', 'e', 'a', 'n'])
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

  it('R161-4 v0 켬: 켜진 계수 = league_v0 · UNRESOLVED leagueStats.shrinkage 해소 · 관측 주가 있으면 PUS · EMP가 움직이고 OVR은 사전값 그대로', () => {
    expect(LEAGUE_COEFFICIENTS).toBe(LEAGUE_V0)
    expect(Object.keys(UNRESOLVED_REGISTRY)).not.toContain('leagueStats.shrinkage')
    const r = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS), ...SEPT, mode: 'production', norm: NORM, coefficients: LEAGUE_COEFFICIENTS })
    if (!r.ok) throw new Error('재료가 있어야 한다')
    expect(r.facts).toMatchObject({ chatApplied: true, coeffVersion: 'league_v0' })
    const last = r.facts.weeklyCards[r.facts.weeklyCards.length - 1]
    expect(last.cards.map((c) => c.shrunk)).toEqual([true, true])
    for (const w of r.facts.weeklyCards) for (const pi of [0, 1]) expect(w.cards[pi].ovr).toBe(ovrOf(r.facts.priors[pi], NORM))
  })

  it('계수 null(시험 경로): 모든 주 = 사전값 · 변동 0 · 채팅 반영 전', () => {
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
    expect('ovrDelta' in r.facts.weeklyCards[1].cards[0]).toBe(false)   // R161-5 - OVR 증감 칸 없음(▲0 금지)
  })

  it('R161-3 EMP 관측 = 두 사람 공통 값 · DNA A′ r · t와 같은 함수 · 같은 앵커(chatDelta와 같은 단조 위치)', () => {
    const w = SAMPLE_DIALOGUE_TYPES[1].weekly
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1'], [w], NORM, LEAGUE_V0)
    expect(core.observations[0][0].emp).toBe(core.observations[0][1].emp)
    // chatDelta = −10 + 35 × mix 이고 EMP 관측 = 100 × mix - 같은 mix
    const delta = chatDeltaOf({ replyGap: { all: { count: 1, q1: 0, median: w.replyMedianAll as number, q3: 0 }, byResponder: { a: null, b: null } }, turnTaking: w.turnTaking })
    expect(empObservation(w.replyMedianAll, w.turnTaking)).toBeCloseTo(((delta as number) + 10) / 35 * 100, 0)
    expect(empObservation(60, 0.6)).toBe(100)
    expect(empObservation(10800, 0.2)).toBe(0)
    expect(empObservation(null, 0.5)).toBeNull()
  })

  it('결정론 - 같은 입력 → 같은 출력(입력 순서와 무관)', () => {
    const ev = septemberEvents(CHAT_DAYS_FOUR_WEEKS)
    const p = { profiles: PROFILES, people: PEOPLE, ...SEPT, mode: 'production' as const, norm: NORM, coefficients: LEAGUE_V0 }
    const x = computeLeagueSeason({ ...p, events: ev })
    const y = computeLeagueSeason({ ...p, events: [...ev].reverse() })
    expect(JSON.stringify(x)).toBe(JSON.stringify(y))
  })

  it('채팅 0이면 v0 안을 켜도 사전값과 같다', () => {
    const inputs = [NO_CHAT_WEEK, NO_CHAT_WEEK, NO_CHAT_WEEK, NO_CHAT_WEEK]
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2', '3', '4'], inputs, NORM, LEAGUE_V0)
    for (const w of core.weeks) {
      expect(w.cards[0].stats).toEqual(core.priors[0])
      expect(w.cards[1].stats).toEqual(core.priors[1])
    }
  })

  it('OVR = 사전 스탯(정수) 평균의 백분위 매핑(R161-5 · 17-3 조기 반올림) - 관측으로 바뀐 인쇄 스탯을 평균해도 OVR이 달라지지 않는 것이 v0의 정상', () => {
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2', '3'], [SAMPLE_DIALOGUE_TYPES[1].weekly, NO_CHAT_WEEK, SAMPLE_DIALOGUE_TYPES[3].weekly], NORM, LEAGUE_V0)
    let movedStats = 0
    for (const w of core.weeks) {
      w.cards.forEach((c, pi) => {
        const prior = core.priors[pi]
        for (const k of SIX_STAT_KEYS) expect(Number.isInteger(c.stats[k])).toBe(true)
        const priorMean = SIX_STAT_KEYS.reduce((s, k) => s + prior[k], 0) / 6
        expect(computeOvrRawScore(prior)).toBe(priorMean)
        expect(c.ovr).toBe(mapPercentileToOvr(lookupCompositePercentile(priorMean, NORM)))
        if (computeOvrRawScore(c.stats) !== priorMean) movedStats += 1   // 인쇄 스탯 평균은 달라도 OVR은 그대로
      })
    }
    expect(movedStats).toBeGreaterThan(0)
  })

  it('관측 표 밖 스탯(ATT · DEF · TAC · REA)은 v0 안을 켜도 사전값', () => {
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1', '2'], [SAMPLE_DIALOGUE_TYPES[2].weekly, SAMPLE_DIALOGUE_TYPES[2].weekly], NORM, LEAGUE_V0)
    for (const pi of [0, 1]) for (const k of ['att', 'def', 'tac', 'rea'] as const) expect(core.weeks[1].cards[pi].stats[k]).toBe(core.priors[pi][k])
  })

  it('k = (100²/12) ÷ 규준 sd² - v0 안의 숫자와 같다 · n/(n+k) 꼴', () => {
    expect(shrinkageKFromNorm('pus', NORM)).toBe(LEAGUE_V0.k.pus)
    expect(shrinkageKFromNorm('emp', NORM)).toBe(LEAGUE_V0.k.emp)
    expect(shrinkTowardPrior(50, [], 3)).toBe(50)
    expect(shrinkTowardPrior(50, [80], 3)).toBeCloseTo(50 + (1 / 4) * 30, 10)
    expect(shrinkTowardPrior(50, [80, 80, 80], 3)).toBeCloseTo(50 + (3 / 6) * 30, 10)
  })

  it('⑨ 견본 표(대화 유형 6 × 관측 1~4주) - fixture에 남긴 값과 같다', () => {
    const rows = SAMPLE_DIALOGUE_TYPES.flatMap((t) =>
      [1, 2, 3, 4].map((n) => {
        const core = seasonFromObservationInputs(LEAGUE_PEOPLE, Array.from({ length: n }, (_, i) => `${i + 1}`), Array(n).fill(t.weekly), NORM, LEAGUE_V0)
        const last = core.weeks[n - 1]
        return {
          id: t.id,
          n,
          // 스탯 ▲▼ = 시즌 시작(사전값) 대비 · OVR은 사전값 고정(R161-5)
          a: { pus: last.cards[0].stats.pus, emp: last.cards[0].stats.emp, ovr: last.cards[0].ovr, pusDelta: last.cards[0].stats.pus - core.priors[0].pus, empDelta: last.cards[0].stats.emp - core.priors[0].emp },
          b: { pus: last.cards[1].stats.pus, emp: last.cards[1].stats.emp, ovr: last.cards[1].ovr, pusDelta: last.cards[1].stats.pus - core.priors[1].pus, empDelta: last.cards[1].stats.emp - core.priors[1].emp },
        }
      }),
    )
    const prior = seasonFromObservationInputs(LEAGUE_PEOPLE, ['0'], [NO_CHAT_WEEK], NORM, null).weeks[0]
    const table = { prior: { a: { ...prior.cards[0].stats, ovr: prior.cards[0].ovr }, b: { ...prior.cards[1].stats, ovr: prior.cards[1].ovr } }, rows }
    if (process.env.PRINT_LEAGUE_TABLE === '1') console.log(JSON.stringify(table))
    expect(table).toEqual(SAMPLE_TABLE_EXPECTED)
  })
})

describe('④ 매치 리포트 7항목(R161-6)', () => {
  it('7개 · 순서 · 파울 · 옐로카드 · VAR · 오프사이드 없음 · 채팅 주 실측은 비율만', () => {
    const r = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS), ...SEPT, mode: 'production', norm: NORM, coefficients: LEAGUE_V0 })
    if (!r.ok) throw new Error('재료')
    const items = r.facts.matchReport.items
    expect(items.map((x) => x.key)).toEqual(['possession', 'shots_on_target', 'pass_accuracy', 'give_take_balance', 'substitution', 'late_night', 'assists'])
    expect(items.map((x) => x.label)).toEqual(['예상 대화 점유율', '드립 유효슈팅', '티키타카 성공률', '주고받기 균형', '밀당 타이밍 체인지', '늦은 밤의 대화', '리액션 어시스트'])
    expect(r.facts.matchReport.weekLabel).toBe('9월 4주차')
    expect(items.filter((x) => x.measured).map((x) => x.key)).toEqual(['possession', 'pass_accuracy', 'give_take_balance', 'late_night', 'assists'])
    for (const k of ['possession', 'give_take_balance']) expect(items.find((x) => x.key === k)?.valueText).toMatch(/^\d{1,3} : \d{1,3}$/)
    expect(items.find((x) => x.key === 'late_night')?.valueText).toMatch(/^\d{1,3}%$/)
  })

  it('늦은 밤 = 23:00~01:59 KST(보낸 시각만) · 경계', () => {
    expect(LATE_NIGHT_KST).toEqual({ startMinute: 1380, endMinuteExclusive: 120 })
    const ev = (id: string, kst: string, who = PEOPLE[0]) => ({ id, senderId: who, sentAt: `${kst}+09:00`, kind: 'text' as const, text: null })
    const share = lateNightShareOf([
      ev('1', '2026-09-02T22:59:59'), ev('2', '2026-09-02T23:00:00'), ev('3', '2026-09-03T01:59:00'), ev('4', '2026-09-03T02:00:00', PEOPLE[1]),
    ], PEOPLE)
    expect(share).toBe(0.5)
    expect(lateNightShareOf([], PEOPLE)).toBeNull()
  })

  it('채팅 없는 주 = measured 0개(성격 어림 · 늦은 밤은 "채팅 없는 주")', () => {
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ['1'], [NO_CHAT_WEEK], NORM, null)
    const m = computeMatchReport(core.weeks[0], LEAGUE_PEOPLE, { chatWeek: false, messageShare: null, turnTaking: null, emoji: null, replyTurns: null, lateNightShare: null })
    expect(m.items.filter((x) => x.measured)).toEqual([])
    expect(m.items).toHaveLength(7)
    expect(m.items.find((x) => x.key === 'late_night')?.valueText).toBe('채팅 없는 주')
  })

  it('금지 라벨 0 - 라벨 · 값 · 스탯 표시 이름에 판정 · 승패 낱말이 없다', () => {
    const r = computeLeagueSeason({ profiles: PROFILES, people: PEOPLE, events: septemberEvents(CHAT_DAYS_FOUR_WEEKS), ...SEPT, mode: 'production', norm: NORM, coefficients: LEAGUE_V0 })
    if (!r.ok) throw new Error('재료')
    const shown = [...r.facts.matchReport.items.flatMap((x) => [x.label, x.valueText]), ...Object.values(LEAGUE_STAT_LABELS)]
    for (const w of [...MATCH_REPORT_BANNED_LABEL_WORDS, ...LEAGUE_BANNED_DISPLAY_WORDS]) for (const l of shown) expect(l).not.toContain(w)
    expect(splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')).toHaveLength(4)
  })
})

describe('⑤ ATT 표시 이름 = "애정 확인"(R158-10) · DEF = "마음의 탄력"(R161-7)', () => {
  it('표시 이름 6개 · ATT · DEF만 바뀜 · "질투" · "집착" · "멘탈 회복력" 0', () => {
    expect(LEAGUE_STAT_LABELS).toEqual({ pus: '연애 추진력', emp: '감정 공감력', att: '애정 확인', def: '마음의 탄력', tac: '밀당 지능', rea: '현실 타협력' })
    const src = fs.readFileSync(path.join(__dirname, '../../src/engine/leagueStats.ts'), 'utf8')
    expect(src).not.toMatch(/질투|집착/)
  })
})

describe('⑥ 변동 근거 · 능력치 배분(결정론)', () => {
  it('v0 안을 켠 시즌: |증감| 큰 순서 · 최대 3 · 근거 = 증감 방향으로 가장 멀리 간 채팅 주 + 지표 값', () => {
    const ws = splitLeagueWeeks(SEPT.periodStart, SEPT.periodEndExclusive, 'production')
    const inputs = [SAMPLE_DIALOGUE_TYPES[3].weekly, NO_CHAT_WEEK, SAMPLE_DIALOGUE_TYPES[4].weekly, SAMPLE_DIALOGUE_TYPES[3].weekly]
    const core = seasonFromObservationInputs(LEAGUE_PEOPLE, ws.map((w) => w.label), inputs, NORM, LEAGUE_V0)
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
    for (const coeffs of [null, LEAGUE_V0]) {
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

/**
 * 연애리그 별지(2.0-A2) — 그달의 주간 카드 · 관측(채팅) · 수축 · 매치 리포트 · 변동 근거 · 능력치 배분.
 * 순수 함수 · 결정론 · LLM 0. 위임: `.claude/state/prompts/phase-7/m20-a2-dispatch-league.md` ①~④ · ⑥(결정론 부분).
 *
 * 근거: MASTER 17-3(6각 스탯 · 설계 원칙 2 · 3 · OVR · 매치 리포트 표 · 변동 해설 규격) · 10-8(규준 · OVR) · 16-2(`UNRESOLVED`)
 * · 기획서 2절 5.(별지 · `shrinkage` v0) · ROADMAP R156-6 · R158-9 · R158-10 · R158-11.
 *
 * 6각 스탯 **계산식**(`leagueStats.ts` `computeSixStats`) · 규준(`norm-synthetic-v3`) · OVR 매핑표는 그대로 쓰고, 이 파일은 그 위에
 * 관측 · 수축을 **얹는다**. 채팅 지표는 `chatMetrics.ts` `computeChatMetrics`를 **주마다 기간만 바꿔** 부른다(정의 · `CHAT_METRICS_V0` 그대로).
 *
 * ── 주 나누기 (`LEAGUE_WEEKS_V0`) ─────────────────────────────────────────
 * - 월요일 시작 · KST 0시 경계(`chatMetrics`와 같은 `kstDayKey`). 호의 기간(그달)만 본다 - 호 생성 때 그달 메시지로 다시 계산한다(새 표 0).
 * - 달에 걸친 주: 그달 안에 든 날만 센다(앞뒤 달의 메시지는 그 호 기간 밖이다). 그달 안에 든 날이 **4일 미만**인 첫 주 · 끝 주는
 *   옆 주에 붙인다 - ISO 8601 주 번호의 "주의 과반(4일 이상)이 든 쪽" 원칙과 같다. 그래서 한 달은 4주 또는 5주, 한 주는 4~10일.
 * - 주 이름은 "{달}월 {n}주차". 압축 모드(`compressed` - 시험 전용, 기획서 2절 5.)는 하루 = 한 주.
 * - "채팅이 있는 주" = 그 주의 채팅 지표가 "없음"이 아닌 주(`turnTaking !== null` = 대화 묶음 2개 이상 · `CHAT_METRICS_V0.minSessions`).
 *   2주 미만이면 리그 별지는 빠진다(기획서 1절 #5 · 계약 `publish_condition`).
 *
 * ── 관측 (MASTER 17-3 설계 원칙 3 "사전(5문항) → 사후(채팅)" · ROADMAP r161 R161-3) ───────────────────
 * 관측 표(`LEAGUE_OBSERVATION_TABLE`): 스탯마다 어떤 채팅 지표가 관측치인지. **관측이 없는 스탯은 사전값 그대로**다.
 *   PUS ↔ 그 사람이 먼저 말 건 비율(`initiator` · 0.2 이하 0 · 0.8 이상 100 · 직선).
 *   EMP ↔ **두 사람 공통 값** - DNA A′의 r(답장 간격 중앙값 · 두 사람 합친 분포) · t(주고받기 비율)를 같은 함수(`dnaScore.ts`
 *   `chatRhythmScore` · `chatTurnScore`) · 같은 앵커(`DNA_CHAT_DELTA_V0`)로 재고 두 사람에게 같은 관측을 준다. 한 사람의 답장 간격으로
 *   "공감력"을 재지 않는다(3-7 · R158-2 · R161-3).
 *   ATT · DEF · TAC · REA는 관측 0(정서 · 태도를 읽어야 하는 자리 - 판정 금지 3-7).
 * 켜진 계수 = `LEAGUE_V0`(R161-4 · `coeffVersion = league_v0`). 계수 null(시험 경로)이면 모든 주 = 사전값(`chatApplied = false`).
 *
 * ── 수축 (`leagueStats.shrinkage` - r161 R161-4로 `UNRESOLVED` 해소 · 레지스트리에서 빠짐) ─────────────────
 * 그 주까지의 채팅 주 관측(n개)의 평균 ō에 대해 `사후 = 사전 + n/(n+k) × (ō − 사전)` → 정수 반올림 · [0,100](조기 반올림 - 17-3).
 * `k = σ²_관측 / σ²_사전` - 정규-정규 사후 평균의 관측 가중과 같은 꼴. σ_사전 = 규준 전수 열거의 그 스탯 표준편차(`norm-synthetic-v3`
 * `stats.*.stdDev`), σ_관측 = 앵커 구간 위 균등분포의 표준편차 `100/√12`(주 하나의 관측을 "앵커 안 어디든 같은 정도로 그럴 법한 값"보다
 * 정밀하다고 보지 않는 보수적 v0). v1 재보정 조건은 `LEAGUE_V0` 옆 주석.
 *
 * ── OVR (R161-5 - v0에서는 사전값 고정) ───────────────────────────────────
 * OVR = **사전 스탯(5문항)** 6개(정수) → 평균(`computeOvrRawScore`) → 규준 백분위(`lookupCompositePercentile`) → 매핑(`mapPercentileToOvr`).
 * 관측은 PUS · EMP 표시 스탯과 스탯 ▲▼에만 간다 - 규준 합성값 표준편차가 2.63이라 실데이터 없는 계수 하나로 OVR이 40 → 79로 뛴다.
 * 그래서 관측으로 바뀐 인쇄 스탯을 평균해도 OVR과 맞지 않는 것이 v0의 정상이다(카드 한 줄 "OVR은 성격 검사 기준입니다").
 * 사전 스탯의 평균은 OVR 원점수와 같다(17-3 "조기 반올림"). v1에서 관측을 포함한 규준을 다시 만든 뒤 OVR에 반영.
 *
 * ── 동점 · 순서 ─────────────────────────────────────────────────────────
 * 두 사람 순서 = 커플 a · b. 스탯 순서 = `SIX_STAT_KEYS`(pus emp att def tac rea). 변동 순서 = |증감| 큰 것부터 → 스탯 순서 → a 먼저.
 * 근거 주 = 그 스탯의 주 관측이 증감 방향으로 사전에서 가장 멀리 간 주(같으면 이른 주).
 */

import { computeChatMetrics, type ChatEvent, type ChatMetrics } from './chatMetrics'
import { chatRhythmScore, chatTurnScore } from './dnaScore'
import { DNA_CHAT_DELTA_V0 } from './loveDna'
import { computeOvrRawScore, computeSixStats, mapPercentileToOvr, type SixStats, computeAttachmentStability, computeDefAnxietyStability } from './leagueStats'
import { lookupCompositePercentile, SIX_STAT_KEYS, type NormData, type SixStatKey } from './normPercentile'
import { kstDayKey } from './temperature'
import { clamp, roundAndClamp, roundTo } from './numeric'
import type { CoupleProfiles, PersonProfile } from './coupleProfile'
import type { QuizChoice } from '../constants/quizTypes'

// ---------------------------------------------------------------------------
// 상수
// ---------------------------------------------------------------------------

/** 주 나누기 기준(위 머리말). 바꾸면 `version`을 올린다. */
export const LEAGUE_WEEKS_V0 = {
  version: 'league_weeks_v0',
  /** 월요일 시작(ISO 8601). */
  weekStartsOn: 'monday',
  /** 그달 안에 든 날이 이보다 적은 첫 주 · 끝 주는 옆 주에 붙인다. */
  minDaysInMonth: 4,
} as const

/** 채팅이 있는 주가 이보다 적으면 리그 별지는 빠진다(기획서 1절 #5). */
export const LEAGUE_MIN_CHAT_WEEKS = 2
/** OVR 규준 판(계약 `normVersion`). 규준 파일은 호출부가 주입한다(10-8-3). */
export const LEAGUE_NORM_VERSION = 'norm-synthetic-v3'
/** 계수 null(시험 경로 · 1차 ⑨ 전 산출)의 계수 버전(관측 · 수축 0 - 사전값만). 켜진 계수 = `league_v0`. */
export const LEAGUE_COEFF_VERSION_PRIOR_ONLY = 'league_prior_only'
/** 지면 표시 이름. ATT = "애정 확인"(R158-10) · DEF = "마음의 탄력"(R161-7) - 약어 · 계산식 그대로 · 표시만. */
export const LEAGUE_STAT_LABELS: Readonly<Record<SixStatKey, string>> = {
  pus: '연애 추진력',
  emp: '감정 공감력',
  att: '애정 확인',
  def: '마음의 탄력',
  tac: '밀당 지능',
  rea: '현실 타협력',
}
/** 별지 지면 · 해설에 쓰지 않는 낱말(R158-10 - "ATT 72 = 집착 72" 금지 · R160-5 "신경성" → "감정의 진폭" · R161-7 "멘탈 회복력" → "마음의 탄력"). */
export const LEAGUE_BANNED_DISPLAY_WORDS: readonly string[] = ['질투', '집착', '신경성', '멘탈 회복력']

/** 관측 표 - 스탯 → 관측 지표. 표에 없는 스탯은 관측 0(사전값 그대로). */
export const LEAGUE_OBSERVATION_TABLE: Readonly<Partial<Record<SixStatKey, { readonly metrics: readonly string[]; readonly direction: 'up' }>>> = {
  pus: { metrics: ['initiator'], direction: 'up' },
  emp: { metrics: ['replyGap.all.median', 'turnTaking'], direction: 'up' },   // 두 사람 공통 값(R161-3)
}

export interface LeagueCoefficients {
  readonly version: string
  /** PUS: 먼저 말 건 비율 `low` 이하 0 · `high` 이상 100 · 사이 직선. */
  readonly initiator: { readonly low: number; readonly high: number }
  /** 수축 강도 k(스탯별). 관측 표에 있는 스탯만. EMP 앵커는 이 묶음에 없다 - DNA A′(`DNA_CHAT_DELTA_V0`) 그대로. */
  readonly k: Readonly<Partial<Record<SixStatKey, number>>>
}

/** 주 하나의 관측을 균등분포 수준의 불확실성으로 본다: σ²_관측 = 100² / 12. */
export const LEAGUE_OBSERVATION_VARIANCE_V0 = (100 * 100) / 12

/** k = σ²_관측 / σ²_사전(규준 스탯 표준편차) - 소수 2자리. */
export function shrinkageKFromNorm(stat: SixStatKey, norm: NormData): number {
  const sd = norm.stats[stat].stdDev
  return roundTo(LEAGUE_OBSERVATION_VARIANCE_V0 / (sd * sd), 2)
}

/**
 * v0 계수(ROADMAP r161 R161-3 · R161-4 승인). PUS 앵커 0.2/0.8(반반 0.5가 가운데 50 · 끝 20%씩은 몇 묶음의 우연으로 본다).
 * EMP는 DNA A′ 앵커 그대로(리듬 60초/3시간 로그 · 주고받기 0.2/0.6 · 반반) - 이 묶음 밖 `DNA_CHAT_DELTA_V0`. k = `shrinkageKFromNorm`(v3).
 *
 * **v1 재보정 조건(R161-4 · M3)** - 셋 다 실사용 채팅이 쌓인 뒤:
 *   1. k: 균등분포 가정 대신 **실제 주간 관측 분산**으로 k = σ²_관측 / σ²_사전을 다시 낸다.
 *   2. 앵커: PUS 0.2/0.8 · EMP(DNA A′) 앵커를 **실분포의 분위수**로 다시 맞춘다.
 *   3. MASTER 10-8-1 "백분위 기준 분포는 수축 전이다 · 수축이 균일하면 백분위 불변" 결정을 **다시 연다** - 사람마다 관측 주 수 n이 달라
 *      수축 몫 n/(n+k)가 고르지 않다(v0은 OVR을 사전값으로 고정해 이 문제를 OVR 밖에 둔다 - R161-5).
 */
export const LEAGUE_V0: LeagueCoefficients = {
  version: 'league_v0',
  initiator: { low: 0.2, high: 0.8 },
  k: { pus: 2.88, emp: 3.6 },
}

/** 켜진 계수(R161-4 승인 - `league_v0`). */
export const LEAGUE_COEFFICIENTS: LeagueCoefficients | null = LEAGUE_V0

// ---------------------------------------------------------------------------
// 날짜 (순수 - Date 객체 0)
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000

function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (m === null) throw new RangeError(`날짜 형식이 아니다 (${date})`)
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Math.floor(ms / DAY_MS)
}

function dateOfDay(day: number): string {
  // 1970-01-01부터의 날 수 -> 'YYYY-MM-DD'(그레고리력 계산)
  const z = day + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1
  const mo = mp < 10 ? mp + 3 : mp - 9
  const y = yoe + era * 400 + (mo <= 2 ? 1 : 0)
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** 월요일 = 0 … 일요일 = 6. 1970-01-01은 목요일(3). */
function mondayIndex(day: number): number {
  return (((day + 3) % 7) + 7) % 7
}

// ---------------------------------------------------------------------------
// ① 주 나누기
// ---------------------------------------------------------------------------

export type LeaguePublishMode = 'production' | 'compressed'

export interface LeagueWeek {
  /** 1부터. */
  readonly index: number
  /** "9월 1주차". */
  readonly label: string
  /** 그 주에 든 KST 날(오름차순 'YYYY-MM-DD'). */
  readonly days: readonly string[]
}

/** 그달(반열린 기간 `[periodStart, periodEndExclusive)`)을 주로 나눈다. 같은 입력 → 같은 출력. */
export function splitLeagueWeeks(periodStart: string, periodEndExclusive: string, mode: LeaguePublishMode): LeagueWeek[] {
  const start = dayNumber(periodStart)
  const end = dayNumber(periodEndExclusive)
  if (end <= start) throw new RangeError('splitLeagueWeeks: 기간이 비었다')
  const month = Number(periodStart.slice(5, 7))
  const groups: number[][] = []
  if (mode === 'compressed') {
    for (let d = start; d < end; d += 1) groups.push([d])
  } else {
    for (let d = start; d < end; d += 1) {
      const last = groups[groups.length - 1]
      if (last === undefined || mondayIndex(d) === 0) groups.push([d])
      else last.push(d)
    }
    const min = LEAGUE_WEEKS_V0.minDaysInMonth
    if (groups.length > 1 && groups[0].length < min) groups.splice(0, 2, [...groups[0], ...groups[1]])
    if (groups.length > 1 && groups[groups.length - 1].length < min) {
      const tail = groups.pop() as number[]
      groups[groups.length - 1] = [...groups[groups.length - 1], ...tail]
    }
  }
  return groups.map((g, i) => ({ index: i + 1, label: `${month}월 ${i + 1}주차`, days: g.map(dateOfDay) }))
}

/** 주마다 채팅 지표 - `computeChatMetrics`를 그 주의 메시지로 다시 부른다(정의 그대로). */
export function weeklyChatMetrics(weeks: readonly LeagueWeek[], events: readonly ChatEvent[], people: readonly [string, string]): ChatMetrics[] {
  const weekOfDay = new Map<string, number>()
  weeks.forEach((w, i) => w.days.forEach((d) => weekOfDay.set(d, i)))
  const buckets: ChatEvent[][] = weeks.map(() => [])
  for (const ev of events) {
    const i = weekOfDay.get(kstDayKey(ev.sentAt))
    if (i !== undefined) buckets[i].push(ev)
  }
  return buckets.map((b) => computeChatMetrics(b, people))
}

/** "채팅이 있는 주" - 지표가 "없음"이 아니다(묶음 2개 이상). */
export function isChatWeek(m: ChatMetrics): boolean {
  return m.turnTaking !== null
}

// ---------------------------------------------------------------------------
// ② 관측
// ---------------------------------------------------------------------------

export type Side = 'a' | 'b'

/** 관측에 쓰는 주간 지표(채팅 지표의 일부 - 견본 fixture가 이 모양으로 남는다). */
export interface WeekObservationInput {
  readonly chatWeek: boolean
  /** 그 사람이 먼저 말 건 비율 0~1. */
  readonly initiator: { readonly a: number; readonly b: number } | null
  /** 답장 간격 중앙값(초) - **두 사람 합친 분포**(DNA A′의 r 입력과 같다). */
  readonly replyMedianAll: number | null
  readonly turnTaking: number | null
}

export function observationInputOf(m: ChatMetrics): WeekObservationInput {
  return {
    chatWeek: isChatWeek(m),
    initiator: m.initiator,
    replyMedianAll: m.replyGap?.all.median ?? null,
    turnTaking: m.turnTaking,
  }
}

/** EMP 관측(0~100, 반올림 전) - DNA A′의 r · t를 같은 함수 · 같은 앵커로. 두 사람 공통 값. 지표가 하나라도 없으면 null. */
export function empObservation(replyMedianAll: number | null, turnTaking: number | null): number | null {
  if (replyMedianAll === null || turnTaking === null) return null
  const d = DNA_CHAT_DELTA_V0
  return 100 * (d.rhythmWeight * chatRhythmScore(replyMedianAll, d) + (1 - d.rhythmWeight) * chatTurnScore(turnTaking, d))
}

/** 주 하나 · 한 사람의 관측치(0~100, 반올림 전). 지표가 없으면 null. */
export function observeWeek(input: WeekObservationInput, side: Side, c: LeagueCoefficients): Partial<Record<SixStatKey, number>> {
  if (!input.chatWeek) return {}
  const out: Partial<Record<SixStatKey, number>> = {}
  if (input.initiator !== null) {
    const share = input.initiator[side]
    out.pus = 100 * clamp((share - c.initiator.low) / (c.initiator.high - c.initiator.low), 0, 1)
  }
  const emp = empObservation(input.replyMedianAll, input.turnTaking)   // 두 사람 같은 값(R161-3)
  if (emp !== null) out.emp = emp
  return out
}

/** 수축: 사전 + n/(n+k) × (관측 평균 − 사전). n = 0이면 사전 그대로(반올림 전 값). */
export function shrinkTowardPrior(prior: number, observations: readonly number[], k: number): number {
  const n = observations.length
  if (n === 0) return prior
  const mean = observations.reduce((x, y) => x + y, 0) / n
  return prior + (n / (n + k)) * (mean - prior)
}

// ---------------------------------------------------------------------------
// 카드
// ---------------------------------------------------------------------------

export interface LeaguePersonInput {
  readonly name: string
  readonly profile: PersonProfile
  readonly q1: QuizChoice
  readonly q2: QuizChoice
}

export interface LeagueCard {
  readonly name: string
  readonly stats: SixStats
  /** 사전 스탯(5문항) 기준 고정(R161-5) - 주마다 같다. OVR 증감은 두지 않는다(늘 0 · "▲0 금지"). */
  readonly ovr: number
  /** 엔진 안 값 = 스탯 지난주 대비(첫 주는 null). 저장 content의 `current.cards[].statDeltas`는 지난 호 대비로 바꿔 싣는다(`issueStatDeltas` · R170-4). */
  readonly statDeltas: SixStats | null
  /** 이 카드의 스탯 중 채팅 관측으로 고친 것이 있는가(계약 `shrunk`). 승인 전에는 늘 false. */
  readonly shrunk: boolean
}

export interface LeagueWeekCards {
  readonly weekIndex: number
  readonly weekLabel: string
  readonly chatWeek: boolean
  readonly cards: readonly [LeagueCard, LeagueCard]
}

function priorStats(p: LeaguePersonInput): SixStats {
  const { bigFive: b, sternberg, attachAnxiety, attachAvoidance } = p.profile
  return computeSixStats({
    big5: { bigE: b.e, bigO: b.o, bigA: b.a, bigC: b.c, bigN: b.n },
    sternberg,
    q1: p.q1,
    q2: p.q2,
    attachAnxiety,
    attachAvoidance,
  })
}

export function ovrOf(stats: SixStats, norm: NormData): number {
  return mapPercentileToOvr(lookupCompositePercentile(computeOvrRawScore(stats), norm))
}

function diff(x: SixStats, y: SixStats): SixStats {
  return { pus: x.pus - y.pus, emp: x.emp - y.emp, att: x.att - y.att, def: x.def - y.def, tac: x.tac - y.tac, rea: x.rea - y.rea }
}

/**
 * ROADMAP r170 R170-4 - 리그 1면 ▲▼(`current.cards[].statDeltas`) = **이번 호 1면 스탯(이번 달 마지막 주 · 수축 뒤) − 지난 호 1면 스탯
 * (지난달 마지막 주 · 저장된 지난 호 리그 콘텐츠의 `current.cards[].stats`)**. 순수 함수 - 같은 입력 → 같은 출력.
 * - 지난 호 값이 없으면(첫 호 · 지난 호 리그 빠짐) null → 지면은 칸째 빠짐.
 * - 관측하지 않는 스탯(켜진 계수 `k`가 없는 넷 - v0는 PUS · EMP만 관측)은 늘 0 → 지면 빈 값. 계수가 null(관측 끔)이면 여섯 모두 0.
 * - 0은 0 그대로 둔다(지면이 빈 값으로 - "▲0" 0).
 * `statChanges[]`(시즌 시작 대비 · 2면 해설)와는 기준이 다른 값이다.
 */
export function issueStatDeltas(current: SixStats, previous: SixStats | null, coefficients: LeagueCoefficients | null): SixStats | null {
  if (previous === null) return null
  const out: SixStats = { pus: 0, emp: 0, att: 0, def: 0, tac: 0, rea: 0 }
  if (coefficients === null) return out
  for (const key of SIX_STAT_KEYS) {
    if (coefficients.k[key] !== undefined) out[key] = current[key] - previous[key]
  }
  return out
}

interface SeasonCore {
  readonly priors: readonly [SixStats, SixStats]
  readonly weeks: readonly LeagueWeekCards[]
  /** 주마다 · 사람마다 관측치(반올림 전). 승인 전에도 계산은 한다(근거 고르기 · 견본 표). */
  readonly observations: readonly (readonly [Partial<Record<SixStatKey, number>>, Partial<Record<SixStatKey, number>>])[]
  /** 마지막 주까지 사람마다 · 스탯마다 섞은 몫 w = n/(n+k)(배분표). */
  readonly lastWeights: readonly [Partial<Record<SixStatKey, number>>, Partial<Record<SixStatKey, number>>]
}

/**
 * 사전값 + 주간 관측 입력 → 주간 카드. `coeffs`가 null이면 관측을 쓰지 않는다(모든 주 = 사전값).
 * `observeWith`는 근거 고르기용 관측 계수(승인 전에도 v0 안으로 관측치를 재기만 한다 - 카드에는 쓰지 않음).
 */
export function seasonFromObservationInputs(
  people: readonly [LeaguePersonInput, LeaguePersonInput],
  weekLabels: readonly string[],
  inputs: readonly WeekObservationInput[],
  norm: NormData,
  coeffs: LeagueCoefficients | null,
  observeWith: LeagueCoefficients = LEAGUE_V0,
): SeasonCore {
  const priors: [SixStats, SixStats] = [priorStats(people[0]), priorStats(people[1])]
  const priorOvr = [ovrOf(priors[0], norm), ovrOf(priors[1], norm)] as const   // R161-5 - OVR은 사전값 고정
  const sides: readonly Side[] = ['a', 'b']
  const seen: [Record<string, number[]>, Record<string, number[]>] = [{}, {}]
  const weeks: LeagueWeekCards[] = []
  const observations: [Partial<Record<SixStatKey, number>>, Partial<Record<SixStatKey, number>>][] = []
  let lastWeights: [Partial<Record<SixStatKey, number>>, Partial<Record<SixStatKey, number>>] = [{}, {}]
  let prev: [LeagueCard, LeagueCard] | null = null
  inputs.forEach((input, wi) => {
    const obs = sides.map((s) => observeWeek(input, s, coeffs ?? observeWith)) as [Partial<Record<SixStatKey, number>>, Partial<Record<SixStatKey, number>>]
    observations.push(obs)
    const weights: [Partial<Record<SixStatKey, number>>, Partial<Record<SixStatKey, number>>] = [{}, {}]
    const cards = sides.map((_, pi) => {
      const prior = priors[pi]
      let shrunk = false
      const stats = { ...prior }
      if (coeffs !== null) {
        for (const key of SIX_STAT_KEYS) {
          const v = obs[pi][key]
          if (v !== undefined) (seen[pi][key] ??= []).push(v)
          const list = seen[pi][key] ?? []
          const k = coeffs.k[key]
          if (k === undefined || list.length === 0) continue
          stats[key] = roundAndClamp(shrinkTowardPrior(prior[key], list, k), 0, 0, 100)
          weights[pi][key] = list.length / (list.length + k)
          if (stats[key] !== prior[key] || list.length > 0) shrunk = true
        }
      }
      const before = prev?.[pi] ?? null
      return {
        name: people[pi].name,
        stats,
        ovr: priorOvr[pi],
        statDeltas: before === null ? null : diff(stats, before.stats),
        shrunk,
      }
    }) as [LeagueCard, LeagueCard]
    lastWeights = weights
    weeks.push({ weekIndex: wi + 1, weekLabel: weekLabels[wi], chatWeek: input.chatWeek, cards })
    prev = cards
  })
  return { priors, weeks, observations, lastWeights }
}

// ---------------------------------------------------------------------------
// ④ 매치 리포트 7항목 (그달 마지막 주 · ROADMAP r161 R161-6)
// ---------------------------------------------------------------------------

/**
 * R161-6 - 11 → 7항목. 파울 · 옐로카드 · VAR · 오프사이드는 뺐다(겹치는 값 · 데이터 없음 · 한 사람 지목 · 본문 읽기 확대 금지).
 * 스코어 → "주고받기 균형"(승패 낱말 0) · 극장골 → "늦은 밤의 대화"(보낸 시각만 · 본문 0).
 */
export type MatchMetricKey = 'possession' | 'shots_on_target' | 'pass_accuracy' | 'give_take_balance' | 'substitution' | 'late_night' | 'assists'

/** 지면 순서. `term` = 축구 용어(작은 글자) · `label` = 연애 버전. */
export const MATCH_REPORT_ITEMS: readonly { readonly key: MatchMetricKey; readonly term: string; readonly label: string }[] = [
  { key: 'possession', term: '점유율', label: '예상 대화 점유율' },
  { key: 'shots_on_target', term: '유효슈팅', label: '드립 유효슈팅' },
  { key: 'pass_accuracy', term: '패스 성공률', label: '티키타카 성공률' },
  { key: 'give_take_balance', term: '최종 스코어', label: '주고받기 균형' },
  { key: 'substitution', term: '교체', label: '밀당 타이밍 체인지' },
  { key: 'late_night', term: '극장골', label: '늦은 밤의 대화' },
  { key: 'assists', term: '어시스트', label: '리액션 어시스트' },
]

/** 늦은 밤 구간(KST) - 23:00 이상 · 02:00 미만(23:00~01:59). 메시지의 보낸 시각만 본다(본문 0). */
export const LATE_NIGHT_KST = { startMinute: 23 * 60, endMinuteExclusive: 2 * 60 } as const

/** 지면 라벨 · 값에 쓰지 않는 낱말 - 한 사람에게 마찰 · 실수 · 부정적 성질을 붙이거나 승패로 읽히는 꼴(3-7 · R158-10 · R161-6). 시험이 건다. */
export const MATCH_REPORT_BANNED_LABEL_WORDS: readonly string[] = ['태클', '삐짐', '오해', '미스', '실수', '마찰', '질투', '집착', '반칙', '승', '패', '이김', '졌']

export interface MatchItem {
  readonly key: MatchMetricKey
  readonly term: string
  readonly label: string
  readonly valueText: string
  /** 실제 채팅에서 센 값인가(CORNER_CONTENT 4-2 "measured 정직성"). */
  readonly measured: boolean
}

export interface MatchReport {
  readonly weekLabel: string
  readonly items: readonly MatchItem[]
}

/** 마지막 주 매치 리포트에 쓰는 그 주 지표(비율만 - 양 금지). */
export interface MatchWeekInput {
  readonly chatWeek: boolean
  /** 보낸 메시지 비율(두 사람 합 1) - 절대량 0. */
  readonly messageShare: { readonly a: number; readonly b: number } | null
  readonly turnTaking: number | null
  readonly emoji: { readonly a: number | null; readonly b: number | null } | null
  /** 상대 메시지에 이어 답한 차례 수(사람별 - `replyGap.byResponder.count`). 비율로만 쓴다. */
  readonly replyTurns: { readonly a: number; readonly b: number } | null
  /** 늦은 밤(23:00~01:59 KST)에 보낸 메시지 비율 0~1. 메시지 0이면 null. */
  readonly lateNightShare: number | null
}

/** 몫 하나 → 두 사람의 정수 %(합 100). */
function pctShare(a: number): { a: number; b: number } {
  const pa = Math.round(a * 100)
  return { a: pa, b: 100 - pa }
}

function pctPair(a: number): string {
  const p = pctShare(a)
  return `${p.a} : ${p.b}`
}

/** 상대 메시지에 이어 답한 차례 수(사람별). 답한 자리가 없으면 null. 연애리그(한 주)와 25쪽(한 달)이 이 함수 하나로 센다. */
export function replyTurnsOf(m: ChatMetrics): { a: number; b: number } | null {
  if (m.replyGap === null) return null
  return { a: m.replyGap.byResponder.a?.count ?? 0, b: m.replyGap.byResponder.b?.count ?? 0 }
}

/** 두 사람이 **답한** 차례의 비율(정수 % · 합 100). 답이 하나도 없으면 null. */
export function answeredShareOf(turns: { readonly a: number; readonly b: number } | null): { a: number; b: number } | null {
  if (turns === null || turns.a + turns.b === 0) return null
  return pctShare(turns.a / (turns.a + turns.b))
}

/**
 * 결정론 · LLM 0. 성격 항목(◇)은 그 주 카드 스탯 · 빅5에서, 채팅 항목(◆)은 그 주 지표에서(비율만).
 * 점유율 = 보낸 메시지 비율(채팅 없으면 PUS 비율) · 유효슈팅 = (내 개방성 + 상대 EMP)/2 · 티키타카 = 주고받기 비율(채팅 없으면 100 − |EMP 차|) ·
 * 주고받기 균형 = 상대 말에 이어 답한 차례의 비율(채팅 없으면 TAC 비율) · 교체 = 두 사람 TAC · 늦은 밤의 대화 = 23:00~01:59 KST에 보낸 비율 ·
 * 어시스트 = 이모지 비율(채팅 없으면 (개방성 + 외향성)/2).
 */
export function computeMatchReport(
  week: LeagueWeekCards,
  people: readonly [LeaguePersonInput, LeaguePersonInput],
  m: MatchWeekInput,
): MatchReport {
  const [ca, cb] = week.cards
  const [pa, pb] = people.map((p) => p.profile.bigFive)
  const value = (key: MatchMetricKey): { valueText: string; measured: boolean } => {
    switch (key) {
      case 'possession':
        if (m.chatWeek && m.messageShare !== null) return { valueText: pctPair(m.messageShare.a), measured: true }
        return { valueText: pctPair(ca.stats.pus / Math.max(ca.stats.pus + cb.stats.pus, 1)), measured: false }
      case 'shots_on_target':
        return { valueText: `${Math.round((pa.o + cb.stats.emp) / 2)} : ${Math.round((pb.o + ca.stats.emp) / 2)}`, measured: false }
      case 'pass_accuracy':
        if (m.chatWeek && m.turnTaking !== null) return { valueText: `${Math.round(m.turnTaking * 100)}%`, measured: true }
        return { valueText: `${100 - Math.abs(ca.stats.emp - cb.stats.emp)}%`, measured: false }
      case 'give_take_balance': {
        const answered = m.chatWeek ? answeredShareOf(m.replyTurns) : null
        if (answered !== null) return { valueText: `${answered.a} : ${answered.b}`, measured: true }
        return { valueText: pctPair(ca.stats.tac / Math.max(ca.stats.tac + cb.stats.tac, 1)), measured: false }
      }
      case 'substitution':
        return { valueText: `${ca.stats.tac} : ${cb.stats.tac}`, measured: false }
      case 'late_night':
        if (m.chatWeek && m.lateNightShare !== null) return { valueText: `${Math.round(m.lateNightShare * 100)}%`, measured: true }
        return { valueText: '채팅 없는 주', measured: false }
      case 'assists':
        if (m.chatWeek && m.emoji !== null && m.emoji.a !== null && m.emoji.b !== null) {
          return { valueText: `${Math.round(m.emoji.a * 100)}% : ${Math.round(m.emoji.b * 100)}%`, measured: true }
        }
        return { valueText: `${Math.round((pa.o + pa.e) / 2)} : ${Math.round((pb.o + pb.e) / 2)}`, measured: false }
    }
  }
  return { weekLabel: week.weekLabel, items: MATCH_REPORT_ITEMS.map((it) => ({ key: it.key, term: it.term, label: it.label, ...value(it.key) })) }
}

/** 그 주 메시지 비율(두 사람이 보낸 것만 · 합 1). 메시지 0이면 null. */
export function messageShareOf(events: readonly ChatEvent[], people: readonly [string, string]): { a: number; b: number } | null {
  let a = 0
  let b = 0
  for (const ev of events) {
    if (ev.senderId === people[0]) a += 1
    else if (ev.senderId === people[1]) b += 1
  }
  if (a + b === 0) return null
  const ra = roundTo(a / (a + b), 4)
  return { a: ra, b: roundTo(1 - ra, 4) }
}

/** 늦은 밤(23:00~01:59 KST)에 보낸 메시지 비율(두 사람이 보낸 것만). 보낸 시각만 읽는다 - 본문 0. 메시지 0이면 null. */
export function lateNightShareOf(events: readonly ChatEvent[], people: readonly [string, string]): number | null {
  let all = 0
  let late = 0
  for (const ev of events) {
    if (ev.senderId !== people[0] && ev.senderId !== people[1]) continue
    const ms = Date.parse(ev.sentAt)
    if (!Number.isFinite(ms)) throw new RangeError(`lateNightShareOf: 시각을 해석할 수 없다 (${ev.id})`)
    const minute = Math.floor((((ms + 9 * 3_600_000) % DAY_MS) + DAY_MS) % DAY_MS / 60_000)
    all += 1
    if (minute >= LATE_NIGHT_KST.startMinute || minute < LATE_NIGHT_KST.endMinuteExclusive) late += 1
  }
  return all === 0 ? null : roundTo(late / all, 4)
}

// ---------------------------------------------------------------------------
// ⑥ 변동 근거 (결정론) · 능력치 배분
// ---------------------------------------------------------------------------

export interface StatChangeEvidence {
  readonly weekIndex: number
  readonly weekLabel: string
  /** 그 주의 KST 날(인용 후보를 찾는 범위). */
  readonly days: readonly string[]
  readonly metrics: readonly { readonly key: string; readonly label: string; readonly valueText: string }[]
}

export interface StatChangeFacts {
  readonly side: Side
  readonly name: string
  readonly stat: SixStatKey
  readonly statLabel: string
  readonly from: number
  readonly to: number
  readonly delta: number
  readonly evidence: StatChangeEvidence
}

/** 지면 변동 항목 상한(계약 `statChanges` count 0~3). */
export const LEAGUE_STAT_CHANGES_MAX = 3

function secondsText(s: number): string {
  if (s < 60) return `${Math.round(s)}초`
  if (s < 3600) return `${Math.round(s / 60)}분`
  const h = Math.floor(s / 3600)
  const m = Math.round((s - h * 3600) / 60)
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

function evidenceMetrics(stat: SixStatKey, side: Side, input: WeekObservationInput): StatChangeEvidence['metrics'] {
  if (stat === 'pus' && input.initiator !== null) {
    return [{ key: 'initiator', label: '먼저 말을 건 비율', valueText: `${Math.round(input.initiator[side] * 100)}%` }]
  }
  if (stat === 'emp') {
    // 두 사람 공통 값(R161-3) - 두 사람 합친 답장 간격 중앙값 · 주고받기 비율
    const out: { key: string; label: string; valueText: string }[] = []
    const med = input.replyMedianAll
    if (med !== null) out.push({ key: 'replyGap', label: '두 사람의 답장 간격(가운데 값)', valueText: secondsText(med) })
    if (input.turnTaking !== null) out.push({ key: 'turnTaking', label: '주고받기 비율', valueText: `${Math.round(input.turnTaking * 100)}%` })
    return out
  }
  return []
}

/**
 * 시즌 시작(사전값) → 마지막 주 카드의 변동. |증감| 큰 것부터(동점: 스탯 순서 → a 먼저) 최대 3개.
 * 근거 = 그 스탯의 주 관측이 증감 방향으로 사전에서 가장 멀리 간 채팅 주(같으면 이른 주) + 그 주 지표 값. 관측 근거가 없는 변동은 싣지 않는다
 * (17-3 "근거 데이터 없이 하락을 해석하지 않는다" - 지금 관측 표 밖 스탯은 움직이지 않으므로 생기지 않는다).
 */
export function statChangeFacts(
  core: SeasonCore,
  weeks: readonly LeagueWeek[],
  inputs: readonly WeekObservationInput[],
  people: readonly [LeaguePersonInput, LeaguePersonInput],
): StatChangeFacts[] {
  const last = core.weeks[core.weeks.length - 1]
  if (last === undefined) return []
  const sides: readonly Side[] = ['a', 'b']
  const out: StatChangeFacts[] = []
  for (const key of SIX_STAT_KEYS) {
    sides.forEach((side, pi) => {
      const from = core.priors[pi][key]
      const to = last.cards[pi].stats[key]
      const delta = to - from
      if (delta === 0) return
      let best = -1
      let bestScore = -Infinity
      core.observations.forEach((obs, wi) => {
        const v = obs[pi][key]
        if (v === undefined) return
        const score = (v - from) * Math.sign(delta)
        if (score > bestScore) {
          bestScore = score
          best = wi
        }
      })
      if (best < 0) return
      out.push({
        side,
        name: people[pi].name,
        stat: key,
        statLabel: LEAGUE_STAT_LABELS[key],
        from,
        to,
        delta,
        evidence: { weekIndex: best + 1, weekLabel: weeks[best].label, days: weeks[best].days, metrics: evidenceMetrics(key, side, inputs[best]) },
      })
    })
  }
  const order = (s: SixStatKey) => SIX_STAT_KEYS.indexOf(s)
  out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || order(x.stat) - order(y.stat) || (x.side === y.side ? 0 : x.side === 'a' ? -1 : 1))
  return out.slice(0, LEAGUE_STAT_CHANGES_MAX)
}

export interface BreakdownPart {
  readonly source: string
  readonly sourceLabel: string
  readonly rawValue: number
  readonly weight: number
  /** 0~1, 합 1(소수 2자리 - 합 1.0±0.01). */
  readonly share: number
}

export interface StatBreakdownRow {
  readonly statKey: SixStatKey
  readonly statLabel: string
  readonly a: { readonly value: number; readonly top: string; readonly parts: readonly BreakdownPart[] }
  readonly b: { readonly value: number; readonly top: string; readonly parts: readonly BreakdownPart[] }
}

function josaIGa(word: string): string {
  const ch = word.charCodeAt(word.length - 1)
  if (ch < 0xac00 || ch > 0xd7a3) return '이'
  return (ch - 0xac00) % 28 === 0 ? '가' : '이'
}

/** 17-3 표 그대로의 입력 · 가중치(계산식은 `computeSixStats` - 같은 값을 다시 펼친다). N의 표시 이름은 "감정의 진폭"(R160-5). */
function statParts(p: LeaguePersonInput): Record<SixStatKey, { source: string; sourceLabel: string; rawValue: number; weight: number }[]> {
  const { bigFive: b, sternberg: s, attachAnxiety: anx, attachAvoidance: avo } = p.profile
  const g = (x: boolean) => (x ? 100 : 0)
  const pc = s.passion + s.commitment
  const share = pc === 0 ? 0 : (s.passion / pc) * 100
  return {
    pus: [
      { source: 'extraversion', sourceLabel: '외향성', rawValue: b.e, weight: 0.4 },
      { source: 'horney_assertive', sourceLabel: '주장형 보너스', rawValue: g(p.q1 === 'A'), weight: 0.3 },
      { source: 'sternberg_passion', sourceLabel: '열정', rawValue: s.passion, weight: 0.3 },
    ],
    emp: [
      { source: 'agreeableness', sourceLabel: '우호성', rawValue: b.a, weight: 0.35 },
      { source: 'attachment_stability', sourceLabel: '애착 안정성', rawValue: computeAttachmentStability(anx, avo), weight: 0.2 },
      { source: 'sternberg_intimacy', sourceLabel: '친밀감', rawValue: s.intimacy, weight: 0.2 },
      { source: 'horney_compliant', sourceLabel: '순응형 보너스', rawValue: g(p.q1 === 'B'), weight: 0.25 },
    ],
    att: [
      { source: 'neuroticism', sourceLabel: '감정의 진폭', rawValue: b.n, weight: 0.4 },
      { source: 'attachment_anxiety', sourceLabel: '애착 불안', rawValue: anx, weight: 0.35 },
      { source: 'harmonic_reactive', sourceLabel: '반응형 보너스', rawValue: g(p.q2 === 'C'), weight: 0.25 },
    ],
    def: [
      { source: 'emotional_stability', sourceLabel: '정서 안정', rawValue: 100 - b.n, weight: 0.4 },
      { source: 'harmonic_positive', sourceLabel: '긍정형 보너스', rawValue: g(p.q2 === 'B'), weight: 0.3 },
      { source: 'attachment_anxiety_stability', sourceLabel: '애착 불안 안정성', rawValue: computeDefAnxietyStability(anx), weight: 0.3 },
    ],
    tac: [
      { source: 'openness', sourceLabel: '개방성', rawValue: b.o, weight: 0.35 },
      { source: 'horney_withdrawn', sourceLabel: '후퇴형 보너스', rawValue: g(p.q1 === 'C'), weight: 0.3 },
      { source: 'sternberg_passion_share', sourceLabel: '열정과 헌신의 비율', rawValue: share, weight: 0.35 },
    ],
    rea: [
      { source: 'conscientiousness', sourceLabel: '성실성', rawValue: b.c, weight: 0.5 },
      { source: 'sternberg_commitment', sourceLabel: '헌신', rawValue: s.commitment, weight: 0.3 },
      { source: 'harmonic_competency', sourceLabel: '역량형 보너스', rawValue: g(p.q2 === 'A'), weight: 0.2 },
    ],
  }
}

/**
 * 능력치 배분표(17-3 ③) - 스탯마다 · 사람마다 입력 변수와 기여도(가중 기여 ÷ 합). 관측으로 고친 스탯은 사전 몫에 (1 − w)를 곱하고
 * "이번 달 대화" 몫 w를 더한다(승인 전에는 늘 사전 몫만). 지면 한 줄 = 기여가 가장 큰 재료(같으면 표 순서) "외향성이 40%" · 50%는 "절반".
 */
export function statBreakdown(core: SeasonCore, people: readonly [LeaguePersonInput, LeaguePersonInput]): StatBreakdownRow[] {
  const last = core.weeks[core.weeks.length - 1]
  const partsBy = people.map(statParts)
  const sideOf = (pi: number, key: SixStatKey) => {
    const w = core.lastWeights[pi][key] ?? 0
    const raw = partsBy[pi][key].map((x) => ({ ...x, contrib: x.rawValue * x.weight * (1 - w) }))
    if (w > 0) {
      const chatValue = last.cards[pi].stats[key] - (1 - w) * core.priors[pi][key]
      raw.push({ source: 'chat', sourceLabel: '이번 달 대화', rawValue: roundTo(chatValue / w, 2), weight: roundTo(w, 4), contrib: chatValue })
    }
    const total = raw.reduce((s, x) => s + Math.max(x.contrib, 0), 0)
    const parts = raw.map((x) => ({
      source: x.source,
      sourceLabel: x.sourceLabel,
      rawValue: roundTo(x.rawValue, 2),
      weight: x.weight,
      share: total === 0 ? roundTo(x.weight, 2) : roundTo(Math.max(x.contrib, 0) / total, 2),
    }))
    let top = parts[0]
    for (const x of parts) if (x.share > top.share) top = x
    const pct = Math.round(top.share * 100)
    const text = `${top.sourceLabel}${josaIGa(top.sourceLabel)} ${pct === 50 ? '절반' : `${pct}%`}`
    return { value: last.cards[pi].stats[key], top: text, parts }
  }
  return SIX_STAT_KEYS.map((key) => ({ statKey: key, statLabel: LEAGUE_STAT_LABELS[key], a: sideOf(0, key), b: sideOf(1, key) }))
}

// ---------------------------------------------------------------------------
// 시즌 전체 (호 생성이 부르는 곳)
// ---------------------------------------------------------------------------

export type LeagueSkip = 'no_personality' | 'little_chat'

export interface LeagueSeasonFacts {
  readonly seasonLabel: string
  readonly weekCount: number
  readonly chatWeekCount: number
  readonly weeks: readonly LeagueWeek[]
  readonly weeklyCards: readonly LeagueWeekCards[]
  readonly priors: readonly [SixStats, SixStats]
  readonly matchReport: MatchReport
  readonly statChanges: readonly StatChangeFacts[]
  readonly statBreakdown: readonly StatBreakdownRow[]
  /** 시즌 개요(결정론) - 주마다 두 사람 OVR · 채팅 주 여부 · 먼저 말 건 비율(채팅 주만 · 숫자 추이). */
  readonly seasonTrend: readonly { readonly weekLabel: string; readonly chatWeek: boolean; readonly ovr: readonly [number, number]; readonly initiator: readonly [number, number] | null }[]
  readonly chatApplied: boolean
  readonly coeffVersion: string
  readonly normVersion: string
  readonly weeksVersion: string
  readonly publishMode: LeaguePublishMode
}

export type LeagueSeasonResult = { readonly ok: true; readonly facts: LeagueSeasonFacts } | { readonly ok: false; readonly skip: LeagueSkip; readonly chatWeekCount: number }

export interface LeagueSeasonParams {
  readonly profiles: CoupleProfiles
  readonly people: readonly [string, string]
  readonly events: readonly ChatEvent[]
  readonly periodStart: string
  readonly periodEndExclusive: string
  readonly mode: LeaguePublishMode
  readonly norm: NormData
  /** 켜진 계수(호출부가 `LEAGUE_COEFFICIENTS`를 넘긴다 - ⑨ 전 null). */
  readonly coefficients: LeagueCoefficients | null
}

function personOf(p: PersonProfile | null): LeaguePersonInput | null {
  if (p === null || p.q1 === undefined || p.q1 === null || p.q2 === undefined || p.q2 === null) return null
  return { name: p.name, profile: p, q1: p.q1, q2: p.q2 }
}

export function computeLeagueSeason(params: LeagueSeasonParams): LeagueSeasonResult {
  if (params.norm.version !== LEAGUE_NORM_VERSION.replace(/^norm-/, '')) {
    throw new RangeError(`리그: 규준 판이 다르다 (${params.norm.version})`)
  }
  const weeks = splitLeagueWeeks(params.periodStart, params.periodEndExclusive, params.mode)
  const metrics = weeklyChatMetrics(weeks, params.events, params.people)
  const inputs = metrics.map(observationInputOf)
  const chatWeekCount = inputs.filter((x) => x.chatWeek).length
  const a = personOf(params.profiles.a)
  const b = personOf(params.profiles.b)
  if (a === null || b === null) return { ok: false, skip: 'no_personality', chatWeekCount }
  if (chatWeekCount < LEAGUE_MIN_CHAT_WEEKS) return { ok: false, skip: 'little_chat', chatWeekCount }
  const people: [LeaguePersonInput, LeaguePersonInput] = [a, b]
  const core = seasonFromObservationInputs(people, weeks.map((w) => w.label), inputs, params.norm, params.coefficients)
  const lastIndex = weeks.length - 1
  const lastWeekDays = new Set(weeks[lastIndex].days)
  const lastEvents = params.events.filter((ev) => lastWeekDays.has(kstDayKey(ev.sentAt)))
  const lm = metrics[lastIndex]
  const match = computeMatchReport(core.weeks[lastIndex], people, {
    chatWeek: inputs[lastIndex].chatWeek,
    messageShare: messageShareOf(lastEvents, params.people),
    turnTaking: lm.turnTaking,
    emoji: lm.emoji,
    replyTurns: replyTurnsOf(lm),
    lateNightShare: lateNightShareOf(lastEvents, params.people),
  })
  const month = Number(params.periodStart.slice(5, 7))
  return {
    ok: true,
    facts: {
      seasonLabel: `${params.periodStart.slice(0, 4)}년 ${month}월`,
      weekCount: weeks.length,
      chatWeekCount,
      weeks,
      weeklyCards: core.weeks,
      priors: core.priors,
      matchReport: match,
      statChanges: params.coefficients === null ? [] : statChangeFacts(core, weeks, inputs, people),
      statBreakdown: statBreakdown(core, people),
      seasonTrend: core.weeks.map((w, i) => ({
        weekLabel: w.weekLabel,
        chatWeek: w.chatWeek,
        ovr: [w.cards[0].ovr, w.cards[1].ovr] as const,
        initiator: inputs[i].chatWeek && inputs[i].initiator !== null ? ([Math.round((inputs[i].initiator as { a: number }).a * 100), Math.round((inputs[i].initiator as { b: number }).b * 100)] as const) : null,
      })),
      chatApplied: params.coefficients !== null,
      coeffVersion: params.coefficients?.version ?? LEAGUE_COEFF_VERSION_PRIOR_ONLY,
      normVersion: LEAGUE_NORM_VERSION,
      weeksVersion: LEAGUE_WEEKS_V0.version,
      publishMode: params.mode,
    },
  }
}

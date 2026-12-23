/**
 * 우리 사이(인터뷰) 엔진 - 2.0-B(위임 `m20-b` ②). LLM 0 · 결정론(절대 규칙 2 결: 같은 입력 → 같은 출력 · 시계 · 무작위 0).
 *
 * ① 회차 = 주 1회 · **월요일 시작 · KST**(`interviewWeekStart`). 이름은 "{달}월 {n}주차" - 그 주의 목요일이 든 달 · 그 달의 몇째 목요일(ISO 주 과반 원칙 -
 *    리그 주 나누기 `leagueSeason.ts` "4일 미만 첫/끝 주는 옆 주에 붙임"과 같은 결).
 * ② 질문 고르기(R157-9 · `pickInterviewQuestions`): 유형마다 1개(taste · observation · relation = q1 · q2 · q3).
 *    후보 = 활성 · (계절 태그 없음 또는 그 회차 계절). 같은 커플이 26주(182일) 안에 쓴 질문은 뺀다 →
 *    남은 것을 code 순으로 놓고 `fnv1a32(couple_id|시작일|유형) % 개수`. 남은 것이 없으면(고갈) 가장 오래전에 쓴 질문(동점이면 code 앞).
 *    **DB 함수 `interview_pick_questions`(마이그레이션 `20261130120100_m20b_participation.sql`)와 같은 규칙** - 시험이 PGlite에서 여러 입력으로 대조한다.
 * ③ 월간 호에 실을 회차(`interviewIssueFacts`, R157-8 m · MASTER 17-6 "데이터 부족 시"):
 *    - 공개(revealed)된 회차만. 한쪽만 답한 회차는 공개되지 않으므로 싣지 않는다(= 이월 - 다음 호 때 공개돼 있으면 싣는다).
 *    - 실리는 호 = max(회차의 달, 공개된 달)(KST). 이월은 `INTERVIEW_V0.carryoverIssues`호까지(R163-6 - 1호).
 *    - 문항은 **두 사람 모두 자기 답을 쓴 문항만**(일부 문항만 = 둘 다 답한 문항만). 짐작은 없으면 빈 칸(지면은 줄째 빠짐).
 *    - 정오 · 개수 · 순위 0(17-6 · R158-9 `mostDivergent` 삭제) - 이 파일은 답을 견주지 않는다.
 */

import { fnv1a32 } from './roughGuess'
import type { InterviewCategory, InterviewSeason, PoolQuestion } from '../constants/interviewQuestionPool'

/** 상수 한 곳(PM이 바꾸면 여기만). 근거: R157-9 · R163-6. */
export const INTERVIEW_V0 = {
  /** 같은 커플 같은 질문 반복 금지 기간(R157-9 "26주 안 반복 0") = 26 × 7일. */
  noRepeatDays: 182,
  categories: ['taste', 'observation', 'relation'] as readonly InterviewCategory[],
  /** 답 · 짐작 각 150자(R157-9). */
  answerMaxChars: 150,
  /** R163-6 - 이월은 1호까지: 회차의 달 다음 달 호까지 실릴 수 있다. 그 뒤에 공개되면 앱에서만 보인다. */
  carryoverIssues: 1,
} as const

/**
 * 우리 사이 알림 종류(R163-5) - **정의만 · 발송 0**(발송은 2.0-C 운영 묶음). 둘 다 주 1회 · 재촉 아님 · 사용자가 끌 수 있고 기본 켜짐.
 * "상대가 답했어요" · 마감 전 리마인드는 **종류 자체가 없다**(R157-8 a · 제출 여부 차단 원칙). 저장 칸은 2.0-C에서 정한다(지금 DB 칸 0).
 */
export const INTERVIEW_NOTIFY_KINDS = ['interview_question', 'interview_revealed'] as const
export type InterviewNotifyKind = (typeof INTERVIEW_NOTIFY_KINDS)[number]
/** 설정 기본값 - 켜짐(R163-5). */
export const INTERVIEW_NOTIFY_DEFAULTS: Readonly<Record<InterviewNotifyKind, boolean>> = {
  interview_question: true,
  interview_revealed: true,
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const MS_PER_DAY = 86_400_000

/** 'YYYY-MM-DD' -> 1970-01-01부터의 날 수(시계 0 - `leagueSeason.ts`와 같은 방식). */
export function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (m === null) throw new RangeError(`날짜 형식이 아니다 (${date})`)
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY)
}

/** 날 수 -> 'YYYY-MM-DD'(그레고리력 계산 - `leagueSeason.ts` `dateOfDay`와 같다). */
export function dateOfDay(day: number): string {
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

/** 'YYYY-MM-DD'의 ISO 요일(월 1 ~ 일 7). 1970-01-01은 목요일. */
export function isoWeekday(date: string): number {
  return ((((dayNumber(date) + 3) % 7) + 7) % 7) + 1
}

/** ISO 시각 → KST 날짜 'YYYY-MM-DD'. */
export function kstDate(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) throw new RangeError(`ISO 시각을 해석할 수 없다: "${iso}"`)
  return dateOfDay(Math.floor((ms + KST_OFFSET_MS) / MS_PER_DAY))
}

/** 그 시각(밀리초)이 든 주의 월요일(KST) 'YYYY-MM-DD'. 시계는 호출부가 넘긴다(엔진은 시계를 읽지 않는다). */
export function interviewWeekStart(nowMs: number): string {
  const day = Math.floor((nowMs + KST_OFFSET_MS) / MS_PER_DAY)
  const date = dateOfDay(day)
  return dateOfDay(day - (isoWeekday(date) - 1))
}

/** 회차 시작일(KST 달)의 계절 - 봄 3~5 · 여름 6~8 · 가을 9~11 · 겨울 12~2. */
export function seasonOf(periodStart: string): InterviewSeason {
  const m = Number(periodStart.slice(5, 7))
  if (m >= 3 && m <= 5) return 'spring'
  if (m >= 6 && m <= 8) return 'summer'
  if (m >= 9 && m <= 11) return 'autumn'
  return 'winter'
}

/** 회차 이름 "{달}월 {n}주차" - 그 주 목요일의 달 · 그 달의 몇째 목요일. */
export function interviewWeekLabel(periodStart: string): string {
  const thu = dateOfDay(dayNumber(periodStart) + 3)
  return `${Number(thu.slice(5, 7))}월 ${Math.ceil(Number(thu.slice(8, 10)) / 7)}주차`
}

/** 회차가 속한 달 'YYYY-MM'(그 주 목요일의 달). */
export function interviewWeekMonth(periodStart: string): string {
  return dateOfDay(dayNumber(periodStart) + 3).slice(0, 7)
}

export interface PickHistoryRound {
  /** 지난 회차 시작일(월요일). */
  readonly periodStart: string
  readonly codes: readonly string[]
}

export interface PickInput {
  readonly coupleId: string
  /** 이번 회차 시작일(월요일, KST). */
  readonly periodStart: string
  readonly pool: readonly (PoolQuestion & { readonly active?: boolean })[]
  /** 같은 커플의 지난 회차(이번 회차보다 앞). 순서 무관. */
  readonly history: readonly PickHistoryRound[]
}

/** R157-9 고르기 - 유형 순서(q1 · q2 · q3)의 질문 code 3개. 풀에 그 유형 후보가 하나도 없으면 던진다. */
export function pickInterviewQuestions(input: PickInput): [string, string, string] {
  const start = dayNumber(input.periodStart)
  const season = seasonOf(input.periodStart)
  const past = input.history.filter((h) => dayNumber(h.periodStart) < start)
  const recent = new Set<string>()
  const lastUsed = new Map<string, number>()
  for (const h of past) {
    const d = dayNumber(h.periodStart)
    for (const code of h.codes) {
      if (d > start - INTERVIEW_V0.noRepeatDays) recent.add(code)
      lastUsed.set(code, Math.max(lastUsed.get(code) ?? Number.NEGATIVE_INFINITY, d))
    }
  }
  const picked = INTERVIEW_V0.categories.map((category) => {
    const candidates = input.pool
      .filter((q) => (q.active ?? true) && q.category === category && (q.season === null || q.season === season))
      .map((q) => q.code)
      .sort()
    if (candidates.length === 0) throw new RangeError(`질문 풀에 ${category} 후보가 없다`)
    const available = candidates.filter((c) => !recent.has(c))
    if (available.length > 0) {
      return available[fnv1a32(`${input.coupleId}|${input.periodStart}|${category}`) % available.length]
    }
    // 고갈 - 가장 오래전에 쓴 질문(안 쓴 것이 먼저 · 동점이면 code 앞)
    return [...candidates].sort((x, y) => {
      const lx = lastUsed.get(x) ?? Number.NEGATIVE_INFINITY
      const ly = lastUsed.get(y) ?? Number.NEGATIVE_INFINITY
      return lx !== ly ? lx - ly : x < y ? -1 : x > y ? 1 : 0
    })[0]
  })
  return [picked[0], picked[1], picked[2]]
}

// ---------------------------------------------------------------------------
// ③ 월간 호에 실을 회차
// ---------------------------------------------------------------------------

export type InterviewQuestionRef = 'q1' | 'q2' | 'q3' | 'q4'

export interface RoundQuestion {
  readonly ref: InterviewQuestionRef
  readonly text: string
  /** Q4 근거(명사형 한 줄) - 고정 질문은 null. */
  readonly basis: string | null
}

export interface RoundAnswer {
  readonly userId: string
  readonly ref: InterviewQuestionRef
  readonly own: string | null
  /** 이 사람이 짐작한 **상대의** 답. */
  readonly predicted: string | null
}

export interface StoredRoundInput {
  readonly id: string
  readonly periodStart: string
  readonly status: 'open' | 'revealed'
  readonly revealedAt: string | null
  readonly questions: readonly RoundQuestion[]
  readonly answers: readonly RoundAnswer[]
}

export interface IssueRoundAnswer {
  readonly name: string
  /** 원문 그대로(자르지 않음 · R29-3). */
  readonly own: string
  /** 이 사람이 짐작한 상대의 답(원문 · 없으면 null). 지면은 렌더러가 짝을 바꿔 "상대가 짐작한 그 사람의 답"으로 싣는다. */
  readonly predicted: string | null
}

export interface IssueRound {
  readonly label: string
  readonly periodStart: string
  /** 이월된 회차인가(회차의 달 < 이 호의 달). */
  readonly carried: boolean
  readonly questions: readonly { readonly ref: InterviewQuestionRef; readonly text: string; readonly basis: string | null; readonly answers: readonly [IssueRoundAnswer, IssueRoundAnswer] }[]
}

export interface InterviewIssueFacts {
  readonly rounds: readonly IssueRound[]
  /**
   * 발행 노트 재료 - 이 달의 회차 수 · 그중 이 달 안에 열린 수 · 이 호에 실은 회차 수(이월 포함). 절대량(글자 수 등) 0.
   * `answersCollected`(R211-4) = 실은 회차의 답 + 공개되지 않은 회차의 답 개수(`unopenedAnswers`를 받은 때만).
   */
  readonly counts: { readonly monthRounds: number; readonly openedInMonth: number; readonly printed: number; readonly carriedIn: number; readonly answersCollected?: number }
}

function monthIndex(ym: string): number {
  return Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1
}

/**
 * `issueMonth` = 'YYYY-MM'(이 호의 달). `people` = [a, b] user id · `names` = [a, b] 이름.
 * 회차 순서 = 시작일 오름차순. 문항 순서 = q1 · q2 · q3 · q4.
 */
export function interviewIssueFacts(params: {
  readonly rounds: readonly StoredRoundInput[]
  readonly issueMonth: string
  readonly people: readonly [string, string]
  readonly names: readonly [string, string]
  readonly carryoverIssues?: number
  /** 이 달의 공개되지 않은 회차에 낸 답의 개수(글 · 사람 · 문항은 받지 않는다). */
  readonly unopenedAnswers?: number
}): InterviewIssueFacts {
  const carry = params.carryoverIssues ?? INTERVIEW_V0.carryoverIssues
  const target = monthIndex(params.issueMonth)
  const [a, b] = params.people
  const out: IssueRound[] = []
  let monthRounds = 0
  let openedInMonth = 0
  let carriedIn = 0
  const sorted = [...params.rounds].sort((x, y) => (x.periodStart < y.periodStart ? -1 : x.periodStart > y.periodStart ? 1 : x.id < y.id ? -1 : 1))
  for (const r of sorted) {
    const weekMonth = monthIndex(interviewWeekMonth(r.periodStart))
    if (weekMonth === target) monthRounds += 1
    if (r.status !== 'revealed' || r.revealedAt === null) continue
    const printMonth = Math.max(weekMonth, monthIndex(kstDate(r.revealedAt).slice(0, 7)))
    if (printMonth !== target || printMonth - weekMonth > carry) continue
    if (weekMonth === target) openedInMonth += 1
    const order: InterviewQuestionRef[] = ['q1', 'q2', 'q3', 'q4']
    const questions = order
      .map((ref) => r.questions.find((q) => q.ref === ref))
      .filter((q): q is RoundQuestion => q !== undefined)
      .map((q) => {
        const of = (userId: string) => r.answers.find((x) => x.userId === userId && x.ref === q.ref)
        const xa = of(a)
        const xb = of(b)
        if (!xa?.own || !xb?.own) return null   // 둘 다 자기 답을 쓴 문항만
        return {
          ref: q.ref,
          text: q.text,
          basis: q.basis,
          answers: [
            { name: params.names[0], own: xa.own, predicted: xa.predicted ?? null },
            { name: params.names[1], own: xb.own, predicted: xb.predicted ?? null },
          ] as const,
        }
      })
      .filter((q): q is NonNullable<typeof q> => q !== null)
    if (questions.length === 0) continue
    const carried = weekMonth < target
    if (carried) carriedIn += 1
    out.push({ label: interviewWeekLabel(r.periodStart), periodStart: r.periodStart, carried, questions })
  }
  const own = out.flatMap((r) => r.questions.flatMap((q) => q.answers.flatMap((x) => [x.own, x.predicted]))).filter((t) => t !== null && t !== '').length
  return {
    rounds: out,
    counts: { monthRounds, openedInMonth, printed: out.length, carriedIn, ...(params.unopenedAnswers === undefined ? {} : { answersCollected: own + params.unopenedAnswers }) },
  }
}

/** 답 · 짐작 입력 검사(앱 · 시험 공용) - 앞뒤 공백을 뺀 1~150자. 원문은 바꾸지 않는다(검사만). */
export function interviewAnswerOk(text: string): boolean {
  const n = Array.from(text.trim()).length
  return n >= 1 && Array.from(text).length <= INTERVIEW_V0.answerMaxChars
}

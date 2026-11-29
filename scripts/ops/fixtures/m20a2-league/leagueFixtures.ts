/**
 * 2.0-A2 연애리그 시험 · 견본 fixture(`scripts/ops/fixtures/m20a2-league/` - `__tests__` 밖이라 jest가 시험으로 돌리지 않는다) - **합성만**(손으로 만든 대화 유형 · 실제 원문 0). 위임 `m20-a2` ⑨-3(R159-4: 견본 입력을 저장소에 남긴다).
 *
 * - `LEAGUE_PEOPLE`: 합성 두 사람(렌더 fixture `render/tests/fixtures.py`의 이름과 같다 - test-세준 · test-서영).
 * - `SAMPLE_DIALOGUE_TYPES`: ⑨ 견본 표의 입력 - 대화 유형 6개의 **주간 지표**(먼저 말 건 비율 · 답한 간격 중앙값 · 주고받기 비율).
 *   같은 값을 1~4주 반복해 "관측 주 수"에 따른 움직임을 본다.
 * - `septemberEvents`: 렌더 견본용 합성 채팅(2026년 9월 · 채팅 주 4주 / 1주).
 */

import type { ChatEvent } from '../../../../src/engine/chatMetrics'
import type { PersonProfile } from '../../../../src/engine/coupleProfile'
import type { LeaguePersonInput, WeekObservationInput } from '../../../../src/engine/leagueSeason'

export const PERSON_A_ID = 'u-league-a'
export const PERSON_B_ID = 'u-league-b'
export const PEOPLE: readonly [string, string] = [PERSON_A_ID, PERSON_B_ID]

export const PROFILE_A: PersonProfile = {
  userId: PERSON_A_ID,
  name: 'test-세준',
  labelKo: null,
  enneagramCore: 7,
  mbti: 'ENFP',
  bigFive: { o: 60, c: 70, e: 80, a: 50, n: 40 },
  sternberg: { intimacy: 70, passion: 60, commitment: 80 },
  attachAnxiety: 50,
  attachAvoidance: 20,
  attachment: 'secure',
  q1: 'A',
  q2: 'B',
}

export const PROFILE_B: PersonProfile = {
  userId: PERSON_B_ID,
  name: 'test-서영',
  labelKo: null,
  enneagramCore: 5,
  mbti: 'INTP',
  bigFive: { o: 55, c: 40, e: 20, a: 50, n: 45 },
  sternberg: { intimacy: 70, passion: 30, commitment: 60 },
  attachAnxiety: 20,
  attachAvoidance: 85,
  attachment: 'avoidant',
  q1: 'C',
  q2: 'A',
}

export const LEAGUE_PEOPLE: readonly [LeaguePersonInput, LeaguePersonInput] = [
  { name: PROFILE_A.name, profile: PROFILE_A, q1: 'A', q2: 'B' },
  { name: PROFILE_B.name, profile: PROFILE_B, q1: 'C', q2: 'A' },
]

/** 한 주의 지표 - 먼저 말 건 비율(a) · 두 사람 합친 답장 간격 중앙값(초 - R161-3 EMP는 두 사람 공통 값) · 주고받기 비율. */
function week(initA: number, replyAll: number, turn: number): WeekObservationInput {
  return { chatWeek: true, initiator: { a: initA, b: Math.round((1 - initA) * 10000) / 10000 }, replyMedianAll: replyAll, turnTaking: turn }
}

/** ⑨ 견본 표 입력 - 대화 유형 6개(손으로 만든 값 · 원문 0). `weekly` = 한 주의 지표(같은 값을 n주 반복). */
export const SAMPLE_DIALOGUE_TYPES: readonly { readonly id: string; readonly label: string; readonly weekly: WeekObservationInput }[] = [
  { id: 'T1', label: '고르게 주고받음 · 답장 2분 안팎', weekly: week(0.5, 135, 0.55) },
  { id: 'T2', label: '세준이 먼저 거는 편 · 답장 5분', weekly: week(0.75, 300, 0.45) },
  { id: 'T3', label: '느린 답장(1시간 15분) · 긴 대화', weekly: week(0.5, 4500, 0.35) },
  { id: 'T4', label: '빠른 짧은 주고받기(35초)', weekly: week(0.4, 35, 0.7) },
  { id: 'T5', label: '드문 대화 · 답장 2시간 15분', weekly: week(0.6, 8100, 0.25) },
  { id: 'T6', label: '서영이 먼저 거는 편 · 한쪽 몰아 말함', weekly: week(0.3, 120, 0.3) },
]

/** 채팅이 없는 주. */
export const NO_CHAT_WEEK: WeekObservationInput = { chatWeek: false, initiator: null, replyMedianAll: null, turnTaking: null }

// ---------------------------------------------------------------------------
// 렌더 견본용 합성 채팅(2026년 9월)
// ---------------------------------------------------------------------------

/** 합성 문장(원문 0 · 사람 0). 길이 60자 안 · 다툼 · 화해 맥락 0. */
const LINES = [
  '점심 뭐 먹었어?',
  '김밥이랑 라면 먹었어 🍜',
  '퇴근하고 산책 갈래?',
  '좋아 한강 쪽으로 가자',
  '오늘 회의가 길어서 이제 끝났어',
  '고생했어 천천히 와',
  '주말에 새로 생긴 빵집 가 보자',
  '거기 소금빵 맛있대 🥐',
  '비 온다니까 우산 챙겨',
  '응 고마워 너도 챙겨',
] as const

const KST = '+09:00'

/** 9월 `day`일 0시(KST)부터 `minutes`분 뒤의 KST 시각(하루를 넘으면 다음 날로). */
function at(day: number, minutes: number): string {
  const total = (day - 1) * 1440 + minutes
  const d = Math.floor(total / 1440) + 1
  const rest = total % 1440
  const h = Math.floor(rest / 60)
  const m = rest % 60
  return `2026-09-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00${KST}`
}

/**
 * 하루에 대화 묶음 2개(첫 묶음 오전 9시 · 둘째 묶음은 첫 묶음 끝에서 6시간 30분 뒤 - 6시간 넘게 떨어짐). 묶음마다 메시지 `perSession`개를
 * 번갈아(첫 사람은 날짜로 정함), 답장 간격은 답하는 사람별 `gapA` · `gapB`분.
 */
export function septemberEvents(chatDays: readonly number[], opts: { perSession?: number; gapA?: number; gapB?: number } = {}): ChatEvent[] {
  const per = opts.perSession ?? 4
  const gap = { a: opts.gapA ?? 2, b: opts.gapB ?? 5 }
  const out: ChatEvent[] = []
  let n = 0
  for (const day of chatDays) {
    let next = 540
    for (const s of [0, 1]) {
      let who: 'a' | 'b' = (day + s) % 3 === 0 ? 'b' : 'a'
      let t = next
      for (let i = 0; i < per; i += 1) {
        const id = `m-${String(day).padStart(2, '0')}-${s}-${i}`
        out.push({ id, senderId: who === 'a' ? PERSON_A_ID : PERSON_B_ID, sentAt: at(day, t), kind: 'text', text: LINES[n % LINES.length] })
        n += 1
        who = who === 'a' ? 'b' : 'a'
        if (i < per - 1) t += gap[who]
      }
      next = t + 390
    }
  }
  return out
}

/** 채팅 주 4주(9월 1 · 2 · 3 · 4주차에 이틀씩) · 1주(1주차만). 9월 2026: 1일 화요일 → 1주차 1~6일 · 2주차 7~13일 · 3주차 14~20일 · 4주차 21~30일. */
export const CHAT_DAYS_FOUR_WEEKS: readonly number[] = [2, 4, 8, 10, 15, 17, 22, 24]
export const CHAT_DAYS_ONE_WEEK: readonly number[] = [2, 4]

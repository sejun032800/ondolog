/**
 * 2.0-C 특별 게스트 결정론 규칙 — 순수 함수(위임 `m20-c` · R157-8 b · e · f · R165-7 · MASTER 17-8).
 * DB 짝: `supabase/migrations/20261201120000_m20c_outside.sql` `guest_expires_at` · `guest_text_filtered` · `fn_guest_receive`
 * (시험 `__tests__/db/guestOutside20c.test.ts`가 같은 입력으로 대조 · 금칙어 목록도 문자열째 대조).
 * Date 객체 · 시계 0(엔진 결정론 규칙) - 시각은 ISO 문자열로 받는다.
 */

/** 링크 한 개당 받는 글 수(R157-8 f) · 닉네임 · 질문마다 답 · 커플 질문 글자 수. */
export const GUEST_LIMITS = { maxResponses: 10, nickname: 20, answer: 100, customQuestion: 60, expiresDays: 7 } as const

/** 고정 질문 G1 · G2(R157-9 승인본 `docs/magazine-2-0/interview-question-pool-r157.md` 125 · 126줄). */
export const GUEST_FIXED_QUESTIONS = {
  G1: '두 사람을 처음 함께 봤을 때 어땠어요?',
  G2: '두 사람 하면 떠오르는 장면이 있나요?',
} as const
export type GuestQuestionCode = keyof typeof GUEST_FIXED_QUESTIONS

/** 커플 질문 칸 안내(MASTER 17-8 "답하는 분이 부담 없이 쓸 수 있는 질문이 좋습니다" · 앱 해요체). */
export const GUEST_CUSTOM_QUESTION_HINT = '답하는 분이 부담 없이 쓸 수 있는 질문이 좋아요'

/**
 * 결정론 금칙어(LLM 0). 보통 글에도 들어가는 낱말은 넣지 않는다(걸리면 커플 목록에서 아예 빠지므로 - R165-7).
 * 최종 판단은 두 사람의 승인. DB `guest_text_filtered`의 배열과 순서까지 같다(시험).
 */
export const GUEST_BLOCKED_WORDS = [
  '씨발', '시발', '씨바', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '븅신', '좆', 'ㅈㄹ', '지랄', '개새끼', '개색기', '개새기',
  '미친놈', '미친년', '썅', '엿먹', '니애미', '느금', '창녀',
  '한남충', '김치녀', '된장녀', '맘충', '틀딱', '급식충', '흑형', '짱깨', '쪽바리', '장애새끼',
  'fuck', 'shit', 'bitch',
] as const

/** 비교용 정규화 - 소문자 · 글자(숫자 · 영문 · 한글 음절 · 자모) 밖은 지움(DB regexp_replace와 같은 범위). */
export function guestNormalize(text: string | null | undefined): string {
  return (text ?? '').toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '')
}

export function guestTextFiltered(text: string | null | undefined): boolean {
  const t = guestNormalize(text)
  return GUEST_BLOCKED_WORDS.some((w) => t.includes(w))
}

// ── 시각(KST = UTC+9 · 일광 절약 없음) ─────────────────────────────────────────────────────────

const MS_DAY = 86_400_000
const KST_MS = 9 * 3_600_000

function parseIsoMs(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/.exec(iso)
  if (m === null) throw new RangeError(`시각은 UTC ISO('…Z')여야 한다 (${iso})`)
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), Number((m[7] ?? '0').padEnd(3, '0')))
}

function isoOf(ms: number): string {
  // 엔진 규칙: Date 객체를 만들지 않는다 - 날짜 계산은 정수로
  const days = Math.floor(ms / MS_DAY)
  const rest = ms - days * MS_DAY
  const [y, mo, d] = civil(days)
  const hh = Math.floor(rest / 3_600_000)
  const mm = Math.floor((rest % 3_600_000) / 60_000)
  const ss = Math.floor((rest % 60_000) / 1000)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${y}-${p(mo)}-${p(d)}T${p(hh)}:${p(mm)}:${p(ss)}Z`
}

function civil(n: number): [number, number, number] {
  const z = n + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1
  const m = mp < 10 ? mp + 3 : mp - 9
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d]
}

/** 만료 = min(만든 시각 + 7일, 만든 달(KST)의 다음 달 1일 0시 KST)(R157-8 b). 입력 · 출력 = UTC ISO(초까지). */
export function guestExpiresAt(createdIsoUtc: string): string {
  const created = parseIsoMs(createdIsoUtc)
  const [y, m] = civil(Math.floor((created + KST_MS) / MS_DAY))
  const nextMonthStartKst = Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) - KST_MS
  return isoOf(Math.min(created + GUEST_LIMITS.expiresDays * MS_DAY, nextMonthStartKst))
}

/** 화면에 보이는 "닫히는 날"(KST 날짜 'YYYY-MM-DD') = 만료 시각 바로 전 날짜(그달 말 만료면 그달 마지막 날 - DB `closesOn`과 같음). */
export function guestClosesOn(expiresIsoUtc: string): string {
  return isoOf(parseIsoMs(expiresIsoUtc) - 1 + KST_MS).slice(0, 10)
}

/** 기념일 이름 - 연 단위 "n주년" · 100일 단위 "n일"(DB `milestoneLabel`과 같음). */
export function guestMilestoneLabel(type: 'days' | 'years', days: number): string {
  return type === 'years' ? `${days / 365}주년` : `${days}일`
}

// ── 지면 재료(두 사람 모두 승인한 글만) ────────────────────────────────────────────────────────

export interface GuestResponseRow {
  readonly nickname: string
  readonly answer_g1: string | null
  readonly answer_g2: string | null
  readonly answer_custom: string | null
  readonly filtered: boolean
  readonly approved_by_a: boolean
  readonly approved_by_b: boolean
  readonly responded_at: string
}

export interface GuestInviteRow {
  readonly milestone_type: 'days' | 'years'
  readonly milestone_days: number
  readonly milestone_date: string
  readonly question_codes: readonly string[]
  readonly custom_question: string | null
}

export interface GuestPagePayload {
  readonly milestone: { readonly label: string; readonly date: string }
  /** 지면 질문 순서(①②③) - G1 · G2 · 커플 질문 중 초대에 있는 것. */
  readonly questions: readonly { readonly ref: 'g1' | 'g2' | 'custom'; readonly text: string }[]
  /** 한 사람의 글 - answers[i]는 questions[i]의 답(없으면 빈 글자 - 지면에서 줄째 빠짐). 원문 그대로. */
  readonly responses: readonly { readonly nickname: string; readonly answers: readonly { readonly text: string }[] }[]
  /** 실린 글을 쓴 사람 수(= responses 길이 · 사실 대조). */
  readonly responderCount: number
}

/**
 * 특별 게스트 지면 재료. 두 사람 모두 승인 · 금칙어 아님만 · 답한 시각 순(같으면 닉네임 순). 하나도 없으면 null(열린 달 재료 없음 → 빠짐 한 줄).
 * 원문을 자르거나 고치지 않는다(R29-3).
 */
export function guestPagePayload(invites: readonly GuestInviteRow[], responsesByInvite: readonly (readonly GuestResponseRow[])[]): GuestPagePayload | null {
  // 그달 링크가 여럿(무효화 뒤 다시 만듦)이면 질문이 다를 수 있다 - 지면은 마지막 링크의 질문 틀로, 그 질문에 맞는 답만 싣는다.
  if (invites.length === 0) return null
  const last = invites[invites.length - 1]
  const questions: { ref: 'g1' | 'g2' | 'custom'; text: string }[] = []
  if (last.question_codes.includes('G1')) questions.push({ ref: 'g1', text: GUEST_FIXED_QUESTIONS.G1 })
  if (last.question_codes.includes('G2')) questions.push({ ref: 'g2', text: GUEST_FIXED_QUESTIONS.G2 })
  if (last.custom_question !== null) questions.push({ ref: 'custom', text: last.custom_question })
  const all: GuestResponseRow[] = []
  invites.forEach((inv, i) => {
    for (const r of responsesByInvite[i] ?? []) {
      // 다른 링크의 커플 질문은 문장이 다를 수 있다 - 같은 문장일 때만 그 답을 싣는다
      if (r.answer_custom !== null && inv.custom_question !== last.custom_question) all.push({ ...r, answer_custom: null })
      else all.push(r)
    }
  })
  const picked = all
    .filter((r) => !r.filtered && r.approved_by_a && r.approved_by_b)
    .map((r) => ({ r, answers: questions.map((q) => ({ text: (q.ref === 'g1' ? r.answer_g1 : q.ref === 'g2' ? r.answer_g2 : r.answer_custom) ?? '' })) }))
    .filter((x) => x.answers.some((a) => a.text !== ''))
    .sort((x, y) => (x.r.responded_at < y.r.responded_at ? -1 : x.r.responded_at > y.r.responded_at ? 1 : x.r.nickname < y.r.nickname ? -1 : x.r.nickname > y.r.nickname ? 1 : 0))
  if (picked.length === 0) return null
  return {
    milestone: { label: guestMilestoneLabel(last.milestone_type, last.milestone_days), date: last.milestone_date },
    questions,
    responses: picked.map((x) => ({ nickname: x.r.nickname, answers: x.answers })),
    responderCount: picked.length,
  }
}

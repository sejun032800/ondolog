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

/** 새 꼴(진술 · 2.0-NF)의 초대. `statement_*_text` = 첫 답 때 굳힌 문장(답이 없으면 null). */
export interface GuestStatementInviteRow extends GuestInviteRow {
  readonly form?: 'question' | 'statement'
  readonly statement_a?: string | null
  readonly statement_b?: string | null
  readonly statement_b_who?: string | null
  readonly statement_c?: string | null
  readonly statement_a_text?: string | null
  readonly statement_b_text?: string | null
  readonly statement_c_text?: string | null
}

export interface GuestReplyPartRow {
  readonly part: 'A' | 'B' | 'C' | 'cheer'
  readonly position: number | null
  readonly body: string | null
  readonly approved_by_a: boolean
  readonly approved_by_b: boolean
}

export interface GuestReplyRow {
  readonly id: string
  readonly nickname: string
  readonly relation: string | null
  readonly filtered: boolean
  readonly responded_at: string
  readonly parts: readonly GuestReplyPartRow[]
}

export interface GuestPagePayload {
  readonly milestone: { readonly label: string; readonly date: string }
  /** 지면 질문 순서(①②③) - G1 · G2 · 커플 질문 중 초대에 있는 것. */
  readonly questions: readonly { readonly ref: 'g1' | 'g2' | 'custom' | 'a' | 'b' | 'c'; readonly text: string; readonly seq?: number; readonly statement?: string }[]
  /** 한 사람의 글 - answers[i]는 questions[i]의 답(없으면 빈 글자 - 지면에서 줄째 빠짐). 원문 그대로. */
  readonly responses: readonly {
    readonly nickname: string
    /** 새 꼴만 - 적은 사람만. */
    readonly relation?: string
    /** 새 꼴: `position` 0(O 그렇다) ~ 6(X 아니다) · 두 사람 모두 승인하지 않은 묶음은 null(이름표 0) + 빈 글자. */
    readonly answers: readonly { readonly text: string; readonly position?: number | null }[]
  }[]
  /** 새 꼴의 응원(승인된 것만 · 보낸 차례). `author` = "관계 닉네임"(관계가 없으면 닉네임). 옛 꼴에는 칸 없음. */
  readonly cheers?: readonly { readonly message: string; readonly author: string }[]
  /** 실린 글을 쓴 사람 수(옛 꼴 = responses 길이). 새 꼴은 묶음이나 응원이 하나라도 실린 사람 수(응원만 실린 사람 포함). */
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

const STATEMENT_PARTS = [
  { part: 'A', ref: 'a' },
  { part: 'B', ref: 'b' },
  { part: 'C', ref: 'c' },
] as const

const statementKey = (i: GuestStatementInviteRow): string => [i.statement_a, i.statement_b, i.statement_b_who, i.statement_c].join('|')

/**
 * 새 꼴(진술)의 지면 재료(2.0-NF ② · R197-7 · R208-2). 두 사람 모두 승인한 묶음만 - 승인 안 된 묶음은 글도 칸(O—X 이름표)도 0.
 * 싣는 차례 = 답을 보낸 차례(서버 시각 `responded_at`, 같으면 id) - 세 문장과 응원이 모두 같은 차례이고 렌더러는 다시 섞지 않는다.
 * 승인된 묶음이 0인 문장은 빼고 `seq`를 1부터 다시 센다. 셋 다 0이면 null(응원만으로는 싣지 않는다 - 지금 빠짐 규칙).
 * 그달 링크가 여럿이면 고른 답이 있는 마지막 링크의 문장으로, 같은 문장 셋을 쓴 링크의 답만 함께 싣는다(문장이 다르면 다른 물음의 답이다).
 */
export function guestStatementPagePayload(
  invites: readonly GuestStatementInviteRow[],
  repliesByInvite: readonly (readonly GuestReplyRow[])[],
): GuestPagePayload | null {
  const both = (p: GuestReplyPartRow): boolean => p.approved_by_a && p.approved_by_b
  const answered = invites
    .map((inv, i) => ({ inv, replies: (repliesByInvite[i] ?? []).filter((r) => !r.filtered) }))
    .filter((x) => x.inv.statement_a_text != null && x.inv.statement_b_text != null && x.inv.statement_c_text != null)
    .filter((x) => x.replies.some((r) => r.parts.some((p) => p.part !== 'cheer' && both(p))))
  const last = answered[answered.length - 1]
  if (last === undefined) return null
  const texts = [last.inv.statement_a_text, last.inv.statement_b_text, last.inv.statement_c_text] as string[]
  const people = answered
    .filter((x) => statementKey(x.inv) === statementKey(last.inv))
    .flatMap((x) => x.replies)
    .map((r) => ({ r, parts: r.parts.filter(both) }))
    .filter((x) => x.parts.length > 0)
    .sort((x, y) => (x.r.responded_at < y.r.responded_at ? -1 : x.r.responded_at > y.r.responded_at ? 1 : x.r.id < y.r.id ? -1 : x.r.id > y.r.id ? 1 : 0))
  const shown = STATEMENT_PARTS.map((s, i) => ({ ...s, text: texts[i] })).filter((s) => people.some((x) => x.parts.some((p) => p.part === s.part)))
  if (shown.length === 0) return null
  const relationOf = (r: GuestReplyRow): string | null => (r.relation !== null && r.relation.trim() !== '' ? r.relation : null)
  return {
    milestone: { label: guestMilestoneLabel(last.inv.milestone_type, last.inv.milestone_days), date: last.inv.milestone_date },
    questions: shown.map((s, i) => ({ ref: s.ref, text: s.text, seq: i + 1, statement: s.text })),
    responses: people
      .filter((x) => x.parts.some((p) => p.part !== 'cheer'))
      .map((x) => {
        const relation = relationOf(x.r)
        return {
          nickname: x.r.nickname,
          ...(relation === null ? {} : { relation }),
          answers: shown.map((s) => {
            const p = x.parts.find((q) => q.part === s.part)
            return { text: p?.body ?? '', position: p?.position ?? null }
          }),
        }
      }),
    cheers: people.flatMap((x) =>
      x.parts.filter((p) => p.part === 'cheer' && p.body !== null).map((p) => ({ message: p.body as string, author: [relationOf(x.r), x.r.nickname].filter((v) => v !== null).join(' ') })),
    ),
    responderCount: people.length,
  }
}

/**
 * 그달 게스트 지면 재료 하나 - 마지막 링크의 꼴을 먼저 보고, 그 꼴에 실을 것이 없으면 다른 꼴을 본다(고른 글이 조용히 사라지지 않게).
 * 옛 꼴만 있는 달은 `guestPagePayload`와 같은 값이다.
 */
export function guestIssuePayload(
  invites: readonly (GuestStatementInviteRow & { readonly id: string })[],
  responses: readonly (GuestResponseRow & { readonly invite_id: string })[],
  replies: readonly (GuestReplyRow & { readonly invite_id: string })[],
): GuestPagePayload | null {
  const statements = invites.filter((i) => i.form === 'statement')
  const questions = invites.filter((i) => i.form !== 'statement')
  const old = () => guestPagePayload(questions, questions.map((i) => responses.filter((r) => r.invite_id === i.id)))
  const next = () => guestStatementPagePayload(statements, statements.map((i) => replies.filter((r) => r.invite_id === i.id)))
  return invites[invites.length - 1]?.form === 'statement' ? next() ?? old() : old() ?? next()
}

/**
 * 두 사람 모두 고른 답 가운데 `payload`(그달 지면 재료)에 담기지 않은 수 - 발행 노트 "싣지 않은 것"이 센다(승인한 답이 말없이 빠지지 않게).
 * 담기지 않는 까닭은 셋: 문장이 다른 링크의 답 · 그달 쓰지 않은 꼴의 답 · 코너가 빠진 달의 응원. `textsLeft` = 글(응원 포함) · `marksLeft` = 글 없이 칸만 고른 답.
 * 수만 돌려준다(이름 · 글 0). 남은 것이 없으면 null.
 */
export function guestAnswersLeft(
  responses: readonly GuestResponseRow[],
  replies: readonly GuestReplyRow[],
  payload: GuestPagePayload | null,
): { readonly textsLeft: number; readonly marksLeft: number } | null {
  const filled = (t: string | null): boolean => t !== null && t !== ''
  let texts = 0
  let marks = 0
  for (const r of responses) {
    if (!r.filtered && r.approved_by_a && r.approved_by_b) texts += [r.answer_g1, r.answer_g2, r.answer_custom].filter(filled).length
  }
  for (const p of replies.flatMap((r) => (r.filtered ? [] : r.parts))) {
    if (!p.approved_by_a || !p.approved_by_b) continue
    if (filled(p.body)) texts += 1
    else if (p.part !== 'cheer') marks += 1
  }
  for (const a of payload?.responses.flatMap((r) => r.answers) ?? []) {
    if (a.text !== '') texts -= 1
    else if (typeof a.position === 'number') marks -= 1
  }
  texts -= payload?.cheers?.length ?? 0
  return texts > 0 || marks > 0 ? { textsLeft: Math.max(0, texts), marksLeft: Math.max(0, marks) } : null
}

/**
 * 두 사람 모두의 승인을 받지 못한 **글**이 하나라도 있는가(걸러진 글도 든다 - 지면에 실리지 않은 것은 같다) - ink 22쪽이 "모두 실었습니다"라고 말해도 되는지 가른다(R216-5).
 * 참 · 거짓 하나만 돌려준다 - 누구의 글인지 · 몇 개인지는 남기지 않는다. 글 없이 칸만 고른 답은 글이 아니다.
 */
export function guestTextUnapproved(responses: readonly GuestResponseRow[], replies: readonly GuestReplyRow[]): boolean {
  const filled = (t: string | null): boolean => t !== null && t !== ''
  return (
    responses.some((r) => (r.filtered || !r.approved_by_a || !r.approved_by_b) && [r.answer_g1, r.answer_g2, r.answer_custom].some(filled)) ||
    replies.some((r) => r.parts.some((p) => filled(p.body) && (r.filtered || !p.approved_by_a || !p.approved_by_b)))
  )
}

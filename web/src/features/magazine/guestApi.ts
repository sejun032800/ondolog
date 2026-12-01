/**
 * 2.0-C 특별 게스트 - 앱 쪽 읽기 · 함수 부르기(위임 `m20-c` ② · 디자인 P01 ~ P03 · MASTER 17-8).
 *
 * - 표 직접 쓰기 0: 링크 만들기 `fn_guest_create_invite` · 즉시 무효화 `fn_guest_revoke` · 고르기 `fn_guest_approve`(내 칸만)만 부른다.
 * - 읽기: `guest_invites`(그 커플 · RLS) · `guest_responses`(그 커플 · 금칙어 글은 RLS가 빼 줌 - 앱은 보지 못한다).
 * - 게스트 링크 주소 = `VITE_GUEST_WEB_URL`(호스팅 주소 · `web/.env` - git 밖 · Proteur가 올리기 뒤 채움) + `#` + 토큰.
 *   토큰은 URL 조각(#) 뒤에만 - 서버 · 호스팅 로그에 남지 않게. 토큰을 로그 · 오류 기록에 싣지 않는다.
 * 새 표는 생성된 DB 형 밖이라 느슨한 형(`participationApi.ts` `LooseDb`와 같은 방식).
 */
import { relationshipMilestonesInMonth } from '@/engine/issueSupplements'
import { GUEST_FIXED_QUESTIONS, GUEST_LIMITS, guestClosesOn } from '@/engine/guest20c'
import type { LooseDb as Db } from './participationApi'

export interface GuestInviteView {
  id: string
  token: string
  milestoneDate: string
  milestoneLabel: string
  expiresAt: string
  /** 화면의 닫히는 날(KST 'YYYY-MM-DD'). */
  closesOn: string
  revoked: boolean
  questionCodes: string[]
  customQuestion: string | null
}

export interface GuestResponseView {
  id: string
  nickname: string
  /** 초대의 질문 차례(①②③)대로 - 답하지 않은 질문은 빈 글자. */
  answers: { question: string; text: string }[]
  mine: boolean
  partner: boolean
  respondedAt: string
}

/** 이번 달(KST)의 관계 기념일(첫째) - 부록 달력 · 다음 달과 같은 함수. 없으면 null(생일 0). */
export function monthMilestone(start: string | null, nowMs: number): { date: string; label: string } | null {
  const k = new Date(nowMs + 9 * 3_600_000)
  const month = `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, '0')}`
  return relationshipMilestonesInMonth(start, month)[0] ?? null
}

/** 다음 기념일이 있는 달(최대 13달 앞까지) - 대기 이유 줄. 없으면 null. */
export function nextMilestoneMonth(start: string | null, nowMs: number): number | null {
  const k = new Date(nowMs + 9 * 3_600_000)
  for (let i = 1; i <= 13; i++) {
    const d = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + i, 1))
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    if (relationshipMilestonesInMonth(start, month).length > 0) return d.getUTCMonth() + 1
  }
  return null
}

/** 게스트 웹 주소(+ `#` 토큰). 호스팅 주소가 없으면 null(화면이 "아직 정해지지 않음"). */
export function guestLink(token: string, env: Record<string, unknown> = import.meta.env as Record<string, unknown>): string | null {
  const base = typeof env.VITE_GUEST_WEB_URL === 'string' ? env.VITE_GUEST_WEB_URL.trim() : ''
  if (!/^https:\/\/[^\s#?]+$/.test(base)) return null
  return `${base.replace(/\/+$/, '')}/#${token}`
}

/** 화면에 보이는 링크 줄(가운데 줄임 - 토큰 전체를 화면에 찍지 않는다 · 디자인 P02 `…/g/7Kp2…wQ`). */
export function shortLink(link: string): string {
  const [base, token] = link.split('#')
  return token ? `${base.replace(/^https:\/\//, '')}#${token.slice(0, 4)}…${token.slice(-2)}` : link
}

function inviteView(r: Record<string, unknown>): GuestInviteView {
  const days = Number(r.milestone_days)
  const expiresIso = new Date(String(r.expires_at)).toISOString().replace(/\.\d{3}Z$/, 'Z')
  return {
    id: String(r.id), token: String(r.token), milestoneDate: String(r.milestone_date).slice(0, 10),
    milestoneLabel: r.milestone_type === 'years' ? `${days / 365}주년` : `${days}일`,
    expiresAt: expiresIso, closesOn: guestClosesOn(expiresIso), revoked: r.revoked_at !== null && r.revoked_at !== undefined,
    questionCodes: (r.question_codes as string[] | null) ?? [], customQuestion: (r.custom_question as string | null) ?? null,
  }
}

/** 이번 달 링크(마지막 것) - 없으면 null. 열림 = 무효화 전 · 만료 전. */
export async function loadMonthInvite(db: Db, coupleId: string, monthStart: string, monthEnd: string): Promise<GuestInviteView | null> {
  const { data, error } = await db.from('guest_invites').select('id, token, milestone_type, milestone_days, milestone_date, question_codes, custom_question, expires_at, revoked_at, created_at')
    .eq('couple_id', coupleId).gte('milestone_date', monthStart).lte('milestone_date', monthEnd).order('created_at', { ascending: false }).limit(1)
  if (error) throw new Error('guest_load')
  const r = ((data ?? []) as Record<string, unknown>[])[0]
  return r ? inviteView(r) : null
}

export function inviteOpen(inv: GuestInviteView | null, nowMs: number): boolean {
  return inv !== null && !inv.revoked && Date.parse(inv.expiresAt) > nowMs
}

/** 받은 글(금칙어 글은 RLS가 뺌). 내 칸 · 상대 칸은 내가 user_a인지로 가른다. */
export async function loadResponses(db: Db, inv: GuestInviteView, iAmA: boolean): Promise<GuestResponseView[]> {
  const { data, error } = await db.from('guest_responses').select('id, nickname, answer_g1, answer_g2, answer_custom, approved_by_a, approved_by_b, responded_at')
    .eq('invite_id', inv.id).order('responded_at', { ascending: true })
  if (error) throw new Error('guest_responses')
  const qs = questionsOf(inv)
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id), nickname: String(r.nickname), respondedAt: String(r.responded_at),
    answers: qs.map((q) => ({ question: q.text, text: String((q.ref === 'g1' ? r.answer_g1 : q.ref === 'g2' ? r.answer_g2 : r.answer_custom) ?? '') })),
    mine: (iAmA ? r.approved_by_a : r.approved_by_b) === true,
    partner: (iAmA ? r.approved_by_b : r.approved_by_a) === true,
  }))
}

export function questionsOf(inv: Pick<GuestInviteView, 'questionCodes' | 'customQuestion'>): { ref: 'g1' | 'g2' | 'custom'; text: string }[] {
  const out: { ref: 'g1' | 'g2' | 'custom'; text: string }[] = []
  if (inv.questionCodes.includes('G1')) out.push({ ref: 'g1', text: GUEST_FIXED_QUESTIONS.G1 })
  if (inv.questionCodes.includes('G2')) out.push({ ref: 'g2', text: GUEST_FIXED_QUESTIONS.G2 })
  if (inv.customQuestion) out.push({ ref: 'custom', text: inv.customQuestion })
  return out
}

export async function createInvite(db: Db, codes: string[], custom: string | null): Promise<void> {
  const text = custom?.trim() ?? ''
  if (Array.from(text).length > GUEST_LIMITS.customQuestion) throw new Error('guest_custom_long')
  const { error } = await db.rpc('fn_guest_create_invite', { p_question_codes: codes, p_custom_question: text === '' ? null : text })
  if (error) throw new Error('guest_create')
}

export async function revokeInvite(db: Db, inviteId: string): Promise<void> {
  const { error } = await db.rpc('fn_guest_revoke', { p_invite_id: inviteId })
  if (error) throw new Error('guest_revoke')
}

export async function setApproval(db: Db, responseId: string, approve: boolean): Promise<void> {
  const { error } = await db.rpc('fn_guest_approve', { p_response_id: responseId, p_approve: approve })
  if (error) throw new Error('guest_approve')
}

/** 내가 커플 행의 user_a인가(승인 칸을 가르려고). */
export async function iAmUserA(db: Db, coupleId: string, me: string): Promise<boolean> {
  const { data, error } = await db.from('couples').select('user_a_id').eq('id', coupleId).maybeSingle()
  if (error || !data) throw new Error('guest_couple')
  return (data as { user_a_id: string | null }).user_a_id === me
}

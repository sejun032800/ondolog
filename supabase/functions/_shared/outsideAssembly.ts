/**
 * 2.0-C 입력 조립 덧붙임 - 특별 게스트 · 어깨너머 · 협찬이 호 생성 때 읽는 재료(위임 `m20-c` ② ③ ⑤ ⑧). 읽기 전용 · 같은 조회 클라이언트(service_role).
 *
 * - `guest_invites`(커플 · 기념일 날짜가 호의 기간 안) → `guest_responses`(그 초대). **두 사람 모두 고른 글만 지면**에 싣는 고르기는 엔진
 *   (`src/engine/guest20c.ts` `guestPagePayload`)이 한다 - 여기서는 행을 그대로 넘긴다(금칙어 · 미승인 포함 - 엔진이 뺀다).
 * - `over_shoulder_cells`(그달 · 커플 id 칸 0) - 집계는 운영 스크립트(`scripts/ops/overShoulderAggregate.ts`)가 호 생성 전에 돌린다.
 * - 새 꼴(2.0-NF · `form = 'statement'`)의 초대가 있으면 `guest_replies` → `guest_reply_parts`(승인 하나 = 한 행)도 읽는다. 승인 · 금칙어로 고르기는 역시 엔진.
 * - `sponsor_slots`(그달 · 자리 순서) - 커플 조건 없음(모든 커플 같은 지면 · 커플 데이터로 고르지 않음).
 * 다른 커플 행이 섞이면 던진다. 기존 조립(`inputAssembly.ts` · `extrasAssembly.ts` · `participationAssembly.ts`)은 고치지 않는다.
 */

import type { AssemblyRow, InputAssemblyClient } from './inputAssembly.ts'

export interface OutsideGuestInvite {
  readonly id: string
  readonly milestone_type: 'days' | 'years'
  readonly milestone_days: number
  readonly milestone_date: string
  readonly question_codes: readonly string[]
  readonly custom_question: string | null
  readonly created_at: string
  readonly form: 'question' | 'statement'
  readonly statement_a: string | null
  readonly statement_b: string | null
  readonly statement_b_who: string | null
  readonly statement_c: string | null
  readonly statement_a_text: string | null
  readonly statement_b_text: string | null
  readonly statement_c_text: string | null
}

/** 새 꼴의 답 - 한 사람(`src/engine/guest20c.ts` `GuestReplyRow` + 초대 id). */
export interface OutsideGuestReply {
  readonly id: string
  readonly invite_id: string
  readonly nickname: string
  readonly relation: string | null
  readonly filtered: boolean
  readonly responded_at: string
  readonly parts: readonly {
    readonly part: 'A' | 'B' | 'C' | 'cheer'
    readonly position: number | null
    readonly body: string | null
    readonly approved_by_a: boolean
    readonly approved_by_b: boolean
  }[]
}

export interface OutsideSponsor {
  readonly slot_no: number
  readonly label: string
  readonly brand: string
  readonly headline: string
  readonly body: string | null
  readonly image_path: string | null
  readonly name_en: string | null
  readonly category: string | null
  readonly area: string | null
  readonly benefit: string | null
  readonly logo_path: string | null
  readonly word_en: string | null
}

export interface OutsideGuestResponse {
  readonly invite_id: string
  readonly nickname: string
  readonly answer_g1: string | null
  readonly answer_g2: string | null
  readonly answer_custom: string | null
  readonly filtered: boolean
  readonly approved_by_a: boolean
  readonly approved_by_b: boolean
  readonly responded_at: string
}

export interface OutsideInput {
  readonly invites: readonly OutsideGuestInvite[]
  readonly responses: readonly OutsideGuestResponse[]
  readonly overShoulder: readonly { readonly metric: string; readonly cell: string; readonly couples: number; readonly value: number | null }[]
  /** 새 꼴의 답 - 보낸 차례(`responded_at`, 같으면 id). */
  readonly replies: readonly OutsideGuestReply[]
  /** 자리 순서(`slot_no`). 없으면 빈 배열. */
  readonly sponsors: readonly OutsideSponsor[]
}

async function read(q: PromiseLike<{ data: readonly AssemblyRow[] | null; error: { message: string } | null }>, table: string): Promise<readonly AssemblyRow[]> {
  const { data, error } = await q
  if (error !== null) throw new Error(`2.0-C 입력 조립: ${table} 조회 실패: ${error.message}`)
  return data ?? []
}

/** `periodStart` · `periodEnd`(포함) = 호의 기간(KST 날짜). `month` = 'YYYY-MM-01'. */
export async function assembleOutside(
  client: InputAssemblyClient,
  coupleId: string,
  periodStart: string,
  periodEndExclusive: string,
  month: string,
): Promise<OutsideInput> {
  const inv = await read(
    client.from('guest_invites').select('id, couple_id, milestone_type, milestone_days, milestone_date, question_codes, custom_question, created_at, form, statement_a, statement_b, statement_b_who, statement_c, statement_a_text, statement_b_text, statement_c_text')
      .eq('couple_id', coupleId).gte('milestone_date', periodStart).lt('milestone_date', periodEndExclusive).order('created_at', { ascending: true }),
    'guest_invites',
  )
  if (inv.some((r) => r.couple_id !== coupleId)) throw new Error('2.0-C 입력 조립: 다른 커플의 초대가 섞였다')
  const ids = inv.map((r) => String(r.id))
  const resp = ids.length === 0
    ? []
    : await read(
      client.from('guest_responses').select('invite_id, couple_id, nickname, answer_g1, answer_g2, answer_custom, filtered, approved_by_a, approved_by_b, responded_at')
        .eq('couple_id', coupleId).in('invite_id', ids).order('responded_at', { ascending: true }),
      'guest_responses',
    )
  if (resp.some((r) => r.couple_id !== coupleId)) throw new Error('2.0-C 입력 조립: 다른 커플의 게스트 글이 섞였다')
  const statementIds = inv.filter((r) => r.form === 'statement').map((r) => String(r.id))
  const replyRows = statementIds.length === 0
    ? []
    : await read(
      client.from('guest_replies').select('id, invite_id, couple_id, nickname, relation, filtered, responded_at')
        .eq('couple_id', coupleId).in('invite_id', statementIds).order('responded_at', { ascending: true }).order('id', { ascending: true }),
      'guest_replies',
    )
  const partRows = replyRows.length === 0
    ? []
    : await read(
      client.from('guest_reply_parts').select('id, reply_id, couple_id, part, position, body, approved_by_a, approved_by_b')
        .eq('couple_id', coupleId).in('reply_id', replyRows.map((r) => String(r.id))).order('part', { ascending: true }),
      'guest_reply_parts',
    )
  if ([...replyRows, ...partRows].some((r) => r.couple_id !== coupleId)) throw new Error('2.0-C 입력 조립: 다른 커플의 게스트 답이 섞였다')
  const text = (r: AssemblyRow, k: string): string | null => (typeof r[k] === 'string' ? (r[k] as string) : null)
  const cells = await read(client.from('over_shoulder_cells').select('metric, cell, couples, value').eq('period_month', month).order('metric', { ascending: true }), 'over_shoulder_cells')
  const slots = await read(client.from('sponsor_slots').select('slot_no, label, brand, headline, body, image_path, name_en, category, area, benefit, logo_path, word_en').eq('period_month', month).order('slot_no', { ascending: true }), 'sponsor_slots')
  return {
    invites: inv.map((r) => ({
      id: String(r.id), milestone_type: r.milestone_type as 'days' | 'years', milestone_days: Number(r.milestone_days), milestone_date: String(r.milestone_date).slice(0, 10),
      question_codes: (r.question_codes as string[] | null) ?? [], custom_question: (r.custom_question as string | null) ?? null, created_at: String(r.created_at),
      form: r.form === 'statement' ? 'statement' : 'question',
      statement_a: text(r, 'statement_a'), statement_b: text(r, 'statement_b'), statement_b_who: text(r, 'statement_b_who'), statement_c: text(r, 'statement_c'),
      statement_a_text: text(r, 'statement_a_text'), statement_b_text: text(r, 'statement_b_text'), statement_c_text: text(r, 'statement_c_text'),
    })),
    replies: replyRows.map((r) => ({
      id: String(r.id), invite_id: String(r.invite_id), nickname: String(r.nickname), relation: text(r, 'relation'), filtered: r.filtered === true, responded_at: String(r.responded_at),
      parts: partRows.filter((p) => p.reply_id === r.id).map((p) => ({
        part: p.part as OutsideGuestReply['parts'][number]['part'], position: typeof p.position === 'number' ? p.position : null, body: text(p, 'body'),
        approved_by_a: p.approved_by_a === true, approved_by_b: p.approved_by_b === true,
      })),
    })),
    responses: resp.map((r) => ({
      invite_id: String(r.invite_id), nickname: String(r.nickname), answer_g1: (r.answer_g1 as string | null) ?? null, answer_g2: (r.answer_g2 as string | null) ?? null,
      answer_custom: (r.answer_custom as string | null) ?? null, filtered: r.filtered === true, approved_by_a: r.approved_by_a === true, approved_by_b: r.approved_by_b === true,
      responded_at: String(r.responded_at),
    })),
    overShoulder: cells.map((r) => ({ metric: String(r.metric), cell: String(r.cell), couples: Number(r.couples), value: r.value === null || r.value === undefined ? null : Number(r.value) })),
    sponsors: slots.map((s) => ({
      slot_no: Number(s.slot_no ?? 1), label: String(s.label), brand: String(s.brand), headline: String(s.headline), body: text(s, 'body'), image_path: text(s, 'image_path'),
      name_en: text(s, 'name_en'), category: text(s, 'category'), area: text(s, 'area'), benefit: text(s, 'benefit'), logo_path: text(s, 'logo_path'), word_en: text(s, 'word_en'),
    })),
  }
}

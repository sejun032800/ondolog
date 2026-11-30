/**
 * 2.0-B 참여형 입력의 서버 길(위임 `m20-b` ④) - 우리 사이(인터뷰) · 각자의 하루(셋로그). 클라이언트(`Db`)를 인자로 받는 함수만 둔다.
 *
 * 우리 사이 - 공개 전 차단은 **DB가** 한다(RLS · 마이그레이션 `20261130120100_m20b_participation.sql`). 이 파일은
 *  - 이번 주 회차 열기 = `fn_interview_current_round`(없으면 만든다 · cron 0) · 회차 · 질문 · **내 답**만 읽는다.
 *    상대 답은 회차가 `revealed`일 때만 서버가 준다 - 공개 전에 상대 행을 묻는 질의 자체가 이 파일에 없다(`loadRevealedAnswers`는 공개 뒤에만 부른다).
 *  - 답 저장 = 내 행 넣기 · 고치기(열 권한: 답 · 짐작 두 칸만). 제출 = `fn_interview_submit`(두 사람 모두 제출하면 서버가 공개로 바꾼다).
 *  - 상대의 진행 여부를 알려 주는 값은 서버에도 화면에도 없다(디자인 L03 · 재촉 0).
 * 각자의 하루 - `data_entries.entry_type = 'setlog'` · 데이트 · 구간 0 · 사진 한 장 + 한 문장(60자, DB CHECK). 시각 = EXIF 촬영 시각, 없으면 남긴 시각.
 *   위치는 싣지 않는다(지금 앱은 GPS를 읽지도 보내지도 않는다 - `features/feed/photoPicker.ts` 머리말). 사진 올리기 · 경로는 피드와 같은 길(`entries` 버킷 · `entryStoragePath`).
 */
import { entryStoragePath } from '@/utils/dateRecord'
import { getSupabase } from '../../auth/client'

/**
 * 새 표(`interview_*`)는 생성된 DB 형 밖이라 느슨한 형으로 부른다(`push/pushCore.ts` `LooseDb`와 같은 방식 - 형 파일은 원격에서 다시 만들 때 따라온다).
 */
export type LooseDb = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  storage: { from: (bucket: string) => any }
}
export const looseDb = (): LooseDb | null => getSupabase() as unknown as LooseDb | null
type Db = LooseDb

export const ENTRIES_BUCKET = 'entries'
export const ANSWER_MAX = 150
export const SETLOG_TEXT_MAX = 60
export type QuestionRef = 'q1' | 'q2' | 'q3' | 'q4'
const REFS: readonly QuestionRef[] = ['q1', 'q2', 'q3', 'q4']

export interface RoundQuestion {
  ref: QuestionRef
  text: string
  /** Q4(AI) 근거 한 줄 - 고정 질문은 null. */
  basis: string | null
}
export interface MyAnswer {
  id: string
  ref: QuestionRef
  own: string | null
  predicted: string | null
  submittedAt: string | null
}
export interface InterviewRound {
  id: string
  coupleId: string
  periodStart: string
  status: 'open' | 'revealed'
  revealedAt: string | null
  questions: RoundQuestion[]
  mine: MyAnswer[]
}
export interface RevealedAnswer {
  userId: string
  ref: QuestionRef
  own: string | null
  predicted: string | null
}

function fail(what: string, error: { message?: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? 'unknown'}`)
}

/** 이번 주 회차 id(없으면 서버가 만든다). */
export async function openCurrentRound(db: Db): Promise<string> {
  const { data, error } = await db.rpc('fn_interview_current_round')
  if (error || typeof data !== 'string') fail('이번 주 회차를 열지 못했다', error)
  return data as string
}

/** 회차 · 질문 · 내 답(내 행만 - 상대 행은 묻지 않는다). */
export async function loadRound(db: Db, roundId: string, me: string): Promise<InterviewRound> {
  const r = await db.from('interview_rounds').select('id, couple_id, period_start, question_ids, generated_question, status, revealed_at').eq('id', roundId).single()
  if (r.error || !r.data) fail('회차를 읽지 못했다', r.error)
  const row = r.data as Record<string, unknown>
  const ids = (Array.isArray(row.question_ids) ? row.question_ids : []) as string[]
  const q = await db.from('interview_questions').select('id, text').in('id', ids)
  if (q.error) fail('질문을 읽지 못했다', q.error)
  const textOf = new Map(((q.data ?? []) as { id: string; text: string }[]).map((x) => [x.id, x.text]))
  const questions: RoundQuestion[] = ids.map((id, i) => ({ ref: REFS[i], text: textOf.get(id) ?? '', basis: null }))
  const g = row.generated_question as { text?: unknown; basis?: unknown } | null
  if (g && typeof g.text === 'string' && g.text !== '') questions.push({ ref: 'q4', text: g.text, basis: typeof g.basis === 'string' ? g.basis : null })
  const a = await db.from('interview_answers').select('id, question_ref, own_answer, predicted_partner_answer, submitted_at').eq('round_id', roundId).eq('user_id', me)
  if (a.error) fail('내 답을 읽지 못했다', a.error)
  const mine = ((a.data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: String(x.id), ref: x.question_ref as QuestionRef, own: (x.own_answer as string | null) ?? null,
    predicted: (x.predicted_partner_answer as string | null) ?? null, submittedAt: (x.submitted_at as string | null) ?? null,
  }))
  return {
    id: String(row.id), coupleId: String(row.couple_id), periodStart: String(row.period_start).slice(0, 10),
    status: row.status === 'revealed' ? 'revealed' : 'open', revealedAt: (row.revealed_at as string | null) ?? null, questions, mine,
  }
}

/** 공개 뒤에만 부른다 - 두 사람의 답(서버가 공개 전에는 상대 행을 주지 않는다). */
export async function loadRevealedAnswers(db: Db, roundId: string): Promise<RevealedAnswer[]> {
  const { data, error } = await db.from('interview_answers').select('user_id, question_ref, own_answer, predicted_partner_answer').eq('round_id', roundId)
  if (error) fail('답을 읽지 못했다', error)
  return ((data ?? []) as Record<string, unknown>[]).map((x) => ({
    userId: String(x.user_id), ref: x.question_ref as QuestionRef, own: (x.own_answer as string | null) ?? null, predicted: (x.predicted_partner_answer as string | null) ?? null,
  }))
}

/** 원문은 바꾸지 않는다 - 비었는지(앞뒤 공백만)만 본다. 비면 null로 저장(칸째 비움). */
export function answerValue(text: string): string | null {
  return text.trim() === '' ? null : text
}

/** 내 답 하나 저장 - 있으면 고치고 없으면 넣는다(열 권한상 upsert가 아니라 둘로 나눈다). */
export async function saveAnswer(
  db: Db,
  input: { roundId: string; coupleId: string; userId: string; ref: QuestionRef; own: string; predicted: string; existingId: string | null },
): Promise<void> {
  const own = answerValue(input.own)
  const predicted = answerValue(input.predicted)
  if (Array.from(input.own).length > ANSWER_MAX || Array.from(input.predicted).length > ANSWER_MAX) throw new Error('150자를 넘었다')
  if (input.existingId) {
    if (own === null && predicted === null) return   // 둘 다 비우기는 저장하지 않는다(행을 지우는 길은 없다)
    const { error } = await db.from('interview_answers').update({ own_answer: own, predicted_partner_answer: predicted }).eq('id', input.existingId)
    if (error) fail('답을 저장하지 못했다', error)
    return
  }
  if (own === null && predicted === null) return
  const { error } = await db.from('interview_answers').insert({
    round_id: input.roundId, couple_id: input.coupleId, user_id: input.userId, question_ref: input.ref, own_answer: own, predicted_partner_answer: predicted,
  })
  if (error) fail('답을 저장하지 못했다', error)
}

/** 제출 - 'revealed'면 두 사람의 답이 열렸다. 'open'이면 함께 열릴 때까지(상대 진행 여부는 알 수 없다). */
export async function submitRound(db: Db, roundId: string): Promise<'open' | 'revealed'> {
  const { data, error } = await db.rpc('fn_interview_submit', { p_round_id: roundId })
  if (error) fail('보내지 못했다', error)
  return data === 'revealed' ? 'revealed' : 'open'
}

// ---------------------------------------------------------------------------
// 각자의 하루
// ---------------------------------------------------------------------------

export interface SetlogItem {
  id: string
  authorId: string
  text: string
  at: string
}

/** 그달(KST [start, end)) 두 사람의 셋로그 - 최신 먼저. */
export async function loadMonthSetlogs(db: Db, coupleId: string, startIso: string, endIso: string): Promise<SetlogItem[]> {
  const { data, error } = await db
    .from('data_entries')
    .select('id, author_id, text_content, captured_at')
    .eq('couple_id', coupleId)
    .eq('entry_type', 'setlog')
    .is('deleted_at', null)
    .gte('captured_at', startIso)
    .lt('captured_at', endIso)
    .order('captured_at', { ascending: false })
  if (error) fail('각자의 하루를 읽지 못했다', error)
  return ((data ?? []) as Record<string, unknown>[]).map((x) => ({ id: String(x.id), authorId: String(x.author_id), text: String(x.text_content ?? ''), at: String(x.captured_at) }))
}

/** 그날(KST) 데이트 기록이 있는가 - 있으면 "함께한 하루에 담겨요" 안내(막지 않는다 · 17-7 "조건을 걸지 않는다"). */
export async function hasDateOn(db: Db, coupleId: string, day: string): Promise<boolean> {
  const { data, error } = await db.from('dates').select('id').eq('couple_id', coupleId).eq('date_on', day).is('deleted_at', null).limit(1)
  if (error) return false
  return (data ?? []).length > 0
}

export interface SetlogPhoto {
  uri: string
  ext: string
  mimeType: string | null
  width: number | null
  height: number | null
  byteSize: number | null
  capturedAt: string | null
}

/** 사진 한 장 + 한 문장 저장 - 사진을 먼저 올리고 행을 넣는다. 시각 = EXIF 촬영 시각, 없으면 지금. */
export async function saveSetlog(
  db: Db,
  input: { coupleId: string; userId: string; photo: SetlogPhoto; text: string },
  deps: { readBytes: (uri: string) => Promise<ArrayBuffer>; newId: () => string; now: () => Date },
): Promise<string> {
  if (input.text.trim() === '' || Array.from(input.text).length > SETLOG_TEXT_MAX) throw new Error('한 문장은 1~60자')
  const id = deps.newId()
  const path = entryStoragePath(input.coupleId, id, input.photo.ext)
  const bytes = await deps.readBytes(input.photo.uri)
  const up = await db.storage.from(ENTRIES_BUCKET).upload(path, bytes, { contentType: input.photo.mimeType ?? 'image/jpeg', upsert: false })
  if (up.error) fail('사진을 올리지 못했다', up.error)
  const { error } = await db.from('data_entries').insert({
    id,
    couple_id: input.coupleId,
    author_id: input.userId,
    date_id: null,
    date_stop_id: null,
    entry_type: 'setlog',
    storage_path: path,
    byte_size: input.photo.byteSize,
    width: input.photo.width,
    height: input.photo.height,
    text_content: input.text,
    captured_at: input.photo.capturedAt ?? deps.now().toISOString(),
  })
  if (error) fail('기록을 남기지 못했다', error)
  return id
}

// ---------------------------------------------------------------------------
// 알림 설정(2.0-B M8 · R163-3 · R163-5) - 저장만. 발송은 2.0-C.
// ---------------------------------------------------------------------------

/** 셋로그 매일 알림 - 행이 없으면 꺼짐(M8 `notification_settings.setlog default false`). */
export const DEFAULT_SETLOG_NOTIFY = false

export async function readSetlogNotify(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db.from('notification_settings').select('setlog').eq('user_id', userId).maybeSingle()
  if (error) fail('알림 설정을 읽지 못했다', error)
  return data ? (data as { setlog?: unknown }).setlog === true : DEFAULT_SETLOG_NOTIFY
}

/** 이 칸만 고친다 - 다른 알림 칸(messages · changes)은 보내지 않는다(행이 없으면 그 칸들은 서버 기본값). */
export async function saveSetlogNotify(db: Db, userId: string, on: boolean): Promise<void> {
  const { error } = await db.from('notification_settings').upsert({ user_id: userId, setlog: on }, { onConflict: 'user_id' })
  if (error) fail('알림 설정을 저장하지 못했다', error)
}

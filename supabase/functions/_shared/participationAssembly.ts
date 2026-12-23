/**
 * 2.0-B 입력 조립 덧붙임 - 각자의 하루(셋로그) · 우리 사이(인터뷰)가 읽는 재료(위임 `m20-b` ③ ⑥). 읽기 전용 · 같은 조회 클라이언트.
 *
 * 지금 입력 조립(`inputAssembly.ts` - 3코너) · 2.0-A 덧붙임(`extrasAssembly.ts`)은 **고치지 않는다**. 이 파일이 따로 읽는다:
 * - `data_entries`(커플 · `entry_type = 'setlog'` · 미삭제 · `captured_at`이 그달) - 사진 경로 · 크기 · 한 문장 · 시각(앱이 EXIF 촬영 시각, 없으면 남긴 시각으로 채움).
 *   무료 티어 잠금(`access_locked`)이 걸린 항목은 유료 커플이 아니면 싣지 않는다(`is_entry_visible`과 같은 뜻).
 * - `interview_rounds`(커플 · 이월 창 안 시작일) → `interview_questions`(고정 3) · 회차의 Q4(`generated_question`) → `interview_answers`.
 *   운영 길(service_role)은 RLS를 건너뛰므로 **공개(revealed) 회차의 답만** 읽는다 - 공개 전 답은 이 파일이 아예 조회하지 않는다.
 * - 이 달의 공개되지 않은 회차는 낸 답의 **개수만** 센다(R211-4 · `count` + `head` - 행 0). 글 · 누가 · 어느 문항인지는 읽지도 넘기지도 않는다.
 *
 * 모든 조회에 커플 조건을 걸고, 결과에 다른 커플 행이 섞이면 던진다. 순수 계산은 엔진(`src/engine/setlogDay.ts` · `interviewRounds.ts`)을 호출부가 부른다.
 */

import type { AssemblyFilterBuilder, AssemblyRow, InputAssemblyClient } from './inputAssembly.ts'
import type { CornerContext } from './cornerPipeline.ts'
import { magazineMediaPath } from './mediaPath.ts'

const PAGE_SIZE = 1000
const IN_CHUNK_SIZE = 100

/** `src/engine/setlogDay.ts` `SetlogEntryInput`과 같은 모양(Deno 경로라 옮겨 적음 - 시험이 두 모양을 맞춘다). */
export interface ParticipationSetlogEntry {
  readonly id: string
  readonly authorId: string
  readonly at: string
  /** 매거진 목적지 경로(`mediaPath.ts`). */
  readonly path: string
  readonly width: number
  readonly height: number
  readonly text: string
  /** 사람이 적은 장소(2.0-NF) - 없으면 null. 사진의 위치 값은 읽지 않는다. */
  readonly placeName: string | null
}

/** `src/engine/interviewRounds.ts` `StoredRoundInput`과 같은 모양. */
export interface ParticipationRound {
  readonly id: string
  readonly periodStart: string
  readonly status: 'open' | 'revealed'
  readonly revealedAt: string | null
  readonly questions: readonly { readonly ref: 'q1' | 'q2' | 'q3' | 'q4'; readonly text: string; readonly basis: string | null }[]
  readonly answers: readonly { readonly userId: string; readonly ref: 'q1' | 'q2' | 'q3' | 'q4'; readonly own: string | null; readonly predicted: string | null }[]
}

export interface ParticipationInput {
  readonly setlog: readonly ParticipationSetlogEntry[]
  /** 크기를 몰라 싣지 못한 셋로그 수(조용히 빠지지 않게 - 보고 숫자). */
  readonly setlogSizeless: number
  readonly rounds: readonly ParticipationRound[]
  /** 이 달의 공개되지 않은 회차에 낸 답의 개수(자기 답 + 상대 짐작) - 회차 여럿이어도 수 하나. */
  readonly unopenedAnswers: number
}

async function fetchAll(table: string, make: () => AssemblyFilterBuilder, orderBy: readonly string[]): Promise<readonly AssemblyRow[]> {
  const rows: AssemblyRow[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = make()
    for (const column of orderBy) query = query.order(column, { ascending: true })
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1)
    if (error !== null) throw new Error(`2.0-B 입력 조립: ${table} 조회 실패: ${error.message}`)
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }
  return rows
}

function chunked<T>(values: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < values.length; i += IN_CHUNK_SIZE) out.push(values.slice(i, i + IN_CHUNK_SIZE))
  return out
}

function str(row: AssemblyRow, key: string, table: string): string {
  const v = row[key]
  if (typeof v !== 'string' || v === '') throw new Error(`2.0-B 입력 조립: ${table}.${key}가 비었다 (${String(row.id ?? '')})`)
  return v
}

function optStr(row: AssemblyRow, key: string): string | null {
  const v = row[key]
  return typeof v === 'string' && v !== '' ? v : null
}

function assertCouple(rows: readonly AssemblyRow[], table: string, coupleId: string): void {
  if (rows.some((r) => r.couple_id !== coupleId)) throw new Error(`2.0-B 입력 조립: ${table} 결과에 다른 커플의 행이 있다`)
}

const REFS = ['q1', 'q2', 'q3', 'q4'] as const
type Ref = (typeof REFS)[number]

/** 'YYYY-MM-DD'에 일 수를 더한다. */
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * `issueId` = 사진 목적지 경로가 싣는 호. `carryoverIssues` = 이월 창(달 수) - 엔진 `INTERVIEW_V0.carryoverIssues`를 호출부가 넘긴다.
 */
export async function assembleParticipation(
  client: InputAssemblyClient,
  context: CornerContext,
  issueId: string,
  carryoverIssues: number,
): Promise<ParticipationInput> {
  const { coupleId, period } = context

  // ── 각자의 하루 ─────────────────────────────────────────────────────────
  const coupleRows = await fetchAll('couples', () => client.from('couples').select('id, subscription_tier').eq('id', coupleId), ['id'])
  if (coupleRows.length !== 1) throw new Error(`2.0-B 입력 조립: couples 행(${coupleId})이 하나가 아니다`)
  const paid = coupleRows[0].subscription_tier === 'paid'
  // 시각 = `captured_at`(앱이 늘 채운다 - EXIF 촬영 시각, 없으면 남긴 시각. `web/src/features/magazine/setlogApi.ts`)
  const setlogRows = await fetchAll(
    'data_entries',
    () =>
      client
        .from('data_entries')
        .select('id, couple_id, author_id, entry_type, storage_path, width, height, text_content, place_name, captured_at, access_locked')
        .eq('couple_id', coupleId)
        .eq('entry_type', 'setlog')
        .is('deleted_at', null)
        .gte('captured_at', period.start.toISOString())
        .lt('captured_at', period.end.toISOString()),
    ['captured_at', 'id'],
  )
  assertCouple(setlogRows, 'data_entries', coupleId)
  const setlog: ParticipationSetlogEntry[] = []
  let setlogSizeless = 0
  for (const r of setlogRows) {
    if (r.entry_type !== 'setlog') continue
    if (r.access_locked === true && !paid) continue
    const at = str(r, 'captured_at', 'data_entries')
    const width = typeof r.width === 'number' ? r.width : null
    const height = typeof r.height === 'number' ? r.height : null
    if (width === null || height === null || width <= 0 || height <= 0) {
      setlogSizeless += 1
      continue
    }
    const id = str(r, 'id', 'data_entries')
    setlog.push({
      id,
      authorId: str(r, 'author_id', 'data_entries'),
      at,
      path: magazineMediaPath({ coupleId, issueId, entryId: id, sourcePath: str(r, 'storage_path', 'data_entries') }),
      width,
      height,
      text: str(r, 'text_content', 'data_entries'),
      placeName: optStr(r, 'place_name'),
    })
  }

  // ── 우리 사이 ───────────────────────────────────────────────────────────
  // 이월 창: 이 호의 달 시작에서 carryoverIssues달 전 + 한 주(목요일 기준 달이라 앞 주 월요일까지)
  const startDate = new Date(period.start.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  const [y, m] = startDate.split('-').map(Number)
  const back = new Date(Date.UTC(y, m - 1 - carryoverIssues, 1)).toISOString().slice(0, 10)
  const endDate = new Date(period.end.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  const roundRows = await fetchAll(
    'interview_rounds',
    () =>
      client
        .from('interview_rounds')
        .select('id, couple_id, period_start, question_ids, generated_question, status, revealed_at')
        .eq('couple_id', coupleId)
        .gte('period_start', addDays(back, -6))
        .lt('period_start', endDate),
    ['period_start', 'id'],
  )
  assertCouple(roundRows, 'interview_rounds', coupleId)
  const revealedIds = roundRows.filter((r) => r.status === 'revealed').map((r) => str(r, 'id', 'interview_rounds'))
  const questionIds = [...new Set(roundRows.flatMap((r) => (Array.isArray(r.question_ids) ? (r.question_ids as unknown[]) : []).filter((x): x is string => typeof x === 'string')))].sort()
  const questionRows: AssemblyRow[] = []
  for (const chunk of chunked(questionIds)) {
    questionRows.push(...(await fetchAll('interview_questions', () => client.from('interview_questions').select('id, code, text').in('id', chunk), ['id'])))
  }
  const answerRows: AssemblyRow[] = []
  for (const chunk of chunked(revealedIds)) {
    answerRows.push(
      ...(await fetchAll(
        'interview_answers',
        () =>
          client
            .from('interview_answers')
            .select('id, couple_id, round_id, user_id, question_ref, own_answer, predicted_partner_answer')
            .eq('couple_id', coupleId)
            .in('round_id', chunk),
        ['round_id', 'id'],
      )),
    )
  }
  assertCouple(answerRows, 'interview_answers', coupleId)

  // 회차의 달 = 시작 사흘 뒤(목요일)가 든 달(`interviewRounds.ts` interviewWeekMonth). 앞 달의 닫힌 회차는 그달 호가 이미 셌다
  const unopenedIds = roundRows
    .filter((r) => r.status !== 'revealed' && addDays(str(r, 'period_start', 'interview_rounds').slice(0, 10), 3).slice(0, 7) === startDate.slice(0, 7))
    .map((r) => str(r, 'id', 'interview_rounds'))
  let unopenedAnswers = 0
  for (const chunk of chunked(unopenedIds)) {
    for (const column of ['own_answer', 'predicted_partner_answer']) {
      const { count, error } = await client
        .from('interview_answers')
        .select('id', { count: 'exact', head: true })
        .eq('couple_id', coupleId)
        .in('round_id', chunk)
        .not('submitted_at', 'is', null)
        .not(column, 'is', null)
      if (error !== null || typeof count !== 'number') throw new Error(`2.0-B 입력 조립: 공개 전 답의 개수를 세지 못했다${error === null ? '' : `: ${error.message}`}`)
      unopenedAnswers += count
    }
  }

  const rounds: ParticipationRound[] = roundRows.map((r) => {
    const id = str(r, 'id', 'interview_rounds')
    const ids = Array.isArray(r.question_ids) ? (r.question_ids as unknown[]) : []
    const questions: { ref: Ref; text: string; basis: string | null }[] = ids.map((qid, i) => {
      const q = questionRows.find((x) => x.id === qid)
      if (q === undefined) throw new Error(`2.0-B 입력 조립: interview_questions 행(${String(qid)})이 없다`)
      return { ref: REFS[i], text: str(q, 'text', 'interview_questions'), basis: null }
    })
    const g = r.generated_question
    if (g !== null && typeof g === 'object' && !Array.isArray(g)) {
      const text = (g as Record<string, unknown>).text
      const basis = (g as Record<string, unknown>).basis
      if (typeof text === 'string' && text !== '') questions.push({ ref: 'q4', text, basis: typeof basis === 'string' && basis !== '' ? basis : null })
    }
    const status = r.status === 'revealed' ? 'revealed' : 'open'
    const answers =
      status === 'revealed'
        ? answerRows
            .filter((a) => a.round_id === id)
            .map((a) => {
              const ref = a.question_ref
              if (!REFS.includes(ref as Ref)) throw new Error('2.0-B 입력 조립: interview_answers.question_ref 값이 아니다')
              return { userId: str(a, 'user_id', 'interview_answers'), ref: ref as Ref, own: optStr(a, 'own_answer'), predicted: optStr(a, 'predicted_partner_answer') }
            })
        : []
    return { id, periodStart: str(r, 'period_start', 'interview_rounds').slice(0, 10), status, revealedAt: optStr(r, 'revealed_at'), questions, answers }
  })

  return { setlog, setlogSizeless, rounds, unopenedAnswers }
}

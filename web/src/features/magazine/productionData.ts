/**
 * K02 제작 현황이 쓰는 읽기 도우미 둘 - `ProductionScreen.tsx`에서 그대로 옮김(D2-b · R176-2).
 * 매거진 탭(`useToFill`)이 처음부터 쓰므로 화면 파일 밖에 둔다 - 화면 파일을 가져오면 처음 열 때 읽는 화면(`app/lazyMagazineMake.ts`)이 첫 묶음으로 돌아간다.
 */
import { interviewWeekStart } from '@/engine/interviewRounds'
import { looseDb } from './participationApi'
import type { ProductionInput } from './productionStatus'

/** KST 이번 달 [시작, 끝) - ISO 시각과 'YYYY-MM-DD' 둘 다. */
export function kstMonthRange(now: Date): { startDate: string; endDate: string; startIso: string; endIso: string; month: number } {
  const k = new Date(now.getTime() + 9 * 3_600_000)
  const y = k.getUTCFullYear()
  const m = k.getUTCMonth()
  const startDate = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
  const next = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 10)
  const endDate = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10)
  return { startDate, endDate, startIso: new Date(`${startDate}T00:00:00+09:00`).toISOString(), endIso: new Date(`${next}T00:00:00+09:00`).toISOString(), month: m + 1 }
}

/** 이번 주 회차의 내 상태(회차를 만들지 않는다). 회차가 없으면 null. */
export async function weekInterviewState(coupleId: string, me: string, now: Date): Promise<ProductionInput['interview']> {
  const db = looseDb()
  if (!db) return null
  const start = interviewWeekStart(now.getTime())
  const r = await db.from('interview_rounds').select('id, status, generated_question').eq('couple_id', coupleId).eq('period_start', start).maybeSingle()
  if (r.error || !r.data) return null
  const row = r.data as { id: string; status: string; generated_question: unknown }
  const a = await db.from('interview_answers').select('id').eq('round_id', row.id).eq('user_id', me).not('submitted_at', 'is', null).limit(1)
  return { submittedByMe: !a.error && (a.data ?? []).length > 0, revealed: row.status === 'revealed', questionCount: 3 + (row.generated_question ? 1 : 0) }
}

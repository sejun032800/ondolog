/**
 * 2.0-C 알림 칸 3(위임 `m20-c` ⑥ · R163-5 · R165-7) - 인터뷰 질문 도착 · 함께 열림(기본 켬) · 셋로그 매일(기본 꺼짐) + 시각(기본 21:00 KST · 30분 단위).
 * 서버 `notification_settings`(본인만 · 78-m1 RLS) 칸 `interview_question` · `interview_revealed` · `setlog` · `setlog_time`.
 * 기존 H10 칸(messages · changes)과 따로 읽고 쓴다 - 한쪽 칸이 없거나 실패해도 다른 쪽이 그대로(옛 서버에서도 H10은 그대로 동작).
 * 재촉 종류("상대가 답했어요" · 마감 리마인드) 0 - 칸이 없다.
 */
import { INTERVIEW_NOTIFY_DEFAULTS } from '@/engine/interviewRounds'
import { getSupabase } from '../auth/client'

export interface Notify20c {
  interviewQuestion: boolean
  interviewRevealed: boolean
  setlog: boolean
  /** 'HH:MM'(KST · 30분 단위). */
  setlogTime: string
}

export const DEFAULT_NOTIFY_20C: Notify20c = {
  interviewQuestion: INTERVIEW_NOTIFY_DEFAULTS.interview_question,
  interviewRevealed: INTERVIEW_NOTIFY_DEFAULTS.interview_revealed,
  setlog: false,
  setlogTime: '21:00',
}

/** 고를 수 있는 시각 - 30분 단위 48칸(서버 CHECK와 같다). */
export const SETLOG_TIMES: readonly string[] = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`)

/** "밤 9시" · "오전 7시 30분" - 시각 표기(patch10 2-4 규칙과 같은 결). */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const part = h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '밤'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${part} ${h12}시${m ? ` ${m}분` : ''}`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loose = (): any => getSupabase()

export async function readNotify20c(userId: string): Promise<Notify20c> {
  const db = loose()
  if (!db) throw new Error('no client')
  const { data, error } = await db.from('notification_settings').select('interview_question, interview_revealed, setlog, setlog_time').eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!data) return DEFAULT_NOTIFY_20C
  return {
    interviewQuestion: data.interview_question !== false,
    interviewRevealed: data.interview_revealed !== false,
    setlog: data.setlog === true,
    setlogTime: typeof data.setlog_time === 'string' ? data.setlog_time.slice(0, 5) : '21:00',
  }
}

export async function saveNotify20c(userId: string, next: Notify20c): Promise<void> {
  const db = loose()
  if (!db) throw new Error('no client')
  if (!SETLOG_TIMES.includes(next.setlogTime)) throw new Error('bad time')
  const { error } = await db.from('notification_settings').upsert({
    user_id: userId, interview_question: next.interviewQuestion, interview_revealed: next.interviewRevealed, setlog: next.setlog, setlog_time: next.setlogTime,
  }, { onConflict: 'user_id' })
  if (error) throw error
}

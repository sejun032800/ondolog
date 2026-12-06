/**
 * 앱 시각 표기 "오전/오후 h:mm" 한 꼴(D2-b · R176-3) - 채팅 말풍선 · 채팅 사진 머리 · 데이트 상세 정류장이 이 파일 하나만 쓴다.
 *  - 하늘 화면(C03 · C04 · C05)은 따로 `features/sky/skyMath.ts` `skyClock`("밤 9시 30분" - 분위기 말투).
 *  - 알림 시각 고르기(`push/notify20c.ts` `timeLabel` - "밤 9시")는 이번에 바꾸지 않는다(PM 결정 2026-12-06 · 보고 참고).
 *  - 시각 입력 칸(`StopEditScreen`)은 24시간 그대로(`kstTimeOf`).
 * 시간대는 부르는 쪽 그대로다: 채팅 = 기기 로컬(`chatTimeLabel`), 데이트 = KST(`kstTimeOf`). 이 파일은 'HH:MM'을 꼴만 바꾼다(순수 · 시계 0).
 * 자정 = "오전 12:00", 정오 = "오후 12:00". 분은 늘 두 자리("오전 9:05").
 */
import { chatTimeLabel } from '@/utils/chatMessages'
import { kstTimeOf } from '@/utils/dateRecord'

const HHMM = /^(\d{2}):(\d{2})$/

/** 'HH:MM'(24시간) -> "오전 9:20" · "오후 12:05". 읽을 수 없으면 null. */
export function ampmClock(hhmm: string | null | undefined): string | null {
  const m = typeof hhmm === 'string' ? HHMM.exec(hhmm) : null
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h < 12 ? '오전' : '오후'} ${h12}:${m[2]}`
}

/** 채팅 말풍선 · 사진 아래 시각(기기 로컬). */
export function chatClock(iso: string): string {
  return ampmClock(chatTimeLabel(iso)) ?? ''
}

/** 채팅 사진 크게 보기 머리 "10월 20일 오후 12:34"(기기 로컬). */
export function photoStampClock(iso: string): string {
  const d = new Date(iso)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${chatClock(iso)}`
}

/** 데이트 상세 정류장 도착 시각(KST). 시각이 없으면 ''. */
export function stopClock(iso: string): string {
  return ampmClock(kstTimeOf(iso)) ?? ''
}

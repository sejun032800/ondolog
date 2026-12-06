/**
 * D2-b(R176-3) 앱 시각 표기 "오전/오후 h:mm" 대조 시험 - 채팅 말풍선 · 채팅 사진 머리 · 데이트 상세 정류장이 같은 입력에 같은 출력인지.
 * 경계: 자정 · 정오 · 12:05 · 23:59 · 한 자리 분 · 하루 1440분 전부(24시간 값으로 되돌리면 같은 값).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { chatTimeLabel } from '@/utils/chatMessages'
import { kstTimeOf } from '@/utils/dateRecord'
import { ampmClock, chatClock, photoStampClock, stopClock } from './clockLabel'
import { PhotoMessage, TextMessage } from './features/chat/ChatView'
import type { ChatMessage } from '@/utils/chatMessages'

const savedTz = process.env.TZ
afterEach(() => { cleanup(); process.env.TZ = savedTz })

/** "오후 2:05" -> '14:05'(시험 안에서만 되돌린다). */
function back(label: string): string {
  const m = /^(오전|오후) (\d{1,2}):(\d{2})$/.exec(label)
  if (!m) throw new Error(`꼴이 다름: ${label}`)
  const h = (Number(m[2]) % 12) + (m[1] === '오후' ? 12 : 0)
  return `${String(h).padStart(2, '0')}:${m[3]}`
}

describe('ampmClock 경계', () => {
  it.each([
    ['00:00', '오전 12:00'], // 자정
    ['00:05', '오전 12:05'],
    ['09:05', '오전 9:05'], // 한 자리 분 · 한 자리 시
    ['11:59', '오전 11:59'],
    ['12:00', '오후 12:00'], // 정오
    ['12:05', '오후 12:05'],
    ['13:00', '오후 1:00'],
    ['21:30', '오후 9:30'],
    ['23:59', '오후 11:59'],
  ])('%s -> %s', (hhmm, label) => {
    expect(ampmClock(hhmm)).toBe(label)
  })

  it('읽을 수 없는 값은 null(지어내지 않는다)', () => {
    for (const bad of [null, undefined, '', '9:05', '24:00', '12:60', '1205', 'ab:cd']) expect(ampmClock(bad)).toBeNull()
  })

  it('하루 1440분 전부: 꼴이 하나("오전|오후 h:mm")이고 24시간 값으로 되돌리면 같다', () => {
    for (let t = 0; t < 1440; t += 1) {
      const hhmm = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
      expect(back(ampmClock(hhmm) as string)).toBe(hhmm)
    }
  })
})

describe('세 곳 대조 - 같은 입력에 같은 출력', () => {
  const SAMPLES = [
    '2026-10-02T15:00:00Z', // KST 자정
    '2026-10-03T03:00:00Z', // KST 정오
    '2026-10-03T03:05:00Z', // KST 12:05
    '2026-10-03T14:59:00Z', // KST 23:59
    '2026-10-03T00:05:00Z', // KST 09:05(한 자리 분)
    '2026-10-03T05:20:00+09:00',
  ]

  it('채팅 말풍선 = 공통 함수(기기 로컬 시각) · 사진 머리 끝 = 말풍선 · 정류장 = 공통 함수(KST)', () => {
    for (const iso of SAMPLES) {
      expect(chatClock(iso)).toBe(ampmClock(chatTimeLabel(iso)))
      expect(photoStampClock(iso).endsWith(` ${chatClock(iso)}`)).toBe(true)
      expect(stopClock(iso)).toBe(ampmClock(kstTimeOf(iso)))
    }
  })

  it('기기 시간대가 KST이면 채팅 · 사진 머리 · 정류장 시각 글자가 모두 같다', () => {
    process.env.TZ = 'Asia/Seoul'
    const expected = ['오전 12:00', '오후 12:00', '오후 12:05', '오후 11:59', '오전 9:05', '오전 5:20']
    expect(SAMPLES.map(chatClock)).toEqual(expected)
    expect(SAMPLES.map(stopClock)).toEqual(expected)
    expect(photoStampClock('2026-10-03T03:05:00Z')).toBe('10월 3일 오후 12:05')
  })

  it('정류장 시각이 없으면 빈 글자', () => {
    expect(stopClock('not-a-date')).toBe('')
  })
})

describe('화면 - 채팅 말풍선 · 사진 아래 시각이 공통 꼴', () => {
  const msg = (over: Partial<ChatMessage> = {}): ChatMessage => ({
    id: 'm1', clientMsgId: null, coupleId: 'c', senderId: 'p', body: '안녕', mediaPath: null, sentAt: '2026-10-03T05:07:00Z', readAt: '2026-10-03T05:08:00Z', ...over,
  })
  const noop = () => {}
  it('글 말풍선 옆 시각', () => {
    render(<TextMessage message={msg()} isMine={false} senderName="서영" photoUri={undefined} onRetry={noop} onCancel={noop} onOpenPhoto={noop} />)
    expect(screen.getByTestId('chat-time').textContent).toBe(chatClock('2026-10-03T05:07:00Z'))
    expect(screen.getByTestId('chat-time').textContent).toMatch(/^(오전|오후) \d{1,2}:\d{2}$/)
  })
  it('사진 아래 시각', () => {
    const { container } = render(<PhotoMessage message={msg({ body: null, mediaPath: 'c/x.jpg' })} isMine={false} senderName="서영" photoUri={undefined} onRetry={noop} onCancel={noop} onOpenPhoto={noop} />)
    expect(container.querySelector('.chatPhotoCaption .time')?.textContent).toBe(chatClock('2026-10-03T05:07:00Z'))
  })
})

/**
 * 2.0-C 앱 - 특별 게스트(P01 ~ P03 도우미 · 제작 현황 줄) · 매거진 알림 칸(위임 `m20-c` ② ⑥). 순수 함수 · 원격 0.
 */
import { describe, expect, it } from 'vitest'
import { GUEST_COPY } from './GuestScreen'
import { guestLink, inviteOpen, monthMilestone, nextMilestoneMonth, questionsOf, shortLink } from './guestApi'
import { PRODUCTION_COPY, productionRows, toFillCount, type ProductionInput } from './productionStatus'
import { DEFAULT_NOTIFY_20C, SETLOG_TIMES, timeLabel } from '../../push/notify20c'

const base: ProductionInput = {
  interview: { submittedByMe: true, revealed: false, questionCount: 3 }, setlogMonthCount: 0, counts: null,
  personality: { me: false, partner: false }, chatWeeks: null,
}
const guestRow = (g: ProductionInput['guest']) => productionRows({ ...base, guest: g }).find((r) => r.key === 'special_guest')
// 2026-10-01 00:00 KST
const OCT1 = Date.parse('2026-09-30T15:00:00Z')

describe('특별 게스트 - 제작 현황 줄(R164-7)', () => {
  it('기념일 없는 달 = 줄 0(R170-6) · 채울 것 수 그대로', () => {
    expect(guestRow({ milestone: null, invite: null })).toBeUndefined()
    expect(guestRow(undefined)).toBeUndefined()
    expect(productionRows(base).some((r) => r.key === 'special_guest')).toBe(false)
  })
  it('기념일 달 = 링크 만들기 › · 열림 = 모으는 중 n / 10 · 닫힘 = 고르기 ›', () => {
    expect(guestRow({ milestone: { date: '2026-10-27', label: '500일' }, invite: null })).toMatchObject({ chip: 'action', chipLabel: PRODUCTION_COPY.guestMake, line: '10월 27일 · 500일' })
    expect(guestRow({ milestone: { date: '2026-10-27', label: '500일' }, invite: { open: true, received: 3 } })).toMatchObject({ chip: 'collecting', line: '받은 글 3 / 10' })
    expect(guestRow({ milestone: { date: '2026-10-27', label: '500일' }, invite: { open: false, received: 3 } })).toMatchObject({ chip: 'action', chipLabel: PRODUCTION_COPY.guestPick })
    expect(toFillCount(productionRows({ ...base, guest: { milestone: { date: '2026-10-27', label: '500일' }, invite: null } }))).toBe(toFillCount(productionRows(base)) + 1)
  })
})

describe('특별 게스트 - 도우미', () => {
  it('이번 달 기념일 = 부록 달력과 같은 함수(생일 0) · 다음 기념일 달', () => {
    expect(monthMilestone('2026-06-24', OCT1)).toEqual({ date: '2026-10-01', label: '100일' })
    expect(monthMilestone('2026-06-23', OCT1)).toBeNull()
    expect(monthMilestone(null, OCT1)).toBeNull()
    expect(nextMilestoneMonth('2026-06-23', OCT1)).toBe(1)   // 200일 = 2027-01-08
  })
  it('링크 = 호스팅 주소 + # 토큰(조각 뒤) · 주소가 없거나 https가 아니면 null · 화면 줄은 가운데 줄임', () => {
    const t = 'a'.repeat(60) + 'b1c2'
    expect(guestLink(t, { VITE_GUEST_WEB_URL: 'https://guest.example.pages.dev/' })).toBe(`https://guest.example.pages.dev/#${t}`)
    expect(guestLink(t, {})).toBeNull()
    expect(guestLink(t, { VITE_GUEST_WEB_URL: 'http://x.test' })).toBeNull()
    const short = shortLink(`https://guest.example.pages.dev/#${t}`)
    expect(short).toBe('guest.example.pages.dev/#aaaa…c2')
    expect(short).not.toContain(t)
  })
  it('열림 = 무효화 전 · 만료 전', () => {
    const inv = { id: 'i', token: 't', milestoneDate: '2026-10-27', milestoneLabel: '500일', expiresAt: '2026-10-21T06:00:00Z', closesOn: '2026-10-21', revoked: false, questionCodes: ['G1'], customQuestion: null }
    expect(inviteOpen(inv, Date.parse('2026-10-20T00:00:00Z'))).toBe(true)
    expect(inviteOpen(inv, Date.parse('2026-10-21T06:00:00Z'))).toBe(false)
    expect(inviteOpen({ ...inv, revoked: true }, Date.parse('2026-10-20T00:00:00Z'))).toBe(false)
  })
  it('질문 차례 G1 · G2 · 커플 질문 · 안내 문장(MASTER 17-8) · 문구에 재촉 · 판정 말 0', () => {
    expect(questionsOf({ questionCodes: ['G2'], customQuestion: '한마디?' }).map((q) => q.ref)).toEqual(['g2', 'custom'])
    expect(GUEST_COPY.customHint).toBe('답하는 분이 부담 없이 쓸 수 있는 질문이 좋아요')
    expect(JSON.stringify(GUEST_COPY)).not.toMatch(/빨리|서둘러|아직 안|답해 주세요|점수/)
  })
})

describe('매거진 알림 칸(R163-5 · R165-7)', () => {
  it('기본값: 인터뷰 2종 켬 · 셋로그 꺼짐 · 밤 9시 · 30분 단위 48칸', () => {
    expect(DEFAULT_NOTIFY_20C).toEqual({ interviewQuestion: true, interviewRevealed: true, setlog: false, setlogTime: '21:00' })
    expect(SETLOG_TIMES).toHaveLength(48)
    expect(SETLOG_TIMES.every((t) => /^\d{2}:(00|30)$/.test(t))).toBe(true)
    expect(timeLabel('21:00')).toBe('밤 9시')
    expect(timeLabel('07:30')).toBe('오전 7시 30분')
    expect(timeLabel('00:00')).toBe('새벽 12시')
  })
})

/**
 * 2.0-B 입력 화면 시험(위임 `m20-b` ④) - K02 상태 칩(결정론 · 상대 진행 여부 0) · 우리 사이(L01 · L02 150자 · L03 잠금 · L04 짝 · ○× 0) · 각자의 하루(N01 · N02).
 * 가짜 서버 = 스모크와 같은 메모리 클라이언트(`smoke/fakeClient.ts`). 네트워크 0 · 실제 이름 0.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setSupabaseForTest } from '../../auth/client'
import { useAuthStore } from '../../auth/stores'
import { useCoupleStore } from '../../stores/coupleStore'
import { makeFakeNav } from '../../testSupport'
import { makeFakeClient, type Row } from '../../../smoke/fakeClient'
import { ANSWER_MAX, answerValue, saveAnswer } from './participationApi'
import { INTERVIEW_COPY, InterviewScreen, printedMonth } from './InterviewScreen'
import { PRODUCTION_COPY, SHOW_GUEST_ROW, chatWeeksOf, productionRows, toFillCount, type ProductionInput } from './productionStatus'
import { SETLOG_COPY, SetlogScreen } from './SetlogScreen'

const ME = 'me'
const YOU = 'you'
const COUPLE = 'c1'
const settle = () => act(() => new Promise((r) => setTimeout(r, 20)))

function world(tables: Record<string, Row[]>, rpc: Record<string, (args: Row) => unknown> = {}) {
  const calls: { fn: string; args: Row }[] = []
  const client = makeFakeClient({ me: ME, tables, mediaUrl: () => 'about:blank', rpc, onRpc: (fn, args) => calls.push({ fn, args }) })
  setSupabaseForTest(client)
  return { tables, calls, client }
}

beforeEach(() => {
  useAuthStore.setState({ userId: ME } as never)
  useCoupleStore.setState({ status: 'connected', coupleId: COUPLE, partnerId: YOU } as never)
})
afterEach(() => {
  cleanup()
  setSupabaseForTest(undefined)
})

const base: ProductionInput = { interview: null, setlogMonthCount: 2, counts: { messages: 412, photos: 18, dates: 3 }, personality: { me: true, partner: true }, chatWeeks: 3 }

describe('K02 제작 현황 - 상태 칩(결정론)', () => {
  it('두 사람이 채우는 것 2줄(기념일 없는 달 - 특별 게스트 줄 0 · R170-6) + 자동으로 모이는 것 5줄(어깨너머 · 협찬 줄 0) · 칩 4가지', () => {
    const rows = productionRows(base)
    expect(rows.map((r) => [r.key, r.chip])).toEqual([
      ['couple_interview', 'action'], ['offline_setlog', 'action'], ['date_archive', 'ready'], ['sweet_words', 'ready'],
      ['love_dna', 'ready'], ['rough_guess', 'ready'], ['league', 'ready'],
    ])
    expect(rows.some((r) => /어깨너머|협찬/.test(r.title))).toBe(false)
    expect(rows[0]).toMatchObject({ line: '이번 주 질문 3개 · 내 차례예요', chipLabel: PRODUCTION_COPY.answer })
    expect(toFillCount(rows)).toBe(2)
    expect(productionRows(base)).toEqual(rows)   // 같은 입력 같은 출력
  })

  it('우리 사이 - 내가 보냈으면 "함께 열려요"(상대 진행 여부는 입력에도 화면에도 없다) · 열렸으면 준비됨', () => {
    const sent = productionRows({ ...base, interview: { submittedByMe: true, revealed: false, questionCount: 3 } })[0]
    expect(sent).toMatchObject({ chip: 'together', chipLabel: '함께 열려요', line: '이번 주 질문 3개' })
    expect(JSON.stringify(sent)).not.toMatch(/상대|답했|아직|차례/)
    expect(productionRows({ ...base, interview: { submittedByMe: true, revealed: true, questionCount: 3 } })[0].chip).toBe('ready')
    expect(toFillCount(productionRows({ ...base, interview: { submittedByMe: true, revealed: false, questionCount: 3 } }))).toBe(1)
  })

  it('대기 이유 - 성격 정보 · 대화가 오간 주 · 재촉 · 약속 말 0', () => {
    const rows = productionRows({ ...base, personality: { me: true, partner: false }, chatWeeks: 1, counts: { messages: 10, photos: 0, dates: 0 } })
    const by = Object.fromEntries(rows.map((r) => [r.key, r]))
    expect(by.love_dna).toMatchObject({ chip: 'waiting', line: '성격 정보가 아직 없어요' })
    expect(by.date_archive.chip).toBe('collecting')
    const two = productionRows({ ...base, chatWeeks: 1 })
    expect(two.find((r) => r.key === 'league')).toMatchObject({ chip: 'waiting', line: PRODUCTION_COPY.leagueWait })
    for (const r of [...rows, ...two]) expect(`${r.line} ${r.chipLabel}`).not.toMatch(/빨리|아직 안 했|다음 호에서|맞혔/)
  })

  it('특별 게스트 줄 - 2.0-C에서 켬(R164-7) · 기념일이 있는 달에만(R170-6)', () => {
    expect(SHOW_GUEST_ROW).toBe(true)
    const month = { ...base, guest: { milestone: { date: '2026-10-27', label: '500일' }, invite: null } }
    expect(productionRows(month, { showGuest: false }).some((r) => r.key === 'special_guest')).toBe(false)
    const shown = productionRows(month, { showGuest: true })
    expect(shown.map((r) => r.key).slice(0, 3)).toEqual(['couple_interview', 'offline_setlog', 'special_guest'])
    expect(productionRows({ ...base, guest: { milestone: null, invite: null } }).some((r) => r.key === 'special_guest')).toBe(false)
    expect(toFillCount(productionRows(base))).toBe(2)   // 기념일 없는 달 - 줄 0이라 채울 것 수 그대로
  })

  it('대화가 오간 주 = KST 월요일 시작', () => {
    expect(chatWeeksOf(['2026-09-13T14:59:00Z', '2026-09-13T15:00:00Z', '2026-09-20T14:00:00Z'])).toBe(2)
  })
})

function interviewTables(over: Partial<{ status: string; revealed_at: string | null; mine: Row[]; yours: Row[] }> = {}) {
  return {
    interview_rounds: [{ id: 'r1', couple_id: COUPLE, period_start: '2026-09-14', question_ids: ['qa', 'qb', 'qc'], generated_question: null, status: over.status ?? 'open', revealed_at: over.revealed_at ?? null }],
    interview_questions: [{ id: 'qa', text: '가장 좋아하는 계절은 언제예요?' }, { id: 'qb', text: '요즘 가장 자주 가는 장소는 어디예요?' }, { id: 'qc', text: '우리 데이트 중 가장 다시 가고 싶은 곳은 어디예요?' }],
    interview_answers: [...(over.mine ?? []), ...(over.yours ?? [])],
    profiles: [{ id: ME, display_name: '가온' }, { id: YOU, display_name: '나래' }],
  }
}
const ans = (id: string, user: string, ref: string, own: string | null, predicted: string | null, submitted: string | null = null): Row =>
  ({ id, round_id: 'r1', couple_id: COUPLE, user_id: user, question_ref: ref, own_answer: own, predicted_partner_answer: predicted, submitted_at: submitted })

describe('우리 사이 화면', () => {
  it('L01 - 이번 주 세 가지 질문 · 내 진행만 · 상대 답 · 진행 여부 0(서버가 행을 줘도 내 행만 묻는다)', async () => {
    const w = world(interviewTables({ mine: [ans('a1', ME, 'q1', '가을', '여름')], yours: [ans('b1', YOU, 'q1', '비밀 답', '가을', '2026-09-15T00:00:00Z')] }), { fn_interview_current_round: () => 'r1' })
    render(<MemoryRouter><InterviewScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    expect(screen.getByTestId('interview-list')).toBeTruthy()
    expect(screen.getByText('이번 주 세 가지 질문')).toBeTruthy()
    expect(screen.getByTestId('iv-q-q1').textContent).toContain(INTERVIEW_COPY.both)
    expect(screen.getByTestId('iv-q-q2').textContent).toContain(INTERVIEW_COPY.notYet)
    expect(screen.getByTestId('iv-locked-note').textContent).toBe('나래님의 답은 두 사람이 모두 답한 뒤에 보여요')
    expect(document.body.textContent).not.toContain('비밀 답')
    expect(w.calls.map((c) => c.fn)).toEqual(['fn_interview_current_round'])
  })

  it('L02 - 150자 막음 · 남은 글자 수 · 공개 뒤 고칠 수 없다는 한 줄 · 저장은 내 행(넣기 → 고치기)', async () => {
    const w = world(interviewTables(), { fn_interview_current_round: () => 'r1', fn_interview_submit: () => 'open' })
    render(<MemoryRouter><InterviewScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    fireEvent.click(screen.getByTestId('iv-q-q2'))
    const own = screen.getByTestId('iv-own') as HTMLTextAreaElement
    expect(own.maxLength).toBe(ANSWER_MAX)
    fireEvent.change(own, { target: { value: '동네 서점' } })
    expect(screen.getAllByText(`5 / ${ANSWER_MAX}`).length).toBeGreaterThan(0)
    expect(screen.getByTestId('iv-lock-note').textContent).toBe('두 사람의 답이 열린 뒤에는 고칠 수 없어요.')
    fireEvent.click(screen.getByText(INTERVIEW_COPY.next))
    await settle()
    expect(w.tables.interview_answers).toEqual([expect.objectContaining({ user_id: ME, question_ref: 'q2', own_answer: '동네 서점', predicted_partner_answer: null })])
  })

  it('L03 - 보낸 뒤 상대 칸은 "함께 열려요"(글자 수 · 미리보기 0) · 이월 안내 한 줄', async () => {
    world(interviewTables({ mine: ['q1', 'q2', 'q3'].map((r, i) => ans(`a${i}`, ME, r, `답${i}`, `짐작${i}`, '2026-09-16T00:00:00Z')) }), { fn_interview_current_round: () => 'r1' })
    render(<MemoryRouter><InterviewScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    expect(screen.getByTestId('interview-wait')).toBeTruthy()
    expect(screen.getByText('세 문항 모두 답했어요')).toBeTruthy()
    expect(screen.getAllByTestId('iv-locked').map((x) => x.textContent)).toEqual(Array(3).fill('나래님의 답함께 열려요'))
    expect(screen.getByText(INTERVIEW_COPY.carry)).toBeTruthy()
  })

  it('L04 - 지면과 같은 짝(그 사람의 답 + 상대의 짐작) · ○× · 점수 · 개수 0 · 실리는 호 한 줄', async () => {
    world(interviewTables({
      status: 'revealed', revealed_at: '2026-09-17T12:00:00+09:00',
      mine: [ans('a1', ME, 'q1', '가을', '여름', 'x')], yours: [ans('b1', YOU, 'q1', '여름', '봄', 'x')],
    }), { fn_interview_current_round: () => 'r1' })
    render(<MemoryRouter><InterviewScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    const q1 = screen.getByTestId('iv-open-q1').textContent ?? ''
    expect(q1).toContain('가온가을나래님의 짐작 — 봄')
    expect(q1).toContain('나래여름가온님의 짐작 — 여름')
    expect(document.body.textContent).not.toMatch(/[○×✓✗]|맞혔|틀렸|정답|점|개 맞/)
    expect(screen.getByTestId('iv-printed').textContent).toBe('이 답은 9월호 「우리 사이」에 실려요')
  })

  it('실리는 호 = max(회차의 달, 공개된 달) · 이월 1호 넘으면 없음 · 둘 다 답한 문항이 없으면 없음', () => {
    expect(printedMonth({ periodStart: '2026-09-28', revealedAt: '2026-09-30T10:00:00+09:00' }, true)).toBe(10)
    expect(printedMonth({ periodStart: '2026-08-17', revealedAt: '2026-10-02T10:00:00+09:00' }, true)).toBeNull()
    expect(printedMonth({ periodStart: '2026-09-14', revealedAt: '2026-09-17T10:00:00+09:00' }, false)).toBeNull()
    expect(answerValue('   ')).toBeNull()
    expect(answerValue(' 그대로 ')).toBe(' 그대로 ')   // 원문 그대로(앞뒤 공백도)
  })

  it('저장 길 - 150자 넘으면 던지고 둘 다 비면 쓰지 않는다', async () => {
    const w = world(interviewTables())
    const db = w.client as never
    await expect(saveAnswer(db, { roundId: 'r1', coupleId: COUPLE, userId: ME, ref: 'q1', own: '가'.repeat(151), predicted: '', existingId: null })).rejects.toThrow()
    await saveAnswer(db, { roundId: 'r1', coupleId: COUPLE, userId: ME, ref: 'q1', own: ' ', predicted: '', existingId: null })
    expect(w.tables.interview_answers).toEqual([])
  })
})

describe('각자의 하루 화면', () => {
  it('N01 - 머리말 · 데이트 없는 날 칩 · 60자 막음 · 사진 없으면 남기기 0', async () => {
    world({ data_entries: [], dates: [], profiles: [{ id: ME, display_name: '가온' }, { id: YOU, display_name: '나래' }] })
    render(<MemoryRouter><SetlogScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    expect(screen.getByTestId('setlog-record')).toBeTruthy()
    expect(screen.getByTestId('setlog-date-chip').textContent).toBe(SETLOG_COPY.noDate)
    expect((screen.getByTestId('setlog-text') as HTMLInputElement).maxLength).toBe(60)
    fireEvent.change(screen.getByTestId('setlog-text'), { target: { value: '퇴근길 하늘이 분홍색이었다' } })
    expect((screen.getByText(SETLOG_COPY.save).closest('button') as HTMLButtonElement).disabled).toBe(true)
    expect(document.body.textContent).toContain('나래님도 오늘의 하루를 남기면 잡지에 나란히 실려요.')
  })

  it('N01 - 그날 데이트가 있으면 "함께한 하루에 담겨요" 안내만(막지 않음)', async () => {
    const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
    world({ data_entries: [], dates: [{ id: 'd1', couple_id: COUPLE, date_on: today, deleted_at: null }], profiles: [] })
    render(<MemoryRouter><SetlogScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    expect(screen.getByTestId('setlog-date-chip').textContent).toBe(SETLOG_COPY.hasDate)
    expect(screen.getByTestId('setlog-photo')).toBeTruthy()
  })

  it('N02 - 이번 달에 남긴 하루(두 사람) · 시각 "밤 9시 12분" 꼴 · 알림 칸 기본 꺼짐(행 없음)', async () => {
    const now = new Date()
    const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 12, 12)).toISOString()   // KST 그달 1일 21:12
    world({
      data_entries: [{ id: 's1', couple_id: COUPLE, author_id: YOU, entry_type: 'setlog', text_content: '필라테스 끝', captured_at: at, deleted_at: null }],
      dates: [], profiles: [{ id: ME, display_name: '가온' }, { id: YOU, display_name: '나래' }],
    })
    render(<MemoryRouter initialEntries={['/setlog?view=month']}><SetlogScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    expect(screen.getByTestId('setlog-month')).toBeTruthy()
    expect(screen.getByTestId('setlog-list').textContent).toContain('필라테스 끝')
    expect(screen.getByTestId('setlog-list').textContent).toContain('밤 9시 12분 · 나래')
    expect(screen.getByTestId('setlog-notify').textContent).toContain(SETLOG_COPY.notifyLabel)
    expect(screen.getByTestId('setlog-notify-toggle').getAttribute('aria-checked')).toBe('false')
  })

  it('N02 알림 칸 - 켜면 내 행의 setlog 한 칸만 저장(다른 알림 칸 0 · 발송 0)', async () => {
    const w = world({ data_entries: [], dates: [], profiles: [], notification_settings: [] })
    render(<MemoryRouter initialEntries={['/setlog?view=month']}><SetlogScreen nav={makeFakeNav()} /></MemoryRouter>)
    await settle()
    fireEvent.click(screen.getByTestId('setlog-notify-toggle'))
    await settle()
    expect(w.tables.notification_settings).toEqual([{ user_id: ME, setlog: true }])
    expect(screen.getByTestId('setlog-notify-toggle').getAttribute('aria-checked')).toBe('true')
    expect(w.calls).toEqual([])   // rpc(발송 · 등록) 0
  })
})

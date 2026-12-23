/**
 * 2.0-B 엔진 시험 - 우리 사이(`interviewRounds.ts`) · 각자의 하루(`setlogDay.ts`). 위임 `m20-b` ② ③. 결정론 · 시계 0 · 원문 불변.
 */
import { INTERVIEW_QUESTION_POOL } from '@/constants/interviewQuestionPool'
import {
  INTERVIEW_NOTIFY_DEFAULTS,
  INTERVIEW_NOTIFY_KINDS,
  INTERVIEW_V0,
  interviewAnswerOk,
  interviewIssueFacts,
  interviewWeekLabel,
  interviewWeekStart,
  pickInterviewQuestions,
  seasonOf,
  type StoredRoundInput,
} from '@/engine/interviewRounds'
import { SETLOG_V0, chooseSetlogDay, evenPick, setlogDayText, type SetlogEntryInput } from '@/engine/setlogDay'

const A = 'user-a'
const B = 'user-b'
const NAMES = ['가람', '나래'] as const

describe('우리 사이 - 주 · 계절 · 이름(KST 월요일 시작)', () => {
  it('월요일 00:00 KST = 그 주 시작, 일요일 23:59 KST = 같은 주', () => {
    expect(interviewWeekStart(Date.parse('2026-09-14T00:00:00+09:00'))).toBe('2026-09-14')
    expect(interviewWeekStart(Date.parse('2026-09-20T23:59:00+09:00'))).toBe('2026-09-14')
    expect(interviewWeekStart(Date.parse('2026-09-13T23:59:00+09:00'))).toBe('2026-09-07')
    // UTC로는 일요일 15:00 = KST 월요일 00:00
    expect(interviewWeekStart(Date.parse('2026-09-13T15:00:00Z'))).toBe('2026-09-14')
  })

  it('계절 = 시작일 달 · 이름 = 목요일의 달 · 몇째 목요일', () => {
    expect([seasonOf('2026-03-02'), seasonOf('2026-06-01'), seasonOf('2026-09-07'), seasonOf('2026-12-07'), seasonOf('2027-02-01')]).toEqual(['spring', 'summer', 'autumn', 'winter', 'winter'])
    expect(interviewWeekLabel('2026-09-14')).toBe('9월 3주차')
    expect(interviewWeekLabel('2026-09-28')).toBe('10월 1주차')   // 목요일 10월 1일
    expect(interviewWeekLabel('2026-08-31')).toBe('9월 1주차')    // 목요일 9월 3일
  })
})

describe('우리 사이 - 질문 고르기(R157-9)', () => {
  const base = { coupleId: 'couple-1', pool: INTERVIEW_QUESTION_POOL }

  it('결정론 - 같은 입력 같은 3개 · 유형 순서 taste · observation · relation', () => {
    const one = pickInterviewQuestions({ ...base, periodStart: '2026-09-14', history: [] })
    expect(pickInterviewQuestions({ ...base, periodStart: '2026-09-14', history: [] })).toEqual(one)
    expect(one.map((c) => c[0])).toEqual(['T', 'O', 'R'])
    expect(pickInterviewQuestions({ ...base, coupleId: 'couple-2', periodStart: '2026-09-14', history: [] })).not.toEqual(one)
  })

  it('26주(182일) 안 반복 0 - 182일째(26주 뒤)는 다시 나올 수 있다', () => {
    const first = pickInterviewQuestions({ ...base, periodStart: '2026-01-05', history: [] })
    const other = first[0] === 'T01' ? 'T02' : 'T01'
    const pool = INTERVIEW_QUESTION_POOL.filter((q) => q.category !== 'taste' || q.code === first[0] || q.code === other)
    const hist = [{ periodStart: '2026-01-05', codes: first }]
    // 25주 뒤(175일): 그 질문은 빠지고 남은 하나가 나온다
    expect(pickInterviewQuestions({ ...base, pool, periodStart: '2026-06-29', history: hist })[0]).toBe(other)
    // 26주 뒤(182일): 다시 후보 - 후보가 그 질문뿐이면 그것
    const only = pool.filter((q) => q.category !== 'taste' || q.code === first[0])
    expect(pickInterviewQuestions({ ...base, pool: only, periodStart: '2026-07-06', history: hist })[0]).toBe(first[0])
  })

  it('계절 태그 - T19(겨울)은 12~2월 · T20(여름)은 6~8월에만 후보', () => {
    const taste = (start: string) => {
      const out = new Set<string>()
      for (let i = 0; i < 200; i += 1) out.add(pickInterviewQuestions({ ...base, coupleId: `c-${i}`, periodStart: start, history: [] })[0])
      return out
    }
    expect(taste('2026-09-14').has('T19') || taste('2026-09-14').has('T20')).toBe(false)
    expect(taste('2026-12-07').has('T20')).toBe(false)
    expect(taste('2026-12-07').has('T19')).toBe(true)
    expect(taste('2026-07-06').has('T20')).toBe(true)
  })

  it('고갈 - 후보를 다 쓰면 가장 오래전에 쓴 것(동점이면 code 앞)', () => {
    const pool = INTERVIEW_QUESTION_POOL.filter((q) => ['T01', 'T02', 'O01', 'R01'].includes(q.code))
    const hist = [
      { periodStart: '2026-09-07', codes: ['T02', 'O01', 'R01'] },
      { periodStart: '2026-08-31', codes: ['T01', 'O01', 'R01'] },
    ]
    expect(pickInterviewQuestions({ ...base, pool, periodStart: '2026-09-14', history: hist })).toEqual(['T01', 'O01', 'R01'])
  })
})

describe('우리 사이 - 월간 호에 실을 회차(R157-8 m)', () => {
  const q = (ref: 'q1' | 'q2' | 'q3' | 'q4', text = `질문 ${ref}`) => ({ ref, text, basis: ref === 'q4' ? '9월 19일 캠핑 기록' : null })
  const ans = (userId: string, ref: 'q1' | 'q2' | 'q3' | 'q4', own: string | null, predicted: string | null = null) => ({ userId, ref, own, predicted })
  const round = (over: Partial<StoredRoundInput>): StoredRoundInput => ({
    id: 'r', periodStart: '2026-09-14', status: 'revealed', revealedAt: '2026-09-18T12:00:00+09:00',
    questions: [q('q1'), q('q2'), q('q3')], answers: [ans(A, 'q1', '가을', '여름'), ans(B, 'q1', '여름', '가을')], ...over,
  })
  const facts = (rounds: StoredRoundInput[], issueMonth = '2026-09') => interviewIssueFacts({ rounds, issueMonth, people: [A, B], names: NAMES })

  it('둘 다 자기 답을 쓴 문항만 · 짐작은 원문 그대로(없으면 null) · 정오 · 개수 칸 0', () => {
    const f = facts([round({ answers: [ans(A, 'q1', '가을', '여름'), ans(B, 'q1', '여름'), ans(A, 'q2', '공원'), ans(B, 'q3', '서점')] })])
    expect(f.rounds).toHaveLength(1)
    expect(f.rounds[0]).toEqual({
      label: '9월 3주차', periodStart: '2026-09-14', carried: false,
      questions: [{ ref: 'q1', text: '질문 q1', basis: null, answers: [{ name: '가람', own: '가을', predicted: '여름' }, { name: '나래', own: '여름', predicted: null }] }],
    })
    expect(JSON.stringify(f)).not.toMatch(/correct|match|score|diverg/i)
  })

  it('한쪽만 답한(공개 안 된) 회차 · 둘 다 안 쓴 회차는 싣지 않는다 - 공개됐어도 둘 다 쓴 문항이 0이면 뺀다', () => {
    const f = facts([
      round({ id: 'open', status: 'open', revealedAt: null }),
      round({ id: 'none', periodStart: '2026-09-07', answers: [ans(A, 'q1', '가을'), ans(B, 'q2', '서점')] }),
    ])
    expect(f.rounds).toEqual([])
    expect(f.counts).toEqual({ monthRounds: 2, openedInMonth: 1, printed: 0, carriedIn: 0 })
  })

  it('이월 - 지난달 회차가 이번 달에 공개되면 이번 호에(1호까지) · 2호 넘으면 싣지 않음 · 공개된 달 호에만 한 번', () => {
    const late = round({ id: 'aug', periodStart: '2026-08-17', revealedAt: '2026-09-02T09:00:00+09:00' })
    const tooLate = round({ id: 'jul', periodStart: '2026-07-13', revealedAt: '2026-09-02T09:00:00+09:00' })
    const f = facts([late, tooLate, round({ id: 'sep' })])
    expect(f.rounds.map((r) => [r.periodStart, r.carried])).toEqual([['2026-08-17', true], ['2026-09-14', false]])
    expect(f.counts).toMatchObject({ printed: 2, carriedIn: 1 })
    // 8월 호에는 실리지 않는다(9월에 공개됨)
    expect(facts([late], '2026-08').rounds).toEqual([])
    expect(INTERVIEW_V0.carryoverIssues).toBe(1)
  })

  it('모은 답(R211-4) = 실은 회차의 답 + 공개되지 않은 회차의 답 개수 - 받지 않으면 칸 없음 · 12월호 꼴 32 + 16 = 48', () => {
    const count = (rounds: StoredRoundInput[], unopenedAnswers?: number) => interviewIssueFacts({ rounds, issueMonth: '2026-09', people: [A, B], names: NAMES, unopenedAnswers }).counts.answersCollected
    expect(count([round({})])).toBeUndefined()
    expect(count([round({})], 0)).toBe(4)
    expect(count([], 3)).toBe(3)
    const four = (['q1', 'q2', 'q3', 'q4'] as const).flatMap((x) => [ans(A, x, '글', '짐작'), ans(B, x, '글', '짐작')])
    const full = (id: string, periodStart: string) => round({ id, periodStart, questions: [q('q1'), q('q2'), q('q3'), q('q4')], answers: four })
    expect(count([full('r1', '2026-09-07'), full('r2', '2026-09-14')], 16)).toBe(48)
  })

  it('Q4 문항은 근거 한 줄과 함께 · 문항 순서 q1 → q4', () => {
    const f = facts([round({ questions: [q('q4'), q('q1')], answers: [ans(A, 'q4', '별'), ans(B, 'q4', '라면', '모닥불'), ans(A, 'q1', '가을'), ans(B, 'q1', '여름')] })])
    expect(f.rounds[0].questions.map((x) => [x.ref, x.basis])).toEqual([['q1', null], ['q4', '9월 19일 캠핑 기록']])
  })

  it('입력 검사 - 1 ~ 150자(앞뒤 공백 빼고 1자 이상)', () => {
    expect([interviewAnswerOk(''), interviewAnswerOk('  '), interviewAnswerOk('가'), interviewAnswerOk('가'.repeat(150)), interviewAnswerOk('가'.repeat(151))]).toEqual([false, false, true, true, false])
  })
})

describe('각자의 하루 - 대표 하루 · 조각 · 같은 시간대(MASTER 17-7)', () => {
  const e = (id: string, authorId: string, at: string, text = `문장 ${id}`): SetlogEntryInput => ({ id, authorId, at, path: `c/i/${id}.jpg`, width: 1200, height: 1600, text })
  const pick = (entries: SetlogEntryInput[]) => chooseSetlogDay({ entries, people: [A, B], names: NAMES })

  it('dayText "9월 17일 수요일" · 시각 KST HH:MM · 원문 그대로', () => {
    expect(setlogDayText('2026-09-17')).toBe('9월 17일 목요일')   // 2026-09-17은 목요일(요일은 엔진 계산 - 시안 견본의 요일과 다를 수 있다)
    const f = pick([e('a1', A, '2026-09-16T23:20:00Z', '  지하철에서 책 읽는 중  ')])
    expect(f?.day).toBe('2026-09-17')
    expect(f?.dayText).toBe(setlogDayText('2026-09-17'))
    expect(f?.columns[0].entries[0]).toMatchObject({ time: '08:20', text: '  지하철에서 책 읽는 중  ' })
  })

  it('우선순위 ① 두 사람 모두 > ② 조각 수 > ③ 30분 안 겹침 > ④ 시간 폭 > 이른 날', () => {
    const both = [e('b1', A, '2026-09-10T09:00:00+09:00'), e('b2', B, '2026-09-10T20:00:00+09:00')]
    const many = [e('m1', A, '2026-09-11T09:00:00+09:00'), e('m2', A, '2026-09-11T10:00:00+09:00'), e('m3', A, '2026-09-11T11:00:00+09:00')]
    expect(pick([...many, ...both])?.day).toBe('2026-09-10')   // ①
    const both3 = [e('c1', A, '2026-09-12T09:00:00+09:00'), e('c2', A, '2026-09-12T10:00:00+09:00'), e('c3', B, '2026-09-12T21:00:00+09:00')]
    expect(pick([...both, ...both3])?.day).toBe('2026-09-12')   // ②
    const overlap = [e('o1', A, '2026-09-13T12:40:00+09:00'), e('o2', B, '2026-09-13T12:55:00+09:00')]
    expect(pick([...both, ...overlap])?.day).toBe('2026-09-13')   // ③
    const wide = [e('w1', A, '2026-09-14T07:00:00+09:00'), e('w2', B, '2026-09-14T23:00:00+09:00')]
    expect(pick([...both, ...wide])?.day).toBe('2026-09-14')   // ④
    const same = [e('s1', A, '2026-09-20T09:00:00+09:00'), e('s2', B, '2026-09-20T20:00:00+09:00')]
    expect(pick([...same, ...both])?.day).toBe('2026-09-10')   // 이른 날
  })

  it('한 열 6 - 7건 이상이면 처음 · 마지막을 남기고 시간 간격이 고르게(notShown 숫자)', () => {
    const xs = Array.from({ length: 9 }, (_, i) => e(`x${i}`, A, `2026-09-17T${String(8 + i).padStart(2, '0')}:00:00+09:00`))
    const f = pick(xs)
    expect(f?.columns).toHaveLength(1)
    expect(f?.columns[0].entries.map((x) => x.time)).toEqual(['08:00', '10:00', '11:00', '13:00', '14:00', '16:00'])
    expect(f?.counts).toEqual({ monthEntries: 9, monthDays: 1, notShown: 3 })
    expect(SETLOG_V0.maxEntriesPerColumn).toBe(6)
    expect(evenPick([0, 1, 2, 3, 4, 5, 6, 7, 8], 3)).toEqual([0, 4, 8])
    expect(evenPick([0, 1, 2], 6)).toEqual([0, 1, 2])
  })

  it('한쪽만 기록 = 한 열만(빈 열 0) · 둘 다 없으면 null · 다른 사람 행은 읽지 않는다', () => {
    const f = pick([e('n1', B, '2026-09-17T09:00:00+09:00')])
    expect(f?.columns.map((c) => [c.side, c.name])).toEqual([['b', '나래']])
    expect(f?.overlapLine).toBeNull()
    expect(pick([])).toBeNull()
    expect(pick([e('z', 'stranger', '2026-09-17T09:00:00+09:00')])).toBeNull()
  })

  it('같은 시간대 = 30분 안 가장 가까운 한 쌍(이른 쪽 먼저) · 31분이면 없음', () => {
    const f = pick([e('a1', A, '2026-09-17T12:40:00+09:00'), e('a2', A, '2026-09-17T19:00:00+09:00'), e('b1', B, '2026-09-17T12:55:00+09:00'), e('b2', B, '2026-09-17T18:50:00+09:00')])
    expect(f?.overlap).toEqual({ a: 1, b: 1 })
    expect(f?.overlapLine).toBe('같은 시간대 · 18:50 나래 · 19:00 가람')
    expect(pick([e('a1', A, '2026-09-17T12:00:00+09:00'), e('b1', B, '2026-09-17T12:31:00+09:00')])?.overlapLine).toBeNull()
    expect(pick([e('a1', A, '2026-09-17T12:00:00+09:00'), e('b1', B, '2026-09-17T12:30:00+09:00')])?.overlapLine).toBe('같은 시간대 · 12:00 가람 · 12:30 나래')
  })

  it('결정론 - 입력 순서를 섞어도 같은 결과 · 판정 문장 0', () => {
    const xs = [e('a1', A, '2026-09-17T08:00:00+09:00'), e('b1', B, '2026-09-17T09:00:00+09:00'), e('a2', A, '2026-09-18T08:00:00+09:00')]
    expect(pick([...xs].reverse())).toEqual(pick(xs))
    expect(JSON.stringify(pick(xs))).not.toMatch(/적었|부족|없었|만남/)
  })
})

describe('우리 사이 알림 종류(R163-5) - 정의만 · 발송 0', () => {
  it('질문 도착 · 함께 열림 2종만 · 기본 켜짐 · "상대가 답했어요" · 마감 리마인드 종류 0', () => {
    expect([...INTERVIEW_NOTIFY_KINDS]).toEqual(['interview_question', 'interview_revealed'])
    expect(INTERVIEW_NOTIFY_DEFAULTS).toEqual({ interview_question: true, interview_revealed: true })
    expect(INTERVIEW_NOTIFY_KINDS.join(' ')).not.toMatch(/answer|remind|deadline|partner/)
  })
  it('이월 1호 · 셋로그 상수(R163-6 · R163-7)', () => {
    expect(INTERVIEW_V0.carryoverIssues).toBe(1)
    expect(SETLOG_V0).toEqual({ maxEntriesPerColumn: 6, maxEntriesPerColumnOnePage: 3, overlapMinutes: 30, textMaxChars: 60 })
  })
})

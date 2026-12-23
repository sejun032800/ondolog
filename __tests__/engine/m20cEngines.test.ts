/**
 * 2.0-C 엔진(위임 `m20-c` ⓪-b · ⓪-c · ② · ③) - 바깥 코너 판정 · 게스트 지면 재료 · 어깨너머 칸 · 다음 달 사실 문장. 순수 함수 · 같은 입력 같은 출력.
 * 약속 문장 검사는 렌더러(`render/promise_check.py`)가 같은 문장으로 시험한다(`render/tests/test_m20c.py`).
 */
import { readFileSync } from 'fs'
import { OPENING_CORNER_GUEST, colophonFacts, nextMonthFacts } from '../../src/engine/issueSupplements'
import { OUTSIDE_SKIP_REASONS, openingCornerTexts, outsideCornerOpen, outsideNoteLine, outsideRowDecision } from '../../src/engine/outsideSchedule20c'
import { GUEST_CUSTOM_QUESTION_HINT, GUEST_FIXED_QUESTIONS, guestClosesOn, guestExpiresAt, guestMilestoneLabel, guestPagePayload, guestTextFiltered } from '../../src/engine/guest20c'
import { OVER_SHOULDER_METRICS, overShoulderPayload } from '../../src/engine/overShoulder20c'

const facts = (o: Partial<{ month: string; relationshipStart: string | null; activeCouples: number | null; sponsorSlot: boolean }>) =>
  ({ month: '2026-10', relationshipStart: null, activeCouples: null, sponsorSlot: false, ...o })

describe('⓪-c 원래 열리지 않음 / 재료 없음 판정(R166-2)', () => {
  it('기념일 없는 달 · 기준선 전 · 협찬 없는 달 = 열리지 않음 → 행 0 · 줄 0', () => {
    for (const c of ['special_guest', 'over_shoulder', 'sponsored'] as const) {
      const open = outsideCornerOpen(c, facts({ relationshipStart: '2026-06-23', activeCouples: 99 }))   // 10월 = 101 ~ 131일째
      expect(open).toBe(false)
      expect(outsideRowDecision(c, open, false)).toBe('none')
      expect(outsideNoteLine(c, 'none')).toBeNull()
    }
  })
  it('열린 달 재료 없음 = skipped · "코너 — 이유" 한 줄 · 협찬은 늘 줄 0', () => {
    expect(outsideCornerOpen('special_guest', facts({ relationshipStart: '2026-06-24' }))).toBe(true)   // 10월 1일 = 100일째
    expect(outsideCornerOpen('over_shoulder', facts({ activeCouples: 100 }))).toBe(true)
    expect(outsideRowDecision('special_guest', true, false)).toBe('skipped')
    expect(outsideNoteLine('special_guest', 'skipped')).toBe(`특별 게스트 — ${OUTSIDE_SKIP_REASONS.special_guest}`)
    expect(outsideNoteLine('over_shoulder', 'skipped')).toBe(`어깨너머 — ${OUTSIDE_SKIP_REASONS.over_shoulder}`)
    expect(outsideRowDecision('sponsored', true, false)).toBe('none')
    expect(outsideRowDecision('sponsored', true, true)).toBe('ready')
  })
  it('생일은 기념일이 아니다 - 관계 시작일만 본다(R157-6)', () => {
    expect(outsideCornerOpen('special_guest', facts({ relationshipStart: null }))).toBe(false)
  })
})

describe('⓪-b 다음 달 사실 문장 · 정오', () => {
  it('다음 달에 기념일이 있을 때만 특별 게스트 줄', () => {
    expect(openingCornerTexts('2026-10', '2026-06-24')).toEqual([OPENING_CORNER_GUEST])
    expect(openingCornerTexts('2026-10', '2026-06-23')).toEqual([])
    expect(nextMonthFacts('2026-09-30', '2026-06-24')?.openingCorners).toEqual([OPENING_CORNER_GUEST])
    expect(nextMonthFacts('2026-09-30', '2026-06-23')).toBeNull()
    expect(OPENING_CORNER_GUEST).not.toMatch(/다음 호|기대해|만나요/)
  })
  it('정오는 있을 때만 칸이 생긴다', () => {
    const base = { periodStart: '2026-10-01', periodEnd: '2026-10-31', editionNumber: 3, names: ['가람', '나래'] as const, nickname: null, contactEmail: 'x' }
    expect('errata' in colophonFacts(base)).toBe(false)
    expect('errata' in colophonFacts({ ...base, errata: [] })).toBe(false)
    expect(colophonFacts({ ...base, errata: [{ where: '9월호 14쪽', text: '바로잡습니다.' }] }).errata).toEqual([{ where: '9월호 14쪽', text: '바로잡습니다.' }])
  })
  it('계약 파일이 정오 목록 칸을 저장 스키마와 같은 상한으로 적는다(I1 다 ⑤)', () => {
    const contract = JSON.parse(readFileSync('docs/magazine-2-0/contracts/colophon.json', 'utf8')) as { fields: { path: string; required: boolean; max_chars?: number; count?: { max: number } }[] }
    const field = (path: string) => contract.fields.find((f) => f.path === path)
    expect(field('payload.errata[]')).toMatchObject({ required: false, count: { max: 5 } })
    expect(field('payload.errata[].where')?.max_chars).toBe(40)
    expect(field('payload.errata[].text')?.max_chars).toBe(200)
  })
})

describe('특별 게스트 엔진', () => {
  it('고정 질문 = 승인본 G1 · G2 · 안내 문장', () => {
    expect(GUEST_FIXED_QUESTIONS).toEqual({ G1: '두 사람을 처음 함께 봤을 때 어땠어요?', G2: '두 사람 하면 떠오르는 장면이 있나요?' })
    expect(GUEST_CUSTOM_QUESTION_HINT).toBe('답하는 분이 부담 없이 쓸 수 있는 질문이 좋아요')
  })
  it('만료 · 닫히는 날(KST) · 기념일 이름', () => {
    expect(guestExpiresAt('2026-10-14T06:00:00Z')).toBe('2026-10-21T06:00:00Z')
    expect(guestClosesOn('2026-10-21T06:00:00Z')).toBe('2026-10-21')
    expect(guestExpiresAt('2026-10-27T15:00:00Z')).toBe('2026-10-31T15:00:00Z')
    expect(guestClosesOn('2026-10-31T15:00:00Z')).toBe('2026-10-31')
    expect(guestMilestoneLabel('days', 500)).toBe('500일')
    expect(guestMilestoneLabel('years', 730)).toBe('2주년')
  })
  it('금칙어 - 띄어쓰기 · 기호를 끼워도 잡고 · 보통 글은 통과', () => {
    expect(guestTextFiltered('씨 . 발')).toBe(true)
    expect(guestTextFiltered('시바견이 귀여워요')).toBe(false)
    expect(guestTextFiltered('우리 새끼들 축하해')).toBe(false)
  })
  it('지면 재료 = 두 사람 모두 고른 글만 · 금칙어 0 · 원문 그대로 · 답한 차례 · 없으면 null', () => {
    const inv = { milestone_type: 'days' as const, milestone_days: 500, milestone_date: '2026-10-27', question_codes: ['G1', 'G2'], custom_question: '한마디?' }
    const r = (nickname: string, a: boolean, b: boolean, at: string, filtered = false) =>
      ({ nickname, answer_g1: ' 처음부터 편해 보였어요 ', answer_g2: null, answer_custom: '축하해', filtered, approved_by_a: a, approved_by_b: b, responded_at: at })
    const p = guestPagePayload([inv], [[r('둘', true, true, '2026-10-02T00:00:00Z'), r('하나', true, false, '2026-10-01T00:00:00Z'), r('먼저', true, true, '2026-10-01T00:00:00Z'), r('욕', true, true, '2026-10-01T00:00:00Z', true)]])
    expect(p?.responses.map((x) => x.nickname)).toEqual(['먼저', '둘'])
    expect(p?.responses[0].answers).toEqual([{ text: ' 처음부터 편해 보였어요 ' }, { text: '' }, { text: '축하해' }])
    expect(p?.responderCount).toBe(2)
    expect(p?.questions.map((q) => q.ref)).toEqual(['g1', 'g2', 'custom'])
    expect(guestPagePayload([inv], [[r('하나', true, false, '2026-10-01T00:00:00Z')]])).toBeNull()
    expect(guestPagePayload([], [])).toBeNull()
  })
})

describe('어깨너머 엔진(기준선 · 칸 20쌍)', () => {
  const rows = (active: number, n: number) => [
    { metric: 'active', cell: 'all', couples: active, value: null },
    { metric: 'date_photo', cell: 'ratio', couples: n, value: 0.8249 },
    { metric: 'date_memo', cell: 'ratio', couples: 19, value: 0.4 },
    ...['1', '2', '3', '4', '5', '6', '7'].map((c) => ({ metric: 'chat_weekday', cell: c, couples: n, value: c === '6' || c === '7' ? 0.2 : 0.12 })),
  ]
  it('기준선 전 = null(행 0) · 집계 없음 = null', () => {
    expect(overShoulderPayload(rows(99, 50))).toBeNull()
    expect(overShoulderPayload([])).toBeNull()
  })
  it('20쌍 미만 칸 지움 · 지운 칸 수 · 비율 반올림 · 분포는 가장 큰 칸(동률이면 앞 칸)', () => {
    const p = overShoulderPayload(rows(1240, 180))
    if (p === null || p === 'empty') throw new Error('payload expected')
    expect(p.activeCouplesText).toBe('1,240쌍')
    expect(p.cells.map((c) => [c.key, c.valueText, c.nText])).toEqual([['date_photo', '82%', '180쌍'], ['chat_weekday', '토요일', '180쌍']])
    expect(p.redacted).toBe(1)
    expect(p.redactedText).toBe('1칸')
    expect(JSON.stringify(p)).not.toMatch(/ourValue|rank|average/)
  })
  it('기준선 뒤 칸이 모두 20쌍 미만 = empty(열린 달 재료 없음)', () => {
    expect(overShoulderPayload(rows(300, 10))).toBe('empty')
  })
  it('지표 5 - 비율 · 분포만(절대량 · 순위 낱말 0) · 쓰는 곳 없는 칸(처음 가 본 동네) 0(R167-2)', () => {
    expect(OVER_SHOULDER_METRICS.map((m) => m.key)).toEqual(['date_photo', 'date_memo', 'chat_weekday', 'photo_timeband', 'setlog_couples'])
    for (const m of OVER_SHOULDER_METRICS) expect(m.label).not.toMatch(/평균|몇 번|횟수|순위/)
  })
})

/// <reference types="jest" />
/**
 * 2.0-B 호 생성 파이프라인 - 각자의 하루 · 우리 사이(LLM 0) · 부속 제 행(R158-6) · 발행 노트 재료 줄 · 셋로그 사진 복제(위임 `m20-b` ⑥).
 * 메모리 저장소 + 합성 데이터셋(`fixtures/m1-month`)에 **합성 셋로그 · 인터뷰 행**을 더한다(실제 사람 0 · 네트워크 0 · LLM 0).
 */
import { ENTRIES_BUCKET, MAGAZINE_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { INTERVIEW_QUESTION_POOL } from '../../src/constants/interviewQuestionPool.ts'
import {
  AppendixStoredSchema,
  CoupleInterviewStoredSchema,
  OfflineSetlogStoredSchema,
  PublicationNoteStoredSchema,
} from '../../src/types/corners/storedContent.ts'
import { COUPLE_ID, FIXTURE_YEAR, SEJUN_ID, SEOYOUNG_ID, buildTables } from './fixtures/m1-month/dataset.ts'
import { generateIssue, type GenerateParams } from './generateIssue.ts'
import { mediaPathsOf } from './mediaCopy.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'

const AGREED = '2026-01-01T00:00:00+09:00'
const Y = FIXTURE_YEAR
const PARAMS: GenerateParams = { coupleId: COUPLE_ID, periodStart: `${Y}-09-01`, periodEndExclusive: `${Y}-10-01`, cadence: 'monthly' }
const couple = {
  id: COUPLE_ID,
  status: 'active',
  nickname: 'test-m20b',
  members: [
    { id: SEJUN_ID, ai_usage_agreed_at: AGREED },
    { id: SEOYOUNG_ID, ai_usage_agreed_at: AGREED },
  ],
}

const setlog = (id: string, author: string, at: string, text: string, over: Record<string, unknown> = {}) => ({
  id, couple_id: COUPLE_ID, author_id: author, entry_type: 'setlog', date_id: null, date_stop_id: null,
  storage_path: `${COUPLE_ID}/${id}.jpg`, width: 1200, height: 1600, text_content: text, captured_at: at, access_locked: false, deleted_at: null, ...over,
})
const qid = (code: string) => `q-${code}`
const answer = (round: string, user: string, ref: string, own: string | null, predicted: string | null) => ({
  id: `${round}-${user}-${ref}`, round_id: round, couple_id: COUPLE_ID, user_id: user, question_ref: ref, own_answer: own, predicted_partner_answer: predicted, submitted_at: `${Y}-09-16T09:00:00+09:00`,
})

function world(withParticipation = true) {
  const base = buildTables()
  const tables: Record<string, readonly Record<string, unknown>[]> = withParticipation
    ? {
        ...base,
        data_entries: [
          ...base.data_entries,
          setlog('s-a1', SEJUN_ID, `${Y}-09-17T08:20:00+09:00`, '지하철에서 책 읽는 중'),
          setlog('s-a2', SEJUN_ID, `${Y}-09-17T12:40:00+09:00`, '회사 앞 국수'),
          setlog('s-b1', SEOYOUNG_ID, `${Y}-09-17T12:55:00+09:00`, '점심 산책'),
          setlog('s-b2', SEOYOUNG_ID, `${Y}-09-09T19:00:00+09:00`, '필라테스 끝'),
          setlog('s-gone', SEOYOUNG_ID, `${Y}-09-17T20:00:00+09:00`, '지운 기록', { deleted_at: `${Y}-09-18T00:00:00+09:00` }),
          setlog('s-oct', SEJUN_ID, `${Y}-10-01T00:10:00+09:00`, '다음 달'),
        ],
        interview_questions: INTERVIEW_QUESTION_POOL.map((q) => ({ id: qid(q.code), code: q.code, text: q.text })),
        interview_rounds: [
          { id: 'r-aug', couple_id: COUPLE_ID, period_start: `${Y}-08-18`, question_ids: [qid('T03'), qid('O17'), qid('R02')], generated_question: null, status: 'revealed', revealed_at: `${Y}-09-02T10:00:00+09:00` },
          { id: 'r-0908', couple_id: COUPLE_ID, period_start: `${Y}-09-08`, question_ids: [qid('T07'), qid('O02'), qid('R08')], generated_question: { text: '그날 성수동에서 가장 기억에 남는 건 뭐예요?', basis: '성수동 데이트 기록', sourceRef: 'date-x' }, status: 'revealed', revealed_at: `${Y}-09-13T21:00:00+09:00` },
          { id: 'r-0915', couple_id: COUPLE_ID, period_start: `${Y}-09-15`, question_ids: [qid('T01'), qid('O05'), qid('R03')], generated_question: null, status: 'open', revealed_at: null },
        ],
        interview_answers: [
          answer('r-aug', SEJUN_ID, 'q1', '가을', '여름'),
          answer('r-aug', SEOYOUNG_ID, 'q1', '여름', '가을'),
          answer('r-0908', SEJUN_ID, 'q1', '아이스 라떼', '바닐라 라떼'),
          answer('r-0908', SEOYOUNG_ID, 'q1', '바닐라 라떼', null),
          answer('r-0908', SEJUN_ID, 'q4', '노을', '빵'),
          answer('r-0908', SEOYOUNG_ID, 'q4', '빵집', '노을'),
          answer('r-0908', SEJUN_ID, 'q2', '혼자 답한 문항', null),
          // 공개 전 회차의 답 - 입력 조립이 아예 읽지 않는다
          answer('r-0915', SEJUN_ID, 'q1', '공개 전 답', null),
        ],
      }
    : base
  const store = memoryStore({ tables, couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
  const media = memoryMedia((tables.data_entries as Record<string, unknown>[]).filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  return { tables, store, media }
}

const contentOf = (store: ReturnType<typeof world>['store'], type: string) => store.corners.find((c) => c.corner_type === type)?.content

describe('2.0-B 파이프라인 - 각자의 하루 · 우리 사이 · 부속 제 행', () => {
  it('두 코너가 LLM 0으로 실리고, 사진 · 원문은 그대로 · 공개 전 답은 읽지도 싣지도 않는다', async () => {
    const { store, media } = world()
    const report = await generateIssue({ store, media }, PARAMS)
    expect(report.realApiCalls).toBe(0)
    expect(report.corners.find((c) => c.cornerType === 'offline_setlog')).toMatchObject({ outcome: 'ready', realApiCalls: 0, sampleResponses: 0 })
    expect(report.corners.find((c) => c.cornerType === 'couple_interview')).toMatchObject({ outcome: 'ready', realApiCalls: 0, sampleResponses: 0 })

    const sl = OfflineSetlogStoredSchema.parse(contentOf(store, 'offline_setlog'))
    expect(sl.header).toMatchObject({ cornerName: '각자의 하루', title: '각자의 하루' })
    expect(sl.payload).toMatchObject({ day: `${Y}-09-17`, dayText: '9월 17일 수요일', overlap: { a: 1, b: 0 }, overlapLine: '같은 시간대 · 12:40 세준 · 12:55 서영', notShown: 0 })
    expect(sl.payload.columns.map((c) => [c.name, c.entries.map((e) => [e.time, e.text])])).toEqual([
      ['세준', [['08:20', '지하철에서 책 읽는 중'], ['12:40', '회사 앞 국수']]],
      ['서영', [['12:55', '점심 산책']]],
    ])
    // 셋로그 사진도 매거진 목적지로 복제된다(지운 기록 · 다음 달 기록은 대상 밖)
    const slPaths = mediaPathsOf('offline_setlog', sl)
    expect(slPaths).toHaveLength(3)
    for (const p of slPaths) expect(media.objects.has(`${MAGAZINE_BUCKET}/${p}`)).toBe(true)
    expect(JSON.stringify(sl)).not.toContain('지운 기록')

    const iv = CoupleInterviewStoredSchema.parse(contentOf(store, 'couple_interview'))
    expect(iv.header).toMatchObject({ cornerName: '우리 사이', title: '우리 사이' })
    expect(iv.payload.rounds.map((r) => [r.label, r.carried, r.questions.map((q) => q.ref)])).toEqual([
      ['8월 3주차', true, ['q1']],   // 8월 회차가 9월에 공개 - 이월 1호
      ['9월 2주차', false, ['q1', 'q4']],   // 한쪽만 쓴 q2는 싣지 않는다
    ])
    expect(iv.payload.rounds[1].questions[1]).toMatchObject({ basis: '성수동 데이트 기록', answers: [{ name: '세준', own: '노을', predicted: '빵' }, { name: '서영', own: '빵집', predicted: '노을' }] })
    expect(JSON.stringify(iv)).not.toContain('공개 전 답')
    expect(JSON.stringify(iv)).not.toContain('혼자 답한 문항')

    // 발행 노트 재료(숫자만) - 셋로그 그달 기록 4 · 날 2 · 실은 조각 3 / 인터뷰 9월 회차 2 · 그중 9월에 열린 1 · 실은 2(이월 1)
    const note = PublicationNoteStoredSchema.parse(contentOf(store, 'publication_note'))
    expect(note.payload.noteMaterials.setlog).toEqual({ entries: 4, days: 2, shown: 3 })
    expect(note.payload.noteMaterials.interview).toEqual({ monthRounds: 2, openedInMonth: 1, printed: 2, carriedIn: 1, answersCollected: 12 })
    expect(report.magazine20).toMatchObject({ setlog: { status: 'material', entries: 4, days: 2 }, interview: { status: 'material', printed: 2, carriedIn: 1 } })
  })

  it('모은 답(R211-4) - 공개되지 않은 회차는 개수만 센다: 한 사람 · 아무도 · 지운 답 · 지난달 회차. 답의 글은 묻지도 저장하지도 않는다', async () => {
    const collected = async (edit: (rows: Record<string, unknown>[]) => Record<string, unknown>[], round = {}) => {
      const w = world()
      const t = w.tables as Record<string, Record<string, unknown>[]>
      t.interview_answers = edit(t.interview_answers)
      t.interview_rounds = t.interview_rounds.map((r) => (r.id === 'r-0915' ? { ...r, ...round } : r))
      const store = memoryStore({ tables: t, couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
      const report = await generateIssue({ store, media: w.media }, PARAMS)
      expect(JSON.stringify([store.corners, report])).not.toContain('공개 전')
      return PublicationNoteStoredSchema.parse(contentOf(store, 'publication_note')).payload.noteMaterials.interview?.answersCollected
    }
    const closed = (rows: Record<string, unknown>[]) => rows.filter((r) => r.round_id === 'r-0915')
    const opened = 11   // 실은 회차의 답(자기 답 6 + 짐작 5)
    expect(await collected((r) => r)).toBe(opened + 1)
    expect(await collected((r) => [...r, answer('r-0915', SEJUN_ID, 'q2', '공개 전 둘', '공개 전 짐작')])).toBe(opened + 3)
    expect(await collected((r) => r.filter((x) => x.round_id !== 'r-0915'))).toBe(opened)
    expect(await collected((r) => [...r.filter((x) => x.round_id !== 'r-0915'), ...closed(r).map((x) => ({ ...x, own_answer: null })), { ...answer('r-0915', SEOYOUNG_ID, 'q1', '공개 전 쓰는 중', null), submitted_at: null }])).toBe(opened)
    expect(await collected((r) => r, { period_start: `${Y}-08-25` })).toBe(opened)
  }, 60_000)

  it('둘 다 없으면 두 코너 빠짐(insufficient_input) · 재실행은 다시 쓰지 않는다(렌더 무효 0)', async () => {
    const { store, media } = world(false)
    const report = await generateIssue({ store, media }, PARAMS)
    for (const t of ['offline_setlog', 'couple_interview']) {
      expect(report.corners.find((c) => c.cornerType === t)).toMatchObject({ outcome: 'skipped_insufficient_input', realApiCalls: 0 })
      expect(store.corners.find((c) => c.corner_type === t)).toMatchObject({ status: 'skipped', skip_reason: 'insufficient_input' })
    }
    expect(report.magazine20).toMatchObject({ setlog: { status: 'no_records' }, interview: { status: 'no_revealed_round' } })
    store.markRendered(report.issueId)
    await generateIssue({ store, media }, PARAMS)
    expect(store.issues[0].page_count).toBe(1)
  })

  it('옛 모양 부록(부속이 부록 행 안)이 이미 ready면 그대로 둔다 - 옮기는 데이터 이전 0 · 부속 제 행을 새로 만들지 않는다', async () => {
    const { store, media } = world()
    const first = await generateIssue({ store, media }, PARAMS)
    // 옛 A1 호를 흉내: 부록 행에 부속을 되돌려 넣고 부속 제 행을 지운다
    const appendix = store.corners.find((c) => c.corner_type === 'appendix') as { content: Record<string, any>; status: string }   // eslint-disable-line @typescript-eslint/no-explicit-any
    const sub = (t: string) => (contentOf(store, t) as { payload: Record<string, unknown> }).payload
    appendix.content = { ...appendix.content, payload: { ...appendix.content.payload, ...sub('photo_break'), ...sub('next_month'), ...sub('colophon'), ...sub('publication_note') } }
    expect(AppendixStoredSchema.safeParse(appendix.content).success).toBe(true)
    const SUBS = ['photo_break', 'next_month', 'colophon', 'publication_note']
    for (let i = store.corners.length - 1; i >= 0; i -= 1) if (SUBS.includes(store.corners[i].corner_type)) store.corners.splice(i, 1)
    const before = JSON.stringify(appendix.content)
    const again = await generateIssue({ store, media }, PARAMS)
    expect(JSON.stringify(store.corners.find((c) => c.corner_type === 'appendix')?.content)).toBe(before)
    expect(store.corners.filter((c) => SUBS.includes(c.corner_type))).toEqual([])
    expect(again.corners.filter((c) => SUBS.includes(c.cornerType))).toEqual([])
    expect(again.corners.find((c) => c.cornerType === 'appendix')?.outcome).toBe('kept_ready')
    expect(first.issueId).toBe(again.issueId)
  })
})

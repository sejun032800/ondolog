/**
 * 2.0-X 마지막 실측(ROADMAP r170 R170-7 · 위임 `m20-x-dispatch-final-measurement.md`) - 합성 실측 묶음.
 *
 * **실제 사람 데이터 0**: 이름 · 대화 · 사진 · 성격 값 모두 합성(`fixtures/m1-month` 데이터셋 + 이 파일이 더하는 합성 행). 폰 커플 데이터 0.
 * 메모리 저장소(`opsMemoryStore.ts`) 위에서만 돈다 - 원격 DB 0. 커플마다 저장소 하나(같은 저장소에서 9월 → 10월 차례로 만들어
 * 10월 호가 저장된 9월 호 리그 콘텐츠를 지난 호로 읽는다 - R170-4).
 *
 * 묶음(커플 3 · 호 4 · Q4 회차 3):
 *   A 9월(4주) · A 10월(5주 · 2번째 달 ▲▼ · 하락) · B 9월(성격 없음 · 36쪽 넘음 · 노트 10줄 + 다시 실은 사진) · C 9월(다른 애착 짝)
 */
import { INTERVIEW_QUESTION_POOL } from '../../../../src/constants/interviewQuestionPool.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID, buildTables } from '../m1-month/dataset.ts'

type Row = Record<string, unknown>
export type Tables = Record<string, readonly Row[]>

export const AGREED = '2025-01-01T00:00:00+09:00'
const A = SEJUN_ID
const B = SEOYOUNG_ID

// ---------------------------------------------------------------------------
// 합성 행 도우미(데이터셋 `m1-month`와 같은 모양)
// ---------------------------------------------------------------------------

function photo(id: string, dateId: string | null, stopId: string | null, at: string, author: string, entryType = 'photo', text: string | null = null): Row {
  return {
    id, couple_id: COUPLE_ID, author_id: author, date_id: dateId, date_stop_id: stopId, entry_type: entryType,
    storage_path: `${COUPLE_ID}/${id}.jpg`, thumb_path: `${COUPLE_ID}/${id}_thumb.jpg`, width: 3024, height: 4032,
    text_content: text, drawing_path: null, captured_at: at, created_at: at, deleted_at: null, access_locked: false,
  }
}

function memo(id: string, dateId: string, stopId: string | null, author: string, text: string, at: string): Row {
  return {
    id, couple_id: COUPLE_ID, author_id: author, date_id: dateId, date_stop_id: stopId, entry_type: 'memo',
    storage_path: null, thumb_path: null, width: null, height: null, text_content: text, drawing_path: null,
    captured_at: null, created_at: at, deleted_at: null, access_locked: false,
  }
}

function stop(id: string, dateId: string, seq: number, at: string, name: string, lat: number, lng: number): Row {
  return { id, couple_id: COUPLE_ID, date_id: dateId, seq, arrived_at: at, place_name: name, lat, lng }
}

/** 데이트 하나(정거장 2 · 사진 n · 메모 1). */
function dateOf(id: string, day: string, region: string, places: readonly [string, string], photos: number, memoText: string): { dates: Row[]; stops: Row[]; entries: Row[] } {
  const s1 = `${id}-s1`
  const s2 = `${id}-s2`
  return {
    dates: [{ id, couple_id: COUPLE_ID, date_on: day, region, photo_count: photos, last_featured_at: null, deleted_at: null }],
    stops: [stop(s1, id, 1, `${day}T12:00:00+09:00`, places[0], 37.55, 126.98), stop(s2, id, 2, `${day}T16:00:00+09:00`, places[1], 37.56, 126.99)],
    entries: [
      ...Array.from({ length: photos }, (_, i) => photo(`${id}-p${i + 1}`, id, i % 2 === 0 ? s1 : s2, `${day}T${String(12 + i).padStart(2, '0')}:20:00+09:00`, i % 2 === 0 ? A : B)),
      memo(`${id}-m1`, id, s1, B, memoText, `${day}T22:00:00+09:00`),
    ],
  }
}

/** 성격 행(두 사람 · 애착 짝을 고른다). `none`이면 행 0(두 사람의 결 · 어림짐작 · 리그 빠짐). */
function personality(pair: readonly [string, string] | 'none'): Tables {
  if (pair === 'none') return { personality_assessments: [], personality_profiles: [], love_type_labels: [] }
  const anx = { secure: 25, anxious: 75, avoidant: 35, fearful: 70 } as Record<string, number>
  const avo = { secure: 25, anxious: 35, avoidant: 75, fearful: 70 } as Record<string, number>
  const pa = (id: string, user: string, mbti: string, att: string, core: number, q1: string, q2: string, big: readonly number[]) => ({
    id, user_id: user, seq: 1, mbti, q1, q2,
    big_o: big[0], big_c: big[1], big_e: big[2], big_a: big[3], big_n: big[4],
    stern_intimacy: 70, stern_passion: 60, stern_commitment: 75,
    attach_anxiety: anx[att], attach_avoidance: avo[att], attachment: att, enneagram_core: core, engine_version: 'synthetic',
  })
  return {
    personality_assessments: [
      pa('pa-a', A, 'ENFJ', pair[0], 2, 'A', 'B', [62, 70, 78, 55, 38]),
      pa('pa-b', B, 'INTP', pair[1], 5, 'C', 'A', [74, 42, 24, 48, 61]),
    ],
    personality_profiles: [
      { user_id: A, active_assessment_id: 'pa-a', enneagram_effective: 2, love_type_code: 'AAA', attachment: pair[0] },
      { user_id: B, active_assessment_id: 'pa-b', enneagram_effective: 5, love_type_code: 'BBB', attachment: pair[1] },
    ],
    love_type_labels: [{ code: 'AAA', label_ko: '합성 라벨 가' }, { code: 'BBB', label_ko: '합성 라벨 나' }],
  }
}

// 합성 대화 줄(일상 · 사람 이름 0)
const LINES = [
  '오늘 점심 뭐 먹었어?', '김치찌개 먹었어 너는?', '나는 샌드위치', '퇴근하고 전화할게', '응 기다릴게',
  '오늘 하늘 봤어? 노을 예쁘더라', '봤어 사진 찍었어', '주말에 산책 갈래?', '좋아 날씨 좋대', '우산 챙겨',
  '회의 길어져서 늦을 것 같아', '천천히 와', '집 앞 빵집 새로 열었대', '내일 같이 가 보자', '오늘 고마웠어',
]

/** 그달 대화 - 날마다 두 번 주고받기(4줄). `gap(day)` = 그날 답장 간격(분 · a · b). */
function chatMonth(prefix: string, year: number, month: number, days: readonly number[], gap: (day: number) => { a: number; b: number }): Row[] {
  const rows: Row[] = []
  let n = 0
  for (const day of days) {
    let t = 9 * 60
    for (const s of [0, 1]) {
      let who: 'a' | 'b' = (day + s) % 3 === 0 ? 'b' : 'a'
      for (let i = 0; i < 4; i += 1) {
        const hh = String(Math.floor(t / 60) % 24).padStart(2, '0')
        const mm = String(t % 60).padStart(2, '0')
        rows.push({
          id: `${prefix}-${String(day).padStart(2, '0')}-${s}-${i}`, couple_id: COUPLE_ID, sender_id: who === 'a' ? A : B,
          body: LINES[n % LINES.length], sent_at: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${hh}:${mm}:00+09:00`, deleted_at: null,
        })
        n += 1
        who = who === 'a' ? 'b' : 'a'
        t = Math.min(t + gap(day)[who], 23 * 60)
      }
      t = Math.min(t + 360, 23 * 60)
    }
  }
  return rows
}

function setlog(id: string, author: string, at: string, text: string): Row {
  return { ...photo(id, null, null, at, author, 'setlog', text) }
}

const qid = (code: string) => `q-${code}`
const POOL = INTERVIEW_QUESTION_POOL.map((q) => q.code)

/** 인터뷰 회차 - `who` = 답한 사람(both · a). `q4` = Q4 칸을 둘지(문장은 실측에서 LLM이 채운다 - `generated_question` null로 시작). */
function round(id: string, weekStart: string, codes: readonly string[], status: 'revealed' | 'open', who: 'both' | 'a' | 'mixed', q4: boolean): { rounds: Row[]; answers: Row[] } {
  const ans = (user: string, ref: string, own: string, pred: string | null) => ({
    id: `${id}-${user}-${ref}`, round_id: id, couple_id: COUPLE_ID, user_id: user, question_ref: ref, own_answer: own, predicted_partner_answer: pred,
  })
  const refs = ['q1', 'q2', 'q3', ...(q4 ? ['q4'] : [])]
  const answers: Row[] = []
  refs.forEach((ref, i) => {
    answers.push(ans(A, ref, `합성 답 ${id} ${ref} 가`, `합성 짐작 ${ref} 나`))
    const bAnswers = who === 'both' || (who === 'mixed' && i % 2 === 0)
    if (bAnswers) answers.push(ans(B, ref, `합성 답 ${id} ${ref} 나`, `합성 짐작 ${ref} 가`))
  })
  const revealedAt = new Date(Date.parse(`${weekStart}T21:00:00+09:00`) + 6 * 86400_000).toISOString()
  return {
    rounds: [{ id, couple_id: COUPLE_ID, period_start: weekStart, question_ids: codes.map(qid), generated_question: null, status, revealed_at: status === 'revealed' ? revealedAt : null }],
    answers: status === 'revealed' ? answers : answers.filter((x) => x.user_id === A),
  }
}

function merge(...parts: Tables[]): Tables {
  const out: Record<string, Row[]> = {}
  for (const p of parts) for (const [k, rows] of Object.entries(p)) out[k] = [...(out[k] ?? []), ...rows]
  return out
}

// ---------------------------------------------------------------------------
// 세 커플
// ---------------------------------------------------------------------------

export interface MeasureIssue {
  /** 산출 파일 이름(호 하나). */
  readonly key: string
  readonly periodStart: string
  readonly periodEndExclusive: string
  /** 이 호 앞에 Q4를 실제로 만들 회차(실측 run에서만 LLM). */
  readonly q4Rounds: readonly string[]
  /** 이 호가 지나야 하는 경우(위임 ① 표) - 계획 표 · 분석 표에 그대로. */
  readonly covers: readonly string[]
}

export interface MeasureWorld {
  readonly name: string
  readonly nickname: string
  readonly tables: Tables
  readonly issues: readonly MeasureIssue[]
}

const SEPT = { periodStart: '2025-09-01', periodEndExclusive: '2025-10-01' }
const OCT = { periodStart: '2025-10-01', periodEndExclusive: '2025-11-01' }

/** A - 성격 둘(secure · avoidant) · 9월(4주) · 10월(5주 · 둘째 달 · 뒤 주 답장 느림 = 하락) · 셋로그 양쪽 + 8건 날 · 인터뷰 5회차 · 10월 특별 게스트(500일). */
function worldA(): MeasureWorld {
  const base = buildTables()
  const oct = dateOf('date-1018', '2025-10-18', '연남', ['연남동 골목 카페', '경의선숲길'], 3, '바람이 차서 따뜻한 차를 두 잔 시켰다.')
  const sept = round('r-0901', '2025-09-01', POOL.slice(0, 3), 'revealed', 'both', false)
  const r2 = round('r-0908', '2025-09-08', POOL.slice(3, 6), 'revealed', 'both', true)
  const r3 = round('r-0915', '2025-09-15', POOL.slice(6, 9), 'revealed', 'a', false)
  const r4 = round('r-0922', '2025-09-22', POOL.slice(9, 12), 'revealed', 'mixed', true)
  const r5 = round('r-0929', '2025-09-29', POOL.slice(12, 15), 'open', 'a', false)
  const o1 = round('r-1006', '2025-10-06', POOL.slice(15, 18), 'revealed', 'both', false)
  const o2 = round('r-1013', '2025-10-13', POOL.slice(18, 21), 'revealed', 'both', true)
  const busy = Array.from({ length: 8 }, (_, i) => setlog(`sl-a-17-${i}`, A, `2025-09-17T${String(8 + i).padStart(2, '0')}:10:00+09:00`, `합성 하루 기록 ${i + 1}`))
  const octDays = [1, 3, 7, 9, 14, 16, 21, 23, 28, 30]
  const tables = merge(
    base,
    personality(['secure', 'avoidant']),
    {
      couples: [],
      messages: chatMonth('oct-a', 2025, 10, octDays, (d) => (d < 13 ? { a: 1, b: 2 } : { a: 60, b: 150 })),
      dates: oct.dates, date_stops: oct.stops,
      data_entries: [
        ...oct.entries, ...busy,
        setlog('sl-b-17-1', B, '2025-09-17T12:40:00+09:00', '점심 산책'), setlog('sl-b-17-2', B, '2025-09-17T19:05:00+09:00', '필라테스 끝'),
        setlog('sl-a-09', A, '2025-09-09T08:30:00+09:00', '출근길 커피'), setlog('sl-b-24', B, '2025-09-24T13:00:00+09:00', '회사 옥상'),
        setlog('sl-a-oct', A, '2025-10-08T08:30:00+09:00', '출근길 비'), setlog('sl-b-oct', B, '2025-10-08T12:30:00+09:00', '점심 국수'),
      ],
      interview_questions: INTERVIEW_QUESTION_POOL.map((q) => ({ id: qid(q.code), code: q.code, text: q.text })),
      interview_rounds: [...sept.rounds, ...r2.rounds, ...r3.rounds, ...r4.rounds, ...r5.rounds, ...o1.rounds, ...o2.rounds],
      interview_answers: [...sept.answers, ...r2.answers, ...r3.answers, ...r4.answers, ...r5.answers, ...o1.answers, ...o2.answers],
      guest_invites: [{ id: 'inv-a', couple_id: COUPLE_ID, milestone_type: 'days', milestone_days: 500, milestone_date: '2025-10-13', question_codes: ['G1', 'G2'], custom_question: '두 사람에게 한마디?', created_at: '2025-10-06T10:00:00+09:00' }],
      guest_responses: [
        { id: 'gr-1', invite_id: 'inv-a', couple_id: COUPLE_ID, nickname: '회사 동기', answer_g1: '처음 봤을 때부터 편해 보였어요', answer_g2: null, answer_custom: '오래오래 지금처럼', filtered: false, approved_by_a: true, approved_by_b: true, responded_at: '2025-10-07T10:00:00+09:00' },
        { id: 'gr-2', invite_id: 'inv-a', couple_id: COUPLE_ID, nickname: '대학 친구', answer_g1: null, answer_g2: '같이 여행 간 날이 떠올라요', answer_custom: null, filtered: false, approved_by_a: true, approved_by_b: true, responded_at: '2025-10-08T10:00:00+09:00' },
        { id: 'gr-3', invite_id: 'inv-a', couple_id: COUPLE_ID, nickname: '한쪽만', answer_g1: '한 사람만 고른 글', answer_g2: null, answer_custom: null, filtered: false, approved_by_a: true, approved_by_b: false, responded_at: '2025-10-08T11:00:00+09:00' },
      ],
      over_shoulder_cells: [], sponsor_slots: [],
    },
  )
  return {
    name: 'A', nickname: 'test-m20x-a', tables: { ...tables, couples: base.couples },
    issues: [
      { key: 'A-2025-09', ...SEPT, q4Rounds: ['r-0908', 'r-0922'], covers: ['리그 4주 · 첫 호(▲▼ 없음)', '인터뷰 4회차 공개(양쪽 · 한쪽만 · 섞임) + Q4 실제 2', '셋로그 양쪽 · 8건 날', '다시 실은 사진(강릉 2024-09)', '애착 secure · avoidant', '두 사람의 결 · 어림짐작 LLM'] },
      { key: 'A-2025-10', ...OCT, q4Rounds: ['r-1013'], covers: ['리그 5주 · 2번째 달 statDeltas ▲▼', '리그 하락(뒤 주 답장 느림 → 변동 해설 ▼)', '특별 게스트(500일 · 두 사람 고른 글 2)', 'Q4 실제 1', '어림짐작 다른 달 주제'] },
    ],
  }
}

/** 9월 데이트 많이(B · C) - 합성 동네 · 메모. */
function manyDates(n: number): { dates: Row[]; stops: Row[]; entries: Row[] } {
  const spots: readonly [string, string, string, string, string][] = [
    ['date-0903', '2025-09-03', '망원', '망원시장', '시장에서 떡볶이를 나눠 먹었다.'],
    ['date-0906', '2025-09-06', '을지로', '을지로 골목 식당', '비가 그쳐서 오래 걸었다.'],
    ['date-0910', '2025-09-10', '서촌', '서촌 책방', '책을 한 권씩 골라 바꿔 읽기로 했다.'],
    ['date-0919', '2025-09-19', '북촌', '북촌 한옥길', '사진을 서로 찍어 주다가 많이 웃었다.'],
    ['date-0921', '2025-09-21', '인천', '월미도', '바닷바람이 셌다.'],
    ['date-0924', '2025-09-24', '잠실', '석촌호수', '응원하던 팀이 이겼다.'],
    ['date-0905', '2025-09-05', '이태원', '이태원 골목', '처음 가 본 식당이 맛있었다.'],
    ['date-0912', '2025-09-12', '합정', '합정 공원', '돗자리를 펴고 오래 누워 있었다.'],
    ['date-0916', '2025-09-16', '성북', '성북동 길', '오르막이 길었다.'],
    ['date-0918', '2025-09-18', '여의도', '여의도 한강공원', '자전거를 빌려 탔다.'],
    ['date-0923', '2025-09-23', '광화문', '광화문 서점', '같은 책을 따로 집어 들었다.'],
    ['date-0926', '2025-09-26', '수원', '수원 화성', '성곽 길을 한 바퀴 돌았다.'],
    ['date-0902', '2025-09-02', '연희', '연희동 빵집', '갓 나온 빵을 나눠 먹었다.'],
    ['date-0907', '2025-09-07', '용산', '용산 가족공원', '잔디밭에서 공을 찼다.'],
    ['date-0914', '2025-09-14', '홍대', '홍대 소극장', '연극이 생각보다 길었다.'],
    ['date-0925', '2025-09-25', '종로', '종로 포장마차', '어묵 국물이 따뜻했다.'],
    ['date-0929', '2025-09-29', '남산', '남산 둘레길', '해 질 무렵에 내려왔다.'],
    ['date-0930', '2025-09-30', '마포', '마포 고깃집', '9월 마지막 날 저녁을 먹었다.'],
    ['date-0904', '2025-09-04', '건대', '건대 호수', '오리 배를 탔다.'],
    ['date-0908', '2025-09-08', '신촌', '신촌 기차역', '옛날 사진을 찍은 자리에 다시 섰다.'],
    ['date-0911', '2025-09-11', '노량진', '노량진 수산시장', '회를 떠서 집에서 먹었다.'],
    ['date-0915', '2025-09-15', '대학로', '낙산 공원', '성곽 위에서 야경을 봤다.'],
  ]
  const ds = spots.slice(0, n).map(([id, day, region, place, text]) => dateOf(id, day, region, [place, `${region} 카페`], 4, text))
  return { dates: ds.flatMap((d) => d.dates), stops: ds.flatMap((d) => d.stops), entries: ds.flatMap((d) => d.entries) }
}

/** B - 성격 없음(두 사람의 결 · 어림짐작 · 리그 빠짐 - LLM 0) · 데이트 많이(36쪽 넘음 → 줄인 것 줄) · 노트 10줄(바깥 코너 열린 달 재료 없음 · 셋로그 한쪽 많이 · 인터뷰 회차 많음) + 다시 실은 사진. */
function worldB(): MeasureWorld {
  const base = buildTables()
  const rounds = [
    round('r-b-0901', '2025-09-01', POOL.slice(0, 3), 'revealed', 'both', false),
    round('r-b-0908', '2025-09-08', POOL.slice(3, 6), 'revealed', 'both', false),
    round('r-b-0915', '2025-09-15', POOL.slice(6, 9), 'revealed', 'both', false),
    round('r-b-0922', '2025-09-22', POOL.slice(9, 12), 'revealed', 'both', false),
    round('r-b-0929', '2025-09-29', POOL.slice(12, 15), 'revealed', 'both', false),
  ]
  const many = Array.from({ length: 12 }, (_, i) => setlog(`sl-b-${i}`, A, `2025-09-${String(3 + i).padStart(2, '0')}T08:10:00+09:00`, `합성 혼자 기록 ${i + 1}`))
  const extra = manyDates(22)
  const tables = merge(base, personality('none'), {
    couples: [],
    dates: extra.dates, date_stops: extra.stops,
    data_entries: [...many, ...extra.entries],
    interview_questions: INTERVIEW_QUESTION_POOL.map((q) => ({ id: qid(q.code), code: q.code, text: q.text })),
    interview_rounds: rounds.flatMap((r) => r.rounds),
    interview_answers: rounds.flatMap((r) => r.answers),
    // 9월 20일 = 100일째(기념일 달) · 초대는 있는데 두 사람이 고른 글 0 → 특별 게스트 "실을 글이 없어" 한 줄
    guest_invites: [{ id: 'inv-b', couple_id: COUPLE_ID, milestone_type: 'days', milestone_days: 100, milestone_date: '2025-09-20', question_codes: ['G1'], custom_question: null, created_at: '2025-09-15T10:00:00+09:00' }],
    guest_responses: [{ id: 'gr-b', invite_id: 'inv-b', couple_id: COUPLE_ID, nickname: '친구', answer_g1: '고르지 않은 글', answer_g2: null, answer_custom: null, filtered: false, approved_by_a: false, approved_by_b: false, responded_at: '2025-09-16T10:00:00+09:00' }],
    // 어깨너머 기준선 뒤 · 칸 모두 20쌍 미만 → "열린 달 재료 없음" 한 줄
    over_shoulder_cells: [
      { period_month: '2025-09-01', metric: 'active', cell: 'all', couples: 150, value: null },
      { period_month: '2025-09-01', metric: 'date_photo', cell: 'ratio', couples: 12, value: 0.4 },
    ],
    sponsor_slots: [],
  })
  const couples = (base.couples as Row[]).map((c) => ({ ...c, relationship_start_date: '2025-06-13' }))
  return {
    name: 'B', nickname: 'test-m20x-b', tables: { ...tables, couples },
    issues: [{ key: 'B-2025-09', ...SEPT, q4Rounds: [], covers: ['성격 없음 → 두 사람의 결 · 어림짐작 · 리그 빠짐(LLM 0)', '노트 목록 10줄(다시 실은 사진 줄은 그달 데이트 3개 이상이면 붙지 않음 - C에서 봄)', '36쪽 넘음(줄이는 순서 실제)', '데이트 24개 · 기사 많이 → ⑦ 데이트 기사 줄이기(R171-4)', '셋로그 한쪽만 많이', '인터뷰 5회차 공개(회차 수 대비 실린 수)', '특별 게스트 열린 달 · 고른 글 0', '어깨너머 기준선 뒤 · 칸 부족'] }],
  }
}

/** 이사 이야기가 되풀이된 하루(다툼 0) - 그달 가장 말이 많았던 날이 되게 24줄(다른 날은 8줄). 어림짐작 7번 한 줄 실측용(R171-9). */
const MOVING_LINES = [
  '이사 날짜 정했어?', '다음 달 셋째 주 토요일 어때', '좋아 그날 이사하자', '이삿짐 업체 견적 받아볼게', '박스는 몇 개나 필요할까', '스무 개쯤? 책이 많아서',
  '이사 가면 커튼부터 사자', '새집 창문 크더라', '이사 전날 짐 같이 싸자', '응 저녁 먹고 시작하자', '냉장고는 업체가 옮겨 준대', '다행이다 그건 무거워서',
  '이사 끝나면 짜장면 먹자', '좋아 그게 국룰이지', '새집 근처 마트 어디 있는지 봤어', '걸어서 오 분이래', '이사 날 비 오면 어떡하지', '예보 보니까 맑대',
  '이삿짐 목록 공유해 줄게', '고마워 나도 적어 볼게', '책장은 버리고 갈까', '아니 아직 쓸 만해', '그럼 이사하면서 닦아 주자', '응 그날 같이 하자',
]

function busyDay(prefix: string, day: string): Row[] {
  return MOVING_LINES.map((body, i) => ({
    id: `${prefix}-${i}`, couple_id: COUPLE_ID, sender_id: i % 2 === 0 ? A : B, body,
    sent_at: `${day}T${String(18 + Math.floor((i * 4) / 60)).padStart(2, '0')}:${String((i * 4) % 60).padStart(2, '0')}:00+09:00`, deleted_at: null,
  }))
}

/**
 * C - 2.0-X2 재실측(R171-11): 성격 둘(anxious · fearful) · **10월(5주) 첫 호** · 데이트 1개(그달 데이트가 3개 미만이라 재소환이 붙는다 -
 * `inputAssembly.ts` `RECALL_TARGET_TOTAL` 3 → 2024-09-20 강릉) · 뒤 주 답장 느림(리그 하락 ▼) · 이사 이야기 날이 가장 말이 많은 날(7번 한 줄) ·
 * 셋로그 양쪽 · 인터뷰 2회차. 데이트에 사진이 있어 이달의 우리 소기사가 사진 격자(본문 상한 80자 - R171-3)로 갈 수 있다.
 */
function worldC(): MeasureWorld {
  const base = buildTables()
  const oct = dateOf('date-c-1011', '2025-10-11', '망원', ['망원시장', '망원 한강공원'], 4, '시장에서 떡볶이를 나눠 먹고 강가를 걸었다.')
  const rounds = [round('r-c-1006', '2025-10-06', POOL.slice(0, 3), 'revealed', 'both', false), round('r-c-1013', '2025-10-13', POOL.slice(3, 6), 'revealed', 'mixed', false)]
  const octDays = [1, 3, 7, 9, 14, 16, 21, 23, 28, 30]
  const tables = merge(base, personality(['anxious', 'fearful']), {
    couples: [],
    messages: [...chatMonth('oct-c', 2025, 10, octDays, (d) => (d < 13 ? { a: 1, b: 2 } : { a: 60, b: 150 })), ...busyDay('oct-c-move', '2025-10-08')],
    dates: oct.dates, date_stops: oct.stops,
    data_entries: [
      ...oct.entries,
      ...Array.from({ length: 4 }, (_, i) => setlog(`sl-c-a-${i}`, A, `2025-10-15T${String(9 + i * 3).padStart(2, '0')}:00:00+09:00`, `합성 기록 가 ${i + 1}`)),
      ...Array.from({ length: 4 }, (_, i) => setlog(`sl-c-b-${i}`, B, `2025-10-15T${String(10 + i * 3).padStart(2, '0')}:00:00+09:00`, `합성 기록 나 ${i + 1}`)),
    ],
    interview_questions: INTERVIEW_QUESTION_POOL.map((q) => ({ id: qid(q.code), code: q.code, text: q.text })),
    interview_rounds: rounds.flatMap((r) => r.rounds),
    interview_answers: rounds.flatMap((r) => r.answers),
    guest_invites: [], guest_responses: [], over_shoulder_cells: [], sponsor_slots: [],
  })
  return {
    name: 'C', nickname: 'test-m20x-c', tables: { ...tables, couples: base.couples },
    issues: [{ key: 'C-2025-10', ...OCT, q4Rounds: [], covers: ['리그 5주(첫 호) · 하락 해설 인용 0(R171-8)', '애착 anxious · fearful - 표제 = 짝 문장 · 두 사람 단위(R171-7)', '다시 실은 사진(데이트 1 · 재소환 강릉)', '이달의 우리 본문 상한 80(R171-3)', '어림짐작 7번 - 이사 이야기 날(R171-9)', '두 사람의 결 사실만 · 정수 · 호칭(R171-5 · 6 · 10)', '셋로그 양쪽'] }],
  }
}

/** `x2` = 2.0-X2 작은 재실측(R171-11 - B · C만). 기본 = 2.0-X 첫 실측 묶음(A · B · C). */
export function measureWorlds(set: 'x' | 'x2' = 'x'): MeasureWorld[] {
  return set === 'x2' ? [worldB(), worldC()] : [worldA(), worldB(), worldC()]
}

/** 실측 대상 커플 id - 세 world 모두 데이터셋의 합성 커플 id 하나를 저장소마다 따로 쓴다(메모리 저장소 · 원격 0). */
export const MEASURE_COUPLE_ID = COUPLE_ID
export const MEASURE_MEMBERS = [A, B] as const

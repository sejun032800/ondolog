/**
 * 12월 재현 한 권의 DB 행 전부(I3) - `rows.ts`(I2)에 없던 것을 더한다: 성격 검사 · 우리 사이 · 관계 시작일 · 사진 크기, 그리고 재료로 채울 수 없는 칸의 **시험 값**.
 * 지어낸 재료다. 실제 사람 · DB 접속 0. 값은 지금 엔진이 셈한다(재료에는 문항의 답만 있다).
 */
import { inferLoveType, type LoveTypeInferenceResult } from '../../../../src/engine/loveTypeInference.ts'
import { DNA_BASE_COEFFICIENTS } from '../../../../src/engine/loveDna.ts'
import { computeDnaBaseScore } from '../../../../src/engine/dnaScore.ts'
import { LOVE_TYPE_LABEL_BY_CODE } from '../../../../src/constants/loveTypeLabels.ts'
import type { MbtiType, QuizChoice } from '../../../../src/constants/quizTypes.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from '../m1-month/dataset.ts'
import { decTables, type DecRaw } from './rows.ts'

type Row = Record<string, unknown>
type Side = 'A' | 'B'
export type Size = { readonly width: number; readonly height: number }

export interface DecVolumeRaw extends Omit<DecRaw, 'couple'> {
  couple: { firstDay: string; A: RawPerson; B: RawPerson }
  personality: { respondedMonth: string } & Record<Side, { mbti: string; answers: Record<'Q1' | 'Q2' | 'Q3' | 'Q4' | 'Q5', string> }>
  interview: { round: number; openedOn: string; questions: { seq: number; kind: string; text: string; answers: Record<Side, string>; guesses: { A_about_B: string; B_about_A: string } }[] }[]
}
interface RawPerson { name: string; gender: string; sideName: string; romanName: string }

const USER: Readonly<Record<Side, string>> = { A: SEJUN_ID, B: SEOYOUNG_ID }
const SIDES: readonly Side[] = ['A', 'B']

export function scoresOf(raw: DecVolumeRaw, side: Side): LoveTypeInferenceResult {
  const { mbti, answers } = raw.personality[side]
  const q = (k: keyof typeof answers): QuizChoice => answers[k] as QuizChoice
  return inferLoveType({ mbti: mbti as MbtiType, q1: q('Q1'), q2: q('Q2'), q3: q('Q3'), q4: q('Q4'), q5: q('Q5') })
}

export interface CheckRow { readonly what: string; readonly engine: string; readonly expected: string; readonly same: boolean }
const ATTACH_KO: Readonly<Record<string, string>> = { secure: '안정형', anxious: '불안형', avoidant: '회피형', fearful: '혼란형' }

/** 지금 엔진의 값과 기대값 파일(PM 계산)을 나란히 - 하나라도 다르면 재현을 시작하지 않는다. */
export function personalityCheck(raw: DecVolumeRaw, expected: Record<string, unknown>): CheckRow[] {
  const want = expected['성격_기대값_PM계산_코드로_재확인'] as Record<string, Record<string, unknown>> & Record<string, unknown>
  const row = (what: string, engine: unknown, exp: unknown): CheckRow => ({ what, engine: String(engine), expected: String(exp), same: String(engine) === String(exp) })
  const all = { A: scoresOf(raw, 'A'), B: scoresOf(raw, 'B') }
  const base = computeDnaBaseScore(all.A.enneagramCore, all.B.enneagramCore, DNA_BASE_COEFFICIENTS)
  return [
    ...SIDES.flatMap((s) => {
      const r = all[s]
      const values: Record<string, unknown> = {
        유형: r.enneagramCore, 개방: r.big5.bigO, 성실: r.big5.bigC, 외향: r.big5.bigE, 친화: r.big5.bigA, 신경성: r.big5.bigN,
        친밀: r.sternberg.intimacy, 열정: r.sternberg.passion, 헌신: r.sternberg.commitment, 애착: ATTACH_KO[r.attachment],
      }
      return Object.entries(want[s] as Record<string, unknown>).map(([k, v]) => row(`${raw.couple[s].name} ${k}`, values[k], v))
    }),
    row('궁합 기본값', base, want['궁합기본값']),
  ]
}

/**
 * 재료로 채울 수 없는 칸의 시험 값(위임 "만들 것" 1) - I1 가 합성 권(`render/tests/ink_december.py`)의 값 그대로. 지면에 실리지만 "AI로 만든 것"으로 세지 않는다.
 * 3쪽(발행 노트)의 칸은 하나도 없다.
 */
export const TEST_VALUES = [
  { where: '어깨너머 - 다른 커플들의 비율과 쌍 수', rows: 'over_shoulder_cells' },
  { where: '어깨너머 - 요일 · 시간대의 막대(엔진이 아직 저장하지 않는 칸이라 저장된 content에 더한다. 실제 호는 이 칸이 없어 지면이 빠진다)', rows: 'over_shoulder.payload.weekday · photoHours' },
  { where: '협찬 - 가게 열 곳의 이름 · 소개 · 혜택', rows: 'sponsor_slots' },
  { where: '연애리그 카드의 ▲▼ - 지난달(11월) 두 사람의 스탯', rows: 'league_monthly(11월 호)' },
  { where: '표지 · 차례 · 뒤표지의 호 번호(2ND) - 11월 호가 있는 권이라 둘째 호가 된다', rows: 'issues(11월 호)' },
] as const

const ratio = (metric: string, value: number): Row => ({ period_month: '2026-12-01', metric, cell: 'ratio', couples: 1284, value })
const modes = (metric: string, first: number, values: readonly number[]): Row[] => values.map((v, i) => ({ period_month: '2026-12-01', metric, cell: String(first + i), couples: 1284, value: v / 100 }))
const WEEKDAY_SHARE = [12, 13, 13, 14, 15, 15, 18] as const
const PHOTO_HOURS = [6, 14, 22, 27, 21, 9] as const
/** 어깨너머의 두 막대 - 지금 엔진은 가장 많은 요일과 시간대만 저장하고 비율 전부는 저장하지 않는다. 이미 있으면 건드리지 않는다. */
export function withOverShoulderBars(content: unknown): unknown {
  const c = content as { payload?: Record<string, unknown> } | null
  if (c === null || c?.payload === undefined || c.payload.weekday !== undefined) return content
  return { ...c, payload: { ...c.payload, weekday: [...WEEKDAY_SHARE], photoHours: [...PHOTO_HOURS, null] } }
}
const SPONSORS: readonly (readonly [string, string, string, string | null, string, string, string])[] = [
  ['한쌍 주얼리', 'HANSSANG', 'COUPLE RINGS', '성수', '두 사람의 손가락 치수를 앱에 남긴 기록 없이도, 공방에서 직접 재고 한 쌍을 맞춥니다. 안쪽에 처음 만난 날을 새겨 드립니다.', '온도록 독자 각인 무료 · 1월 31일까지', 'Ring'],
  ['두손 공방', 'DUSON', 'SILVER CRAFT', '망원', '하루 수업으로 서로의 반지를 직접 두드려 만드는 은 공방입니다. 완성까지 세 시간, 두 사람이 마주 앉아 만듭니다.', '2인 수업 10% 할인 · 코드 ONDO12', 'Stay'],
  ['느린밤 스테이', 'NEURINBAM', 'STAY', '강릉', '바다가 보이는 방 세 칸짜리 작은 숙소입니다. 체크아웃을 오후 2시로 늦춰, 서두르지 않는 아침을 드립니다.', '평일 2박 시 1박 조식 무료', 'Film'],
  ['필름앤필름', 'FILM & FILM', 'FILM LAB', '을지로', '데이트에서 찍은 필름을 맡기면 현상과 스캔을 마치고 파일을 온도록 앱으로 바로 보내 드립니다.', '현상 + 스캔 2롤에 1롤 값', ''],
  ['오후세시 사진관', '3PM STUDIO', 'PHOTO STUDIO', '연남', '오후 세 시의 자연광으로만 찍는 2인 사진관입니다. 고른 한 장은 이 잡지와 같은 판형으로 인화해 드립니다.', 'A4 인화 1장 추가 증정', ''],
  ['둘의 식탁', 'DUL TABLE', 'DINING', '한남', '하루 저녁 여섯 테이블만 받는 2인 코스 식당입니다. 기념일 예약에는 메뉴판에 두 사람의 이름을 적어 둡니다.', '기념일 디저트 한 접시', 'Table'],
  ['종이결 인쇄소', 'JONGIGYEOL', 'PRINT', '파주', '온도록 매거진의 실물 호를 찍는 인쇄 파트너입니다. 무광 종이에 중철로 묶어 한 권씩 포장합니다.', '실물 호 첫 주문 배송비 무료', 'Bloom'],
  ['월요꽃집', 'MONDAY FLOWERS', 'FLOWER SUBSCRIPTION', null, '한 달에 한 번, 월요일 아침에 계절 꽃 한 다발을 보냅니다. 받는 사람의 이름만 적으면 됩니다.', '첫 달 배송비 무료', 'Print'],
  ['우편함', 'POST BOX', 'LETTER KIT', null, '편지지, 봉투, 우표, 밀랍까지 한 상자에 담은 손편지 세트입니다. 한 달 뒤 도착하는 느린 우편도 있습니다.', '느린 우편 1통 무료', 'Letter'],
  ['향 기록소', 'SCENT ARCHIVE', 'PERFUME', '서촌', '두 사람이 고른 장소의 기억으로 향을 섞어 작은 병 두 개에 나눠 담아 드립니다.', '2인 조향 수업 15% 할인', ''],
]
/** 11월 호 리그 카드의 스탯(하준 · 다영). */
export const PREVIOUS_LEAGUE_STATS = [
  { pus: 73, emp: 78, att: 68, def: 74, tac: 62, rea: 83 },
  { pus: 78, emp: 83, att: 84, def: 66, tac: 70, rea: 72 },
] as const

export interface VolumeOptions {
  /** `data_entries`의 id → 파일에서 읽은 크기. 없는 사진은 크기 없이 들어간다(조립이 뺀다). */
  readonly sizes: ReadonlyMap<string, Size>
  /** 거짓이면 데이트의 지역을 비운다 - 실제 앱은 이 칸을 쓰지 않는다. */
  readonly region?: boolean
}

export function decVolumeTables(raw: DecVolumeRaw, o: VolumeOptions): Record<string, readonly Row[]> {
  const t = decTables(raw as unknown as DecRaw)
  const scores = { A: scoresOf(raw, 'A'), B: scoresOf(raw, 'B') }
  const code = (s: Side): string => scores[s].loveTypeCode
  return {
    ...t,
    couples: (t.couples ?? []).map((c) => ({ ...c, relationship_start_date: raw.couple.firstDay })),
    profiles: SIDES.map((s) => ({ id: USER[s], display_name: raw.couple[s].name, side_label: raw.couple[s].sideName, roman_name: raw.couple[s].romanName, gender: raw.couple[s].gender })),
    dates: (t.dates ?? []).map((d) => (o.region === false ? { ...d, region: null } : d)),
    data_entries: (t.data_entries ?? []).map((e) => {
      if (typeof e.storage_path !== 'string') return e
      const size = o.sizes.get(String(e.id))
      return { ...e, width: size?.width ?? null, height: size?.height ?? null }
    }),
    personality_assessments: SIDES.map((s) => {
      const r = scores[s]
      const a = raw.personality[s].answers
      return {
        id: `pa-${s}`, user_id: USER[s], seq: 1, mbti: raw.personality[s].mbti, q1: a.Q1, q2: a.Q2, q3: a.Q3, q4: a.Q4, q5: a.Q5,
        big_o: r.big5.bigO, big_c: r.big5.bigC, big_e: r.big5.bigE, big_a: r.big5.bigA, big_n: r.big5.bigN,
        stern_intimacy: r.sternberg.intimacy, stern_passion: r.sternberg.passion, stern_commitment: r.sternberg.commitment,
        attach_anxiety: r.attachAnxiety, attach_avoidance: r.attachAvoidance, attachment: r.attachment, enneagram_core: r.enneagramCore,
        engine_version: r.engineVersion, created_at: `${raw.personality.respondedMonth}-15T12:00:00+09:00`,
      }
    }),
    personality_profiles: SIDES.map((s) => ({ user_id: USER[s], active_assessment_id: `pa-${s}`, enneagram_effective: scores[s].enneagramCore, love_type_code: code(s), attachment: scores[s].attachment })),
    love_type_labels: [...new Set(SIDES.map(code))].map((c) => ({ code: c, label_ko: LOVE_TYPE_LABEL_BY_CODE[c].labelKo })),
    interview_questions: raw.interview.flatMap((r) => r.questions.filter((q) => q.kind === 'fixed').map((q) => ({ id: `iv${r.round}-q${q.seq}`, code: `X${r.round}${q.seq}`, text: q.text }))),
    interview_rounds: raw.interview.map((r) => {
      const own = r.questions.find((q) => q.kind === 'custom')
      return {
        id: `iv${r.round}`, couple_id: COUPLE_ID, period_start: r.openedOn, question_ids: r.questions.filter((q) => q.kind === 'fixed').map((q) => `iv${r.round}-q${q.seq}`),
        generated_question: own === undefined ? null : { text: own.text }, status: 'revealed', revealed_at: `${r.openedOn}T21:00:00+09:00`,
      }
    }),
    interview_answers: raw.interview.flatMap((r) => r.questions.flatMap((q) => SIDES.map((s) => ({
      id: `iv${r.round}-${s}-q${q.seq}`, couple_id: COUPLE_ID, round_id: `iv${r.round}`, user_id: USER[s], question_ref: `q${q.seq}`, own_answer: q.answers[s],
      predicted_partner_answer: s === 'A' ? q.guesses.A_about_B : q.guesses.B_about_A, submitted_at: `${r.openedOn}T20:00:00+09:00`,
    })))),
    over_shoulder_cells: [
      { period_month: '2026-12-01', metric: 'active', cell: 'all', couples: 1284, value: null },
      ratio('date_photo', 0.82), ratio('date_memo', 0.37), ratio('setlog_couples', 0.41), ...modes('chat_weekday', 1, WEEKDAY_SHARE), ...modes('photo_timeband', 2, PHOTO_HOURS),
    ],
    sponsor_slots: SPONSORS.map(([brand, nameEn, category, area, body, benefit, word], i) => ({
      period_month: '2026-12-01', slot_no: i + 1, label: '협찬', brand, headline: brand, body, image_path: null, name_en: nameEn, category, area, benefit, logo_path: null, word_en: word === '' ? null : word,
    })),
  }
}

/** `data_entries`의 id → 파일 이름. 재료에 이름이 없는 사진은 사진 id가 이름이다(`p02.jpg`). 각자의 하루는 사진이 아니라 기록의 id로 찾는다. */
export function photoFiles(raw: DecVolumeRaw): Map<string, string> {
  const setlog = new Map(raw.setlog.map((s) => [s.photoId, s.id]))
  return new Map([...raw.previousMonth.photos, ...raw.photos].map((p) => [setlog.get(p.id) ?? p.id, p.file ?? `${p.id}.jpg`]))
}

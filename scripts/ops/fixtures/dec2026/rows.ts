/**
 * 지어낸 12월 재료를 DB 행 꼴로 바꾼다(시험은 `tables.ts`, 재현용 명령은 `photoReplayCli.ts`가 부른다). 실제 사람 · 대화 · 장소 0.
 * 재료는 인자로 받는다 - Deno는 JSON 파일을 이 꼴로 import하지 못한다.
 */
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID, buildTables } from '../m1-month/dataset.ts'

type Row = Record<string, unknown>

const idOf = (who: string): string => (who === 'A' ? SEJUN_ID : SEOYOUNG_ID)
/** 좌표 - 어디에도 나가면 안 되는 값이라 눈에 띄는 수로 둔다. */
export const DEC_LAT = 37.123456
export const DEC_LNG = 127.654321

interface RawPhoto { id: string; dateId: string | null; stopSeq: number | null; capturedAt: string | null; by: string; file: string | null }
interface RawDate { id: string; dateOn: string; region: string; stops: { seq: number; time: string; placeName: string; userNotes: unknown[] }[] }
/** 재료 파일의 꼴 - 여기서 읽는 칸만. */
export interface DecRaw {
  meta: { month: string; synthetic: boolean }
  couple: { A: { name: string }; B: { name: string } }
  previousMonth: { dates: RawDate[]; photos: RawPhoto[] }
  messages: { id: string; speaker: string; text: string; at: string }[]
  dates: RawDate[]
  photos: RawPhoto[]
  setlog: { id: string; by: string; photoId: string; text: string | null; placeName: string | null; at: string }[]
  guest: { milestone: { day: number; date: string }; responses: { nickname: string; relation: string; cheer: string; answers: { position: number; text: string }[] }[] }
}

export function decTables(raw: DecRaw): Record<string, readonly Row[]> {
  const base = buildTables()
  const dates = [...raw.previousMonth.dates, ...raw.dates]
  const photos = [...raw.previousMonth.photos, ...raw.photos]
  const stopId = (dateId: string, seq: number): string => `${dateId}-s${seq}`
  const entry = (id: string, over: Row): Row => ({
    id, couple_id: COUPLE_ID, author_id: SEJUN_ID, entry_type: 'photo', date_id: null, date_stop_id: null, storage_path: null, thumb_path: null, width: null, height: null,
    text_content: null, drawing_path: null, captured_at: null, created_at: '2026-12-31T12:00:00+09:00', access_locked: false, deleted_at: null, ...over,
  })
  const setlogPhotos = new Set(raw.setlog.map((s) => s.photoId))
  return {
    ...base,
    profiles: (base.profiles ?? []).map((p) => ({ ...p, display_name: p.id === SEJUN_ID ? raw.couple.A.name : raw.couple.B.name })),
    messages: raw.messages.map((m) => ({ id: m.id, couple_id: COUPLE_ID, sender_id: idOf(m.speaker), body: m.text, sent_at: m.at, deleted_at: null })),
    dates: dates.map((d) => ({ id: d.id, couple_id: COUPLE_ID, date_on: d.dateOn, region: d.region, photo_count: photos.filter((p) => p.dateId === d.id).length, last_featured_at: null, deleted_at: null })),
    date_stops: dates.flatMap((d) =>
      d.stops.map((s) => ({ id: stopId(d.id, s.seq), couple_id: COUPLE_ID, date_id: d.id, seq: s.seq, arrived_at: `${d.dateOn}T${s.time}:00+09:00`, place_name: s.placeName, lat: DEC_LAT, lng: DEC_LNG })),
    ),
    data_entries: [
      ...photos.filter((p) => !setlogPhotos.has(p.id)).map((p) =>
        entry(p.id, {
          author_id: idOf(p.by), date_id: p.dateId, date_stop_id: p.dateId === null || p.stopSeq === null ? null : stopId(p.dateId, p.stopSeq),
          storage_path: `${COUPLE_ID}/${p.id}.jpg`, width: 1200, height: 1600, captured_at: p.capturedAt, file: p.file,
        }),
      ),
      ...raw.dates.flatMap((d) => d.stops.flatMap((s) => (s.userNotes as { author: string; text: string }[]).map((n, i) =>
        entry(`${d.id}-s${s.seq}-memo${i + 1}`, { entry_type: 'memo', author_id: idOf(n.author), date_id: d.id, date_stop_id: stopId(d.id, s.seq), text_content: n.text }),
      ))),
      ...raw.setlog.map((s) => entry(s.id, { entry_type: 'setlog', author_id: idOf(s.by), storage_path: `${COUPLE_ID}/${s.photoId}.jpg`, width: 1200, height: 1600, text_content: s.text, place_name: s.placeName, captured_at: s.at })),
    ],
    guest_invites: [{
      id: 'inv-dec', couple_id: COUPLE_ID, form: 'statement', milestone_type: 'days', milestone_days: raw.guest.milestone.day, milestone_date: raw.guest.milestone.date, question_codes: [], custom_question: null,
      created_at: '2026-12-10T10:00:00+09:00', statement_a: 'A01', statement_b: 'B01', statement_b_who: 'a', statement_c: 'C01', statement_a_text: '두 사람은 처음 봤을 때부터 잘 어울렸다.', statement_b_text: `먼저 연락하는 쪽은 늘 ${raw.couple.A.name}이다.`, statement_c_text: '10년 뒤에도 두 사람은 지금처럼 장난치며 지낼 것이다.',
    }],
    guest_responses: [],
    guest_replies: raw.guest.responses.map((r, i) => ({ id: `rep${i}`, invite_id: 'inv-dec', couple_id: COUPLE_ID, nickname: r.nickname, relation: r.relation, filtered: false, responded_at: `2026-12-12T1${i}:00:00+09:00` })),
    guest_reply_parts: raw.guest.responses.flatMap((r, i) => [
      ...r.answers.map((a, k) => ({ id: `part${i}${k}`, reply_id: `rep${i}`, couple_id: COUPLE_ID, part: 'ABC'[k], position: a.position, body: a.text, approved_by_a: true, approved_by_b: true })),
      { id: `part${i}c`, reply_id: `rep${i}`, couple_id: COUPLE_ID, part: 'cheer', position: null, body: r.cheer, approved_by_a: true, approved_by_b: true },
    ]),
    over_shoulder_cells: [],
    sponsor_slots: [],
  }
}

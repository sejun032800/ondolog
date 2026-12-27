/**
 * 지어낸 12월 재료(`dec2026_raw.json`)를 DB 행 꼴로 바꾼다 - **시험 전용**. 실제 사람 · 대화 · 장소 0.
 * AI에 보내면 안 되는 것(게스트의 글 · 지난달 데이트 · 좌표 · 파일 이름)도 일부러 행에 넣는다 - 거르는 것은 제품 코드가 할 일이다.
 */
import raw from './dec2026_raw.json'
import { DEC_LAT, DEC_LNG, decTables } from './rows.ts'

export { raw as DEC_RAW, DEC_LAT }
export const buildDecTables = (): ReturnType<typeof decTables> => decTables(raw)

/** AI에 보내면 안 되는 말 전부. */
export function decSecrets(): string[] {
  return [
    ...raw.guest.responses.flatMap((r) => [r.nickname, r.relation, r.cheer, ...r.answers.map((a) => a.text)]),
    ...[...raw.photos, ...raw.previousMonth.photos].flatMap((p) => (p.file === null ? [] : [p.file])),
    ...raw.previousMonth.dates.flatMap((d) => [d.dateOn, d.region, ...d.stops.map((s) => s.placeName)]),
    raw.meta.version, raw.meta.note, 'capturedAt', '.jpg', String(DEC_LAT), String(DEC_LNG),
  ]
}

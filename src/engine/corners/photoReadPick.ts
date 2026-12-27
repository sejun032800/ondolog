/**
 * AI에게 읽힐 사진 고르기(위임 m20-i2c ①). 순수 함수 - 같은 재료면 입력의 차례를 섞어도 늘 같은 목록이다.
 *
 * 데이트 기록과 지면에 실릴 각자의 하루 사진만 고른다. 이달의 사진 목록(`photos`)에는 묶이지 않은 사진도 들어 있어 그대로 쓰지 않고,
 * 이번 달 데이트에 묶인 것인지와 이달에 찍은 것인지를 둘 다 본다. 채팅 사진 · 스토리 · 지운 기록은 조립이 이미 뺀다.
 */
import { leadDate } from './dateInk'

export const PHOTO_READ_MAX = 40

interface PhotoLike {
  readonly path: string
  readonly capturedAt?: string
}
interface DateLike {
  readonly id: string
  readonly recalled?: boolean
  readonly source: {
    readonly dateOn: string
    readonly stops: readonly { readonly seq: number; readonly time?: string; readonly placeName: string | null; readonly photos: readonly PhotoLike[]; readonly userNotes: readonly unknown[] }[]
    readonly dateLevel?: { readonly photos: readonly PhotoLike[] }
  }
}
export interface PhotoReadSource {
  readonly dates: readonly DateLike[]
  /** 이달의 사진(입력 조립의 `photos`) - id와 "이달에 찍었는가"를 여기서 확인한다. */
  readonly photos: readonly { readonly id: string; readonly source: { readonly path: string } }[]
  /** 지면에 실릴 각자의 하루 기록(`chooseSetlogDay`가 고른 열의 항목). */
  readonly setlog: readonly { readonly entryId: string; readonly at: string }[]
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
/** 찍은 시각의 차례. 시각을 모르는 사진은 뒤다. */
const byTime = (a: PhotoLike, b: PhotoLike): number =>
  (a.capturedAt === undefined ? 1 : 0) - (b.capturedAt === undefined ? 1 : 0) || Date.parse(a.capturedAt ?? '') - Date.parse(b.capturedAt ?? '') || cmp(a.path, b.path)

/** 읽힐 사진의 id(`data_entries.id`), 중요한 차례로 최대 40. */
export function pickPhotosToRead(source: PhotoReadSource): string[] {
  const idOf = new Map(source.photos.map((p) => [p.source.path, p.id] as const))
  const own = (photos: readonly PhotoLike[]): string[] => [...photos].sort(byTime).flatMap((p) => idOf.get(p.path) ?? [])

  const dates = source.dates.filter((d) => d.recalled !== true).sort((a, b) => cmp(a.source.dateOn, b.source.dateOn) || cmp(a.id, b.id))
  const lead = leadDate(dates)
  const stopsOf = (d: DateLike): string[][] => [...d.source.stops].sort((a, b) => a.seq - b.seq).map((s) => own(s.photos))

  const rest = dates.filter((d) => d !== lead)
  // 첫 바퀴가 정류장마다 한 장, 그다음 바퀴부터가 남은 사진이다
  const lists = rest.flatMap(stopsOf)
  const rounds = Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? []))
  const picked = [
    ...(lead === null ? [] : stopsOf(lead).flat()),
    ...[...source.setlog].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || cmp(a.entryId, b.entryId)).map((e) => e.entryId),
    ...rounds.flat(),
    // 정류장에 묶지 않고 데이트에만 붙인 사진은 정류장 지면에 실리지 않는다 - 맨 뒤
    ...dates.flatMap((d) => own(d.source.dateLevel?.photos ?? [])),
  ]
  return [...new Set(picked)].slice(0, PHOTO_READ_MAX)
}

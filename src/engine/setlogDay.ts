/**
 * 각자의 하루(오프라인 셋로그) 엔진 - 2.0-B(위임 `m20-b` ③ · MASTER 17-7). LLM 0 · 결정론 · 원문 불변.
 *
 * 재료 = 그달의 셋로그 항목(`data_entries.entry_type = 'setlog'` - 사진 한 장 + 한 문장 · 시각은 EXIF(없으면 남긴 시각)).
 * 하는 일(17-7 "AI의 역할" 허용 칸만): 시간순 배치 · 대표 하루 선별 · 겹친 시간대 짚기. 사진 내용 해석 · 문장 다듬기 · 판정("만남이 적었습니다") 0.
 *
 * 대표 하루(17-7 표 1~4순위 + 동점 규칙 · 상수 `SETLOG_V0`): ① 두 사람 모두 기록이 있는 날 ② 기록(사진) 수가 많은 날
 * ③ 두 사람 기록이 30분 안에 겹치는 순간이 있는 날 ④ 그날 기록의 시간 폭(첫 기록 ~ 마지막 기록)이 넓은 날 → 그래도 같으면 이른 날.
 * 한 열(한 사람) 최대 조각 6(R163-7 · 2면 × 3). 7건 이상이면 **처음 · 마지막을 남기고 시간 간격이 고르게** 6건(`evenPick`).
 * 한쪽만 기록이면 한쪽 열만(빈 열은 만들지 않는다 - 17-7 "빈 열은 조용히 비운다"). 둘 다 없으면 null(코너 빠짐).
 */

import { dateOfDay, dayNumber } from './interviewRounds'

/** 상수 한 곳(PM이 바꾸면 여기만). 근거: R163-7(셋로그 정리안 수락 · LLM 0 · 위치 0). */
export const SETLOG_V0 = {
  /** R163-7 - 한 열 최대 조각(2면 × 3). */
  maxEntriesPerColumn: 6,
  /** R163-7 - 1면 변형(R158-5 ⑤)의 한 열 최대 조각. */
  maxEntriesPerColumnOnePage: 3,
  /** R163-7 - 두 사람 기록이 이 분 안이면 "같은 시간대"(가장 가까운 한 쌍). */
  overlapMinutes: 30,
  /** R163-4 - 한 문장 상한(디자인 N01 · 60자 · DB CHECK와 같다). */
  textMaxChars: 60,
} as const

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const MS_PER_DAY = 86_400_000
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

export interface SetlogEntryInput {
  readonly id: string
  readonly authorId: string
  /** ISO 시각(오프셋 포함). */
  readonly at: string
  readonly path: string
  readonly width: number
  readonly height: number
  /** 원문 한 문장(자르지 않음). */
  readonly text: string
  /** 사람이 적은 장소(선택 · 20자 - 2.0-NF R199-7). 사진 위치에서 옮기지 않는다. */
  readonly placeName?: string | null
}

export interface SetlogColumnEntry {
  readonly entryId: string
  /** KST "HH:MM". */
  readonly time: string
  readonly at: string
  readonly path: string
  readonly width: number
  readonly height: number
  readonly text: string
  /** 적은 장소 그대로 - 없거나 빈칸뿐이면 칸 없음. */
  readonly placeName?: string
}

export interface SetlogColumn {
  readonly side: 'a' | 'b'
  readonly name: string
  readonly entries: readonly SetlogColumnEntry[]
}

export interface SetlogDayFacts {
  /** 'YYYY-MM-DD'(KST). */
  readonly day: string
  /** R163-7 "9월 17일 수요일"(KST · 연도 없음 · 요일은 엔진 계산). */
  readonly dayText: string
  /** 기록이 있는 사람만(a 먼저) - 1 또는 2. */
  readonly columns: readonly SetlogColumn[]
  /** 같은 시간대(30분 안) 가장 가까운 한 쌍 - 두 열의 조각 번호(0부터). 없으면 null. */
  readonly overlap: { readonly a: number; readonly b: number } | null
  /** "같은 시간대 · 12:40 가람 · 12:55 나래"(이른 쪽 먼저). 없으면 null. */
  readonly overlapLine: string | null
  /** 발행 노트 재료 - 그달 기록 수 · 기록이 있는 날 수 · 그 하루에서 한 열 상한으로 싣지 않은 조각 수. */
  readonly counts: { readonly monthEntries: number; readonly monthDays: number; readonly notShown: number }
}

function kstParts(iso: string): { day: string; minutes: number; ms: number } {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) throw new RangeError(`ISO 시각을 해석할 수 없다: "${iso}"`)
  const k = ms + KST_OFFSET_MS
  const day = dateOfDay(Math.floor(k / MS_PER_DAY))
  return { day, minutes: Math.floor((((k % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 60_000), ms }
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** "9월 17일 수요일". */
export function setlogDayText(day: string): string {
  const n = dayNumber(day)
  return `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일 ${WEEKDAYS[(((n + 4) % 7) + 7) % 7]}요일`   // 1970-01-01(0일) = 목요일(4)
}

/**
 * 시간 간격이 고르게 k개 - 처음 · 마지막은 늘 남긴다. 목표 시각 tᵢ = t₀ + i(tₙ − t₀)/(k − 1)마다 아직 안 고른 것 중 가장 가까운 것(같으면 앞의 것).
 * `times`는 오름차순 밀리초. 돌려주는 값 = 고른 번호(오름차순). 렌더러(`render/setlog20.py` `even_pick`)가 같은 규칙으로 더 줄인다.
 */
export function evenPick(times: readonly number[], k: number): number[] {
  const n = times.length
  if (k >= n) return times.map((_, i) => i)
  if (k <= 0) return []
  if (k === 1) return [0]
  const t0 = times[0]
  const tn = times[n - 1]
  const used = new Set<number>([0, n - 1])
  for (let i = 1; i < k - 1; i += 1) {
    const target = t0 + ((tn - t0) * i) / (k - 1)
    let best = -1
    for (let j = 0; j < n; j += 1) {
      if (used.has(j)) continue
      if (best === -1 || Math.abs(times[j] - target) < Math.abs(times[best] - target)) best = j
    }
    used.add(best)
  }
  return [...used].sort((x, y) => x - y)
}

interface DayScore {
  readonly day: string
  readonly both: number
  readonly count: number
  readonly overlap: number
  readonly span: number
}

function closestPair(a: readonly number[], b: readonly number[], limitMin: number): { a: number; b: number; gap: number } | null {
  let best: { a: number; b: number; gap: number } | null = null
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      const gap = Math.abs(a[i] - b[j])
      if (gap <= limitMin * 60_000 && (best === null || gap < best.gap)) best = { a: i, b: j, gap }
    }
  }
  return best
}

/**
 * 그달 셋로그 → 대표 하루 한 날(없으면 null - 코너 빠짐). `people` = [a, b] user id · `names` = [a, b] 이름.
 * `maxPerColumn`: 한 열 상한(기본 6 · 1면 변형은 3 - 같은 하루).
 */
export function chooseSetlogDay(params: {
  readonly entries: readonly SetlogEntryInput[]
  readonly people: readonly [string, string]
  readonly names: readonly [string, string]
  readonly maxPerColumn?: number
}): SetlogDayFacts | null {
  const max = params.maxPerColumn ?? SETLOG_V0.maxEntriesPerColumn
  const [a, b] = params.people
  const mine = params.entries.filter((e) => e.authorId === a || e.authorId === b)
  if (mine.length === 0) return null
  const byDay = new Map<string, SetlogEntryInput[]>()
  for (const e of mine) {
    const d = kstParts(e.at).day
    const list = byDay.get(d) ?? []
    list.push(e)
    byDay.set(d, list)
  }
  const sortEntries = (xs: readonly SetlogEntryInput[]) =>
    [...xs].sort((x, y) => kstParts(x.at).ms - kstParts(y.at).ms || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
  const scores: DayScore[] = [...byDay.entries()].map(([day, xs]) => {
    const ta = sortEntries(xs.filter((e) => e.authorId === a)).map((e) => kstParts(e.at).ms)
    const tb = sortEntries(xs.filter((e) => e.authorId === b)).map((e) => kstParts(e.at).ms)
    const all = [...ta, ...tb]
    return {
      day,
      both: ta.length > 0 && tb.length > 0 ? 1 : 0,
      count: xs.length,
      overlap: closestPair(ta, tb, SETLOG_V0.overlapMinutes) !== null ? 1 : 0,
      span: Math.max(...all) - Math.min(...all),
    }
  })
  // 17-7 우선순위 1 → 4, 그래도 같으면 이른 날(상수 규칙)
  scores.sort((x, y) => y.both - x.both || y.count - x.count || y.overlap - x.overlap || y.span - x.span || (x.day < y.day ? -1 : 1))
  const day = scores[0].day
  const dayEntries = byDay.get(day) as SetlogEntryInput[]
  let notShown = 0
  const columns: SetlogColumn[] = []
  for (const [side, id, name] of [['a', a, params.names[0]], ['b', b, params.names[1]]] as const) {
    const xs = sortEntries(dayEntries.filter((e) => e.authorId === id))
    if (xs.length === 0) continue
    const keep = evenPick(xs.map((e) => kstParts(e.at).ms), max)
    notShown += xs.length - keep.length
    columns.push({
      side,
      name,
      entries: keep.map((i) => {
        const e = xs[i]
        return { entryId: e.id, time: hhmm(kstParts(e.at).minutes), at: e.at, path: e.path, width: e.width, height: e.height, text: e.text, ...(e.placeName != null && e.placeName.trim() !== '' ? { placeName: e.placeName } : {}) }
      }),
    })
  }
  let overlap: SetlogDayFacts['overlap'] = null
  let overlapLine: string | null = null
  if (columns.length === 2) {
    const pa = columns[0].entries.map((e) => kstParts(e.at).ms)
    const pb = columns[1].entries.map((e) => kstParts(e.at).ms)
    const pair = closestPair(pa, pb, SETLOG_V0.overlapMinutes)
    if (pair !== null) {
      overlap = { a: pair.a, b: pair.b }
      const ea = columns[0].entries[pair.a]
      const eb = columns[1].entries[pair.b]
      const first = pa[pair.a] <= pb[pair.b] ? [ea.time, columns[0].name, eb.time, columns[1].name] : [eb.time, columns[1].name, ea.time, columns[0].name]
      overlapLine = `같은 시간대 · ${first[0]} ${first[1]} · ${first[2]} ${first[3]}`
    }
  }
  return {
    day,
    dayText: setlogDayText(day),
    columns,
    overlap,
    overlapLine,
    counts: { monthEntries: mine.length, monthDays: byDay.size, notShown },
  }
}

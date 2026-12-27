/**
 * ink 데이트 아카이브의 자리 · 길이 · 고르기 규칙(I2 나 10 · 11절). 지시문과 검사가 이 파일의 숫자 하나를 읽는다.
 * 순수 함수 - LLM · DB · 시계 · 난수 0. 부르는 차례는 `supabase/functions/_shared/dateArchiveInkRun.ts`가 정한다.
 */
import { splitSentences, toneViolations } from './contentChecks'
import { DATE_TITLE_LINE, bannedIn, lengthOf, titleProblems, type LengthLimit } from './monthInk'

/** 글자 수는 번호를 값으로 바꾼 뒤 공백까지 센 코드포인트. 최대값은 틀에 들어간다(`render/tests/test_i2b_dates.py`가 긴 낱말 견본으로 잰다). */
export const OPENING_LIMIT: LengthLimit = { goal: 47, min: 20, max: 55 }
/** 사진 설명이 없는 곳의 값. */
export const CAPTION_LIMIT: LengthLimit = { goal: 60, min: 15, max: 115 }
/** 사진 설명이 있는 곳(I2 다 ③) - `min`보다 짧게 써 오면 한 번 다시 쓰게 한다. 확인에서 문장이 빠져 짧아진 것은 `CAPTION_LIMIT.min`까지 그대로 싣는다. */
export const CAPTION_SEEN_LIMIT: LengthLimit = { goal: 115, min: 60, max: CAPTION_LIMIT.max }
export const QUESTION_LIMIT: LengthLimit = { goal: 30, min: 10, max: 36 }

/** AI의 셋째 물음을 쓸 수 없을 때. 샘플 모드(`scripts/ops/sampleOutputs.ts`)가 쓰던 문구다 - 그 밖에 정해진 문구가 없었다(PM 확인 대상). */
export const DATE_FALLBACK_QUESTION = '다음 데이트에서 해보고 싶은 것이 있나요?'

interface DateLike {
  readonly id: string
  readonly recalled?: boolean
  readonly source: {
    readonly dateOn: string
    readonly stops: readonly { readonly seq: number; readonly time?: string; readonly placeName: string | null; readonly photos: readonly unknown[]; readonly userNotes: readonly unknown[] }[]
  }
}
const bySeq = <D extends DateLike>(d: D): D['source']['stops'] => [...d.source.stops].sort((a, b) => a.seq - b.seq)
const earlier = (a: DateLike, b: DateLike): number => (a.source.dateOn < b.source.dateOn ? -1 : a.source.dateOn > b.source.dateOn ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** 첫 구간과 마지막 구간의 시각 폭(분) - 시각을 아는 구간끼리만. 앞 구간보다 이른 시각은 자정을 넘긴 것이다. */
function spanMinutes(d: DateLike): number {
  const at: number[] = []
  for (const s of bySeq(d)) {
    if (s.time === undefined) continue
    const [h, m] = s.time.split(':').map(Number)
    let minute = h * 60 + m
    while (at.length > 0 && minute < at[at.length - 1]) minute += 1440
    at.push(minute)
  }
  return at.length < 2 ? 0 : at[at.length - 1] - at[0]
}

/** 대표 데이트(10절) - 이번 달 먼저 → 구간 사진 수 → 두 사람 기록이 있는 구간 수 → 시각 폭 → 이른 날짜. 같은 기록이면 늘 같은 날이다. */
export function leadDate<D extends DateLike>(dates: readonly D[]): D | null {
  const rank = (d: D): number[] => [
    d.recalled === true ? 0 : 1,
    d.source.stops.reduce((n, s) => n + s.photos.length, 0),
    d.source.stops.filter((s) => s.userNotes.length > 0).length,
    spanMinutes(d),
  ]
  return [...dates].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)]
    const i = x.findIndex((v, k) => v !== y[k])
    return i === -1 ? earlier(a, b) : y[i] - x[i]
  })[0] ?? null
}

/** 둘째 데이트 - 본지가 얇을 때 렌더러가 더 싣는 날. 렌더러(`ink_compose.pick_dates`)와 같은 규칙이다: 대표가 아닌 이번 달 데이트 가운데 재료가 가장 많은 날, 같으면 이른 날짜. */
export function secondDate<D extends DateLike>(dates: readonly D[], lead: D): D | null {
  const material = (d: D): number => d.source.stops.reduce((n, s) => n + 1 + s.photos.length + s.userNotes.length, 0)
  return dates.filter((d) => d.recalled !== true && d.id !== lead.id).sort((a, b) => material(b) - material(a) || earlier(a, b))[0] ?? null
}

/** 조사 하나만 다음 줄로 넘어간 제목("강가 계단" / "에서 …"). */
const JOSA_ONLY = /^(?:에서|에게|에|의|으로|로|까지|부터|은|는|이|가|을|를|과|와|도|만)(?=\s|$)/

/** 데이트 제목 - 줄 길이 · 명사로 끝남 · 금지어 · 조사만 넘긴 줄. 걸린 갈래만. */
export function dateTitleProblems(lines: readonly string[], names: readonly string[], recalled: boolean): string[] {
  return [...titleProblems(lines, { at: 'date' }, names), ...(lines.slice(1).some((l) => JOSA_ONLY.test(l)) ? ['조사만 다음 줄'] : []), ...(recalled ? recalledWords(lines.join(' ')) : [])]
}

/** 지난 데이트에 더하지 않는 말. "추억"은 어디서나 금지어다. */
export const recalledWords = (text: string): string[] => (/그때|그\s*시절|옛날/.test(text) ? ['지난 일을 꾸미는 말'] : [])

/** 셋째 물음 - 해요체 한 문장. 점수 · 가장 좋았던 것 · 까닭은 묻지 않는다. */
export function questionProblems(text: string, names: readonly string[]): string[] {
  return [
    ...(splitSentences(text).length !== 1 || toneViolations(text, 'question').length > 0 ? ['해요체 물음이 아님'] : []),
    ...(/(?<!\p{L})왜(?!\p{L})|까닭|이유|점수|몇\s*점|만점|가장|제일/u.test(text) ? ['묻지 않는 것'] : []),
    ...bannedIn(text, names),
  ]
}

/** AI 제목을 쓸 수 없을 때 - 첫 장소와 마지막 장소. 이름을 모르거나 칸보다 길면 날짜. */
export function codeDateTitle(d: DateLike): string[] {
  const [, month, day] = d.source.dateOn.split('-').map(Number)
  const names = bySeq(d).map((s) => s.placeName?.trim() || null)
  const [first, last] = [names[0] ?? null, names[names.length - 1] ?? null]
  const lines = first === null || last === null ? [] : first === last ? [first] : [`${first}에서`, `${last}까지`]
  return lines.length > 0 && lines.every((l) => lengthOf(l) >= DATE_TITLE_LINE.min && lengthOf(l) <= DATE_TITLE_LINE.max) ? lines : [`${month}월 ${day}일`]
}

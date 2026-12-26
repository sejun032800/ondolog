/**
 * 각자의 하루 표의 짧은 이름 - 어느 기록에 붙이는지 · AI가 낸 이름을 받아도 되는지 · 못 받았을 때의 이름(I2 나 3절 · R199-8).
 * 순수 함수 - LLM 0 · 시계 0. 부르는 일은 `supabase/functions/_shared/corners/setlogLabels.ts`와 생성 명령이 한다.
 */
import { evenPick } from '../setlogDay'
import { findMentions, isParticleTail } from './koreanCount'

/** 짧은 이름의 상한(코드포인트) - 저장 계약 `entries[].shortLabel`과 같다. */
export const SETLOG_LABEL_MAX = 10
/** ink 표에 실리는 수 - 기록이 많은 사람 6 · 다른 사람 3(`render/ink_compose.py` `SETLOG_A_MAX` · `SETLOG_B_MAX`와 같은 값, 시험이 맞댄다). */
export const SETLOG_TABLE_MAX = [6, 3] as const

const length = (s: string): number => Array.from(s).length
const minuteOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** 코드포인트 순서 - 렌더러(파이썬 `sorted`)와 같은 차례. */
function byCodePoint(a: string, b: string): number {
  const x = Array.from(a)
  const y = Array.from(b)
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const d = (x[i].codePointAt(0) ?? 0) - (y[i].codePointAt(0) ?? 0)
    if (d !== 0) return d
  }
  return x.length - y.length
}

/** 지면 표에 실리는 기록만. 렌더러가 고르는 것과 같은 규칙이다(기록이 많은 사람 먼저 · 같으면 이름 차례 · 시간 간격이 고르게). */
export function setlogTableEntries<E extends { readonly time: string }>(columns: readonly { readonly name: string; readonly entries: readonly E[] }[]): E[] {
  return [...columns]
    .sort((x, y) => y.entries.length - x.entries.length || byCodePoint(x.name, y.name))
    .slice(0, SETLOG_TABLE_MAX.length)
    .flatMap((c, rank) => evenPick(c.entries.map((e) => minuteOf(e.time)), SETLOG_TABLE_MAX[rank]).map((i) => c.entries[i]))
}

export interface SetlogLabelSource {
  readonly text: string
  readonly place?: string
  /** 시간대 낱말("아침"). */
  readonly timeband: string
}

/** 낱말 하나가 그 기록에 있는가 - 조사를 뗀 앞부분이 문장이나 장소의 낱말이거나 시간대 낱말이다. */
function isGroundedWord(word: string, source: SetlogLabelSource): boolean {
  for (let end = word.length; end > 0; end -= 1) {
    const stem = word.slice(0, end)
    if (!isParticleTail(stem, word.slice(end))) continue
    if (stem === source.timeband || [source.text, source.place ?? ''].some((s) => findMentions(s, stem).length > 0)) return true
  }
  return false
}

/** AI가 낸 이름을 받아도 되는가 - 10자 이하이고, 띄어 나눈 낱말이 모두 그 기록에 있다. 하나라도 없으면 버린다. */
export function isGroundedLabel(label: string, source: SetlogLabelSource): boolean {
  if (label.trim() === '' || label !== label.trim() || /[\r\n\t]/.test(label) || length(label) > SETLOG_LABEL_MAX) return false
  return label.split(/ +/).every((w) => /^[\p{L}\p{N}]+$/u.test(w) && isGroundedWord(w, source))
}

/** 이름을 받지 못했을 때 - 장소(10자 이하) → "아침 기록". */
export function fallbackSetlogLabel(source: SetlogLabelSource): string {
  const place = source.place?.trim() ?? ''
  return place !== '' && length(place) <= SETLOG_LABEL_MAX ? place : `${source.timeband} 기록`
}

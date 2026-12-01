/**
 * 2.0-C 어깨너머 — 익명 집계 → 지면 재료. 순수 함수(기획서 2절 10 · 계약 `docs/magazine-2-0/contracts/over_shoulder.json` · R158-9 ourValue 삭제).
 *
 * - 입력 = 집계 표 `over_shoulder_cells` 한 달 치(기간 · 지표 · 칸 · 쌍 수 · 값 - 커플 id 0). 집계는 DB 함수 `over_shoulder_aggregate`(service_role).
 * - 문: 활성 커플 100쌍 미만이면 코너가 열리지 않는다(행 0 · 노트 줄 0 - R166-2). 칸마다 20쌍 미만이면 그 칸을 지운다.
 *   열렸는데 남은 칸이 0이면 null(열린 달 재료 없음 → "어깨너머 — 20쌍 이상이 모인 칸이 없어 싣지 않았습니다").
 * - 비율 · 분포만 · 절대량 0 · 판정 0 · 우리 커플 값 · 순위 · 평균선 0. 규준 · 합성 통계를 다른 커플인 것처럼 싣는 일 0(입력은 집계 표뿐).
 * 지표 목록(OVER_SHOULDER_METRICS)은 ⑨ PM 결정 대상 - 메인 세션 안.
 */

import { OVER_SHOULDER_GATE } from './outsideSchedule20c'

export interface OverShoulderCellRow {
  readonly metric: string
  readonly cell: string
  readonly couples: number
  /** 0 ~ 1(소수 넷째 자리) · 'active' 행은 null. */
  readonly value: number | null
}

type MetricKind = 'ratio' | 'mode'

interface MetricDef {
  readonly key: string
  readonly label: string
  readonly kind: MetricKind
  /** 분포 지표의 칸 이름(칸 코드 → 지면 글자). 동률이면 이 표의 앞 칸. */
  readonly cells?: readonly (readonly [string, string])[]
}

/** 지면 순서 = 이 표 순서(틀 2열 × 3줄). */
export const OVER_SHOULDER_METRICS: readonly MetricDef[] = [
  { key: 'date_photo', label: '사진을 한 장 이상 남긴 데이트', kind: 'ratio' },
  { key: 'date_memo', label: '메모를 남긴 데이트', kind: 'ratio' },
  { key: 'date_new_region', label: '처음 가 본 동네가 있던 데이트', kind: 'ratio' },
  {
    key: 'chat_weekday', label: '대화가 가장 많이 오간 요일', kind: 'mode',
    cells: [['1', '월요일'], ['2', '화요일'], ['3', '수요일'], ['4', '목요일'], ['5', '금요일'], ['6', '토요일'], ['7', '일요일']],
  },
  {
    key: 'photo_timeband', label: '사진을 가장 많이 남긴 시간대', kind: 'mode',
    cells: [['0', '밤 12시 ~ 새벽 3시'], ['1', '새벽 3시 ~ 6시'], ['2', '아침 6시 ~ 9시'], ['3', '오전 9시 ~ 낮 12시'],
      ['4', '낮 12시 ~ 오후 3시'], ['5', '오후 3시 ~ 6시'], ['6', '저녁 6시 ~ 9시'], ['7', '밤 9시 ~ 12시']],
  },
  { key: 'setlog_couples', label: '각자의 하루를 남긴 커플', kind: 'ratio' },
]

export interface OverShoulderCell {
  readonly key: string
  readonly label: string
  /** "82%" · "토요일" - 비율은 반올림(0.5 올림) 정수 %. */
  readonly valueText: string
  readonly n: number
  /** "180쌍" */
  readonly nText: string
}

export interface OverShoulderPayload {
  readonly activeCouples: number
  /** "1,240쌍" */
  readonly activeCouplesText: string
  readonly cells: readonly OverShoulderCell[]
  /** 20쌍 미만이라 지운 칸 수(0이면 지면 바닥 줄째 빠짐). */
  readonly redacted: number
  /** "2칸" · 0이면 빈 글자. */
  readonly redactedText: string
}

const fmtCount = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** 활성 커플 수(집계 'active' 행) - 없으면 null(= 기준선 전). */
export function overShoulderActive(rows: readonly OverShoulderCellRow[]): number | null {
  const a = rows.find((r) => r.metric === 'active' && r.cell === 'all')
  return a ? a.couples : null
}

/**
 * 지면 재료. 기준선 전(활성 < 100 · 집계 없음) = null(행을 만들지 않음). 열렸는데 남은 칸 0 = 'empty'.
 */
export function overShoulderPayload(rows: readonly OverShoulderCellRow[]): OverShoulderPayload | 'empty' | null {
  const active = overShoulderActive(rows)
  if (active === null || active < OVER_SHOULDER_GATE.minActiveCouples) return null
  const cells: OverShoulderCell[] = []
  let redacted = 0
  for (const def of OVER_SHOULDER_METRICS) {
    const mine = rows.filter((r) => r.metric === def.key)
    if (mine.length === 0) continue
    const n = Math.min(...mine.map((r) => r.couples))
    if (n < OVER_SHOULDER_GATE.minCellCouples) {
      redacted += 1
      continue
    }
    let valueText: string | null = null
    if (def.kind === 'ratio') {
      const v = mine.find((r) => r.cell === 'ratio')?.value
      if (v !== null && v !== undefined) valueText = `${Math.floor(v * 100 + 0.5)}%`
    } else {
      let best: { label: string; v: number } | null = null
      for (const [code, label] of def.cells ?? []) {
        const v = mine.find((r) => r.cell === code)?.value ?? 0
        if (best === null || v > best.v) best = { label, v }
      }
      if (best !== null && best.v > 0) valueText = best.label
    }
    if (valueText === null) continue
    cells.push({ key: def.key, label: def.label, valueText, n, nText: `${fmtCount(n)}쌍` })
  }
  if (cells.length === 0) return 'empty'
  return { activeCouples: active, activeCouplesText: `${fmtCount(active)}쌍`, cells, redacted, redactedText: redacted > 0 ? `${redacted}칸` : '' }
}

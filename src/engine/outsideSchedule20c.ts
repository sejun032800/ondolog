/**
 * 2.0-C 바깥 코너(특별 게스트 · 어깨너머 · 협찬)가 그달에 "열리는지"와 발행 노트 빠짐 줄 판정 — 순수 함수(ROADMAP r166 R166-2 · 위임 ⓪-c).
 *
 * - **그달에 원래 열리지 않는 코너 = 코너 행 0 · 노트 줄 0**: 협찬(없는 달) · 특별 게스트(관계 기념일 없는 달) · 어깨너머(활성 커플 100쌍 전).
 * - **열린 달인데 재료가 없으면 = skipped(insufficient_input) 행 · "코너 — 이유" 한 줄**: 기념일 달인데 두 사람이 함께 고른 글 0 ·
 *   기준선 뒤인데 칸이 모두 20쌍 미만. 협찬은 열린 달 = 협찬이 있는 달이라 이 갈래가 없다(R160-5 - 줄 0).
 * 렌더러 짝: `render/outside20.py` `note_line`(행 없음 = 줄 0). 기념일 판정은 부록 달력 · 다음 달과 같은 함수(`relationshipMilestonesInMonth`).
 */

import { OPENING_CORNER_GUEST, relationshipMilestonesInMonth } from './issueSupplements'

export type OutsideCorner = 'special_guest' | 'over_shoulder' | 'sponsored'

/** 어깨너머 문(기획서 2절 10) - 활성 커플 100쌍 이상 · 칸마다 20쌍 이상. */
export const OVER_SHOULDER_GATE = { minActiveCouples: 100, minCellCouples: 20 } as const

export interface OutsideMonthFacts {
  /** 'YYYY-MM' - 호의 달. */
  readonly month: string
  readonly relationshipStart: string | null
  /** 그 호를 만들 때 쓰는 집계의 활성 커플 수(집계가 없으면 null = 기준선 전과 같다). */
  readonly activeCouples: number | null
  /** 그달 협찬 칸이 있는지(운영 스크립트가 넣은 `sponsor_slots` 행). */
  readonly sponsorSlot: boolean
}

/** 그달에 이 코너가 열리는지(재료와 무관 - 일정 · 기준선 · 협찬 유무만). */
export function outsideCornerOpen(corner: OutsideCorner, f: OutsideMonthFacts): boolean {
  if (corner === 'special_guest') return relationshipMilestonesInMonth(f.relationshipStart, f.month).length > 0
  if (corner === 'over_shoulder') return f.activeCouples !== null && f.activeCouples >= OVER_SHOULDER_GATE.minActiveCouples
  return f.sponsorSlot
}

/**
 * 코너 행을 어떻게 남길지.
 *   'none'    - 행 0(그달에 열리지 않음 → 노트 줄 0)
 *   'skipped' - 열린 달 재료 없음(skipped · insufficient_input → 노트 한 줄)
 *   'ready'   - 실림
 */
export type OutsideRowDecision = 'none' | 'skipped' | 'ready'

export function outsideRowDecision(corner: OutsideCorner, open: boolean, hasMaterial: boolean): OutsideRowDecision {
  if (!open) return 'none'
  if (hasMaterial) return 'ready'
  // 협찬은 열린 달에 재료가 늘 있다(협찬 칸 = 재료). 혹시 비면 행을 남기지 않는다(줄 0 - R160-5)
  return corner === 'sponsored' ? 'none' : 'skipped'
}

/** 발행 노트 빠짐 줄 이유(렌더러 `outside20.py`와 같은 문장 - 시험이 대조). */
export const OUTSIDE_SKIP_REASONS: Readonly<Record<Exclude<OutsideCorner, 'sponsored'>, string>> = {
  special_guest: '실을 글이 없어 싣지 않았습니다',
  over_shoulder: '20쌍 이상이 모인 칸이 없어 싣지 않았습니다',
}

export const OUTSIDE_CORNER_LABELS: Readonly<Record<OutsideCorner, string>> = {
  special_guest: '특별 게스트',
  over_shoulder: '어깨너머',
  sponsored: '협찬',
}

/** 노트 한 줄(없으면 null). 렌더러가 실제로 쓰는 줄과 같은 꼴. */
export function outsideNoteLine(corner: OutsideCorner, decision: OutsideRowDecision): string | null {
  if (decision !== 'skipped' || corner === 'sponsored') return null
  return `${OUTSIDE_CORNER_LABELS[corner]} — ${OUTSIDE_SKIP_REASONS[corner]}`
}

/**
 * ⓪-b 다음 달 「다음 달에 할 수 있는 것」 사실 문장 상수(R165-7 수락). 달력 사실로만 정해지는 코너만 - 지금은 특별 게스트 하나.
 * 약속 문장("다음 호에 실립니다") 0 - 시험이 `promise_check`와 같은 낱말로 대조.
 */
export const OPENING_CORNER_TEXTS = {
  special_guest: OPENING_CORNER_GUEST,
} as const

/** 다음 달에 열리는 코너의 사실 문장. 다음 달 기념일이 있을 때만 특별 게스트 줄. */
export function openingCornerTexts(nextMonth: string, relationshipStart: string | null): string[] {
  return relationshipMilestonesInMonth(relationshipStart, nextMonth).length > 0 ? [OPENING_CORNER_TEXTS.special_guest] : []
}

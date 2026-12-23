/**
 * 두 사람의 결(연애 DNA) — 지면의 **숫자 칸** 산출(순수 함수 · 결정론). MASTER 17-2 · 기획서 2절 4. · 위임 `m20-a1` ②.
 *
 * 문장(설명 · 애착 조합 해설 · 강점 · 보완 · 실행 팁)은 코너 생성(LLM 1회, `supabase/functions/_shared/corners/loveDna.ts`)이 쓰고,
 * 이 파일은 그 문장이 대조할 숫자를 정한다.
 *
 * ── 계수 (DNA 계수는 코드 상수 + `coeffVersion` — 위임 "금지 · 멈춤", app_config 키 0) ──────────
 * 기저 61 / 65 / 69 · 클램프 50 / 100은 MASTER 17-2 확정값이다. 엔진 함수(`dnaScore.ts`)는 계수를 인자로만 받는 규칙 그대로이고,
 * 이 파일이 호출부로서 상수를 넘긴다(MASTER 17-2 "계수 출처" 표의 app_config 자리를 코드 상수로 바꾼 것 — 2.0-0 PM 결정 3).
 *
 * ── `chatDelta` v0 (ROADMAP r158 R158-2 "A′") ──────────────────────────
 * 리듬 r = 답장 간격 중앙값 60초 이하 1 · 3시간(10800초) 이상 0 · 그 사이 로그 척도
 *   `r = clamp(1 − (ln m − ln 60)/(ln 10800 − ln 60), 0, 1)`
 * 주고받기 t = 비율 0.2 이하 0 · 0.6 이상 1 · `t = clamp((T − 0.2)/0.4, 0, 1)`
 * `chatDelta = −10 + 35 × (0.5r + 0.5t)` · 계수 버전 `dna_v0`(기저 61/65/69와 한 묶음 - MASTER 17-2 "하나의 coeffVersion").
 * **지표가 하나라도 없으면**(채팅 지표 엔진이 null - 묶음 2개 미만 · 한 사람만 말함) `chatDelta = null` · `chatApplied = false` ·
 * `total = clamp(base)` — 0으로 채우지 않는다. 지면 · 발행 노트는 `chatApplied`로 "채팅 반영 전" 표지를 단다.
 * 이유(R158-2): 몇 시간 단위 답장을 0점 근처로 몰면 "답장이 느리면 덜 맞는다"로 읽혀 판정 금지(3-7)에 걸린다 → 3시간 앵커.
 * v1은 실제 분포의 분위수로 다시 맞춘다.
 *
 * ── 지난 호 대비 ──────────────────────────────────────────────────────
 * 저장된 지난 코너 값(`corners.content.payload.score.total`)과 뺀다. 지난 호 코너가 없으면 `firstIssue = true`("첫 호").
 * 지난 호가 "채팅 반영 전"이고 이번 호가 반영 뒤인 경우도 그대로 뺀다(두 값 모두 지면에 실린 숫자다).
 *
 * ── 빅5 비교 · 스턴버그 겹침 ─────────────────────────────────────────────
 * - 빅5 축마다 두 값 · 차이(절댓값). `relation`: 차이 < 15 → `close`(가까움) · 그 밖 `apart`(다름). 15는 v0(0~100 척도의
 *   여섯째쯤 — PM 승인 대상, 계약 open_questions "aligned/complementary 판정 기준"). 판정어가 아니라 거리의 이름이다.
 * - 스턴버그 세 성분마다 두 값 · 겹침 = 둘 중 작은 값(삼각형이 겹치는 넓이의 성분별 근사 — 지면 그림용 숫자).
 * - 실행 팁(`actionTips`)은 일치율 60 이하에서만 둔다(MASTER 17-2 점수 범위 표).
 */

import {
  DNA_SCORE_MAX,
  DNA_SCORE_MIN,
  computeChatDelta,
  computeDnaBaseScore,
  chatRhythmScore,
  chatTurnScore,
  computeTotalScore,
  type ChatDeltaCoefficients,
  type DnaBaseScoreCoefficients,
} from './dnaScore'
import type { BigFive, CoupleProfiles, PersonProfile } from './coupleProfile'
import type { ChatMetrics } from './chatMetrics'
import type { AttachmentType } from '../constants/attachment'

/** MASTER 17-2 확정 기저 세 값. */
export const DNA_BASE_COEFFICIENTS: DnaBaseScoreCoefficients = { contrast: 61, neutral: 65, best: 69 }
/** `chatDelta` v0 계수(ROADMAP r158 R158-2 A′). 바꾸면 `DNA_COEFF_VERSION`을 올린다. */
export const DNA_CHAT_DELTA_V0: ChatDeltaCoefficients = {
  rhythmFastSeconds: 60,
  rhythmSlowSeconds: 10800,
  turnLow: 0.2,
  turnHigh: 0.6,
  rhythmWeight: 0.5,
  min: -10,
  max: 25,
}
/** 기저 세 값 + `chatDelta` v0 한 묶음의 계수 버전(MASTER 17-2 "하나의 coeffVersion으로 함께"). */
export const DNA_COEFF_VERSION = 'dna_v0'
/** ⑨ 승인 전(2.0-A1 1차) 산출에 적힌 계수 버전 - 이미 저장된 호를 읽을 때만 만난다. 새 산출은 쓰지 않는다. */
export const DNA_COEFF_VERSION_BASE_ONLY = 'dna_base_only'
/** 실행 팁 문턱(이하에서만). */
export const DNA_ACTION_TIP_MAX_TOTAL = 60
/** 빅5 축 거리 이름 문턱(v0). */
export const DNA_AXIS_CLOSE_GAP = 15

export const BIG_FIVE_AXES: readonly { readonly key: keyof BigFive; readonly label: string }[] = [
  { key: 'o', label: '개방성' },
  { key: 'c', label: '성실성' },
  { key: 'e', label: '외향성' },
  { key: 'a', label: '우호성' },
  { key: 'n', label: '감정의 진폭' },   // R160-5 - 표시 이름만(키 · 계산 그대로). 지면 출력에 "신경성" 0
]

export interface DnaAxis {
  readonly key: keyof BigFive
  readonly label: string
  readonly a: number
  readonly b: number
  readonly gap: number
  readonly relation: 'close' | 'apart'
}

export interface DnaSternbergPart {
  readonly a: number
  readonly b: number
  readonly shared: number
}

export interface LoveDnaFacts {
  readonly score: {
    readonly base: number
    /** 채팅 지표(답장 간격 중앙값 · 주고받기 비율)가 하나라도 없으면 null(채팅 반영 전). */
    readonly chatDelta: number | null
    /** 2.0-NF(R199-3) - `chatDelta`를 답장 간격 몫과 주고받기 몫으로 나눈 정수. 합 = chatDelta. 채팅 반영 전이면 칸 없음. */
    readonly chatDeltaParts?: ChatDeltaParts
    readonly chatApplied: boolean
    readonly total: number
    readonly coeffVersion: string
    readonly previousTotal: number | null
    /** total − previousTotal(정수 - R171-6). 첫 호면 null. */
    readonly delta: number | null
    readonly firstIssue: boolean
  }
  readonly partners: readonly [DnaPartner, DnaPartner]
  readonly bigFive: readonly DnaAxis[]
  readonly sternberg: { readonly intimacy: DnaSternbergPart; readonly passion: DnaSternbergPart; readonly commitment: DnaSternbergPart }
  /** `pairLabel` = 지면 짝 이름(`ATTACHMENT_PAIR_LABELS`) - 애착 유형 이름 대신. */
  readonly attachment: { readonly a: AttachmentType; readonly b: AttachmentType; readonly pairLabel: string }
  readonly actionTipsAllowed: boolean
}

/**
 * 애착 조합 → 지면 짝 이름(R158-8 ① · 2.0-D 정정 1). 지면 「마음을 기대는 방식」의 표제 자리에 싣는다.
 * **애착 유형 이름(안정형 · 불안형 · 회피형 · 혼란형 등)을 쓰지 않는다** - MASTER 10-5-3 재프레이밍. 명사형 라벨 · 판정 · 결핍 표현 0
 * (좋다/나쁘다 · 부족 · 문제 · 안 맞음 없음). 순서가 없는 조합 10개(키 = 코드값 두 개를 사전순으로 `+`로 이음).
 * 문장: ROADMAP r160 R160-2 - 9개 승인 · "회피 + 혼란"(`avoidant+fearful`)만 교체. 시험이 10개 문자열을 고정한다.
 */
export const ATTACHMENT_PAIR_LABELS: Readonly<Record<string, string>> = {
  'secure+secure': '서로의 속도를 기다려 주는 짝',
  'anxious+secure': '건넨 마음이 든든하게 닿는 짝',
  'avoidant+secure': '각자의 자리를 지켜 주는 짝',
  'fearful+secure': '출렁이는 마음을 함께 건너는 짝',
  'anxious+anxious': '마음을 자주 건네는 짝',
  'anxious+avoidant': '다가가는 마음과 쉬어 가는 마음이 만나는 짝',
  'anxious+fearful': '마음이 크게 오가는 짝',
  'avoidant+avoidant': '혼자의 시간을 서로 아껴 주는 짝',
  'avoidant+fearful': '고요한 마음과 오가는 마음이 만나는 짝',   // R160-2 교체(회피 + 혼란) - 나머지 9개는 R160-2 승인
  'fearful+fearful': '밀물과 썰물을 함께 지나는 짝',
}

/** 두 사람의 애착 코드값 → 짝 이름(순서 무관 · 결정론). */
export function attachmentPairLabel(x: AttachmentType, y: AttachmentType): string {
  const key = [x, y].sort().join('+')
  const label = ATTACHMENT_PAIR_LABELS[key]
  if (label === undefined) throw new RangeError(`애착 조합 표에 없는 짝 (${key})`)
  return label
}

export interface DnaPartner {
  readonly name: string
  readonly labelKo: string | null
  /** 빅5 다섯 값(정수 · 키 o c e a n - R161-8). 저장 `bigFive[]`와 같은 값. */
  readonly bigFive: BigFive
}

export type LoveDnaResult = { readonly ok: true; readonly facts: LoveDnaFacts } | { readonly ok: false; readonly skip: 'no_personality' }

function partnerOf(p: PersonProfile): DnaPartner {
  return { name: p.name, labelKo: p.labelKo, bigFive: { o: p.bigFive.o, c: p.bigFive.c, e: p.bigFive.e, a: p.bigFive.a, n: p.bigFive.n } }
}

function sternbergPart(x: number, y: number): DnaSternbergPart {
  return { a: x, b: y, shared: Math.min(x, y) }
}

/** `chatDelta`가 읽는 채팅 지표 두 칸(`chatMetrics.ts` 결과의 일부). */
export type DnaChatInput = Pick<ChatMetrics, 'replyGap' | 'turnTaking'>

/** 두 지표가 모두 있을 때만 v0 값, 하나라도 없으면 null(0으로 채우지 않는다 - R158-2). */
export function chatDeltaOf(chat: DnaChatInput): number | null {
  const median = chat.replyGap?.all.median
  if (median === undefined || chat.turnTaking === null) return null
  return computeChatDelta({ replyGapMedianSeconds: median, turnTakingRatio: chat.turnTaking }, DNA_CHAT_DELTA_V0)
}

export interface ChatDeltaParts {
  readonly reply: number
  readonly balance: number
}

/**
 * `chatDelta`(정수 total − 기저)를 답장 간격 몫 · 주고받기 몫으로 나눈다(2.0-NF · R199-3). 두 몫의 합 = `chatDelta`.
 * ① 몫 = 식의 바닥(−10)과 폭(35)을 가중(0.5씩)대로 나눈 것: `−5 + 17.5 × r` · `−5 + 17.5 × t`.
 * ② 일치율이 50 · 100에서 잘리면 넘친 만큼을 **같은 부호의 몫에서 크기에 비례해** 덜어 낸다.
 * ③ 둘 다 내림하고 모자란 만큼 1씩 소수가 큰 쪽부터(같으면 답장부터) 더한다.
 */
export function splitChatDelta(base: number, r: number, t: number, chatDelta: number, c: ChatDeltaCoefficients = DNA_CHAT_DELTA_V0): ChatDeltaParts {
  const span = c.max - c.min
  const raw = [c.rhythmWeight * (c.min + span * r), (1 - c.rhythmWeight) * (c.min + span * t)]
  const sum = base + raw[0] + raw[1]
  const excess = sum > DNA_SCORE_MAX ? sum - DNA_SCORE_MAX : sum < DNA_SCORE_MIN ? sum - DNA_SCORE_MIN : 0
  const same = raw.map((x) => (x * excess > 0 ? x : 0))
  const pool = same[0] + same[1]
  const parts = raw.map((x, i) => (excess === 0 ? x : x - (excess * same[i]) / pool))
  const out = parts.map(Math.floor)
  const order = parts[1] - out[1] > parts[0] - out[0] ? [1, 0] : [0, 1]
  const short = chatDelta - out[0] - out[1]
  if (short < 0 || short > 2) throw new RangeError(`splitChatDelta: 몫의 합이 맞지 않는다 (${short})`)
  for (let i = 0; i < short; i += 1) out[order[i]] += 1
  return { reply: out[0] + 0, balance: out[1] + 0 }   // + 0: -0을 0으로
}

/**
 * 지면 숫자 칸. `previousTotal`은 지난 호에 저장된 일치율(없으면 null = 첫 호). `chat`은 그 기간의 채팅 지표.
 * 두 사람 중 한 명이라도 성격 데이터가 없으면 빠진다(기획서 2절 4.).
 */
export function computeLoveDnaFacts(profiles: CoupleProfiles, previousTotal: number | null, chat: DnaChatInput): LoveDnaResult {
  const { a, b } = profiles
  if (a === null || b === null) return { ok: false, skip: 'no_personality' }
  const base = computeDnaBaseScore(a.enneagramCore, b.enneagramCore, DNA_BASE_COEFFICIENTS)
  const chatDeltaRaw = chatDeltaOf(chat)
  // R171-6 - 지면 숫자는 정수. total을 여기서 **한 번** 반올림하고, "대화에서" = 정수 total − 기저(정수) → 더하면 합계와 같다(61 + 23 = 84).
  // 지난 호 값도 정수로 읽어 뺀다(2.0-X 전에 저장된 소수 값 83.66 → 84). LLM 입력 · 숫자 대조 · 지면이 모두 이 정수를 본다.
  const total = Math.round(computeTotalScore(base, chatDeltaRaw ?? 0))   // null이면 기저만(채팅 반영 전) - chatDelta 칸은 null 그대로
  const chatDelta = chatDeltaRaw === null ? null : total - base
  const median = chat.replyGap?.all.median
  const parts =
    chatDelta === null || median === undefined || chat.turnTaking === null
      ? null
      : splitChatDelta(base, chatRhythmScore(median, DNA_CHAT_DELTA_V0), chatTurnScore(chat.turnTaking, DNA_CHAT_DELTA_V0), chatDelta)
  const previous = previousTotal === null ? null : Math.round(previousTotal)
  const delta = previous === null ? null : total - previous
  return {
    ok: true,
    facts: {
      score: {
        base,
        chatDelta,
        ...(parts === null ? {} : { chatDeltaParts: parts }),
        chatApplied: chatDelta !== null,
        total,
        coeffVersion: DNA_COEFF_VERSION,
        previousTotal: previous,
        delta,
        firstIssue: previous === null,
      },
      partners: [partnerOf(a), partnerOf(b)],
      bigFive: BIG_FIVE_AXES.map(({ key, label }) => {
        const gap = Math.abs(a.bigFive[key] - b.bigFive[key])
        return { key, label, a: a.bigFive[key], b: b.bigFive[key], gap, relation: gap < DNA_AXIS_CLOSE_GAP ? 'close' : 'apart' }
      }),
      sternberg: {
        intimacy: sternbergPart(a.sternberg.intimacy, b.sternberg.intimacy),
        passion: sternbergPart(a.sternberg.passion, b.sternberg.passion),
        commitment: sternbergPart(a.sternberg.commitment, b.sternberg.commitment),
      },
      attachment: { a: a.attachment, b: b.attachment, pairLabel: attachmentPairLabel(a.attachment, b.attachment) },
      actionTipsAllowed: total <= DNA_ACTION_TIP_MAX_TOTAL,
    },
  }
}

/** 클램프 경계(MASTER 17-2 기본값) - 다른 파일이 다시 적지 않게 여기서 함께 내보낸다. */
export const DNA_CLAMP = { min: DNA_SCORE_MIN, max: DNA_SCORE_MAX } as const

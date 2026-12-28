/**
 * 운영자 경로 - 생성 (M2-b 샘플 출력 모드 · 84-a 실제 모드). 위임: .claude/state/prompts/phase-7/54-corner-pipeline-operator-path.md
 * + .claude/state/prompts/phase-7/84-a-dispatch-llm-safety.md (ROADMAP r124 R124-2~4)
 *
 * ── 84-a 실제 모드 (`mode: 'live'`) ─────────────────────────────────────
 * - **기본은 샘플 모드**다. 실제 모드는 호출부(CLI `--mode live`)가 명시하고 `live` 의존성(클라이언트 만들기 · 시계)을 넘길 때만.
 * - 가드는 그대로 먼저 돈다: 시험 커플(`assertTestCouple`) · P0 대상 조건. 가드 밖이면 LLM 0으로 멈춘다(실제 사용자 0).
 * - 모델 fail-closed(R21-1): `app_config.llm_provider`가 허용 목록 안일 때만(`resolveLlmModel`). 아니면 **호 행을 만들기 전에**
 *   거부(코드 숫자) - LLM 0 · DB 쓰기 0.
 * - 시간: 코너 8분 · 1호 20분(주입 시계) - 호출 1번 120초는 `llmClient`. 1호 비용 $2(실제 사용량 누적 + 다음 호출 최악).
 * - 사용량은 `corners.llm_usage`(숫자 · 코드만).
 *
 * 흐름(MASTER §17-0-10-B): P0 초안 행 -> P1 입력 조립(기존) -> 코너 3종(기존 골격 그대로, 응답 자리만 샘플) ->
 * 검증·원문 채우기(기존) -> 저장(기존 `saveCornerResult.ts`) -> P7 미디어 복제.
 *
 * ── 이 파일이 하지 않는 것 ────────────────────────────────────────────────
 * - **실제 API 호출을 하지 않는다.** 응답 자리에는 `SampleLlmClient`(네트워크 없음)만 들어간다. 실제 호출 경로를 부르는
 *   인수도 없다. 모델 식별자(`app_config`)를 읽지도 채우지도 않는다 - 모델이 `tbd`이면 생성이 돌지 않는 기존 fail-closed
 *   (§17-0-10-H)는 실제 호출 경로의 것이고, 이 파일은 그 경로를 지나지 않는다.
 * - 검증기·골격·코너 코드를 고치지 않는다. 검증된 content를 저장 뒤에 고치지 않는다.
 * - 시험 커플이 아니면 돌지 않는다(`assertTestCouple`).
 *
 * ── 안전 정지 (R20-2, §17-0-9-F-2) ───────────────────────────────────────
 * 골격이 `outcome: 'halted'`를 돌려주면: LLM 호출 0건, 코너는 `pending` 그대로, 운영 경보 `usage_over`를 남긴다 -
 * `detail = { stage: 'input_halt', cornerType, estimatedInputTokens, limit }`(숫자와 종류뿐, 원문 없음). 열린 경보가 있으면
 * 이 호의 발행이 거부된다(`publishIssue.ts`·`fn_publish_issue`).
 */

import {
  CoupleMembershipError,
  InvalidCornerContextError,
  NO_ID_REFERENCES,
  runCornerModule,
  validateCornerResponse,
  type CornerContext,
  type CornerModule,
  type CornerResponseSpec,
} from '../../supabase/functions/_shared/cornerPipeline.ts'
import { assembleCornerInput, type AssembledInput, type InputExclusions } from '../../supabase/functions/_shared/inputAssembly.ts'
import { saveCornerFailure, saveCornerSuccess } from '../../supabase/functions/_shared/saveCornerResult.ts'
import { INPUT_TOKEN_STOP_BAND, estimateRequestTokens } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { dateArchiveModule } from '../../supabase/functions/_shared/corners/dateArchive.ts'
import { sweetWordsModule } from '../../supabase/functions/_shared/corners/sweetWords.ts'
import { thisMonthModule } from '../../supabase/functions/_shared/corners/thisMonth.ts'
import { loveDnaModule, type LoveDnaInput } from '../../supabase/functions/_shared/corners/loveDna.ts'
import { roughGuessModule, type RoughGuessInput } from '../../supabase/functions/_shared/corners/roughGuess.ts'
import { setlogLabelsModule } from '../../supabase/functions/_shared/corners/setlogLabels.ts'
import { fallbackSetlogLabel, setlogTableEntries } from '../../src/engine/corners/setlogLabel.ts'
import { leagueModule, leagueResponseSpec, type LeagueInput } from '../../supabase/functions/_shared/corners/leagueMonthly.ts'
import { assembleIssueExtras } from '../../supabase/functions/_shared/extrasAssembly.ts'
import { timeOfDayLabel } from '../../supabase/functions/_shared/timeOfDayLabel.ts'
import { periodLabelOf } from '../../supabase/functions/_shared/periodLabel.ts'
import { NEW_PAGE_TITLES, OUTSIDE_PAGE_TITLES, PARTICIPATION_PAGE_TITLES, type CornerTitles } from '../../src/types/corners/cornerTitles.ts'
import {
  AppendixPayloadSchema,
  AppendixStoredSchema,
  CORNER_SCHEMA_VERSION,
  ColophonPayloadSchema,
  ColophonStoredSchema,
  CoupleInterviewPayloadSchema,
  CoupleInterviewStoredSchema,
  NextMonthPayloadSchema,
  NextMonthStoredSchema,
  OfflineSetlogPayloadSchema,
  OfflineSetlogStoredSchema,
  PhotoBreakPayloadSchema,
  PhotoBreakStoredSchema,
  PublicationNotePayloadSchema,
  PublicationNoteStoredSchema,
  type AppendixPayload,
  type AppendixStored,
} from '../../src/types/corners/storedContent.ts'
// 2.0-B 참여형(위임 `m20-b` ③ ⑥) - 각자의 하루 · 우리 사이(LLM 0) · 입력 조립 덧붙임
import { assembleParticipation } from '../../supabase/functions/_shared/participationAssembly.ts'
import { assembleOutside } from '../../supabase/functions/_shared/outsideAssembly.ts'
import { outsideCornerOpen, outsideRowDecision, type OutsideCorner } from '../../src/engine/outsideSchedule20c.ts'
import { guestAnswersLeft, guestIssuePayload, guestTextUnapproved } from '../../src/engine/guest20c.ts'
import { overShoulderActive, overShoulderPayload } from '../../src/engine/overShoulder20c.ts'
import {
  OverShoulderPayloadSchema,
  OverShoulderStoredSchema,
  SpecialGuestPayloadSchema,
  SpecialGuestStoredSchema,
  SponsoredPayloadSchema,
  SponsoredStoredSchema,
} from '../../src/types/corners/storedContent.ts'
import { chooseSetlogDay } from '../../src/engine/setlogDay.ts'
import { INTERVIEW_V0, interviewIssueFacts } from '../../src/engine/interviewRounds.ts'
import type { ZodType } from 'zod'
// 2.0-A1 엔진(`src/engine/` - 확장자 없는 import를 갖는 파일이라 Deno 실행은 `--unstable-sloppy-imports`가 필요하다. 명령은 `generateIssueCli.ts` 머리말)
import { computeChatMetrics } from '../../src/engine/chatMetrics.ts'
import { computeLoveDnaFacts } from '../../src/engine/loveDna.ts'
import { dnaChatFacts, type DnaChatFacts } from '../../src/engine/dnaChat.ts'
import { emojiMessageCounts } from '../../src/engine/emojiText.ts'
import { matchMonthFacts } from '../../src/engine/matchMonth.ts'
import { computeRoughGuess } from '../../src/engine/roughGuess.ts'
// 2.0-A2 연애리그 별지(위임 `m20-a2` ⑧) - 관측 · 수축 v0(`LEAGUE_COEFFICIENTS = LEAGUE_V0` · r161 R161-4)
import { LEAGUE_COEFFICIENTS, computeLeagueSeason, splitLeagueWeeks, type LeagueCoefficients, type LeagueSeasonResult } from '../../src/engine/leagueSeason.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import type { SixStats } from '../../src/engine/leagueStats.ts'
import { leagueInputOf } from './leagueInput.ts'
import type { CoupleProfiles } from '../../src/engine/coupleProfile.ts'
import { kstDayKey } from '../../src/engine/temperature.ts'
import {
  choosePhotoBreaks,
  choosePostcards,
  colophonFacts,
  issuePersonLabels,
  monthCalendar,
  nextMonthFacts,
  nextMonthOf,
  type PhotoCandidate,
} from '../../src/engine/issueSupplements.ts'
// 판권 정정 창구의 문의 메일 = 운영 문의 상수 하나(값을 새로 쓰지 않는다 - 위임 ⑤)
import { LEGAL_CONTACT_EMAIL } from '../../web/src/legal/consent.ts'
import { mediaPathsOf } from './mediaCopy.ts'
// I2 나 2부 - ink의 이달의 우리(여러 단계)
import { runThisMonthInk, type MonthInkLog } from '../../supabase/functions/_shared/thisMonthInkRun.ts'
import { runDateArchiveInk, type DateInkLog } from '../../supabase/functions/_shared/dateArchiveInkRun.ts'
import { dateArchiveAnswer, dateArchiveInkSpec } from '../../supabase/functions/_shared/corners/dateArchiveInk.ts'
import { CORNER_TITLES } from '../../src/types/corners/cornerTitles.ts'
import { ThisMonthPayloadSchema, ThisMonthStoredSchema } from '../../src/types/corners/storedContent.ts'
import { monthInkInput, recentIssues, sweetMessageIds, whoWrote } from './monthInkInput.ts'
import { copyIssueMedia, type MediaCopyReport } from './mediaCopy.ts'
// I2 다 - 사진 읽기
import { runPhotoStage, type PhotoDeps, type PhotoStage, type PhotoStageReport } from './photoStage.ts'
import { PHOTO_READ_CALLS_MAX } from '../../supabase/functions/_shared/photoReadRun.ts'
import { MONTH_PHOTO_CHECK_CALLS_MAX, PHOTO_CHECK_CALLS_MAX } from '../../supabase/functions/_shared/photoCheck.ts'
import { OpsStopError, assertTestCouple } from './opsGuards.ts'
import { assertLiveTargetAllowed } from './phoneTestCouple.ts'
import type { CornerLlmUsage, CornerRow, IssueRow, IssueType, MediaStore, OpsStore } from './opsStore.ts'
import type { BeforeAttemptResult, LlmClient, LlmResponseInfo } from '../../supabase/functions/_shared/llmClient.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import {
  EDITION_LIMITS,
  CostMeter,
  ISSUE_BUDGET_USD,
  SAFETY_STOP,
  ZERO_USAGE,
  addUsage,
  callBudgetMs,
  resolveEditionModel,
  usageCostUsd,
  worstCallCostUsd,
  type AllowedLlmModel,
  type Deadline,
  type LlmUsage,
} from '../../src/engine/corners/llmSafety.ts'
import {
  SAMPLE_ENGINE_VERSION,
  createSampleLlmClient,
  sampleDateArchive,
  sampleSweetWords,
  sampleLoveDna,
  sampleRoughGuess,
  sampleLeague,
  sampleThisMonth,
} from './sampleOutputs.ts'

type CornerKind = 'date_archive' | 'sweet_words' | 'this_month'
/** 2.0-A1(위임 `m20-a1`): 두 사람의 결 · 어림짐작(LLM 1회씩) · 부록(LLM 0 - 부속 3종 · 발행 노트 재료 포함). */
type Corner20Kind = 'love_dna' | 'rough_guess' | 'appendix'
/** 2.0-A2(위임 `m20-a2`): 연애리그 별지(변동 해설 LLM 0~1회). 지면 순서 seq는 2.0-A1 코너 뒤(7). */
type LeagueKind = 'league_monthly'
/** 2.0-B(위임 `m20-b`): 각자의 하루 · 우리 사이(LLM 0) + 부속 제 행(R158-6 - 옛 호는 `appendix` 행 안). 행 seq는 리그 뒤(8 ~ 13). */
type Corner20BKind = 'offline_setlog' | 'couple_interview' | 'photo_break' | 'next_month' | 'colophon' | 'publication_note'
/** 2.0-C(위임 `m20-c`): 특별 게스트 · 어깨너머 · 협찬(LLM 0). 그달에 열린 코너만 행(seq 14 ~ 16 - R166-2). */
type Corner20CKind = OutsideCorner
type ReportCornerKind = CornerKind | Corner20Kind | LeagueKind | Corner20BKind | Corner20CKind

/** LLM 경로 코너 하나(3코너 표와 2.0 표가 같은 모양). */
interface LlmCornerEntry {
  readonly kind: CornerKind | Exclude<Corner20Kind, 'appendix'> | LeagueKind
  readonly module: CornerModule<any, any, any>
  readonly sampleOf: (input: any) => unknown
}

interface CornerEntry {
  readonly kind: CornerKind
  readonly module: CornerModule<any, any, any>
  readonly inputOf: (a: AssembledInput) => unknown
  readonly sampleOf: (input: any) => unknown
}

/** 코너 3종 - 지면 순서(seq 1~3)는 이 배열 순서다. 입력 모양은 하네스(`m1QualityRun.ts`)와 같다. */
export const CORNER_TABLE: readonly CornerEntry[] = [
  { kind: 'date_archive', module: dateArchiveModule, inputOf: (a) => ({ dates: a.dates }), sampleOf: sampleDateArchive },
  {
    kind: 'sweet_words',
    module: sweetWordsModule,
    inputOf: (a) => ({ warmthIndex: null, messages: a.messages }),
    sampleOf: sampleSweetWords,
  },
  {
    kind: 'this_month',
    module: thisMonthModule,
    inputOf: (a) => ({ messages: a.messages, photos: a.photos, dates: a.dates }),
    sampleOf: sampleThisMonth,
  },
]

/** 2.0 코너 지면 순서(seq 4 · 5 · 6). */
export const CORNER_20_ORDER: readonly Corner20Kind[] = ['love_dna', 'rough_guess', 'appendix']
export const LOVE_DNA_ENTRY: LlmCornerEntry = { kind: 'love_dna', module: loveDnaModule, sampleOf: sampleLoveDna }
export const ROUGH_GUESS_ENTRY: LlmCornerEntry = { kind: 'rough_guess', module: roughGuessModule, sampleOf: sampleRoughGuess }
/** 부록(LLM 0) 행의 `engine_version`. */
export const SUPPLEMENTS_ENGINE_VERSION = 'm20-a1-supplements-v1'
export const LEAGUE_ENTRY: LlmCornerEntry = { kind: 'league_monthly', module: leagueModule, sampleOf: sampleLeague }
/** 리그 별지를 변동 해설 없이(변동 0개 - LLM 0) 저장한 행의 `engine_version`. */
export const LEAGUE_ENGINE_VERSION = 'm20-d6-league-v2'   // R170-4 - 1면 statDeltas = 지난 호 대비(v1은 지난주 대비)
/** 2.0-B 행 순서(seq 8 ~ 13 - 리그 7 뒤). 지면 순서는 렌더러가 정한다(기획서 3절). */
export const CORNER_20B_ORDER: readonly Corner20BKind[] = ['offline_setlog', 'couple_interview', 'photo_break', 'next_month', 'colophon', 'publication_note']
/** 2.0-C 행 순서(seq 14 ~ 16 - 2.0-B 부속 13 뒤). 지면 순서는 렌더러가 정한다(기획서 3절). */
export const CORNER_20C_ORDER: readonly Corner20CKind[] = ['special_guest', 'over_shoulder', 'sponsored']
/** 2.0-C 행의 `engine_version`. */
export const OUTSIDE_ENGINE_VERSION = 'm20-c-outside-v1'
/** 각자의 하루 · 우리 사이(LLM 0) 행의 `engine_version`. */
export const PARTICIPATION_ENGINE_VERSION = 'm20-b-participation-v1'

export interface Magazine20Summary {
  readonly personality: { readonly a: boolean; readonly b: boolean }
  readonly chatMessages: number
  readonly chatSessions: number
  readonly loveDna: 'material' | 'no_personality'
  readonly roughGuess: 'material' | 'no_personality' | 'little_chat'
  /** 2.0-A2 리그 별지 - 재료 · 빠짐 사유 · 주 수(절대량 0). 규준이 주입되지 않은 실행이면 null(리그 행을 만들지 않음). */
  readonly league: { readonly status: 'material' | 'no_personality' | 'little_chat'; readonly weekCount: number; readonly chatWeekCount: number; readonly chatApplied: boolean; readonly changes: number } | null
  /** 2.0-B 각자의 하루 - 재료 있음/없음 · 그달 기록 수 · 기록이 있는 날 수(숫자만). */
  readonly setlog: { readonly status: 'material' | 'no_records'; readonly entries: number; readonly days: number }
  /** 2.0-B 우리 사이 - 재료 있음/없음 · 실은 회차 수(이월 포함) · 이월 회차 수. */
  readonly interview: { readonly status: 'material' | 'no_revealed_round'; readonly printed: number; readonly carriedIn: number }
}

/** 지난 달 호의 두 사람의 결 일치율(저장된 코너 값). 없으면 null(첫 호). */
/** 부록의 검증 명세 - "LLM 응답" 자리에 엔진이 만든 JSON이 들어간다(LLM 0). ID 참조 0 · 문장 칸 0. */
function APPENDIX_SPEC(context: CornerContext): CornerResponseSpec<AppendixPayload, AppendixStored> {
  const titles = NEW_PAGE_TITLES.appendix
  return {
    llmSchema: AppendixPayloadSchema,
    isExplicitEmpty: () => false,
    references: NO_ID_REFERENCES,
    derive: (value) => ({
      ok: true,
      value: { schemaVersion: CORNER_SCHEMA_VERSION, header: { cornerName: titles.cornerName, title: titles.pageTitle, periodLabel: periodLabelOf(context) }, payload: value },
    }),
    storedSchema: AppendixStoredSchema,
  }
}

/** 결정론 값(LLM 0)의 검증 명세 - "LLM 응답" 자리에 엔진이 만든 JSON. ID 참조 0 · 머리는 그 코너의 이름 · 제목. 2.0-B 새 행이 함께 쓴다. */
function deterministicSpec<P, S>(context: CornerContext, titles: CornerTitles, payloadSchema: ZodType<P>, storedSchema: ZodType<S>): CornerResponseSpec<P, S> {
  return {
    llmSchema: payloadSchema,
    isExplicitEmpty: () => false,
    references: NO_ID_REFERENCES,
    derive: (value) => ({
      ok: true,
      value: { schemaVersion: CORNER_SCHEMA_VERSION, header: { cornerName: titles.cornerName, title: titles.pageTitle, periodLabel: periodLabelOf(context) }, payload: value },
    }),
    storedSchema,
  }
}

const SIX_KEYS = ['pus', 'emp', 'att', 'def', 'tac', 'rea'] as const

/**
 * R170-4 - 지난 호(지난달 월간 호) 리그 1면 스탯 = **저장된** `league_monthly` content의 `current.cards[0..1].stats`(다시 계산 0 · 결정론).
 * 지난 호가 없거나 · 리그 행이 ready/published가 아니거나(빠짐) · 모양이 다르면 null(▲▼ 칸째 빠짐).
 */
export async function previousLeagueStats(store: OpsStore, params: GenerateParams): Promise<readonly [SixStats, SixStats] | null> {
  const [y, m] = params.periodStart.split('-').map(Number)
  const prev = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`
  const issue = await store.findIssue({ coupleId: params.coupleId, issueType: 'monthly', periodStart: prev })
  if (issue === null) return null
  const row = (await store.listCorners(issue.id)).find((c) => c.corner_type === 'league_monthly' && (c.status === 'ready' || c.status === 'published'))
  const cards = (row?.content as { payload?: { current?: { cards?: unknown } } } | null | undefined)?.payload?.current?.cards
  if (!Array.isArray(cards) || cards.length !== 2) return null
  const stats = cards.map((c) => (c as { stats?: Record<string, unknown> } | null)?.stats)
  const ok = (s: Record<string, unknown> | undefined): s is Record<string, number> =>
    s !== undefined && s !== null && SIX_KEYS.every((k) => typeof s[k] === 'number' && Number.isInteger(s[k]))
  if (!ok(stats[0]) || !ok(stats[1])) return null
  const six = (s: Record<string, number>): SixStats => ({ pus: s.pus, emp: s.emp, att: s.att, def: s.def, tac: s.tac, rea: s.rea })
  return [six(stats[0]), six(stats[1])]
}

async function previousDnaTotal(store: OpsStore, params: GenerateParams): Promise<number | null> {
  const [y, m] = params.periodStart.split('-').map(Number)
  const prev = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`
  const issue = await store.findIssue({ coupleId: params.coupleId, issueType: 'monthly', periodStart: prev })
  if (issue === null) return null
  const row = (await store.listCorners(issue.id)).find((c) => c.corner_type === 'love_dna' && (c.status === 'ready' || c.status === 'published'))
  const total = (row?.content as { payload?: { score?: { total?: unknown } } } | null | undefined)?.payload?.score?.total
  return typeof total === 'number' ? total : null
}

export interface GenerateParams {
  readonly coupleId: string
  /** `YYYY-MM-DD`, KST 00:00 시작 포함. */
  readonly periodStart: string
  /** `YYYY-MM-DD`, KST 00:00 끝 **미포함**(`CornerPeriod`의 반열린 구간). */
  readonly periodEndExclusive: string
  readonly cadence: 'monthly' | 'daily'
  /** 84-a: 없으면 샘플. `live`는 `deps.live`가 있어야 한다. */
  readonly mode?: 'sample' | 'live'
  /** 2.0-C ⓪-b(R165-7): 지난 호 정정 - 운영자만(CLI `--errata` 파일). 비면 판권에 칸째 없음. 부록을 새로 만들 때만 실린다(이미 ready면 그대로). */
  readonly errata?: readonly { readonly where: string; readonly text: string }[]
  /** I2 나 0-2: ink 틀에 맞는 글로 만든다(CLI `--edition ink`만 - 환경 변수로 받지 않는다). 없으면 지금 길 그대로. */
  readonly edition?: 'ink'
  /** I2 나 4절: 다시 실행해도 안 될 때만 운영자가 적는 길(CLI `--without-this-month`) - 이달의 우리 없이 이어 간다. ink에서만. */
  readonly withoutThisMonth?: boolean
}

/** `withoutThisMonth`로 비운 코너의 까닭 - 결과 파일과 코너 행에 남는다. */
export const WITHOUT_THIS_MONTH = 'operator_without_this_month'

/**
 * ink에서 여러 단계로 부르는 코너의 HTTP 시도 총수(0-3) = 단계 수(이달의 우리 7 · 데이트 둘 × 4 · 사진과 견주기는 이달의 우리 4 · 데이트 2) + 통신 오류로 다시 보내는 것 3.
 * 사진 읽기(`photo_reading`)는 코너 밖의 단계라 따로 둔다(열넷 + 3).
 * 적지 않은 코너는 기본 3이다.
 */
export const INK_CALL_BUDGETS: Readonly<Partial<Record<string, number>>> = {
  this_month: 7 + MONTH_PHOTO_CHECK_CALLS_MAX + 3,
  date_archive: 8 + PHOTO_CHECK_CALLS_MAX + 3,
  photo_reading: PHOTO_READ_CALLS_MAX + 3,
}

/** 멈춘 호를 이어 돌리는 순서 - 경보를 닫아야 다시 돈다. 이미 끝난 코너는 다시 부르지 않는다. */
export function resumeSteps(alertIds: readonly string[], edition: 'ink' | undefined): string[] {
  return [
    '이어 돌리려면:',
    `  1) 까닭을 본 뒤 SQL 편집기에서 경보 닫기: update public.ops_alerts set resolved_at = now() where id in (${alertIds.map((id) => `'${id}'`).join(', ')});`,
    `  2) 같은 생성 명령을 같은 인자로 다시 실행${edition === 'ink' ? '(--edition ink를 빼지 않는다)' : ''}`,
  ]
}

/** 84-a: 실제 모드 코너 클라이언트에 넘기는 것(키는 호출부가 더한다 - 이 파일은 키를 모른다). */
export interface LiveClientConfig {
  readonly model: AllowedLlmModel
  readonly beforeAttempt: (request: LlmRequest) => BeforeAttemptResult
  readonly onResponse: (info: LlmResponseInfo) => void
  /** ink 길에서만 - 호출 1번의 시간 상한 · HTTP 시도 총수. 없으면 클라이언트의 기본값(120초 · 3). */
  readonly callTimeoutMs?: number
  readonly callBudget?: number
}

/** 84-a: 실제 모드 의존성 - CLI는 `createLlmClient`, 시험은 가짜. 시계는 주입(시험은 실제 시계 0). */
export interface LiveDeps {
  readonly createClient: (config: LiveClientConfig) => LlmClient
  readonly now: () => number
  /** 84-f(R141-2): 로컬 시드 목록 파일들의 커플 id - 실제 모드 대상은 이 안이어야 한다(`opsGuards.ts` `assertLiveTarget`). 비어 있으면 실제 모드는 늘 멈춘다. */
  readonly seedCoupleIds: ReadonlySet<string>
  /**
   * 51- ③(R141-3): 두 겹 잠금(저장소 밖 75- 허용 목록에 두 계정 + `--allow-phone-test-couple`)을 지나 CLI가 찾은 두 폰 커플 id.
   * 있으면 실제 모드 대상은 **이 커플만**(시드 목록 길은 쓰지 않는다), 없으면 84-f 그대로(`phoneTestCouple.ts` `assertLiveTargetAllowed`).
   * `resolvePhoneTestCouple` 말고 이 값을 채우는 곳은 없다.
   */
  readonly phoneTestCoupleId?: string | null
}

/** 2.0-A2 리그 별지 의존성. 규준 파일은 호출부가 주입한다(MASTER 10-8-3) - CLI는 `src/engine/data/norm-synthetic-v3.json`을 읽어 넘긴다. */
export interface LeagueDeps {
  readonly norm: NormData
  /** **시험 전용**(관측을 끈 경로 = null 등). CLI는 넘기지 않는다 - 칸이 없으면 `LEAGUE_COEFFICIENTS`(r161 `league_v0`). */
  readonly coefficientsForTest?: LeagueCoefficients | null
}

/** 실제 모드로 저장한 코너 행의 `engine_version` 앞머리(뒤에 모델 id). 샘플(`SAMPLE_ENGINE_VERSION`)과 구별한다. */
export const LIVE_ENGINE_VERSION_PREFIX = 'llm-live-v1:'

export type CornerOutcomeLabel =
  | 'ready'
  | 'kept_ready'
  | 'skipped_insufficient_input'
  | 'failed'
  | 'halted_pending'

export interface CornerReport {
  readonly cornerType: ReportCornerKind
  readonly cornerId: string
  readonly outcome: CornerOutcomeLabel
  readonly status: string
  readonly skipReason: string | null
  /** 추정 입력 토큰(중간값, 측정값이 아니다). 재료가 없어 요청을 만들지 못한 코너는 null. */
  readonly estimatedInputTokens: number | null
  /** 이번 실행에서 샘플 클라이언트가 응답한 횟수. 실제 LLM 요청 수가 아니다. */
  readonly sampleResponses: number
  /** 84-a: 실제 모드의 HTTP 시도 수(샘플은 0). */
  readonly realApiCalls: number
  readonly detail: string | null
  /** ink의 이달의 우리만 - 부른 횟수 · 뺀 문장의 수와 까닭 · 문장마다의 근거 id(문장 내용 0). */
  readonly log?: MonthInkLog | DateInkLog
}

export interface GenerateReport {
  readonly mode: 'sample' | 'live'
  /** 실제 LLM HTTP 시도 합(샘플 모드는 항상 0). */
  readonly realApiCalls: number
  /** 84-a: 실제 모드의 모델(샘플은 null) · 누적 비용(USD). */
  readonly model: string | null
  /** 이번 실행에서 쓴 금액. */
  readonly costUsd: number
  /** 이 호에 쓴 금액 전부(앞선 실행 + 이번) - 1호 상한은 이 값으로 본다. 샘플 모드는 0. */
  readonly issueCostUsd: number
  readonly coupleId: string
  readonly issueId: string
  readonly issueCreated: boolean
  readonly period: { readonly start: string; readonly endExclusive: string }
  readonly exclusions: InputExclusions
  readonly counts: { readonly messages: number; readonly photos: number; readonly dates: number }
  readonly corners: readonly CornerReport[]
  readonly alertIds: readonly string[]
  readonly media: MediaCopyReport
  /** I2 다 사진 읽기 - 장수와 갈래만(사진 설명 0). 사진 단계를 지나지 않은 실행에는 없다. */
  readonly photos?: PhotoStageReport
  /** 2.0-A1 재료(숫자만 - 원문 · id 0). 월간 호가 아니면 null. */
  readonly magazine20: Magazine20Summary | null
}

const KST = '+09:00'

function toPeriod(params: GenerateParams): CornerContext {
  return {
    coupleId: params.coupleId,
    cadence: params.cadence,
    period: {
      start: new Date(`${params.periodStart}T00:00:00${KST}`),
      end: new Date(`${params.periodEndExclusive}T00:00:00${KST}`),
    },
    ...(params.edition === undefined ? {} : { edition: params.edition }),
  }
}

/** 반열린 끝 날짜 -> `issues.period_end`(포함) = 끝 날짜의 전날. */
export function inclusiveEndDate(endExclusive: string): string {
  const d = new Date(`${endExclusive}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

function assertDateString(value: string, name: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new OpsStopError(`${name}은 YYYY-MM-DD 날짜여야 한다 (${value})`)
  }
}

/** 샘플 모드(기존 이름 그대로 - 실제 모드는 `generateIssue`에 `mode: 'live'`). */
export function generateSampleIssue(
  deps: { readonly store: OpsStore; readonly media: MediaStore; readonly league?: LeagueDeps },
  params: GenerateParams,
): Promise<GenerateReport> {
  return generateIssue(deps, { ...params, mode: 'sample' })
}

export async function generateIssue(
  deps: { readonly store: OpsStore; readonly media: MediaStore; readonly live?: LiveDeps; readonly league?: LeagueDeps; readonly photos?: PhotoDeps },
  params: GenerateParams,
): Promise<GenerateReport> {
  const { store, media } = deps
  const mode = params.mode ?? 'sample'
  const edition = params.edition ?? 'basic'
  const limits = EDITION_LIMITS[edition]
  if (params.withoutThisMonth === true && edition !== 'ink') throw new OpsStopError('이달의 우리 없이 가는 길은 --edition ink에서만 쓴다')
  if (mode === 'live' && deps.live === undefined) throw new OpsStopError('실제 모드에는 실제 클라이언트 의존성이 필요하다')
  assertDateString(params.periodStart, '기간 시작')
  assertDateString(params.periodEndExclusive, '기간 끝')
  const context = toPeriod(params)
  if (context.period.start.getTime() >= context.period.end.getTime()) {
    throw new OpsStopError('기간의 시작이 끝보다 늦거나 같다')
  }

  // ── 84-f 실제 모드 대상 잠금(R141-2 · R140-4): 로컬 시드 목록의 커플 id + 아래 별명 "test" 둘 다. DB를 읽기 전에 ───────
  // 51- ③(R141-3): 두 겹 잠금을 지난 두 폰 커플 id가 있으면 그 커플만(별명 "test" 등 아래 확인은 그대로).
  if (mode === 'live') {
    const l = deps.live as LiveDeps
    assertLiveTargetAllowed(params.coupleId, l.seedCoupleIds, l.phoneTestCoupleId)
  }

  // ── 시험 커플 확인 + P0 대상 조건(17-0-10-B) ───────────────────────────
  const couple = await store.getCouple(params.coupleId)
  if (couple === null) throw new OpsStopError(`커플이 없다 (${params.coupleId})`)
  assertTestCouple(couple)
  if (couple.status !== 'active') {
    throw new OpsStopError(`P0 대상이 아니다 - couples.status가 active가 아니다 (${couple.status})`)
  }
  if (couple.members.length !== 2 || couple.members.some((m) => m.ai_usage_agreed_at === null)) {
    throw new OpsStopError('P0 대상이 아니다 - 두 구성원 모두 ai_usage_agreed_at이 있어야 한다')
  }

  // ── 84-a 모델 fail-closed(R21-1): 호 행을 만들기 전에 - 거부면 LLM 0 · DB 쓰기 0 ─────────
  let model: AllowedLlmModel | null = null
  if (mode === 'live') {
    const resolution = resolveEditionModel(edition, await store.llmProviderConfig())
    if (!resolution.ok) {
      throw new OpsStopError(`모델 설정이 생성을 허용하지 않는다 (거부 코드 ${resolution.code}) - app_config.llm_provider 확인`)
    }
    model = resolution.model
  }
  const live = mode === 'live' ? (deps.live as LiveDeps) : null
  const issueDeadline: Deadline | null = live ? { startedAtMs: live.now(), limitMs: limits.issueMs, stop: SAFETY_STOP.issueTime } : null
  let realApiCalls = 0

  // ── P0 호 준비: 기간당 한 행(유일 제약). 다시 돌려도 같다 ────────────────
  const issueType: IssueType = params.cadence
  const existing = await store.findIssue({ coupleId: params.coupleId, issueType, periodStart: params.periodStart })
  if (existing !== null && existing.published_at !== null) {
    throw new OpsStopError(`이미 발행된 호다 (${existing.id}) - 다시 생성하지 않는다`)
  }
  let issue: IssueRow
  let issueCreated = false
  if (existing !== null) {
    issue = existing
  } else {
    issue = await store.insertIssue({
      couple_id: params.coupleId,
      issue_type: issueType,
      period_start: params.periodStart,
      period_end: inclusiveEndDate(params.periodEndExclusive),
      publish_mode: 'compressed',
    })
    issueCreated = true
  }

  // 미해결 경보가 있는 호는 건너뛴다(17-0-10-F, 반복 방지).
  const openAlerts = await store.openAlerts(issue.id)
  if (openAlerts.length > 0) {
    throw new OpsStopError(
      [`이 호에 열린 운영 경보가 ${openAlerts.length}건 있다 (${issue.id}) - 처리(resolved_at) 전에는 생성하지 않는다`, ...resumeSteps(openAlerts.map((a) => a.id), params.edition)].join('\n'),
    )
  }

  // 코너 행(없는 것만 만든다). 순서는 `CORNER_TABLE`.
  const saved = await store.listCorners(issue.id)
  // 다시 돌린 호: 앞선 실행에서 쓴 금액이 시작값이고, 같은 코너를 다시 부르면 사용량을 덮지 않고 더한다
  const usedBefore = new Map(saved.flatMap((c) => (model === null || c.llm_usage === undefined || c.llm_usage === null ? [] : [[c.id, readUsage(c)] as const])))
  const startUsd = [...usedBefore.values()].reduce((sum, u) => sum + u.costUsd, 0)
  const meter = model !== null ? new CostMeter(model, ISSUE_BUDGET_USD, startUsd) : null
  const saveUsage = (cornerId: string, now: CornerLlmUsage): Promise<void> => {
    const before = usedBefore.get(cornerId)
    return store.setCornerUsage(cornerId, before === undefined ? now : addCornerUsage(before, now))
  }
  const rows = new Map<string, CornerRow>(saved.map((c) => [c.corner_type, c]))
  for (const [index, entry] of CORNER_TABLE.entries()) {
    if (!rows.has(entry.kind)) {
      rows.set(
        entry.kind,
        await store.insertCorner({
          couple_id: params.coupleId,
          issue_id: issue.id,
          corner_type: entry.kind,
          seq: index + 1,
          period_start: params.periodStart,
          period_end: inclusiveEndDate(params.periodEndExclusive),
        }),
      )
    }
  }

  // ── P1 입력 조립(기존). 소속 위반은 호 전체를 멈추고 경보(r48) ─────────────
  let assembled: AssembledInput
  try {
    assembled = await assembleCornerInput(store.assemblyClient, context, issue.id)
  } catch (error) {
    if (error instanceof CoupleMembershipError && !(error instanceof InvalidCornerContextError)) {
      await store.insertAlert({
        kind: 'couple_membership',
        couple_id: params.coupleId,
        issue_id: issue.id,
        detail: { stage: 'input_assembly', offendingRecordIds: [...error.offendingRecordIds] },
      })
    }
    throw error
  }

  // ── P2~P5: 코너마다 골격을 돌린다(응답 자리만 샘플) ──────────────────────
  const reports: CornerReport[] = []
  const alertIds: string[] = []
  let regenerated = false
  /** 실제 모드의 클라이언트 하나 - 코너와 짧은 이름이 같은 길(시간 · 비용 · 사용량)을 쓴다. 시간 · 비용은 시도 직전마다 보고 사용량은 응답마다 더한다. */
  const openLiveClient = (kind: string, deps_: LiveDeps, activeModel: AllowedLlmModel, activeMeter: CostMeter, activeIssueDeadline: Deadline) => {
    let usage: LlmUsage = ZERO_USAGE
    let attempts = 0
    let latencyMs = 0
    const cornerDeadline: Deadline = { startedAtMs: deps_.now(), limitMs: limits.cornerMs, stop: SAFETY_STOP.cornerTime }
    const callBudget = INK_CALL_BUDGETS[kind]
    const client = deps_.createClient({
      model: activeModel,
      beforeAttempt: (request) => {
        const worst = worstCallCostUsd(activeModel, estimateRequestTokens(request, 'high'))
        if (!activeMeter.canAfford(worst)) return { ok: false, stop: SAFETY_STOP.cost }
        const budget = callBudgetMs([cornerDeadline, activeIssueDeadline], deps_.now(), limits.callMs)
        if (!budget.ok) return { ok: false, stop: budget.stop }
        attempts += 1
        realApiCalls += 1
        return { ok: true, timeoutMs: budget.timeoutMs }
      },
      onResponse: (info) => {
        latencyMs += info.latencyMs
        if (info.usage !== null) {
          activeMeter.record(info.usage)
          usage = addUsage(usage, info.usage)
        }
      },
      ...(edition === 'ink' ? { callTimeoutMs: limits.callMs, ...(callBudget === undefined ? {} : { callBudget }) } : {}),
    })
    const record = (failure: string | null): CornerLlmUsage => ({
      model: activeModel,
      input: usage.input,
      output: usage.output,
      cacheWrite: usage.cacheWrite,
      cacheRead: usage.cacheRead,
      costUsd: usageCostUsd(activeModel, usage),
      attempts,
      latencyMs,
      failure,
    })
    return { client, attempts: () => attempts, record }
  }
  /** 코너 하나(LLM 경로)를 골격으로 돌린다 - 3코너와 2.0 코너가 같은 길(시간 · 비용 · 사용량 · 저장 · 경보)을 쓴다.
   *  `noClientWithoutMaterial`: 2.0 코너만 true - 재료가 없으면 실제 클라이언트를 만들지 않는다(호출 0은 같다). */
  const runLlmCorner = async (entry: LlmCornerEntry, row: CornerRow, input: unknown, noClientWithoutMaterial: boolean): Promise<CornerReport> => {
    const estimate = entry.module.hasMaterial(input)
      ? estimateRequestTokens(entry.module.buildRequest(input, context), INPUT_TOKEN_STOP_BAND)
      : null

    // 이미 성공한 코너는 다시 만들지 않는다(17-0-6 멱등).
    if (row.status === 'ready' || row.status === 'published') {
      return {
        cornerType: entry.kind,
        cornerId: row.id,
        outcome: 'kept_ready',
        status: row.status,
        skipReason: row.skip_reason,
        estimatedInputTokens: estimate,
        sampleResponses: 0,
        realApiCalls: 0,
        detail: null,
      }
    }

    // 2.0-A1: 이미 빠짐(insufficient_input)으로 저장됐고 지금도 재료가 없으면 다시 쓰지 않는다 - 변화 없는 재실행이 렌더를 무효로 하지 않게.
    if (noClientWithoutMaterial && estimate === null && row.status === 'skipped' && row.skip_reason === 'insufficient_input') {
      return {
        cornerType: entry.kind,
        cornerId: row.id,
        outcome: 'skipped_insufficient_input',
        status: row.status,
        skipReason: row.skip_reason,
        estimatedInputTokens: null,
        sampleResponses: 0,
        realApiCalls: 0,
        detail: null,
      }
    }

    // 84-a: 1호 20분 - 마감이 지났으면 남은 코너를 시작하지 않는다(pending 그대로 · 경보).
    if (live !== null && issueDeadline !== null && live.now() - issueDeadline.startedAtMs >= issueDeadline.limitMs) {
      const alert = await store.insertAlert({
        kind: 'usage_over',
        couple_id: params.coupleId,
        issue_id: issue.id,
        detail: { stage: SAFETY_STOP.issueTime, cornerType: entry.kind },
      })
      alertIds.push(alert.id)
      return {
        cornerType: entry.kind,
        cornerId: row.id,
        outcome: 'halted_pending',
        status: row.status,
        skipReason: null,
        estimatedInputTokens: estimate,
        sampleResponses: 0,
        realApiCalls: 0,
        detail: SAFETY_STOP.issueTime,
      }
    }

    // 샘플 응답은 이 실행의 입력에서 만든다. 재료가 없으면 골격의 선행 검사(`hasMaterial`)가 호출 전에 멈춘다.
    // 2.0 코너(`noClientWithoutMaterial`)는 재료가 없으면 실제 클라이언트를 만들지 않는다 - 골격이 호출 전에 멈추므로 샘플 자리로 충분하다.
    const offline = live === null || (noClientWithoutMaterial && estimate === null)
    const sample = offline ? createSampleLlmClient(JSON.stringify(entry.sampleOf(input))) : null
    // 84-a 실제 모드: 코너 · 1호의 시간과 1호 $2를 시도 직전마다 본다.
    const opened =
      !offline && live !== null && model !== null && meter !== null && issueDeadline !== null ? openLiveClient(entry.kind, live, model, meter, issueDeadline) : null
    const client: LlmClient = opened === null ? (sample as LlmClient) : opened.client
    const result = await runCornerModule(entry.module, { input, context, llmClient: client })
    const engineVersion = model !== null ? `${LIVE_ENGINE_VERSION_PREFIX}${model}` : SAMPLE_ENGINE_VERSION
    const cornerAttempts = opened?.attempts() ?? 0
    const usageRecord = (failure: string | null): CornerLlmUsage | null =>
      opened !== null
        ? opened.record(failure)
        : model === null
          ? null
          : { model, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, costUsd: 0, attempts: 0, latencyMs: 0, failure }
    const sampleResponses = sample?.calls() ?? 0

    if (result.outcome === 'success') {
      regenerated = true
      await saveCornerSuccess(store.cornersTable, {
        cornerId: row.id,
        content: result.content as never,
        coeffBundle: result.coeffBundle,
        // 샘플 모드는 LLM에 요청을 보내지 않는다 - 요청 수(`generation_attempts`)는 0. 실제 모드는 HTTP 시도 수.
        generationAttempts: cornerAttempts,
        engineVersion,
      })
      const used = usageRecord(null)
      if (used !== null) await saveUsage(row.id, used)
      if (entry.kind === 'date_archive') {
        await store.setCornerSourceDates(row.id, dateIdsOf(result.content))
      }
      return {
        cornerType: entry.kind,
        cornerId: row.id,
        outcome: 'ready',
        status: 'ready',
        skipReason: null,
        estimatedInputTokens: estimate,
        sampleResponses,
        realApiCalls: cornerAttempts,
        detail: null,
      }
    } else if (result.outcome === 'failure') {
      regenerated = true
      await saveCornerFailure(store.cornersTable, {
        cornerId: row.id,
        reason: result.reason,
        detail: result.detail,
        generationAttempts: cornerAttempts,
        engineVersion,
      })
      const used = usageRecord(result.reason)
      if (used !== null) await saveUsage(row.id, used)
      return {
        cornerType: entry.kind,
        cornerId: row.id,
        outcome: result.reason === 'insufficient_input' ? 'skipped_insufficient_input' : 'failed',
        status: result.reason === 'insufficient_input' ? 'skipped' : 'failed',
        skipReason: result.reason,
        estimatedInputTokens: estimate,
        sampleResponses,
        realApiCalls: cornerAttempts,
        detail: result.detail,
      }
    } else {
      // 안전 정지(R20-2 · 84-a): 코너는 pending 그대로(content · 사유를 쓰지 않는다), 운영 경보 usage_over. ID·숫자·종류뿐.
      const detail: Record<string, unknown> =
        result.haltedFor === 'input_token_limit'
          ? { stage: 'input_halt', cornerType: entry.kind, estimatedInputTokens: result.estimatedInputTokens, limit: result.limit }
          : { stage: result.haltedFor, cornerType: entry.kind, attempts: cornerAttempts }
      const alert = await store.insertAlert({ kind: 'usage_over', couple_id: params.coupleId, issue_id: issue.id, detail })
      alertIds.push(alert.id)
      const used = usageRecord(result.haltedFor)
      if (used !== null && cornerAttempts > 0) await saveUsage(row.id, used)
      return {
        cornerType: entry.kind,
        cornerId: row.id,
        outcome: 'halted_pending',
        status: row.status,
        skipReason: null,
        estimatedInputTokens: result.haltedFor === 'input_token_limit' ? result.estimatedInputTokens : estimate,
        sampleResponses,
        realApiCalls: cornerAttempts,
        detail: result.detail,
      }
    }
  }
  /**
   * I2 나 4절 - ink의 이달의 우리. 못 쓰면 코너만 빼지 않고 **호를 멈춘다**(돌려주는 값 `stopped`). 이미 끝난 코너는 다시 실행할 때 부르지 않는다.
   */
  let photoReport: PhotoStageReport | undefined
  type PhotosRead = Pick<Extract<PhotoStage, { outcome: 'ready' }>, 'photos' | 'addLabels'>
  let photosRead: PhotosRead | null = null
  /**
   * 사진 읽기 - 데이트와 이달의 우리 가운데 먼저 만드는 코너 직전에 한 번. 쓴 금액은 그 코너의 사용량에 **바로** 적는다 - 뒤에 코너가 실패해도 남고,
   * 코너가 끝나면 거기에 더해진다. 멈추면 호를 멈춘다.
   */
  const readOnce = async (row: CornerRow, cornerType: 'date_archive' | 'this_month', live_: LiveDeps, model_: AllowedLlmModel, meter_: CostMeter, deadline: Deadline): Promise<PhotosRead | CornerReport> => {
    if (photosRead !== null) return photosRead
    if (deps.photos === undefined) return (photosRead = { photos: undefined })
    const { names, people } = await assembleIssueExtras(store.assemblyClient, context, assembled.photos.map((p) => p.id))
    const { setlog } = await assembleParticipation(store.assemblyClient, context, issue.id, INTERVIEW_V0.carryoverIssues)
    const day = chooseSetlogDay({ entries: setlog, people, names })
    let opened: ReturnType<typeof openLiveClient> | null = null
    let failure: string | null = 'photo_reading'
    const stage = await runPhotoStage({
      deps: deps.photos, store, media, coupleId: params.coupleId, issueId: issue.id, assembled, names,
      setlog: day?.columns.flatMap((c) => c.entries) ?? [],
      openClient: () => (opened = openLiveClient('photo_reading', live_, model_, meter_, deadline)),
    }).then((s) => {
      failure = s.outcome === 'halted' ? s.stage : null
      return s
    }).finally(async () => {
      if (opened !== null && opened.attempts() > 0) {
        const now = opened.record(failure)
        const before = usedBefore.get(row.id)
        const total = before === undefined ? now : addCornerUsage(before, now)
        usedBefore.set(row.id, total)
        await store.setCornerUsage(row.id, total)
      }
    })
    photoReport = stage.report
    if (stage.outcome === 'ready') return (photosRead = { photos: stage.photos, addLabels: stage.addLabels })
    const attempts = stage.report.realApiCalls
    const alert = await store.insertAlert({ kind: 'usage_over', couple_id: params.coupleId, issue_id: issue.id, detail: { stage: `photo_reading:${stage.stage}`, cornerType, attempts } })
    alertIds.push(alert.id)
    return { cornerType, cornerId: row.id, outcome: 'halted_pending', status: row.status, skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: `photo_reading:${stage.stage}: ${stage.detail}` }
  }
  const runMonthInk = async (row: CornerRow, live_: LiveDeps, model_: AllowedLlmModel, meter_: CostMeter, deadline: Deadline): Promise<{ readonly report: CornerReport; readonly stopped: boolean }> => {
    const extras = await assembleIssueExtras(store.assemblyClient, context, assembled.photos.map((p) => p.id))
    const { setlog } = await assembleParticipation(store.assemblyClient, context, issue.id, INTERVIEW_V0.carryoverIssues)
    const input = monthInkInput({
      assembled, extras, setlog,
      recent: await recentIssues(store, params.coupleId, params.periodStart),
      usedQuotes: await sweetMessageIds(store, issue.id),
      periodStart: params.periodStart,
      periodEndExclusive: params.periodEndExclusive,
    })
    const base = { cornerType: 'this_month' as const, cornerId: row.id, estimatedInputTokens: null, sampleResponses: 0 }
    const engineVersion = `${LIVE_ENGINE_VERSION_PREFIX}${model_}`
    const none = async (attempts: number, log?: MonthInkLog): Promise<{ report: CornerReport; stopped: boolean }> => {
      regenerated = true
      await saveCornerFailure(store.cornersTable, { cornerId: row.id, reason: 'insufficient_input', detail: 'no_material', generationAttempts: attempts, engineVersion })
      return { report: { ...base, outcome: 'skipped_insufficient_input', status: 'skipped', skipReason: 'insufficient_input', realApiCalls: attempts, detail: null, ...(log === undefined ? {} : { log }) }, stopped: false }
    }
    if (!thisMonthModule.hasMaterial(input.source)) return none(0)
    const read = await readOnce(row, 'this_month', live_, model_, meter_, deadline)
    if ('outcome' in read) return { report: read, stopped: true }
    const opened = openLiveClient('this_month', live_, model_, meter_, deadline)
    const result = await runThisMonthInk(read.photos === undefined ? input : { ...input, photos: read.photos }, opened.client)
    const attempts = opened.attempts()
    if (result.outcome === 'success') {
      const titles = CORNER_TITLES.this_month
      const spec = deterministicSpec(context, titles, ThisMonthPayloadSchema as ZodType<unknown>, ThisMonthStoredSchema as ZodType<unknown>)
      const validated = validateCornerResponse(JSON.stringify(result.payload), {
        ...spec,
        derive: (value) => ({ ok: true, value: { schemaVersion: CORNER_SCHEMA_VERSION, edition: 'ink', header: { cornerName: titles.cornerName, title: titles.pageTitle, periodLabel: periodLabelOf(context) }, payload: value } }),
      }, context, [])
      if (!validated.ok) {
        await saveUsage(row.id, opened.record(validated.reason)) // 돈은 이미 썼다
        throw new OpsStopError(`this_month content가 검증을 통과하지 못했다 (${validated.reason})`)
      }
      // 짧은 말은 코너를 저장하기 전에 - 그 사이에 멈추면 코너가 pending이라 다시 쓰면서 덮어쓴다. 거꾸로면 짧은 말이 영영 빠진다
      if (result.labels.size > 0) {
        try {
          await read.addLabels?.(result.labels)
        } catch (e) {
          await saveUsage(row.id, opened.record('layout_write')) // 돈은 이미 썼다
          throw e
        }
      }
      regenerated = true
      await saveCornerSuccess(store.cornersTable, { cornerId: row.id, content: validated.content as never, coeffBundle: undefined, generationAttempts: attempts, engineVersion })
      await saveUsage(row.id, opened.record(null))
      return { report: { ...base, outcome: 'ready', status: 'ready', skipReason: null, realApiCalls: attempts, detail: null, log: result.log }, stopped: false }
    }
    if (result.outcome === 'none') {
      const r = await none(attempts, result.log)
      await saveUsage(row.id, opened.record('insufficient_input'))
      return r
    }
    // 멈춤 - 코너는 pending 그대로, 경보에는 단계와 횟수만
    const alert = await store.insertAlert({ kind: 'usage_over', couple_id: params.coupleId, issue_id: issue.id, detail: { stage: `this_month:${result.stage}`, cornerType: 'this_month', attempts } })
    alertIds.push(alert.id)
    if (attempts > 0) await saveUsage(row.id, opened.record(result.stage))
    return { report: { ...base, outcome: 'halted_pending', status: row.status, skipReason: null, realApiCalls: attempts, detail: `${result.stage}: ${result.detail}`, log: result.log }, stopped: true }
  }
  /** I2 나 10절 - ink의 데이트 아카이브. 글은 대표와 둘째만 받고 나머지는 부르지 않는다. 호출이 실패하면 이달의 우리처럼 호를 멈춘다. */
  const runDateInk = async (row: CornerRow, live_: LiveDeps, model_: AllowedLlmModel, meter_: CostMeter, deadline: Deadline): Promise<{ readonly report: CornerReport; readonly stopped: boolean }> => {
    const extras = await assembleIssueExtras(store.assemblyClient, context, assembled.photos.map((p) => p.id))
    const input = { dates: assembled.dates }
    const read = await readOnce(row, 'date_archive', live_, model_, meter_, deadline)
    if ('outcome' in read) return { report: read, stopped: true }
    const opened = openLiveClient('date_archive', live_, model_, meter_, deadline)
    const result = await runDateArchiveInk({
      source: { ...assembled, setlog: [] }, names: extras.names, whoOf: whoWrote(assembled, extras), sizeLessSomewhere: assembled.exclusions.photosWithoutSize > 0,
      ...(read.photos === undefined ? {} : { photos: read.photos }),
    }, opened.client)
    const attempts = opened.attempts()
    const base = { cornerType: 'date_archive' as const, cornerId: row.id, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: attempts, log: result.log }
    const engineVersion = `${LIVE_ENGINE_VERSION_PREFIX}${model_}`
    if (result.outcome === 'success') {
      const validated = validateCornerResponse(JSON.stringify(dateArchiveAnswer(input, result.leadId, result.texts)), dateArchiveInkSpec(input, context, result.texts), context, input.dates)
      if (!validated.ok) {
        await saveUsage(row.id, opened.record(validated.reason)) // 돈은 이미 썼다
        throw new OpsStopError(`date_archive content가 검증을 통과하지 못했다 (${validated.reason})`)
      }
      regenerated = true
      await saveCornerSuccess(store.cornersTable, { cornerId: row.id, content: validated.content as never, coeffBundle: undefined, generationAttempts: attempts, engineVersion })
      await saveUsage(row.id, opened.record(null))
      await store.setCornerSourceDates(row.id, dateIdsOf(validated.content))
      return { report: { ...base, outcome: 'ready', status: 'ready', skipReason: null, detail: null }, stopped: false }
    }
    if (result.outcome === 'none') {
      regenerated = true
      await saveCornerFailure(store.cornersTable, { cornerId: row.id, reason: 'insufficient_input', detail: 'no_material', generationAttempts: attempts, engineVersion })
      return { report: { ...base, outcome: 'skipped_insufficient_input', status: 'skipped', skipReason: 'insufficient_input', detail: null }, stopped: false }
    }
    const alert = await store.insertAlert({ kind: 'usage_over', couple_id: params.coupleId, issue_id: issue.id, detail: { stage: `date_archive:${result.stage}`, cornerType: 'date_archive', attempts } })
    alertIds.push(alert.id)
    if (attempts > 0) await saveUsage(row.id, opened.record(result.stage))
    return { report: { ...base, outcome: 'halted_pending', status: row.status, skipReason: null, detail: `${result.stage}: ${result.detail}` }, stopped: true }
  }

  let stopped = false
  for (const entry of CORNER_TABLE) {
    const row = rows.get(entry.kind) as CornerRow
    const done = row.status === 'ready' || row.status === 'published'
    if (entry.kind === 'this_month' && !done && params.withoutThisMonth === true) {
      regenerated = true
      await saveCornerFailure(store.cornersTable, { cornerId: row.id, reason: 'generation_failed', detail: WITHOUT_THIS_MONTH, generationAttempts: 0, engineVersion: WITHOUT_THIS_MONTH })
      reports.push({ cornerType: 'this_month', cornerId: row.id, outcome: 'failed', status: 'failed', skipReason: 'generation_failed', estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: WITHOUT_THIS_MONTH })
    } else if ((entry.kind === 'this_month' || entry.kind === 'date_archive') && !done && edition === 'ink' && live !== null && model !== null && meter !== null && issueDeadline !== null) {
      const r = await (entry.kind === 'this_month' ? runMonthInk : runDateInk)(row, live, model, meter, issueDeadline)
      reports.push(r.report)
      stopped = r.stopped
    } else {
      reports.push(await runLlmCorner(entry, row, entry.inputOf(assembled), false))
    }
    if (stopped) break
  }

  // ── 2.0-A1: 두 사람의 결 · 어림짐작 · 부록(월간 호만). 3코너는 위에서 이미 끝났다 - 이 아래는 3코너의 입력 · 결과를 바꾸지 않는다 ──
  let magazine20: Magazine20Summary | null = null
  if (!stopped && params.cadence === 'monthly') {
    const extras = await assembleIssueExtras(store.assemblyClient, context, assembled.photos.map((p) => p.id))
    const profiles: CoupleProfiles = extras.profiles
    const metrics = computeChatMetrics(extras.chatEvents, extras.people)
    const periodEnd = inclusiveEndDate(params.periodEndExclusive)

    // 2.0-A2 리그 별지 - 그달 메시지로 주마다 다시 계산(새 표 0). 규준이 주입된 실행만(`deps.league`). 부록 발행 노트 재료에 주 수를 싣는다
    const leagueCoefficients: LeagueCoefficients | null =
      deps.league === undefined ? null : deps.league.coefficientsForTest !== undefined ? deps.league.coefficientsForTest : LEAGUE_COEFFICIENTS
    const league: LeagueSeasonResult | null =
      deps.league === undefined
        ? null
        : computeLeagueSeason({
            profiles,
            people: extras.people,
            events: extras.chatEvents,
            periodStart: params.periodStart,
            periodEndExclusive: params.periodEndExclusive,
            mode: 'production',   // 기획서 2절 5. - 운영은 production · compressed는 엔진 시험에서만
            norm: deps.league.norm,
            coefficients: leagueCoefficients,
          })
    // R170-4 - 1면 ▲▼ 기준 = 저장된 지난 호 리그 1면 스탯(없으면 null - 첫 호)
    const leaguePrevStats = league !== null && league.ok ? await previousLeagueStats(store, params) : null

    // 2.0 코너 행(없는 것만). 지면 순서 seq는 3코너 뒤(4 · 5 · 6).
    for (const [index, kind] of CORNER_20_ORDER.entries()) {
      if (!rows.has(kind)) {
        rows.set(
          kind,
          await store.insertCorner({
            couple_id: params.coupleId,
            issue_id: issue.id,
            corner_type: kind,
            seq: CORNER_TABLE.length + index + 1,
            period_start: params.periodStart,
            period_end: periodEnd,
          }),
        )
      }
    }

    // 두 사람의 결 - 지난 호 값은 저장된 지난 코너에서(첫 호면 null). chatDelta v0(R158-2)는 같은 채팅 지표에서 - 없으면 채팅 반영 전.
    const dna = computeLoveDnaFacts(profiles, await previousDnaTotal(store, params), metrics)
    // 2.0-NF - 25쪽 대화 칸. 연애리그와 같은 주 · 같은 함수. 채팅 반영 전이면 칸째 없음. LLM 요청에는 들어가지 않는다(`promptFacts`가 적은 칸만 넘긴다)
    const dnaChat = dna.ok && dna.facts.score.chatApplied
      ? dnaChatFacts(metrics, splitLeagueWeeks(params.periodStart, params.periodEndExclusive, 'production'), extras.chatEvents, extras.people)
      : null
    const dnaInput: LoveDnaInput = {
      facts: dna.ok
        ? {
            ...dna.facts,
            partners: [...dna.facts.partners],
            bigFive: [...dna.facts.bigFive],
            ...(dnaChat === null ? {} : { chat: storedDnaChat(dnaChat, edition === 'ink') }),
          }
        : null,
    }
    reports.push(await runLlmCorner(LOVE_DNA_ENTRY, rows.get('love_dna') as CornerRow, dnaInput, true))

    // 어림짐작 - 7번 LLM 입력은 그날(KST) 메시지만.
    const guess = computeRoughGuess({ profiles, metrics, coupleId: params.coupleId, period: params.periodStart.slice(0, 7) })
    const guessInput: RoughGuessInput =
      guess.ok && guess.facts.busiestDay !== null
        ? {
            facts: {
              disclaimer: guess.facts.disclaimer,
              footnote: guess.facts.footnote,
              items: [...guess.facts.items],
              busiestDay: guess.facts.busiestDay,
              monthlyTopic: guess.facts.monthlyTopic,
              // R224-3 - ink 29쪽 06. 저장에만 싣는다(LLM 요청은 그날의 메시지만 읽는다) · v2.2.0 호에는 칸이 없다
              ...(edition === 'ink' ? { emojiMessages: emojiMessageCounts(extras.chatEvents, extras.people) } : {}),
            },
            dayMessages: assembled.messages.filter((m) => kstDayKey(m.source.at) === (guess.facts.busiestDay as { date: string }).date),
          }
        : { facts: null, dayMessages: [] }
    reports.push(await runLlmCorner(ROUGH_GUESS_ENTRY, rows.get('rough_guess') as CornerRow, guessInput, true))

    // ── 2.0-B 각자의 하루 · 우리 사이(LLM 0 · 결정론) - seq 8 · 9. 부속 제 행(10 ~ 13)은 부록을 새로 만들 때만(아래) ──────────────
    const ensureRow20B = async (kind: Corner20BKind): Promise<void> => {
      if (!rows.has(kind)) {
        rows.set(
          kind,
          await store.insertCorner({
            couple_id: params.coupleId,
            issue_id: issue.id,
            corner_type: kind,
            seq: CORNER_TABLE.length + CORNER_20_ORDER.length + 1 + CORNER_20B_ORDER.indexOf(kind) + 1,
            period_start: params.periodStart,
            period_end: periodEnd,
          }),
        )
      }
    }
    await ensureRow20B('offline_setlog')
    await ensureRow20B('couple_interview')
    const participation = await assembleParticipation(store.assemblyClient, context, issue.id, INTERVIEW_V0.carryoverIssues)
    const setlogFacts = chooseSetlogDay({ entries: participation.setlog, people: extras.people, names: extras.names })
    const interviewFacts = interviewIssueFacts({ rounds: participation.rounds, issueMonth: params.periodStart.slice(0, 7), people: extras.people, names: extras.names, unopenedAnswers: participation.unopenedAnswers })
    /** 결정론 코너 하나 저장 - 이미 성공한 행은 그대로(17-0-6 멱등) · 재료가 없으면 빠짐(이미 같은 빠짐이면 다시 쓰지 않음). */
    const saveDeterministic = async (
      kind: Corner20BKind,
      payload: unknown | null,
      spec: CornerResponseSpec<unknown, unknown>,
      made: { readonly attempts: number; readonly usage: CornerLlmUsage | null; readonly detail: string } | null = null,
    ): Promise<void> => {
      const row = rows.get(kind) as CornerRow
      const now = (await store.listCorners(issue.id)).find((c) => c.id === row.id) ?? row
      if (now.status === 'ready' || now.status === 'published') {
        reports.push({ cornerType: kind, cornerId: row.id, outcome: 'kept_ready', status: now.status, skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
        return
      }
      if (payload === null) {
        if (!(now.status === 'skipped' && now.skip_reason === 'insufficient_input')) {
          await saveCornerFailure(store.cornersTable, { cornerId: row.id, reason: 'insufficient_input', detail: 'no_material', generationAttempts: 0, engineVersion: PARTICIPATION_ENGINE_VERSION })
          regenerated = true
        }
        reports.push({ cornerType: kind, cornerId: row.id, outcome: 'skipped_insufficient_input', status: 'skipped', skipReason: 'insufficient_input', estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
        return
      }
      const validated = validateCornerResponse(JSON.stringify(payload), spec, context, [])
      if (!validated.ok) throw new OpsStopError(`${kind} content가 검증을 통과하지 못했다 (${validated.reason}) - 엔진 결과를 확인`)
      await saveCornerSuccess(store.cornersTable, { cornerId: row.id, content: validated.content as never, coeffBundle: undefined, generationAttempts: made?.attempts ?? 0, engineVersion: PARTICIPATION_ENGINE_VERSION })
      if (made !== null && made.usage !== null) await saveUsage(row.id, made.usage)
      regenerated = true
      reports.push({ cornerType: kind, cornerId: row.id, outcome: 'ready', status: 'ready', skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: made?.attempts ?? 0, detail: made?.detail ?? null })
    }
    /**
     * I2 나 3절(R199-8) 표의 짧은 이름 - ink 길에서만, 표에 실리는 기록을 한 요청으로. 받지 못한 이름은 코드가 붙인다.
     * 실패 · 시간 · 비용 정지 어느 것도 경보나 멈춤이 되지 않는다. 이미 저장된 코너면 부르지 않는다.
     */
    const setlogLabels = async (): Promise<{ readonly byId: ReadonlyMap<string, string>; readonly attempts: number; readonly usage: CornerLlmUsage | null; readonly detail: string } | null> => {
      const status = rows.get('offline_setlog')?.status
      if (edition !== 'ink' || setlogFacts === null || status === 'ready' || status === 'published') return null
      const records = setlogTableEntries(setlogFacts.columns).map((e) => ({
        id: e.entryId,
        text: e.text,
        ...(e.placeName === undefined ? {} : { place: e.placeName }),
        timeband: timeOfDayLabel(new Date(e.at)),
      }))
      const byId = new Map(records.map((r) => [r.id, fallbackSetlogLabel(r)]))
      if (live === null || model === null || meter === null || issueDeadline === null) return { byId, attempts: 0, usage: null, detail: `짧은 이름: AI 0 · 대체 ${records.length}` }
      const opened = openLiveClient('offline_setlog', live, model, meter, issueDeadline)
      const result = await runCornerModule(setlogLabelsModule, { input: { records }, context, llmClient: opened.client })
      const received = result.outcome === 'success' ? result.content.labels : []
      for (const x of received) byId.set(x.id, x.label)
      const failure = result.outcome === 'success' ? null : result.outcome === 'failure' ? result.reason : result.haltedFor
      return {
        byId,
        attempts: opened.attempts(),
        usage: opened.attempts() > 0 ? opened.record(failure) : null,
        detail: `짧은 이름: AI ${received.length} · 대체 ${records.length - received.length}${failure === null ? '' : ` (${failure})`}`,
      }
    }
    const labels = await setlogLabels()
    await saveDeterministic(
      'offline_setlog',
      setlogFacts === null
        ? null
        : {
            day: setlogFacts.day,
            dayText: setlogFacts.dayText,
            columns: setlogFacts.columns.map((c) => ({
              name: c.name,
              entries: c.entries.map((e) => ({ time: e.time, photo: { path: e.path, width: e.width, height: e.height, capturedAt: e.at }, text: e.text, ...(e.placeName === undefined ? {} : { placeName: e.placeName }), ...(labels?.byId.has(e.entryId) ? { shortLabel: labels.byId.get(e.entryId) } : {}) })),
            })),
            overlap: setlogFacts.overlap,
            overlapLine: setlogFacts.overlapLine,
            notShown: setlogFacts.counts.notShown,
          },
      deterministicSpec(context, PARTICIPATION_PAGE_TITLES.offline_setlog, OfflineSetlogPayloadSchema as ZodType<unknown>, OfflineSetlogStoredSchema as ZodType<unknown>),
      labels,
    )
    await saveDeterministic(
      'couple_interview',
      interviewFacts.rounds.length === 0
        ? null
        : { rounds: interviewFacts.rounds.map((r) => ({ label: r.label, periodStart: r.periodStart, carried: r.carried, questions: r.questions.map((q) => ({ ...q, answers: [...q.answers] })) })) },
      deterministicSpec(context, PARTICIPATION_PAGE_TITLES.couple_interview, CoupleInterviewPayloadSchema as ZodType<unknown>, CoupleInterviewStoredSchema as ZodType<unknown>),
    )

    // ── 2.0-C 특별 게스트 · 어깨너머 · 협찬(LLM 0 · 결정론) - seq 14 ~ 16. **그달에 열리지 않은 코너는 행을 만들지 않는다**(R166-2 - 노트 줄 0).
    //    열린 달인데 재료가 없으면 skipped(insufficient_input) - 노트 한 줄. 게스트 글 · 협찬 칸은 여기서 읽어 content에 스냅샷으로 남는다.
    const outside = await assembleOutside(store.assemblyClient, params.coupleId, params.periodStart, params.periodEndExclusive, `${params.periodStart.slice(0, 7)}-01`)
    const outsideFacts = {
      month: params.periodStart.slice(0, 7),
      relationshipStart: extras.relationshipStart,
      activeCouples: overShoulderActive(outside.overShoulder),
      sponsorSlot: outside.sponsors.length > 0,
    }
    const guestPayload = guestIssuePayload(outside.invites, outside.responses, outside.replies)
    const guestLeft = guestAnswersLeft(outside.responses, outside.replies, guestPayload)
    const osPayload = overShoulderPayload(outside.overShoulder)
    // 지금 칸(label ~ image) = 맨 앞 자리(v2.2.0 지면) · sponsors = 그달 전부(2.0-NF)
    const firstSponsor = outside.sponsors[0]
    const pathOf = (path: string | null) => (path === null ? null : { path })
    const sponsorPayload = firstSponsor === undefined
      ? null
      : {
          label: '협찬' as const, brand: firstSponsor.brand, headline: firstSponsor.headline, body: firstSponsor.body, image: pathOf(firstSponsor.image_path),
          sponsors: outside.sponsors.map((s) => ({
            slotNo: s.slot_no, name: s.brand, nameEn: s.name_en, category: s.category, area: s.area, headline: s.headline, body: s.body, benefit: s.benefit,
            logo: pathOf(s.logo_path), image: pathOf(s.image_path), word: s.word_en,
          })),
        }
    const outsideMaterial: Record<Corner20CKind, unknown | null> = {
      special_guest: guestPayload,
      over_shoulder: osPayload === null || osPayload === 'empty' ? null : osPayload,
      sponsored: sponsorPayload,
    }
    const outsideSpecs: Record<Corner20CKind, readonly [ZodType<unknown>, ZodType<unknown>]> = {
      special_guest: [SpecialGuestPayloadSchema as ZodType<unknown>, SpecialGuestStoredSchema as ZodType<unknown>],
      over_shoulder: [OverShoulderPayloadSchema as ZodType<unknown>, OverShoulderStoredSchema as ZodType<unknown>],
      sponsored: [SponsoredPayloadSchema as ZodType<unknown>, SponsoredStoredSchema as ZodType<unknown>],
    }
    for (const kind of CORNER_20C_ORDER) {
      const decision = outsideRowDecision(kind, outsideCornerOpen(kind, outsideFacts), outsideMaterial[kind] !== null)
      if (decision === 'none' && !rows.has(kind)) continue   // 그달에 열리지 않음 - 행 0 · 노트 줄 0
      if (!rows.has(kind)) {
        rows.set(kind, await store.insertCorner({
          couple_id: params.coupleId,
          issue_id: issue.id,
          corner_type: kind,
          seq: CORNER_TABLE.length + CORNER_20_ORDER.length + 1 + CORNER_20B_ORDER.length + CORNER_20C_ORDER.indexOf(kind) + 1,
          period_start: params.periodStart,
          period_end: periodEnd,
        }))
      }
      const row = rows.get(kind) as CornerRow
      const now = (await store.listCorners(issue.id)).find((c) => c.id === row.id) ?? row
      if (now.status === 'ready' || now.status === 'published') {
        reports.push({ cornerType: kind, cornerId: row.id, outcome: 'kept_ready', status: now.status, skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
        continue
      }
      const material = decision === 'ready' ? outsideMaterial[kind] : null
      if (material === null) {
        if (!(now.status === 'skipped' && now.skip_reason === 'insufficient_input')) {
          await saveCornerFailure(store.cornersTable, { cornerId: row.id, reason: 'insufficient_input', detail: decision === 'none' ? 'not_open' : 'no_material', generationAttempts: 0, engineVersion: OUTSIDE_ENGINE_VERSION })
          regenerated = true
        }
        reports.push({ cornerType: kind, cornerId: row.id, outcome: 'skipped_insufficient_input', status: 'skipped', skipReason: 'insufficient_input', estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
        continue
      }
      const [payloadSchema, storedSchema] = outsideSpecs[kind]
      const v = validateCornerResponse(JSON.stringify(material), deterministicSpec(context, OUTSIDE_PAGE_TITLES[kind], payloadSchema, storedSchema), context, [])
      if (!v.ok) throw new OpsStopError(`${kind} content가 검증을 통과하지 못했다 (${v.reason}) - 엔진 결과를 확인`)
      await saveCornerSuccess(store.cornersTable, { cornerId: row.id, content: v.content as never, coeffBundle: undefined, generationAttempts: 0, engineVersion: OUTSIDE_ENGINE_VERSION })
      regenerated = true
      reports.push({ cornerType: kind, cornerId: row.id, outcome: 'ready', status: 'ready', skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
    }

    // 부록(+ 부속 · 발행 노트 재료) - LLM 0 · 결정론. 다른 코너에 실린 사진은 3코너 저장 뒤에 읽는다.
    const appendixRow = rows.get('appendix') as CornerRow
    const current = new Map((await store.listCorners(issue.id)).map((c) => [c.id, c]))
    const appendixNow = current.get(appendixRow.id) ?? appendixRow
    if (appendixNow.status === 'ready' || appendixNow.status === 'published') {
      // 이미 저장된 부록 - 그대로 둔다(17-0-6 멱등). 옛 모양(2.0-B 전 호)이면 부속이 이 행 안에 있다 - 옮기지 않고(R158-6) 부속 제 행도 만들지 않는다.
      // 새 모양 호의 부속 제 행은 부록과 같은 차례에 이미 저장됐다 - 그 행도 그대로(보고에만)
      reports.push({ cornerType: 'appendix', cornerId: appendixRow.id, outcome: 'kept_ready', status: appendixNow.status, skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
      for (const kind of ['photo_break', 'next_month', 'colophon', 'publication_note'] as const) {
        const existing = rows.get(kind)
        if (existing === undefined) continue
        const row = current.get(existing.id) ?? existing
        reports.push({ cornerType: kind, cornerId: row.id, outcome: row.status === 'ready' || row.status === 'published' ? 'kept_ready' : 'halted_pending', status: row.status, skipReason: row.skip_reason, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
      }
    } else {
      const shownElsewhere = new Set<string>()
      for (const c of current.values()) {
        if ((c.corner_type === 'date_archive' || c.corner_type === 'this_month') && c.status === 'ready') {
          for (const p of mediaPathsOf(c.corner_type, c.content)) shownElsewhere.add(p)
        }
      }
      const candidates: PhotoCandidate[] = assembled.photos.map((p) => {
        const d = extras.photoDetails.get(p.id)
        return {
          entryId: p.id,
          path: p.source.path,
          width: d?.width ?? 0,
          height: d?.height ?? 0,
          capturedAt: p.source.at,
          // 세부 행이 없으면(조회 사이에 지워짐 등) 위치를 모르는 것으로 보고 뺀다.
          hasLocation: d === undefined ? true : d.hasLocation,
          note: d?.note ?? null,
          placeName: d?.placeName ?? null,
        }
      }).filter((c) => c.width > 0 && c.height > 0)
      const postcards = choosePostcards(candidates)
      // R158-6 - 부속은 제 코너 값의 행에(칸 이름은 옛 부록 행과 같다). 부록 행에는 달력 · 엽서만
      const subs = {
          photoBreaks: choosePhotoBreaks(candidates, postcards, shownElsewhere),
          nextMonth: nextMonthFacts(periodEnd, extras.relationshipStart),
          colophon: colophonFacts({
            periodStart: params.periodStart,
            periodEnd,
            editionNumber: issue.issue_number,
            names: extras.names,
            nickname: extras.nickname,
            contactEmail: LEGAL_CONTACT_EMAIL,
            errata: params.errata,
            people: issuePersonLabels(extras.names, extras.personLabels),
          }),
          noteMaterials: {
            personality: { a: profiles.a !== null, b: profiles.b !== null },
            chatSessions: metrics.sessionCount,
            chatMessages: metrics.messageCount,
            chatMetricsVersion: metrics.version,
            photosCollected: assembled.photos.length,
            // 2.0-A2 리그 재료(주 수만). 규준이 주입되지 않은 실행이면 칸 없음
            ...(league === null
              ? {}
              : { league: { weekCount: league.ok ? league.facts.weekCount : weeksOfLeague(params), chatWeekCount: league.ok ? league.facts.chatWeekCount : league.chatWeekCount, chatApplied: league.ok && league.facts.chatApplied } }),
            // 2.0-B 재료(숫자만 - 원문 0). 셋로그 = 그달 기록 수 · 날 수 · 실은 조각 / 인터뷰 = "n회 중 m회" 꼴의 회차 수
            setlog: {
              entries: participation.setlog.length,
              days: setlogFacts === null ? 0 : setlogFacts.counts.monthDays,
              shown: setlogFacts === null ? 0 : setlogFacts.columns.reduce((n, c) => n + c.entries.length, 0),
            },
            interview: { ...interviewFacts.counts },
            ...(guestLeft === null ? {} : { guest: { ...guestLeft } }),
            // ink 22쪽(R216-5) - 게스트 지면이 있는 호에만 · 참 거짓 하나
            ...(edition !== 'ink' || guestPayload === null ? {} : { guestTextUnapproved: guestTextUnapproved(outside.responses, outside.replies) }),
          },
      }
      const subSpecs: readonly [Corner20BKind, unknown, ZodType<unknown>, ZodType<unknown>, CornerTitles][] = [
        ['photo_break', { photoBreaks: subs.photoBreaks }, PhotoBreakPayloadSchema, PhotoBreakStoredSchema, NEW_PAGE_TITLES.photo_break],
        ['next_month', { nextMonth: subs.nextMonth }, NextMonthPayloadSchema, NextMonthStoredSchema, NEW_PAGE_TITLES.next_month],
        ['colophon', { colophon: subs.colophon }, ColophonPayloadSchema, ColophonStoredSchema, NEW_PAGE_TITLES.colophon],
        ['publication_note', { noteMaterials: subs.noteMaterials }, PublicationNotePayloadSchema, PublicationNoteStoredSchema, PARTICIPATION_PAGE_TITLES.publication_note],
      ]
      const subReports: CornerReport[] = []
      for (const [kind, subPayload, payloadSchema, storedSchema, titles] of subSpecs) {
        await ensureRow20B(kind)
        const row = rows.get(kind) as CornerRow
        const v = validateCornerResponse(JSON.stringify(subPayload), deterministicSpec(context, titles, payloadSchema, storedSchema), context, [])
        if (!v.ok) throw new OpsStopError(`${kind} content가 검증을 통과하지 못했다 (${v.reason}) - 엔진 결과를 확인`)
        await saveCornerSuccess(store.cornersTable, { cornerId: row.id, content: v.content as never, coeffBundle: undefined, generationAttempts: 0, engineVersion: SUPPLEMENTS_ENGINE_VERSION })
        subReports.push({ cornerType: kind, cornerId: row.id, outcome: 'ready', status: 'ready', skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
      }
      const payload = { calendar: monthCalendar(nextMonthOf(periodEnd), extras.relationshipStart), postcards }
      // 결정론 값도 정식 검증 길(`validateCornerResponse` - 금지 키 · Zod · 파생 · 저장 스키마 · 브랜드)로만 저장한다(브랜드 캐스트 0).
      const validated = validateCornerResponse(JSON.stringify(payload), APPENDIX_SPEC(context), context, [])
      if (!validated.ok) throw new OpsStopError(`부록 content가 검증을 통과하지 못했다 (${validated.reason}) - 엔진 결과를 확인`)
      await saveCornerSuccess(store.cornersTable, { cornerId: appendixRow.id, content: validated.content, coeffBundle: undefined, generationAttempts: 0, engineVersion: SUPPLEMENTS_ENGINE_VERSION })
      regenerated = true
      reports.push({ cornerType: 'appendix', cornerId: appendixRow.id, outcome: 'ready', status: 'ready', skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null }, ...subReports)
    }

    // ── 2.0-A2 연애리그 별지(seq 7) - 변동 0개면 LLM 0(같은 검증 길로 저장) · 있으면 변동 해설 LLM 1회(CostMeter · 시간 · 요청 4키는 같은 길) ──
    let leagueSummary: Magazine20Summary['league'] = null
    if (league !== null) {
      if (!rows.has('league_monthly')) {
        rows.set(
          'league_monthly',
          await store.insertCorner({
            couple_id: params.coupleId,
            issue_id: issue.id,
            corner_type: 'league_monthly',
            seq: CORNER_TABLE.length + CORNER_20_ORDER.length + 1,
            period_start: params.periodStart,
            period_end: periodEnd,
          }),
        )
      }
      const leagueRow = rows.get('league_monthly') as CornerRow
      const leagueBase: LeagueInput = leagueInputOf(league, extras.people, extras.chatEvents, assembled.messages,
        leaguePrevStats === null ? null : { stats: leaguePrevStats, coefficients: leagueCoefficients })
      // R222-2 - ink 31쪽의 한 달치 값. 저장에만 싣는다(LLM 요청은 `changes`만 읽는다) · v2.2.0 호에는 칸이 없다
      const leagueInput: LeagueInput = edition !== 'ink' || leagueBase.facts === null || !league.ok
        ? leagueBase
        : { ...leagueBase, facts: { ...leagueBase.facts, matchMonth: matchMonthFacts(extras.chatEvents, extras.people, league.facts.weeks, dnaChat?.received ?? null) } }
      const leagueNow = (await store.listCorners(issue.id)).find((c) => c.id === leagueRow.id) ?? leagueRow
      if (leagueInput.facts !== null && leagueInput.changes.length === 0 && leagueNow.status !== 'ready' && leagueNow.status !== 'published') {
        // 변동 0개(⑨ 전 = 관측 끔 → 늘 여기) - 해설할 것이 없어 LLM 0. 결정론 값도 정식 검증 길로만 저장한다(브랜드 캐스트 0)
        const validated = validateCornerResponse(JSON.stringify({ changes: [] }), leagueResponseSpec(leagueInput, context), context, [])
        if (!validated.ok) throw new OpsStopError(`리그 content가 검증을 통과하지 못했다 (${validated.reason}) - 엔진 결과를 확인`)
        await saveCornerSuccess(store.cornersTable, { cornerId: leagueRow.id, content: validated.content, coeffBundle: undefined, generationAttempts: 0, engineVersion: LEAGUE_ENGINE_VERSION })
        regenerated = true
        reports.push({ cornerType: 'league_monthly', cornerId: leagueRow.id, outcome: 'ready', status: 'ready', skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
      } else if (leagueInput.facts !== null && leagueInput.changes.length === 0) {
        reports.push({ cornerType: 'league_monthly', cornerId: leagueRow.id, outcome: 'kept_ready', status: leagueNow.status, skipReason: null, estimatedInputTokens: null, sampleResponses: 0, realApiCalls: 0, detail: null })
      } else {
        // 재료가 없으면(빠짐) 골격의 선행 검사가 호출 전에 멈춘다(`insufficient_input` - 클라이언트를 만들지 않음)
        reports.push(await runLlmCorner(LEAGUE_ENTRY, leagueNow, leagueInput, true))
      }
      leagueSummary = league.ok
        ? { status: 'material', weekCount: league.facts.weekCount, chatWeekCount: league.facts.chatWeekCount, chatApplied: league.facts.chatApplied, changes: leagueInput.changes.length }
        : { status: league.skip, weekCount: weeksOfLeague(params), chatWeekCount: league.chatWeekCount, chatApplied: false, changes: 0 }
    }

    magazine20 = {
      personality: { a: profiles.a !== null, b: profiles.b !== null },
      chatMessages: metrics.messageCount,
      chatSessions: metrics.sessionCount,
      loveDna: dna.ok ? 'material' : dna.skip,
      roughGuess: guess.ok ? 'material' : guess.skip,
      league: leagueSummary,
      setlog: { status: setlogFacts === null ? 'no_records' : 'material', entries: participation.setlog.length, days: setlogFacts === null ? 0 : setlogFacts.counts.monthDays },
      interview: { status: interviewFacts.rounds.length === 0 ? 'no_revealed_round' : 'material', printed: interviewFacts.counts.printed, carriedIn: interviewFacts.counts.carriedIn },
    }
  }

  // 발행 가드 ②(R23-3): 코너가 (다시) 생성됐으면 그 호의 렌더 세 필드를 비운다 - 다시 렌더해야 발행된다.
  if (regenerated) await store.clearRender(issue.id)

  // ── P7 미디어 복제 - 저장된 ready 코너의 사진을 목적지로 ──────────────────
  // 멈춘 호는 복제하지 않는다 - 다시 실행하면 그때 한다.
  const fresh = stopped ? [] : await store.listCorners(issue.id)
  const mediaReport = await copyIssueMedia({
    store,
    media,
    coupleId: params.coupleId,
    issueId: issue.id,
    corners: fresh.filter((c) => c.status === 'ready'),
  })
  // 원본이 사라져 pending으로 되돌린 코너는 보고에도 그대로 반영한다.
  const finalReports = reports.map((r) =>
    mediaReport.resetCornerIds.includes(r.cornerId)
      ? { ...r, outcome: 'halted_pending' as const, status: 'pending', detail: 'source_media_missing' }
      : r,
  )

  return {
    mode,
    realApiCalls,
    model,
    costUsd: meter?.spentUsd() ?? 0,
    issueCostUsd: startUsd + (meter?.spentUsd() ?? 0),
    coupleId: params.coupleId,
    issueId: issue.id,
    issueCreated,
    period: { start: params.periodStart, endExclusive: params.periodEndExclusive },
    exclusions: assembled.exclusions,
    counts: { messages: assembled.messages.length, photos: assembled.photos.length, dates: assembled.dates.length },
    corners: finalReports,
    alertIds,
    media: mediaReport,
    ...(photoReport === undefined ? {} : { photos: photoReport }),
    magazine20,
  }
}

/** 25쪽 대화 칸의 저장 꼴 - 번갈아 주고받은 비율(R217-2)과 찍히는 값으로 정한 "첫째 주보다 …" 문장(R224-6)은 ink로 만든 호에만 싣는다(v2.2.0의 저장 내용은 그대로). */
export function storedDnaChat(chat: DnaChatFacts, ink: boolean) {
  const { turnTakingPercent, printedTrendLine, ...basic } = chat
  if (!ink) return { ...basic, replyWeekly: [...chat.replyWeekly] }
  const { replyTrendLine: _combined, ...rest } = basic
  return { ...rest, replyWeekly: [...chat.replyWeekly], ...(printedTrendLine === undefined ? {} : { replyTrendLine: printedTrendLine }), turnTakingPercent }
}

/** 리그가 빠진 호의 주 수(발행 노트 재료) - 엔진의 주 나누기 그대로. */
function weeksOfLeague(params: GenerateParams): number {
  return splitLeagueWeeks(params.periodStart, params.periodEndExclusive, 'production').length
}

const USAGE_NUMBERS = ['input', 'output', 'cacheWrite', 'cacheRead', 'costUsd', 'attempts', 'latencyMs'] as const

/** 저장된 사용량. 읽을 수 없는 값이면 멈춘다 - 0으로 치면 상한을 넘겨 쓸 수 있다. */
function readUsage(corner: CornerRow): CornerLlmUsage {
  const u = corner.llm_usage as Partial<Record<string, unknown>>
  if (typeof u !== 'object' || USAGE_NUMBERS.some((k) => typeof u[k] !== 'number' || !Number.isFinite(u[k]) || (u[k] as number) < 0)) {
    throw new OpsStopError(`저장된 사용량을 읽을 수 없어 앞서 쓴 금액을 알 수 없다 (${corner.corner_type} · corners.llm_usage)`)
  }
  return u as unknown as CornerLlmUsage
}

/** 숫자는 더하고, 모델과 실패 사유는 마지막 실행의 것을 적는다. */
function addCornerUsage(before: CornerLlmUsage, now: CornerLlmUsage): CornerLlmUsage {
  return { ...now, ...(Object.fromEntries(USAGE_NUMBERS.map((k) => [k, before[k] + now[k]])) as Pick<CornerLlmUsage, (typeof USAGE_NUMBERS)[number]>) }
}

/** 17-1 저장 content의 기사들이 가리키는 데이트 ID(실린 데이트, 17-0-10-E). */
function dateIdsOf(content: unknown): string[] {
  const payload = (content as { payload?: { articles?: { dateId?: unknown }[] } }).payload
  const ids = (payload?.articles ?? []).map((a) => a.dateId)
  return ids.filter((id): id is string => typeof id === 'string')
}

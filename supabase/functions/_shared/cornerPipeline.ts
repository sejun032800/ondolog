/**
 * 코너 생성 파이프라인 골격 — 코너 3종(#14)이 공유하는 공통 경로
 * (docs/ONDOLOG_MASTER.md Part 17-0-4, 17-0-4-B, 17-0-5, 17-0-5-A, 17-0-5-C).
 *
 * 위임 프롬프트: .claude/state/prompts/phase-7/20-engine-dev-pipeline-r3.md
 * + .claude/state/prompts/phase-7/21-engine-dev-brand-constructors.md
 * (r25 — 브랜드 생성자를 `brandedTypes.ts`에서 이 파일로 이전)
 * + .claude/state/prompts/phase-7/33-corner-pipeline-skeleton-behavior.md
 * (r38·r40 — 검사 순서, 호출 전 소속 단언, 생성자 비공개).
 * + .claude/state/prompts/phase-7/35-corner-pipeline-declarative-ids.md
 * (r43 — ID 해석·원문 채우기는 코너가 넘기는 선언(`ReferenceMapping`)을 골격이 처리한다).
 * + .claude/state/prompts/phase-7/38-corner-pipeline-three-corners.md
 * (3단계 — 프롬프트는 `LlmRequest`(캐시 지점 표시), LLM 출력 타입과 저장 타입 분리, `CornerModule`).
 * + .claude/state/prompts/phase-7/40-corner-pipeline-followups.md
 * (r46 — 파생값은 저장 스키마가 아니라 별도 단계에서 계산한다, `periodLabel`은 기간에서 만든다).
 *
 * ── 이 파일이 만들지 않는 것 ──────────────────────────────────────────
 * 코너별 선행 검사 조건·프롬프트 생성 함수·Zod 스키마·4~6단계 훅(명시적 빈
 * 결과·ID 해석·원문 채우기)은 전부 호출부가 `CornerPipelineParams`로
 * 주입한다(코너 3종 단계가 채운다). 이 파일은 그것들을 "어떤 순서로, 어떤
 * 실패 사유로" 엮을지만 정한다.
 *
 * ── 순서 (Part 17-0-4, 17-0-4-B, 17-0-5) ──────────────────────────────
 * ⓪ 소속 단언      → 맥락 값이 틀렸거나 입력 레코드가 맥락의 커플·기간 밖이면
 *                     `CoupleMembershipError`로 멈춘다(실패 사유 기록 없음, 삼키지 않음)
 * ① 선행 검사      → 미달이면 insufficient_input, LLM 호출하지 않음
 * ①-b 안전 정지    → 보낼 입력 전체의 추정 토큰이 40,000을 넘으면(§17-0-9-F-2, r59) LLM 호출하지 않고
 *                     `outcome: 'halted'`(`CornerPipelineHalt`)를 돌려준다. 실패 사유 4값이 아니다
 * ② 계수 조회      → CoeffBundle (코너가 계수를 쓰지 않으면 생략)
 * ③ LLM 호출       → 실패 시 generation_failed
 * ④ `validateCornerResponse` (17-0-4의 순서 전체)
 *      JSON.parse → FORBIDDEN_KEYS(원본 객체, 중첩 재귀) → Zod → 명시적 빈 결과
 *      → ID 해석 → 원문 채우기 → 파생값 채우기 → 저장 스키마(모양만) → 브랜드
 * ⑤ ValidatedContent 반환 → 저장(호출부가 `saveCornerResult.ts`로)
 *
 * ── r40: `ValidatedContent`는 정식 경로로만 만들어진다 ──────────────────
 * 이 파일이 공개하는 생성 경로는 `validateCornerResponse` 하나뿐이다. 브랜드를
 * 붙이는 함수(`brandValidated`)는 비공개이고, `as ValidatedContent<T>` 캐스트는
 * 그 안 한 곳뿐이다. 정적 규칙 E의 승인 모듈 목록
 * (`cornerPipelineStaticRules.test.ts`의 `APPROVED_BRAND_CONSTRUCTOR_MODULES`)에
 * 이 파일 경로가 있고, 규칙 E는 승인 모듈 안에서 캐스트를 품은 함수가
 * `export`되면 걸린다. 검사를 건너뛰고 브랜드를 붙이는 공개 함수는 없다
 * (옛 `validateCornerContent`는 제거됐다).
 *
 * ── 재시도 책임 분리 (Part 17-0-5-C, 층이 섞이지 않는다) ───────────────
 * `llmClient.call()` 한 번은 "생성 시도 1사이클"이다 — 전송 오류가 나면
 * `llmClient` 자신이 예산 안에서 지수 백오프로 재시도하고, 그래도
 * 실패하면 `generation_failed`를 돌려준다. **이 파이프라인은
 * `generation_failed`를 보고 추가로 `llmClient.call()`을 다시 부르지
 * 않는다** — 그 재시도는 이미 `llmClient` 안에서 예산을 다 쓴 뒤의
 * 결과이기 때문이다. 이 파이프라인이 스스로 재호출을 "결정"하는 사유는
 * `schema_invalid` 하나뿐이다(최대 1회, `SKIP_REASON_RETRY_POLICY`).
 * `forbidden_content`는 재시도하지 않는다 — 같은 프롬프트면 같은
 * 판정이 다시 나온다(Part 17-0-5-A). 호출 후의 `insufficient_input`(LLM이
 * 명시적으로 빈 결과를 낸 경우)도 정책표대로 재시도하지 않는다.
 *
 * ── 계수 조회 실패는 이 4값에 없다 (명시적 한계) ──────────────────────
 * `lookupCoeffBundle`이 던지면 그대로 전파한다(catch하지 않는다). Part
 * 17-0-5의 4값 중 계수 조회 실패를 가리키는 값이 없다 — `coeffLookup.ts`
 * docblock에 같은 이유를 적어 두었다. MVP 3종은 계수를 쓰지 않아
 * (`lookupCoeffBundle`을 주입하지 않으면 ②는 통째로 생략된다) 지금은
 * 이 경로가 실전에서 실행되지 않는다.
 */

import type { ZodError, ZodType } from 'zod'
import type { ValidatedContent, CoeffBundle } from '../../../src/engine/corners/brandedTypes.ts'
import { findForbiddenKeys } from '../../../src/engine/corners/forbiddenKeys.ts'
import type { SkipReason } from '../../../src/engine/corners/pipelineContracts.ts'
import { SKIP_REASON_RETRY_POLICY } from '../../../src/engine/corners/pipelineContracts.ts'
import { findValueViolations, type ValueRule } from '../../../src/engine/corners/valueChecks.ts'
import { retryHintText } from '../../../src/engine/corners/contentChecks.ts'
import type { SafetyStop } from '../../../src/engine/corners/llmSafety.ts'
import type { LlmClient } from './llmClient.ts'
import type { LlmRequest } from './llmRequest.ts'
import {
  INPUT_TOKEN_STOP_BAND,
  INPUT_TOKEN_STOP_LIMIT,
  estimateRequestTokens,
} from './tokenEstimate.ts'

/**
 * 코너 맥락의 기간 — `[start, end)`, 끝 배타(17-0-7 공통 "기간 경계"). 17-5처럼 재료가
 * 적어 기간을 넓히는 코너는 호출부가 넓힌 기간을 여기 넘긴다(17-0-4-A). 호 기간이 아니라
 * 이 값이 기준이다.
 */
export interface CornerPeriod {
  readonly start: Date
  readonly end: Date
}

/**
 * 호출자 맥락 — 커플 식별자와 기간은 **호출부가 corners/issues 행에서** 넘긴다. 입력
 * 레코드에서 읽지 않는다(입력이 오염됐다면 입력 안의 식별자도 믿을 수 없다, 17-0-4-B).
 * 두 값은 비어 있거나 틀리면 단언이 실패한다(r42, `assertCornerContextValues`).
 */
export interface CornerContext {
  readonly coupleId: string
  readonly period: CornerPeriod
  /**
   * 발행 주기(17-0-7 "일간·월간"). 코너가 스키마를 만들 때 쓴다(예: 17-4의 `main` 개수). 값은 호출부가
   * config(발행 주기)에서 가져온다 - 코너 코드가 정하지 않는다.
   *
   * 봉투의 기간 표기(`header.periodLabel`)는 여기에 없다. `period`와 `cadence`에서 `periodLabelOf`가
   * 만든다(17-0-8) - 따로 받으면 기간과 어긋난 값이 들어올 수 있다.
   */
  readonly cadence: 'daily' | 'monthly'
  /** ink로 만드는 호(생성 명령의 `--edition ink`)만. 이달의 우리 · 데이트 아카이브의 저장 내용에 적힌다. 없으면 지금 길. */
  readonly edition?: 'ink'
}

/**
 * 입력 레코드가 반드시 싣는 필드(17-0-4-B): ID·시각·재소환 표시(+ 소속) + ID 해석용 종류·원문.
 * 소속은 `coupleId`로 읽는다. `recalled`는 입력 조립이 붙이는 표시로, 없으면 재소환이 아니다.
 *
 * `kind`는 이 레코드가 어떤 종류의 ID로 참조되는가(`IdFieldDeclaration.kind`와 같은 값, `RecordKind`)이고,
 * `source`는 입력 조립이 DB에서 가져온 원문 필드들이다. 골격이 선언된 이름으로 그대로 복사한다
 * (17-0-4-A).
 */
export interface ScopedRecord {
  readonly id: string
  readonly coupleId: string
  readonly occurredAt: Date
  readonly recalled?: boolean
  readonly kind: RecordKind
  readonly source: Readonly<Record<string, unknown>>
}

/**
 * 레코드 종류 — `'message'`·`'photo'`·`'date'` 유니온(MASTER 17-0-4 r44). 오타는 컴파일러가 잡는다.
 * 새 종류는 문서가 정한 뒤에 여기에 더한다.
 */
export type RecordKind = 'message' | 'photo' | 'date'

/** 기간·커플 판정에 필요한 필드만 - `isRecordInPeriod`·`resolveRecordReferences`가 받는 모양. */
type JudgedRecord = Pick<ScopedRecord, 'id' | 'coupleId' | 'occurredAt' | 'recalled'>

/**
 * **기간 판정 함수 — 이 파일에 정의된 유일한 곳(r42).** 호출 전 소속 단언(입력 쪽,
 * `assertRecordsBelongToCouple`)과 ID 해석(응답 쪽, `resolveRecordReferences`)이 둘 다 이
 * 함수를 부른다. 같은 규칙을 두 곳에 따로 짜지 않는다.
 *
 * - 일반 레코드: `start <= occurredAt < end` (끝 배타, 시작 포함 — 17-0-7)
 * - `recalled: true` 레코드(17-1 재소환): **기간 이전** — `occurredAt < start`
 * - 레코드 시각이 날짜가 아니면(비교가 성립하지 않으면) 통과시키지 않는다.
 *
 * 커플 조건은 이 함수의 일이 아니다. 재소환 표시는 이 함수의 결과만 바꾸며 커플 조건을
 * 풀지 못한다(호출하는 쪽이 커플 조건을 따로 항상 건다).
 */
export function isRecordInPeriod(
  record: Pick<JudgedRecord, 'occurredAt' | 'recalled'>,
  period: CornerPeriod,
): boolean {
  const t = record.occurredAt.getTime()
  const start = period.start.getTime()
  const end = period.end.getTime()
  if (Number.isNaN(t) || Number.isNaN(start) || Number.isNaN(end)) return false
  if (record.recalled === true) return t < start
  return t >= start && t < end
}

/**
 * 호출 전 소속 단언 실패 (17-0-4-B). 실패 사유 4값이 아니다 — 결과가 아니라
 * 입력 조립의 버그이기 때문이다. 파이프라인은 이 오류를 잡지 않고 위로 던진다.
 * 그 커플의 그 호 생성 전체를 멈추는 것은 호출자의 일이다.
 */
export class CoupleMembershipError extends Error {
  readonly expectedCoupleId: string
  readonly offendingRecordIds: readonly string[]

  constructor(expectedCoupleId: string, offendingRecordIds: readonly string[], message?: string) {
    super(
      message ??
        `코너 입력에 호출자 맥락의 커플·기간 밖인 레코드가 있다 (coupleId=${expectedCoupleId}, 레코드 ${offendingRecordIds.length}건: ${offendingRecordIds.join(', ')})`,
    )
    Object.setPrototypeOf(this, new.target.prototype)
    this.name = 'CoupleMembershipError'
    this.expectedCoupleId = expectedCoupleId
    this.offendingRecordIds = offendingRecordIds
  }
}

/**
 * 맥락 값 자체가 틀렸다(r42) — 빈 커플 식별자, 날짜가 아닌 기간, 뒤집힌 기간. 판정 기준이
 * 없으면 판정할 수 없고, 그때 통과시키면 모든 레코드가 걸러지지 않은 채 나간다. 소속 단언과
 * 같은 방식으로 멈춘다(`CoupleMembershipError`의 하위 — 같은 곳에서 잡힌다).
 */
export class InvalidCornerContextError extends CoupleMembershipError {
  constructor(expectedCoupleId: string, reason: string) {
    super(expectedCoupleId, [], `코너 맥락 값이 올바르지 않다: ${reason}`)
    this.name = 'InvalidCornerContextError'
  }
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime())
}

function assertCornerContextValues(context: CornerContext): void {
  if (context.coupleId.length === 0) {
    throw new InvalidCornerContextError(context.coupleId, '커플 식별자가 빈 문자열')
  }
  const { start, end } = context.period
  if (!isValidDate(start) || !isValidDate(end)) {
    throw new InvalidCornerContextError(context.coupleId, '기간의 시작·끝이 날짜가 아님')
  }
  if (start.getTime() > end.getTime()) {
    throw new InvalidCornerContextError(context.coupleId, '기간의 시작이 끝보다 늦음')
  }
}

/** 호출 전 단언 — 커플과 기간을 함께 본다(r42). 기간 판정은 `isRecordInPeriod`. */
function assertRecordsBelongToCouple(records: readonly ScopedRecord[], context: CornerContext): void {
  assertCornerContextValues(context)
  const offending = records
    .filter((r) => r.coupleId !== context.coupleId || !isRecordInPeriod(r, context.period))
    .map((r) => r.id)
  if (offending.length > 0) {
    throw new CoupleMembershipError(context.coupleId, offending)
  }
}

/**
 * ID 해석(응답 쪽, 17-0-4-A) — 참조한 ID가 이번 입력 레코드에 있고, 그 커플의 것이고,
 * 코너 맥락의 기간 안(재소환은 기간 이전)인지 본다. 기간은 `isRecordInPeriod`를 부른다.
 * **골격이 선언된 ID 필드(`ReferenceMapping`)마다 부른다(r43).** 코너는 이 함수를 부르는 자리도,
 * 대신할 함수를 넘길 자리도 없다 — 코너가 넘기는 것은 매핑뿐이다. **비공개다(r44)** — 공개하면 코너가
 * 스키마의 `refine`이나 `scopedRecords` 안에서 미리 해석해 보는 식으로 판정을 따로 짤 길이 생긴다.
 * 시험은 정식 입구(`validateCornerResponse`, 선언 경로)로 한다.
 */
function resolveRecordReferences(
  ids: readonly string[],
  records: readonly JudgedRecord[],
  context: CornerContext,
): { readonly ok: true } | { readonly ok: false; readonly detail: string } {
  const byId = new Map(records.map((r) => [r.id, r] as const))
  for (const id of ids) {
    const record = byId.get(id)
    // 입력에 없는 id는 응답이 지은 글이다 - 적지 않는다
    if (record === undefined) return { ok: false, detail: '존재하지 않는 ID' }
    if (record.coupleId !== context.coupleId) return { ok: false, detail: `다른 커플의 레코드: ${id}` }
    if (!isRecordInPeriod(record, context.period)) return { ok: false, detail: `기간 밖의 레코드: ${id}` }
  }
  return { ok: true }
}

/**
 * `validateCornerResponse`의 실패 결과. 17-0-4 표의 실패 열과 그대로 대응한다.
 * `generation_failed`는 이 함수가 판정하지 않는다(LLM 호출 실패는 `llmClient`와
 * 이 파이프라인의 책임).
 */
export type CornerResponseFailureReason = 'schema_invalid' | 'forbidden_content' | 'insufficient_input'

export type CornerResponseResult<T> =
  | { readonly ok: true; readonly content: ValidatedContent<T> }
  | {
      readonly ok: false
      readonly reason: CornerResponseFailureReason
      readonly detail: string
      /**
       * 84-c: 값 검사 · 내용 검사(말투 · 숫자/시각 · 요일)에 걸렸을 때만 - 재요청 프롬프트에 붙일 블록(칸 · 규칙만, 문장 0).
       * 다른 `schema_invalid`(JSON · Zod · ID · 파생값)는 없음 = 같은 요청을 다시 보낸다(84-a까지와 같다).
       */
      readonly retryHint?: string
    }

/**
 * ID 필드 하나의 선언(17-0-4 r43) — "출력의 어느 필드가 어떤 종류의 ID인가"와, 그 레코드의
 * 원문 필드를 어느 이름으로 옮겨 적을지. 판정에 쓸 수 있는 값은 없다.
 *
 * - `path`: LLM 출력 안의 ID 필드 위치. 점으로 잇고 배열은 `[]`를 붙인다(예: `turns[].messageId`).
 *   마지막 칸은 문자열 ID 하나를 가리키는 이름이다(`[]`로 끝나지 않는다). 그 위치의 값이 없으면
 *   (선택 필드) 건너뛰고, 문자열이 아니면 `schema_invalid`다.
 * - `kind`: 그 ID가 가리키는 레코드의 종류(`RecordKind`) — `ScopedRecord.kind`와 같은 값인 레코드에서만 찾는다.
 * - `copy`: `{ 저장 쪽 키: 레코드 source의 필드명 }`. 골격이 ID 필드와 **같은 객체**에 그 키로
 *   원문을 채운다(이미 있으면 덮어쓴다 — 원문이 우선이다, 17-0-4-A). source에 그 필드가 없으면
 *   `schema_invalid`.
 */
export interface IdFieldDeclaration {
  readonly path: string
  readonly kind: RecordKind
  readonly copy: Readonly<Record<string, string>>
}

/**
 * 코너가 ID 해석에 대해 넘기는 유일한 것(r43). 참조할 ID가 없는 코너도 "없다"를 명시한다 —
 * 단계를 빼는 것이 아니라 없음을 답하는 것이다(17-0-4).
 */
export type ReferenceMapping =
  | { readonly kind: 'none' }
  | { readonly kind: 'fields'; readonly fields: readonly [IdFieldDeclaration, ...IdFieldDeclaration[]] }

/** 참조할 ID가 없는 코너가 넘기는 값. */
export const NO_ID_REFERENCES: ReferenceMapping = { kind: 'none' }

/**
 * 파생값 채우기의 결과(17-0-8). 파생값은 입력에서 **계산하는** 값이다 - 근거 개수·기사 순서·지도처럼 LLM이
 * 쓰지 않고 파이프라인이 만든다. 계산이 불가능하거나 입력과 맞지 않으면(예: 입력의 데이트가 기사가 되지
 * 않았다) 실패이고, 골격이 `schema_invalid`로 기록한다.
 */
export type DerivedValues =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly detail: string }

/**
 * 17-0-4의 4~6단계에서 코너마다 달라지는 부분. 코너 3종 단계가 채운다 —
 * 이번에는 받는 자리와 순서만 있다. `isExplicitEmpty`만 함수이고, ID 해석·채우기는 선언이다.
 */
export interface CornerResponseSpec<TLlm, TStored> {
  /** 3단계의 Zod 스키마(LLM 출력 스키마). `.strict()`를 쓰지 않는다 — 모르는 키는 Zod가 지운다. */
  readonly llmSchema: ZodType<TLlm>
  /** 4단계 — 명시적 빈 결과(`kind: 'none'` 등)인가. true면 `insufficient_input`. */
  readonly isExplicitEmpty: (llm: TLlm) => boolean
  /**
   * 5·6단계 — ID 해석과 원문 채우기의 **선언**(r43). 함수가 아니라 매핑이다. 존재·커플·기간 판정과
   * 채우기는 골격이 하고, 실패 시 `schema_invalid`다. 참조할 ID가 없는 코너는 `NO_ID_REFERENCES`.
   */
  readonly references: ReferenceMapping
  /**
   * 6단계 — **파생값 채우기**(17-0-8). 원문을 채운 값을 받아 저장 모양의 값을 돌려준다. 근거 개수·기사
   * 순서·지도·고정 문구처럼 입력에서 계산하는 값은 전부 여기서 만든다. **저장 스키마 안에서 계산하지 않는다**
   * - 저장 스키마는 앱이 읽을 때도 쓰는데 앱에는 입력 레코드가 없다. 필수이고 기본값이 없다.
   * 순수한 동기 함수다(규칙 G). 실패하면 `schema_invalid`.
   */
  readonly derive: (filled: unknown) => DerivedValues
  /** 6단계 — 저장 스키마(**모양만** 본다). 실패 시 `schema_invalid`. 통과해야 브랜드가 붙는다. */
  readonly storedSchema: ZodType<TStored>
  /**
   * 84-a(R124-4) 값 검사 최소판 - AI 문장 칸(LLM 출력 경로)의 길이 상한 · 금지 표현. 3단계(Zod) 직후에 본다.
   * 걸리면 `schema_invalid`(기존 1회 재요청 정책). 없으면 검사 0(코너 3종은 `valueChecks.ts`의 표를 넘긴다).
   */
  readonly valueRules?: readonly ValueRule[]
  /**
   * 84-c(R133-4 · R133-5) 내용 검사 - 칸별 말투 · 숫자/시각 · 요일(`contentChecks.ts`). 코너가 입력으로 만든 함수이고 위반 목록
   * (칸 · 규칙, 문장 0)을 돌려준다. 저장 스키마까지 통과한 뒤(7단계)에 보고(값 검사에 걸리면 그때 함께 알린다), 걸리면 `schema_invalid` + 재요청 안내(`retryHint`).
   */
  readonly contentChecks?: (llm: TLlm) => readonly string[]
  /**
   * 84-e(R137-3 ①) 자기 점검 - LLM이 **같은 응답 안에서** 고른 줄마다 낸 표시(예: 다정한 말의 "다툼 · 화해 맥락")로 줄을 뺀다.
   * 3단계(Zod) 바로 뒤, 값 검사 · 명시적 빈 결과 · ID 해석보다 먼저 - 뺀 줄은 검사하지도 싣지도 않는다. 낱말 규칙이 아니라 LLM 판단을 따른다
   * (MASTER §17-0-9-F-2 r61). 표시 칸 자체가 빠진 응답은 LLM 출력 스키마(Zod)가 막는다(`schema_invalid`). 빼고 남은 것이 모자라면
   * 코너의 `isExplicitEmpty`가 `insufficient_input`으로 본다. 순수 함수 · 선택(없으면 그대로).
   */
  readonly dropFlagged?: (llm: TLlm) => TLlm
}

interface FoundReference {
  readonly declaration: IdFieldDeclaration
  readonly record: ScopedRecord
  /** ID 필드를 품은 객체(채우기 대상) */
  readonly holder: Record<string, unknown>
}

const SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*(\[\])?$/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 선언된 경로를 따라 ID 필드를 품은 객체를 모은다. 중간 값이 없으면(선택 필드) 그 갈래는 건너뛰고,
 * 모양이 선언과 다르면(객체여야 하는데 아님, 배열이어야 하는데 아님) 실패다.
 */
function collectHolders(
  root: unknown,
  segments: readonly string[],
  path: string,
): { ok: true; holders: Record<string, unknown>[] } | { ok: false; detail: string } {
  let level: unknown[] = [root]
  for (const segment of segments.slice(0, -1)) {
    const isArray = segment.endsWith('[]')
    const key = isArray ? segment.slice(0, -2) : segment
    const next: unknown[] = []
    for (const node of level) {
      if (!isPlainObject(node)) return { ok: false, detail: `ID 필드 경로가 출력 모양과 다르다: ${path}` }
      const child = node[key]
      if (child === undefined || child === null) continue
      if (isArray) {
        if (!Array.isArray(child)) return { ok: false, detail: `ID 필드 경로가 출력 모양과 다르다: ${path}` }
        next.push(...child)
      } else {
        next.push(child)
      }
    }
    level = next
  }
  const holders: Record<string, unknown>[] = []
  for (const node of level) {
    if (!isPlainObject(node)) return { ok: false, detail: `ID 필드 경로가 출력 모양과 다르다: ${path}` }
    holders.push(node)
  }
  return { ok: true, holders }
}

type SchemaDef = { readonly type?: string; readonly [key: string]: unknown }

function schemaDef(schema: unknown): SchemaDef | undefined {
  if (typeof schema !== 'object' || schema === null) return undefined
  const zod = (schema as { _zod?: { def?: SchemaDef } })._zod
  return zod?.def
}

/** 모양을 바꾸지 않고 감싼 래퍼를 벗겨 안쪽 스키마들을 돌려준다(유니온·교차는 갈래 전부). */
function unwrapSchema(schema: unknown, depth = 0): unknown[] {
  const def = schemaDef(schema)
  if (def === undefined || depth > 32) return []
  switch (def.type) {
    case 'optional':
    case 'nullable':
    case 'nonoptional':
    case 'default':
    case 'prefault':
    case 'readonly':
    case 'catch':
      return unwrapSchema(def.innerType, depth + 1)
    case 'pipe':
      return unwrapSchema(def.in, depth + 1)
    case 'lazy':
      return typeof def.getter === 'function' ? unwrapSchema((def.getter as () => unknown)(), depth + 1) : []
    case 'union':
      return Array.isArray(def.options) ? def.options.flatMap((o) => unwrapSchema(o, depth + 1)) : []
    case 'intersection':
      return [...unwrapSchema(def.left, depth + 1), ...unwrapSchema(def.right, depth + 1)]
    default:
      return [schema]
  }
}

function schemaHasPath(schema: unknown, segments: readonly string[]): boolean {
  if (segments.length === 0) return true
  const [segment, ...rest] = segments
  const isArray = segment.endsWith('[]')
  const key = isArray ? segment.slice(0, -2) : segment
  for (const candidate of unwrapSchema(schema)) {
    const def = schemaDef(candidate)
    if (def?.type !== 'object' || typeof def.shape !== 'object' || def.shape === null) continue
    const field = (def.shape as Record<string, unknown>)[key]
    if (field === undefined) continue
    if (!isArray) {
      if (schemaHasPath(field, rest)) return true
      continue
    }
    for (const arrayCandidate of unwrapSchema(field)) {
      const arrayDef = schemaDef(arrayCandidate)
      if (arrayDef?.type === 'array' && schemaHasPath(arrayDef.element, rest)) return true
    }
  }
  return false
}

/**
 * **`path` 존재 확인(r44)** — 선언된 `path`가 그 코너의 LLM 출력 스키마에 실제로 있는 자리인지를
 * 선언과 스키마만으로 판정한다(실제 응답을 기다리지 않는다). 문자열인 `path`의 오타는 컴파일러가
 * 못 잡으므로, 코너마다 테스트에서 이 함수를 불러 오타를 테스트 실패로 드러낸다.
 *
 * 스키마에 없는 선언의 `path`를 돌려준다 — 빈 배열이면 전부 있다. 경로 문법이 틀린 `path`도 "없는
 * 자리"로 센다(이 함수는 던지지 않는다). `kind: 'none'`은 확인할 것이 없어 빈 배열이다.
 */
export function findMissingReferencePaths(
  llmSchema: ZodType<unknown>,
  mapping: ReferenceMapping,
): readonly string[] {
  if (mapping.kind === 'none') return []
  return mapping.fields
    .map((f) => f.path)
    .filter((path) => {
      const segments = path.split('.')
      if (!segments.every((s) => SEGMENT.test(s)) || segments[segments.length - 1].endsWith('[]')) return true
      return !schemaHasPath(llmSchema, segments)
    })
}

/**
 * 5단계 — 선언된 ID 필드를 전부 찾아 해석한다(r43). 존재·커플·기간 판정은 `resolveRecordReferences`
 * (→ `isRecordInPeriod`) 하나다. 선언 자체가 틀렸으면(경로 문법) 프로그래밍 오류라 던진다.
 */
function resolveDeclaredReferences(
  output: unknown,
  mapping: ReferenceMapping,
  records: readonly ScopedRecord[],
  context: CornerContext,
): { ok: true; found: readonly FoundReference[] } | { ok: false; detail: string } {
  if (mapping.kind === 'none') return { ok: true, found: [] }
  const found: FoundReference[] = []
  for (const declaration of mapping.fields) {
    const segments = declaration.path.split('.')
    if (!segments.every((s) => SEGMENT.test(s)) || segments[segments.length - 1].endsWith('[]')) {
      throw new Error(`ID 필드 경로 문법이 올바르지 않다: ${declaration.path}`)
    }
    const idKey = segments[segments.length - 1]
    const collected = collectHolders(output, segments, declaration.path)
    if (!collected.ok) return collected
    const ofKind = records.filter((r) => r.kind === declaration.kind)
    for (const holder of collected.holders) {
      const id = holder[idKey]
      if (id === undefined || id === null) continue
      if (typeof id !== 'string') return { ok: false, detail: `ID 필드가 문자열이 아니다: ${declaration.path}` }
      const resolved = resolveRecordReferences([id], ofKind, context)
      if (!resolved.ok) return { ok: false, detail: resolved.detail === '존재하지 않는 ID' ? `존재하지 않는 ID (${declaration.path})` : resolved.detail }
      const record = ofKind.find((r) => r.id === id)
      if (record === undefined) return { ok: false, detail: `존재하지 않는 ID (${declaration.path})` }
      found.push({ declaration, record, holder })
    }
  }
  return { ok: true, found }
}

/** 6단계 — 해석을 통과한 레코드의 원문을 선언된 이름으로 옮겨 적는다(17-0-4-A). */
function fillDeclaredReferences(
  found: readonly FoundReference[],
): { readonly ok: true } | { readonly ok: false; readonly detail: string } {
  for (const { declaration, record, holder } of found) {
    for (const [destKey, sourceField] of Object.entries(declaration.copy)) {
      const value = record.source[sourceField]
      if (value === undefined) {
        return { ok: false, detail: `레코드 ${record.id}의 원문에 ${sourceField} 필드가 없다` }
      }
      holder[destKey] = value
    }
  }
  return { ok: true }
}

/** 실패 상세에 적을 열쇠 이름 - 이름처럼 생긴 것만. 응답은 열쇠 자리에도 글을 쓸 수 있다. */
const plainKey = (key: unknown): string => (typeof key === 'number' || (typeof key === 'string' && (/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(key) || /^[가-힣]{1,4}$/.test(key))) ? String(key) : '(적지 않은 이름)')

/** 스키마 실패의 상세 - 자리와 규칙의 문구만. 모르는 열쇠의 이름과 응답의 값은 적지 않는다. */
const schemaDetail = (error: ZodError): string =>
  error.issues.map((i) => `${i.path.map(plainKey).join('.')}: ${i.code === 'unrecognized_keys' ? '모르는 열쇠' : i.message}`).join(' / ')

/** 브랜드를 붙이는 유일한 곳 — 비공개(r40). 검증을 모두 마친 값만 여기로 온다. */
function brandValidated<T>(value: T): ValidatedContent<T> {
  return value as ValidatedContent<T>
}

/**
 * LLM 응답 문자열을 17-0-4의 순서 전체로 검증해 `ValidatedContent<TStored>`를
 * 만드는 **유일한 공개 경로**(r38·r40).
 *
 *   1. `JSON.parse`                           → 실패 `schema_invalid`
 *   2. `FORBIDDEN_KEYS` — **원본 객체**에, 중첩까지 재귀 → `forbidden_content`
 *   3. Zod 파싱(LLM 출력 스키마)                → `schema_invalid`
 *   4. 명시적 빈 결과                            → `insufficient_input`
 *   5. ID 해석                                  → `schema_invalid`
 *   6. 원문 채우기 → 파생값 채우기 → 저장 스키마(모양만)
 *   7. 84-c 내용 검사(칸별 말투 · 숫자/시각 · 요일)          → `schema_invalid` + 재요청 안내 → 브랜드
 *
 * 2가 3보다 앞인 이유: Zod는 스키마에 없는 키를 지운다. LLM이 시키지 않은 판정을
 * 담으려고 스스로 만든 키는 Zod를 거치면 사라져 영원히 걸리지 않는다(r38). 그렇다고
 * `.strict()`로 막으면 모르는 키가 `schema_invalid`로 떨어져 `forbidden_content`와
 * 섞인다 — 금지 목록 밖의 모르는 키는 Zod가 조용히 지우게 둔다.
 */
export function validateCornerResponse<TLlm, TStored>(
  rawText: string,
  spec: CornerResponseSpec<TLlm, TStored>,
  context: CornerContext,
  records: readonly ScopedRecord[],
): CornerResponseResult<TStored> {
  // 1. JSON.parse
  let rawObject: unknown
  try {
    rawObject = JSON.parse(rawText)
  } catch {
    // 예외의 글에는 응답의 앞부분이 섞인다
    return { ok: false, reason: 'schema_invalid', detail: 'LLM 출력이 JSON이 아님' }
  }

  // 2. FORBIDDEN_KEYS — Zod가 키를 지우기 전의 원본 객체에.
  const violations = findForbiddenKeys(rawObject)
  if (violations.length > 0) {
    return { ok: false, reason: 'forbidden_content', detail: `금지 키 발견: ${violations.map(plainKey).join(', ')}` }
  }

  // 3. Zod 파싱
  const parsed = spec.llmSchema.safeParse(rawObject)
  if (!parsed.success) {
    return { ok: false, reason: 'schema_invalid', detail: schemaDetail(parsed.error) }
  }
  // 3-a. 84-e(R137-3 ①) 자기 점검 표시가 붙은 줄을 뺀다 - 아래 검사 · 채우기 · 저장은 남은 줄만 본다.
  const llm = spec.dropFlagged !== undefined ? spec.dropFlagged(parsed.data) : parsed.data

  // 3-b. 84-a(R124-4) 값 검사 - AI 문장 칸의 길이 상한 · 금지 표현(유저 원문은 대상 아님). 상세에는 칸 · 길이 · 표현만(문장 0).
  // 84-c: 값 검사에 걸리면 내용 검사(7단계) 결과도 함께 알린다 - 재요청 1회 안에서 다 고치게.
  const valueViolations = spec.valueRules !== undefined ? findValueViolations(llm, spec.valueRules) : []
  if (valueViolations.length > 0) {
    const contentViolations = spec.contentChecks !== undefined ? spec.contentChecks(llm) : []
    const parts = [`값 검사: ${valueViolations.join(', ')}`]
    if (contentViolations.length > 0) parts.push(`내용 검사: ${contentViolations.join(', ')}`)
    return {
      ok: false,
      reason: 'schema_invalid',
      detail: parts.join(' / '),
      retryHint: retryHintText([...valueViolations, ...contentViolations]),
    }
  }

  // 4. 명시적 빈 결과 — Zod 파싱이 성공한 뒤에만 도달한다(파싱 실패와 섞이지 않는다).
  if (spec.isExplicitEmpty(llm)) {
    return { ok: false, reason: 'insufficient_input', detail: 'LLM이 명시적으로 빈 결과를 반환함' }
  }

  // 5. ID 해석 — 선언된 필드마다 존재·커플·기간(`isRecordInPeriod`)을 골격이 판정한다.
  const working: unknown = JSON.parse(JSON.stringify(llm)) // 채우기 대상 복사본 — 파싱 결과는 건드리지 않는다.
  const resolved = resolveDeclaredReferences(working, spec.references, records, context)
  if (!resolved.ok) {
    return { ok: false, reason: 'schema_invalid', detail: resolved.detail }
  }

  // 6. 원문 채우기(골격) → 파생값 채우기(코너가 넘긴 함수) → 저장 스키마(모양만) → 브랜드
  const filled = fillDeclaredReferences(resolved.found)
  if (!filled.ok) {
    return { ok: false, reason: 'schema_invalid', detail: filled.detail }
  }
  const derived = spec.derive(working)
  if (!derived.ok) {
    return { ok: false, reason: 'schema_invalid', detail: derived.detail }
  }
  const stored = spec.storedSchema.safeParse(derived.value)
  if (!stored.success) {
    return { ok: false, reason: 'schema_invalid', detail: schemaDetail(stored.error) }
  }

  // 7. 84-c(R133-4 · R133-5) 내용 검사 - 칸별 말투 · 숫자/시각 · 요일. 모양 · ID가 다 맞은 출력에만 본다(구조 오류가 먼저 보이게).
  // 걸리면 `schema_invalid` + 재요청 안내(칸 · 규칙만). 기존 1회 재요청 한도 안에서 센다.
  const contentViolations = spec.contentChecks !== undefined ? spec.contentChecks(llm) : []
  if (contentViolations.length > 0) {
    return {
      ok: false,
      reason: 'schema_invalid',
      detail: `내용 검사: ${contentViolations.join(', ')}`,
      retryHint: retryHintText(contentViolations),
    }
  }

  return { ok: true, content: brandValidated(stored.data) }
}

/**
 * `runCornerPipeline`의 4~6단계 훅. **전부 필수다(r42)** — 기본값(통과형)이 없고, 빠지면
 * 컴파일 오류다. 참조할 ID가 없는 코너도 "ID가 없다"고 답하는 함수를 넘긴다(단계를 빼는 것이
 * 아니라 "없다"고 답하는 것 — 17-0-4). 이 단계의 골격은 LLM 출력 타입과 저장 타입이 같은
 * 경우에도, 다른 경우에도(`TLlm` ≠ `TStored`, 코너 3종) 쓴다. 코너 3종은 `CornerModule`로 넘기고 `runCornerModule`이
 * 이 params로 옮긴다.
 */
export interface CornerResponseHooks<TLlm, TStored = TLlm> {
  readonly isExplicitEmpty: CornerResponseSpec<TLlm, TStored>['isExplicitEmpty']
  readonly references: ReferenceMapping
  /** 파생값 채우기 - 필수, 기본값 없음(17-0-8). 파생값이 없는 코너도 "채울 것이 없다"고 답하는 함수를 넘긴다. */
  readonly derive: CornerResponseSpec<TLlm, TStored>['derive']
  readonly storedSchema: ZodType<TStored>
  /** 84-a 값 검사(선택). */
  readonly valueRules?: readonly ValueRule[]
  /** 84-c 내용 검사(선택). */
  readonly contentChecks?: CornerResponseSpec<TLlm, TStored>['contentChecks']
  /** 84-e 자기 점검 표시로 줄 빼기(선택). */
  readonly dropFlagged?: CornerResponseSpec<TLlm, TStored>['dropFlagged']
}

export interface CornerPipelineParams<TInput, TLlm, TStored = TLlm> {
  readonly input: TInput
  /**
   * 호출자 맥락. 커플 식별자는 입력이 아니라 호출자에게서 온다(17-0-4-B).
   * 생략할 수 없다 — 생략 가능하면 소속 단언을 건너뛰는 길이 된다.
   */
  readonly context: CornerContext
  /** 입력이 싣고 있는 레코드 전부(소속 단언 대상). 레코드의 커플은 `coupleId`로 읽는다. */
  readonly scopedRecords: (input: TInput) => readonly ScopedRecord[]
  /** 코너별 선행 검사 조건. `#14`가 채운다 — 이 작업은 내용을 만들지 않는다. */
  readonly preconditionCheck: (input: TInput) => boolean
  /**
   * 코너별 요청 만들기 — 프롬프트 블록과 캐시 지점 표시를 담은 `LlmRequest`를 돌려준다(17-0-5-F).
   * 코너는 전송 형식을 모른다. 표시를 전송 형식으로 옮기는 것은 `llmClient`뿐이다.
   */
  readonly buildRequest: (input: TInput) => LlmRequest
  /** 코너별 LLM 출력 스키마(3단계). 저장 스키마와 다르다. */
  readonly schema: ZodType<TLlm>
  /** 17-0-4 4~6단계의 코너별 훅. 전부 필수 — 기본값 없음(r42). */
  readonly hooks: CornerResponseHooks<TLlm, TStored>
  /** 코너 1건에 묶인 LLM 클라이언트 — 호출부가 `createLlmClient()`로 만들어 넘긴다. */
  readonly llmClient: LlmClient
  /**
   * 계수가 필요한 코너만 넘긴다. 넘기지 않으면 ②는 생략되고
   * `coeffBundle`은 결과에 없다(MVP 3종의 실제 상태).
   */
  readonly lookupCoeffBundle?: () => Promise<CoeffBundle>
}

export interface CornerPipelineSuccess<TStored> {
  readonly outcome: 'success'
  readonly content: ValidatedContent<TStored>
  readonly coeffBundle: CoeffBundle | undefined
  /** 이번 실행에서 실제로 이뤄진 `llmClient.call()` 횟수(재시도 포함). */
  readonly llmCallAttempts: number
}

export interface CornerPipelineFailure {
  readonly outcome: 'failure'
  readonly reason: SkipReason
  readonly detail: string
  readonly llmCallAttempts: number
}

/**
 * 생성 전 안전 정지 (MASTER §17-0-9-F-2, r59) - 코너 하나의 **추정 입력 토큰이 상한을 넘어서** LLM을 부르지 않았다.
 *
 * **실패가 아니다.** `reason`이 없고 실패 사유 4값(`SkipReason`) 중 어느 것으로도 기록하지 않는다 - 어느 값으로 볼지는
 * 제품 사실이고 아직 정해지지 않았다(예: `insufficient_input`의 유저 문구는 "이번 달 기록이 적어서"다). 17-0-4-B의
 * 호출 전 소속 단언("그 코너: 실패 사유를 기록하지 않는다")과 같은 층이다. 호출자는 `outcome === 'halted'`를 보고
 * 운영자에게 알린다(`ops_alerts` 쓰기는 발행 경로의 일이다). 코너 행에 사유를 쓰지 않는다.
 */
export type CornerPipelineHalt = CornerInputTokenHalt | CornerSafetyLimitHalt

export interface CornerInputTokenHalt {
  readonly outcome: 'halted'
  /** 정지 종류 - 추정 입력 토큰 상한. */
  readonly haltedFor: 'input_token_limit'
  /** 어느 코너인가. `runCornerModule`이 채운다 - `runCornerPipeline`은 코너를 모르므로 직접 부르면 없다. */
  readonly cornerName?: string
  /** 추정 입력 토큰(`INPUT_TOKEN_STOP_BAND` 구간) - 측정값이 아니다. */
  readonly estimatedInputTokens: number
  /** 이 정지의 상한. 추정값이 이 값을 **넘으면** 정지한다. */
  readonly limit: number
  readonly detail: string
  /** 항상 0 - 호출 전에 멈춘다. 성공·실패 결과와 같은 이름으로 읽을 수 있게 둔다. */
  readonly llmCallAttempts: 0
}

/**
 * 84-a(R124-3) 시간 · 비용 상한 정지 - `llmClient`의 시도 직전 판정(`beforeAttempt`)이 막았다. 코너 8분 · 1호 20분 ·
 * 비용(누적 + 이번 최악). 입력 토큰 정지와 같은 층이다 - 실패 사유 4값이 아니고, 코너 행에 사유를 쓰지 않는다(호출자가 경보).
 * 앞선 시도(재요청 전 등)가 있었으면 `llmCallAttempts`가 0보다 클 수 있다.
 */
export interface CornerSafetyLimitHalt {
  readonly outcome: 'halted'
  readonly haltedFor: SafetyStop
  readonly cornerName?: string
  readonly detail: string
  readonly llmCallAttempts: number
}

export type CornerPipelineResult<TStored> = CornerPipelineSuccess<TStored> | CornerPipelineFailure | CornerPipelineHalt

/**
 * 코너 생성 파이프라인 골격을 한 코너 1건에 대해 실행한다. 코너별
 * 부분(선행 검사·프롬프트·스키마)은 전부 `params`로 주입받는다 — 이
 * 함수 자신은 어떤 코너인지 모른다.
 *
 * 맥락 값이 틀렸거나 입력 레코드가 호출자 맥락의 커플·기간 밖이면 `CoupleMembershipError`(또는 하위 `InvalidCornerContextError`)를 던진다 —
 * LLM은 한 번도 불리지 않고, 실패 사유도 기록되지 않는다.
 */
export async function runCornerPipeline<TInput, TLlm, TStored = TLlm>(
  params: CornerPipelineParams<TInput, TLlm, TStored>,
): Promise<CornerPipelineResult<TStored>> {
  const { input, context, scopedRecords, preconditionCheck, buildRequest, schema, hooks, llmClient, lookupCoeffBundle } =
    params

  // ⓪ 맥락 값 검증 + 소속(커플·기간) 단언 — 어떤 LLM 호출보다 앞. 오염된 입력이 "재료 부족"으로 가려지지 않도록
  // 선행 검사보다도 먼저 본다. 던진 오류는 잡지 않는다(호 전체 중단은 호출자의 일).
  // `scopedRecords`는 여기서 한 번만 부른다 — 이 결과를 단언과 ID 해석에 같이 쓴다(r44).
  const records = scopedRecords(input)
  assertRecordsBelongToCouple(records, context)

  // ① 선행 검사 — 미달이면 LLM을 호출하지 않는다(비용 없음, 사유는 사실).
  if (!preconditionCheck(input)) {
    return { outcome: 'failure', reason: 'insufficient_input', detail: '선행 검사 미달', llmCallAttempts: 0 }
  }

  // ①-b 안전 정지(§17-0-9-F-2) — 보낼 입력 전체(system·user 블록)의 추정 토큰이 상한을 넘으면 LLM을 부르지 않는다.
  // 선행 검사 다음이다: 재료가 없으면 사유는 `insufficient_input`이고, 재료가 있는데 너무 많을 때만 멈춘다.
  // 결과는 실패 사유 4값 밖이다(`CornerPipelineHalt`).
  const request = buildRequest(input)
  const estimatedInputTokens = estimateRequestTokens(request, INPUT_TOKEN_STOP_BAND)
  if (estimatedInputTokens > INPUT_TOKEN_STOP_LIMIT) {
    return {
      outcome: 'halted',
      haltedFor: 'input_token_limit',
      estimatedInputTokens,
      limit: INPUT_TOKEN_STOP_LIMIT,
      detail: `추정 입력 토큰 ${estimatedInputTokens}이(가) 상한 ${INPUT_TOKEN_STOP_LIMIT}을 넘어 생성하지 않음`,
      llmCallAttempts: 0,
    }
  }

  // ② 계수 조회 — 코너가 계수를 쓰지 않으면 생략(coeffLookup.ts docblock 참조).
  const coeffBundle = lookupCoeffBundle ? await lookupCoeffBundle() : undefined

  const spec: CornerResponseSpec<TLlm, TStored> = {
    llmSchema: schema,
    isExplicitEmpty: hooks.isExplicitEmpty,
    references: hooks.references,
    derive: hooks.derive,
    storedSchema: hooks.storedSchema,
    valueRules: hooks.valueRules,
    contentChecks: hooks.contentChecks,
    dropFlagged: hooks.dropFlagged,
  }

  let llmCallAttempts = 0
  /** 84-c: 재요청 때 보낼 요청 - 값 · 내용 검사에 걸렸으면 원래 요청 끝에 안내 블록 하나를 붙인다(앞부분 · 캐시 지점은 그대로). */
  let nextRequest: LlmRequest = request
  let schemaRetryUsed = false

  for (;;) {
    llmCallAttempts += 1

    // ③ LLM 호출 — 전송 재시도는 llmClient 내부 책임(위 docblock).
    const callResult = await llmClient.call(nextRequest)
    if (!callResult.ok && callResult.stop !== undefined) {
      // 84-a: 시간 · 비용 상한으로 시도 전에 멈췄다 - 생성 실패가 아니라 안전 정지.
      return { outcome: 'halted', haltedFor: callResult.stop, detail: callResult.detail, llmCallAttempts: llmCallAttempts - 1 }
    }
    if (!callResult.ok) {
      // generation_failed — 파이프라인은 이 사유로 추가 재호출을 결정하지 않는다.
      return { outcome: 'failure', reason: 'generation_failed', detail: callResult.detail, llmCallAttempts }
    }

    // ④ JSON.parse → FORBIDDEN_KEYS → Zod → 빈 결과 → ID 해석 → 채우기 → 저장 스키마 → 브랜드.
    const validation = validateCornerResponse(callResult.text, spec, context, records)
    if (validation.ok) {
      // ⑤ ValidatedContent 반환 — 저장은 호출부가 saveCornerResult.ts로 한다.
      return { outcome: 'success', content: validation.content, coeffBundle, llmCallAttempts }
    }

    // 재시도 여부는 사유별 정책표가 정한다(17-0-5-A) — `schema_invalid`만 최대 1회.
    const retryPolicy = SKIP_REASON_RETRY_POLICY[validation.reason]
    if (retryPolicy.pipelineRetriesOnFailure && !schemaRetryUsed) {
      schemaRetryUsed = true
      if (!validation.ok && validation.retryHint !== undefined) {
        nextRequest = { system: request.system, user: [...request.user, { text: validation.retryHint }] }
      }
      continue
    }
    return { outcome: 'failure', reason: validation.reason, detail: validation.detail, llmCallAttempts }
  }
}

/**
 * 코너 하나가 골격에 넘기는 것(17-0-5-F) — **전부 동기 순수 함수와 선언**이다. 코너는 호출 방식(동기든
 * 배치든)을 모르고, 부르고 기다리는 코드를 품지 않는다(정적 규칙 G). 호출은 골격(`runCornerModule`)이 한다.
 *
 * | 자리 | 하는 일 |
 * |---|---|
 * | `hasMaterial` | 선행 검사 - **재료가 0인가**만 본다(17-0-5-D). 경계값을 두지 않는다 |
 * | `scopedRecords` | 입력에서 레코드를 꺼낸다(17-0-4-B, 호출 전 소속 단언·ID 해석이 같이 쓴다) |
 * | `buildRequest` | 요청 만들기 - 프롬프트 블록·캐시 지점 |
 * | `responseSpec` | 응답 처리 - LLM 출력 스키마·빈 결과 판정·ID 선언·저장 스키마. 입력과 맥락으로 만든다 |
 *
 * `responseSpec`을 입력·맥락의 함수로 둔 이유: 저장 스키마가 주기(`cadence`)에 따라 달라지고, 파이프라인이
 * 계산하는 값(수치·고정 문구·순서)이 입력에서 오기 때문이다. 그 계산은 `derive`(파생값 채우기)가 하고 저장
 * 스키마는 모양만 본다(17-0-8) - 그 결과가 저장 스키마를 통과해야만 브랜드가 붙고, 판정은 여전히 골격
 * (`validateCornerResponse`)의 일이다.
 */
export interface CornerModule<TInput, TLlm, TStored> {
  /** 코너 이름 - 앱 화면·목차용(`cornerTitles.ts`의 상수). */
  readonly cornerName: string
  /** 지면 제목 - 지면 머리용, 7자 이내(`cornerTitles.ts`의 상수). */
  readonly pageTitle: string
  readonly hasMaterial: (input: TInput) => boolean
  readonly scopedRecords: (input: TInput) => readonly ScopedRecord[]
  readonly buildRequest: (input: TInput, context: CornerContext) => LlmRequest
  readonly responseSpec: (input: TInput, context: CornerContext) => CornerResponseSpec<TLlm, TStored>
}

/**
 * 코너 모듈의 응답 처리 - LLM 응답 문자열 → 파싱·`FORBIDDEN_KEYS`·ID 해석·원문 채우기 →
 * `ValidatedContent` 또는 실패 사유(17-0-5-F). 호출은 하지 않는다. 입력 레코드는 한 번만 꺼낸다(r44).
 */
export function processCornerResponse<TInput, TLlm, TStored>(
  corner: CornerModule<TInput, TLlm, TStored>,
  rawText: string,
  input: TInput,
  context: CornerContext,
): CornerResponseResult<TStored> {
  const records = corner.scopedRecords(input)
  return validateCornerResponse(rawText, corner.responseSpec(input, context), context, records)
}

export interface CornerModuleRunParams<TInput> {
  readonly input: TInput
  readonly context: CornerContext
  readonly llmClient: LlmClient
  readonly lookupCoeffBundle?: () => Promise<CoeffBundle>
}

/** 코너 모듈 하나를 골격으로 실행한다 - `runCornerPipeline`에 모듈의 함수·선언을 옮겨 넘길 뿐이다. */
export function runCornerModule<TInput, TLlm, TStored>(
  corner: CornerModule<TInput, TLlm, TStored>,
  params: CornerModuleRunParams<TInput>,
): Promise<CornerPipelineResult<TStored>> {
  const { input, context } = params
  const spec = corner.responseSpec(input, context)
  const result = runCornerPipeline<TInput, TLlm, TStored>({
    input,
    context,
    scopedRecords: corner.scopedRecords,
    preconditionCheck: corner.hasMaterial,
    buildRequest: (i) => corner.buildRequest(i, context),
    schema: spec.llmSchema,
    hooks: {
      isExplicitEmpty: spec.isExplicitEmpty,
      references: spec.references,
      derive: spec.derive,
      storedSchema: spec.storedSchema,
      valueRules: spec.valueRules,
      contentChecks: spec.contentChecks,
      dropFlagged: spec.dropFlagged,
    },
    llmClient: params.llmClient,
    lookupCoeffBundle: params.lookupCoeffBundle,
  })
  // 안전 정지에는 어느 코너인지를 붙인다(운영자에게 알릴 때 쓴다).
  return result.then((r) => (r.outcome === 'halted' ? { ...r, cornerName: corner.cornerName } : r))
}

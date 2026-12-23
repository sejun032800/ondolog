/**
 * 17-5 이달의 우리 (코너 `this_month`) — 요청 만들기·응답 처리
 * (docs/ONDOLOG_MASTER.md Part 17-5, §17-0-4-A, §17-0-5-D, §17-0-7 / CORNER_CONTENT §7).
 * 위임: .claude/state/prompts/phase-7/38-corner-pipeline-three-corners.md.
 *
 * ── 이 코너가 하는 것 ───────────────────────────────────────────────────
 * LLM이 그 기간의 **테마를 뽑고**(헤드라인·리드·극성·신호), 테마를 여러 각도로 쪼갠 **소기사 2~4편**(제목·본문)과
 * **마무리 한 줄**을 쓴다. 테마를 뽑는 것은 AI의 일이지만 **증명은 유저의 원본**이다 - 소기사마다 근거를
 * 메시지·사진·데이트의 **id로** 가리킨다. 원문(`excerpt`)·출처 표기·사진 경로·근거의 시각은 LLM이 쓰지 않고
 * 골격이 입력 레코드에서 옮겨 적는다(17-0-4-A).
 *
 * ── 결정 (17-0-7) ───────────────────────────────────────────────────────
 * - 코너 이름·지면 제목: 고정 상수. LLM이 쓰지 않는다.
 * - 사진 근거: 사진 id 참조 -> 골격이 경로(`photoPath`)를 채운다. 데이트 근거: `type: 'date'`, 데이트 id 참조.
 * - `metric` 근거: MVP에서 뺀다(입력에 없다).
 * - `theme.signals[].count`: **LLM 출력에 없다.** 파이프라인(`derive`, 17-0-8)이 그 신호가 참조한 **근거 ID 개수**(서로 다른
 *   근거의 수)로 계산한다. LLM이 쓴 수치는 검증할 방법이 없는 지어낸 값이다(17-0-4-A, r39).
 * - 소기사는 2~4편, 편수는 LLM이 정한다. 경계값을 두지 않는다. 2편을 만들 재료가 안 되면 `{ "kind": "none" }` -
 *   `insufficient_input`(17-0-5-D). 선행 검사는 기간 내 채팅·사진·데이트 전부 0건(호출 전).
 * - `polarity`: `neutral` | `positive`. 부정 테마는 스키마가 허용하지 않는다(`schema_invalid`).
 * - 기간: 재료가 적어 넓힌 기간은 호출부가 `context.period`로 넘긴다(17-0-4-A). 호출 전 단언도 같은 기간을 본다.
 *
 * ── 기사 인용 (I1 다 ②, ROADMAP R188-6 N1) ──────────────────────────────
 * 기사마다 근거 대화 한 줄을 **코드가** 원문 그대로 고른다(`pickQuote`). 다툼 · 화해 제외는 다정한 말들 · 리그 인용과 같은 자기 점검
 * 표시다(낱말 규칙이 아니라 LLM이 같은 응답에서 내는 `conflict` - R137-3 · R158-11). `false`로 표시된 말만 통과다. 표시가 없으면
 * 통과하지 않은 것으로 본다 - 지금 지시문은 이 표시를 묻지 않으므로(지시문은 I2에서 고친다, R191-9) 그때까지 인용은 늘 빠진다.
 *
 * ── 문서에 정확한 값이 없어 고른 것 (보고 대상) ──────────────────────────
 * - `articles[].seq`: 배열 순서대로 0부터(`DateStop.seq`의 선례).
 * - `signals`는 1개 이상이고 신호마다 근거가 1개 이상이다(`count`가 근거 개수이므로). 개수의 상한은 두지 않는다.
 */

import { z } from 'zod'
import type {
  CornerContext,
  CornerModule,
  CornerResponseSpec,
  DerivedValues,
  ReferenceMapping,
} from '../cornerPipeline.ts'
import type { LlmRequest, PromptBlock } from '../llmRequest.ts'
import { kstDateString } from '../kstTime.ts'
import { periodLabelOf } from '../periodLabel.ts'
import { CORNER_TITLES } from '../../../../src/types/corners/cornerTitles.ts'
import {
  AttributionSchema,
  CORNER_SCHEMA_VERSION,
  ThisMonthStoredSchema,
  ThisMonthPayloadSchema,
  stringMaxCodePoints,
  type ThisMonthStored,
} from '../../../../src/types/corners/storedContent.ts'
import {
  COMMON_PRINCIPLES_BLOCK,
  dateLine,
  inChronologicalOrder,
  jsonLine,
  messageLine,
  type ChatMessageRecord,
  type DateRecord,
  type PhotoRecord,
} from './cornerCommon.ts'
import {
  THIS_MONTH_ARTICLE_BODY_CAPS,
  THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX,
  THIS_MONTH_VALUE_RULES,
  findThisMonthBodyCapViolations,
} from '../../../../src/engine/corners/valueChecks.ts'
import { kstWeekdayOf, runContentChecks, type ContentTarget } from '../../../../src/engine/corners/contentChecks.ts'
import { factsOf, recordDates, target } from './contentTargets.ts'

export interface ThisMonthInput {
  readonly messages: readonly ChatMessageRecord[]
  readonly photos: readonly PhotoRecord[]
  readonly dates: readonly DateRecord[]
}

// ---------------------------------------------------------------------------
// LLM 출력 스키마 - 테마·소기사 문장과 근거 참조(id)뿐. 원문·경로·수치가 없다.
// ---------------------------------------------------------------------------

/** 근거 참조 - 종류마다 ID 키가 다르다(선언이 종류별로 그 키를 가리킨다). */
const EvidenceRefSchema = z.discriminatedUnion('type', [
  /** `conflict` = 다툼 · 화해 맥락 자기 점검. 근거에서 빼는 표시가 아니라 인용 자격만 가른다. 지시문이 묻기 전이라 선택 칸이다. */
  z.object({ type: z.literal('message'), messageId: z.string().min(1), conflict: z.boolean().optional() }),
  z.object({ type: z.literal('photo'), photoId: z.string().min(1) }),
  z.object({ type: z.literal('date'), dateId: z.string().min(1) }),
])

export const thisMonthLlmSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({
    kind: z.literal('theme'),
    theme: z.object({
      /** 16자 이내(§9-7-2, 코드포인트). */
      headline: stringMaxCodePoints(16),
      lead: z.string().min(1),
      /** 'negative'는 허용하지 않는다 - 다른 값이 오면 schema_invalid. */
      polarity: z.enum(['neutral', 'positive']),
      /** 테마를 뽑은 신호와 그 근거. 개수(count)는 쓰지 않는다 - 파이프라인이 센다. */
      signals: z
        .array(
          z.object({
            kind: z.enum(['place', 'keyword', 'activity']),
            value: z.string().min(1),
            evidence: z.array(EvidenceRefSchema).min(1),
          }),
        )
        .min(1),
    }),
    /** 소기사 2~4편. 편수는 재료에 맞게 LLM이 정한다. */
    articles: z
      .array(
        z.object({
          /** 20자 이내(§9-7-2, 코드포인트). */
          title: stringMaxCodePoints(20),
          /**
           * R172-4 - 스키마는 변형을 모르므로 상한표의 최댓값(`THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX` 250 · 코드포인트).
           * 변형별 상한(R173-1 - 사진 3편 격자 75 · 사진 2 · 4편 120 · 한 단 250)은 답을 받은 뒤 내용 검사(`findThisMonthBodyCapViolations`)가 본다.
           * 넘으면 다시 받기 - 자르지 않는다.
           */
          body: stringMaxCodePoints(THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX),
          evidence: z.array(EvidenceRefSchema).min(1),
        }),
      )
      .min(2)
      .max(4),
    closing: z.string().min(1),
  }),
])

export type ThisMonthLlmOutput = z.infer<typeof thisMonthLlmSchema>

/**
 * ID 해석 선언(r43·r44). 근거 종류별 키마다 한 줄이다. 신호의 근거는 존재·소속·기간 판정만 받고(옮길 원문
 * 없음, 개수는 파생값 단계(`derive`)가 센다), 소기사의 근거는 원문·시각·경로를 옮겨 받는다.
 */
export const THIS_MONTH_REFERENCES: ReferenceMapping = {
  kind: 'fields',
  fields: [
    { path: 'theme.signals[].evidence[].messageId', kind: 'message', copy: {} },
    { path: 'theme.signals[].evidence[].photoId', kind: 'photo', copy: {} },
    { path: 'theme.signals[].evidence[].dateId', kind: 'date', copy: {} },
    {
      path: 'articles[].evidence[].messageId',
      kind: 'message',
      copy: { excerpt: 'text', at: 'at', attribution: 'attribution', speaker: 'speaker' },
    },
    { path: 'articles[].evidence[].photoId', kind: 'photo', copy: { photoPath: 'path', at: 'at' } },
    { path: 'articles[].evidence[].dateId', kind: 'date', copy: { at: 'dateOn' } },
  ],
}

// ---------------------------------------------------------------------------
// 원문을 채운 뒤의 모양 -> 파생값 채우기(`derive`) -> 저장 모양
// ---------------------------------------------------------------------------

const FilledEvidenceSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('message'),
    messageId: z.string(),
    excerpt: z.string(),
    at: z.string(),
    attribution: AttributionSchema,
    speaker: z.string(),
    conflict: z.boolean().optional(),
  }),
  z.object({ type: z.literal('photo'), photoId: z.string(), photoPath: z.string(), at: z.string() }),
  z.object({ type: z.literal('date'), dateId: z.string(), at: z.string() }),
])

/** 신호의 근거는 옮겨 적을 것이 없다 - 종류와 id만 있다. */
const FilledSignalEvidenceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), messageId: z.string() }),
  z.object({ type: z.literal('photo'), photoId: z.string() }),
  z.object({ type: z.literal('date'), dateId: z.string() }),
])

const FilledSchema = z.object({
  kind: z.literal('theme'),
  theme: z.object({
    headline: z.string(),
    lead: z.string(),
    polarity: z.enum(['neutral', 'positive']),
    signals: z.array(
      z.object({
        kind: z.enum(['place', 'keyword', 'activity']),
        value: z.string(),
        evidence: z.array(FilledSignalEvidenceSchema),
      }),
    ),
  }),
  articles: z.array(z.object({ title: z.string(), body: z.string(), evidence: z.array(FilledEvidenceSchema) })),
  closing: z.string(),
})

type FilledEvidence = z.infer<typeof FilledEvidenceSchema>
type StoredEvidence = z.input<typeof ThisMonthPayloadSchema>['articles'][number]['evidence'][number]

function evidenceKey(e: z.infer<typeof FilledSignalEvidenceSchema>): string {
  switch (e.type) {
    case 'message':
      return `message:${e.messageId}`
    case 'photo':
      return `photo:${e.photoId}`
    case 'date':
      return `date:${e.dateId}`
  }
}

function toStoredEvidence(e: FilledEvidence): StoredEvidence {
  switch (e.type) {
    case 'message':
      return { type: 'message', messageId: e.messageId, at: e.at, excerpt: e.excerpt, attribution: e.attribution }   // 84-e(R137-1) - 원문을 싣는 근거도 메시지 id를 함께
    case 'photo':
      return { type: 'photo', at: e.at, photoPath: e.photoPath }
    case 'date':
      return { type: 'date', at: e.at }
  }
}

/** 인용 한 줄의 상한(코드포인트). 넘는 말은 자르지 않고 고르지 않는다. ink 견본 셋(12 · 22 · 27자)을 담는 값. */
export const THIS_MONTH_QUOTE_MAX = 30

/**
 * 기사 근거 대화에서 인용 한 줄(R188-6 N1). 근거 순서대로 첫 번째 맞는 말이고, 앞 기사가 쓴 말은 다시 쓰지 않는다. 없으면 undefined.
 * `flagged` = 어느 기사에서든 다툼 · 화해 맥락으로 표시된 메시지. 한 곳에서라도 표시되면 싣지 않는다.
 */
function pickQuote(evidence: readonly FilledEvidence[], flagged: ReadonlySet<string>, used: Set<string>) {
  for (const e of evidence) {
    if (e.type !== 'message' || e.conflict !== false || flagged.has(e.messageId) || used.has(e.messageId)) continue
    if (e.excerpt.trim() === '' || [...e.excerpt].length > THIS_MONTH_QUOTE_MAX) continue
    used.add(e.messageId)
    const [, month, day] = kstDateString(new Date(e.at)).split('-')
    return { messageId: e.messageId, text: e.excerpt, attribution: `${month}.${day} — ${e.speaker}` }
  }
  return undefined
}

/** 파생값 채우기(17-0-8) - 신호별 `count`·`seq`·헤더. 저장 스키마는 모양만 본다. */
function deriveFor(context: CornerContext) {
  const titles = CORNER_TITLES.this_month
  return (value: unknown): DerivedValues => {
    const parsed = FilledSchema.safeParse(value)
    if (!parsed.success) return { ok: false, detail: parsed.error.message }
    const filled = parsed.data
    const flagged = new Set(filled.articles.flatMap((a) => a.evidence.flatMap((e) => (e.type === 'message' && e.conflict === true ? [e.messageId] : []))))
    const quoted = new Set<string>()
    return {
      ok: true,
      value: {
        schemaVersion: CORNER_SCHEMA_VERSION,
        header: { cornerName: titles.cornerName, title: titles.pageTitle, periodLabel: periodLabelOf(context) },
        payload: {
          theme: {
            headline: filled.theme.headline,
            lead: filled.theme.lead,
            polarity: filled.theme.polarity,
            signals: filled.theme.signals.map((s) => ({
              kind: s.kind,
              value: s.value,
              // count는 파이프라인이 센다 - 그 신호가 참조한 서로 다른 근거의 수(17-0-7).
              count: new Set(s.evidence.map(evidenceKey)).size,
            })),
          },
          articles: filled.articles.map((a, index) => {
            const quote = pickQuote(a.evidence, flagged, quoted)
            return {
              seq: index,
              title: a.title,
              body: a.body,
              ...(quote === undefined ? {} : { quote }),
              evidence: a.evidence.map(toStoredEvidence),
            }
          }),
          closing: filled.closing,
        },
      },
    }
  }
}

// ---------------------------------------------------------------------------
// 요청 만들기
// ---------------------------------------------------------------------------

/** 코너 지시 - 정적(system 블록 2). */
const CORNER_INSTRUCTION_BLOCK: PromptBlock = {
  text: [
    '코너: 이달의 우리',
    '',
    '그 기간의 기록 전체(채팅, 사진, 데이트)를 훑어 반복되는 패턴·키워드·흐름을 찾고, 기간을 관통하는 테마 하나를 뽑아 소기사로 구성한다.',
    '테마를 뽑는 것은 너의 일이지만, 그 테마를 증명하는 것은 두 사람의 원본 기록이다. 모든 소기사는 근거를 가진다.',
    '입력에 있는 것은 메시지(시각, 원문), 사진(찍힌 시각뿐), 데이트(날짜, 지역, 구간의 장소명·시각·사진 장수, 두 사람이 남긴 기록)다. 사진 속 모습은 입력에 없으므로 쓰지 않는다.',
    '',
    '테마 톤',
    '- 중립·긍정 소재만 테마 후보다. polarity는 neutral 또는 positive다.',
    '- 관계를 부정적으로 규정하는 테마(멀어진 한 달, 다툼이 많았던 달 등)는 잡지 않는다.',
    '- 부정을 긍정으로 포장하지 않는다. 다툼을 "성장의 계기"처럼 다른 이야기로 바꾸지 않는다. 다툼·갈등이 오간 대화는 테마 후보에서 빼고, 소기사로도 근거로도 쓰지 않는다. 그 기간 갔던 장소, 나눈 대화 주제 같은 다른 소재로 테마를 잡는다.',
    '',
    '쓰는 것',
    '- theme.headline(라벨 칸): 그 기간을 한 문장으로. 16자 이내. 명사형으로 끝낸다. 소재를 이름 붙이는 말로 쓰고 관계를 평가하는 말은 쓰지 않는다. 좋은 예: "이사 준비의 한 달", "새로운 곳을 많이 간 달". 나쁜 예: "서로에게 더 가까워진 한 달"(관계 진단), "행복으로 가득한 한 달"(감상).',
    '- theme.lead(글 칸): 왜 이 테마가 뽑혔는지 입력의 사실로 담백하게. 평가·감상 없이. 모든 문장을 합니다체(~습니다, ~입니다)로 끝낸다.',
    '- theme.signals(라벨 칸): 테마를 뽑은 신호. kind는 place·keyword·activity 중 하나. value는 근거 레코드에서 실제로 확인되는 장소·말·활동이다(place는 데이트의 장소명, keyword는 메시지에 나온 말). evidence에는 그 value를 직접 보여주는 레코드만 단다.',
    '  지면의 숫자 칸은 기록에서 셀 수 있는 신호에만 붙는다. 셀 수 있는 신호는 place 하나다 - value를 데이트의 지역(region) 이름이나 구간의 장소명(placeName) 그대로 쓴 것. 셀 수 없는 신호(keyword·activity, 입력에 없는 지역·장소)는 지면에서 숨겨진다. 그래서 신호는 셀 수 있는 place를 먼저 고른다.',
    `- articles: 테마를 여러 각도로 쪼갠 소기사 2~4편. 편수는 재료에 맞게 네가 정한다. 각 편은 title(라벨 칸, 20자 이내, 명사형으로 끝냄), body(글 칸, 공백과 부호를 포함해 아래 상한 이내, 모든 문장을 합니다체로 끝냄), evidence(근거 1개 이상). 각 편은 서로 다른 각도를 다룬다.`,
    `  body 상한은 지면 모양에 따라 다르다. 지면 모양은 편수와 사진 근거로 정해진다. 사진 근거가 있는 편이 하나라도 있으면 격자다 - 2편이면 각 body ${THIS_MONTH_ARTICLE_BODY_CAPS['photo-grid-2']}자 이내, 3편이면 각 ${THIS_MONTH_ARTICLE_BODY_CAPS['photo-grid-3']}자 이내, 4편이면 각 ${THIS_MONTH_ARTICLE_BODY_CAPS['photo-grid-4']}자 이내. 사진 근거가 하나도 없으면 한 단이다 - 각 body ${THIS_MONTH_ARTICLE_BODY_CAPS.single}자 이내.`,
    '  body는 그 편의 근거에서 확인되는 사실만 서술한다. 근거 메시지의 말은 옮겨 적거나 풀어 쓰지 않는다. 원문은 근거로 붙어서 지면에 실리므로 body는 그 원문이 놓일 정황을 잇는 역할이다. 횟수나 건수는 헤아려 쓰지 않는다. 개수는 파이프라인이 근거로 센다.',
    '  나쁜 body의 예: "서로를 향한 배려가 돋보인 한 달이었다"(평가), "바쁜 탓에 만남이 줄었다"(근거 없는 원인 추측).',
    '- closing(글 칸): 다음 기간으로 이어지는 한 줄. 공백과 부호를 포함해 42자 이내, 합니다체 한 문장으로 끝낸다. 입력에 드러난 앞으로의 일정이나 약속이 있으면 그 사실을 쓰고, 없으면 이 기간의 소재를 담백하게 짚는다. 기원, 덕담, 예측은 쓰지 않는다. 좋은 예: "다음 달 초에는 전시 관람 약속이 남아 있습니다." 나쁜 예: "다음 달에도 지금처럼 행복하길 바랍니다"(기원), "더 깊어질 두 사람의 관계"(예측).',
    '',
    '근거(evidence)',
    '- 메시지는 {"type":"message","messageId":"입력의 id"}, 사진은 {"type":"photo","photoId":"입력의 id"}, 데이트는 {"type":"date","dateId":"입력의 id"}로만 가리킨다.',
    '- 근거의 원문, 시각, 경로, 개수는 쓰지 않는다.',
    '- 관계에 대한 평가("정말 잘 지내시네요" 류), 근거 없는 추측이나 각색을 쓰지 않는다.',
    '- 사진 근거는 그 시기에 사진이 남았다는 사실을 보여줄 뿐이다. 사진이 무엇을 찍었는지 단정하는 문장의 근거로 쓰지 않는다.',
    '',
    '재료가 2편을 만들기에 모자라면 억지로 채우지 말고 {"kind":"none"}을 낸다.',
    '',
    '출력 형식(JSON 하나)',
    '{"kind":"theme","theme":{"headline":"...","lead":"...","polarity":"neutral","signals":[{"kind":"place","value":"...","evidence":[{"type":"message","messageId":"..."}]}]},"articles":[{"title":"...","body":"...","evidence":[{"type":"date","dateId":"..."}]}],"closing":"..."}',
    '재료가 안 되면: {"kind":"none"}',
  ].join('\n'),
  cacheBreakpoint: true,
}

function buildRequest(input: ThisMonthInput, context: CornerContext): LlmRequest {
  return {
    system: [COMMON_PRINCIPLES_BLOCK, CORNER_INSTRUCTION_BLOCK],
    user: [
      { text: `기간: ${periodLabelOf(context)}` },
      { text: ['메시지(한 줄이 한 건, 시각 순):', ...inChronologicalOrder(input.messages).map(messageLine)].join('\n') },
      {
        text: [
          '사진(한 줄이 한 건, 시각 순):',
          ...inChronologicalOrder(input.photos).map((p) => jsonLine({ id: p.id, at: p.source.at, weekday: kstWeekdayOf(p.source.at) })),
        ].join('\n'),
      },
      { text: ['데이트(한 줄이 한 건, 날짜 순):', ...inChronologicalOrder(input.dates).map((d) => dateLine(d, false))].join('\n') },
    ],
  }
}

// ---------------------------------------------------------------------------
// 코너 모듈
// ---------------------------------------------------------------------------

/**
 * 84-c 내용 검사(R133-4 · R133-5). 시각 · 날짜 · 숫자는 입력 전체에서 본다. 요일 낱말의 날짜는 문장에 날짜가 없으면 그 소기사
 * 근거의 날짜(하나일 때)다. 헤드라인 · 리드 · 신호 · 마무리는 근거 날짜가 없으므로 요일을 쓰려면 같은 문장에 날짜가 있어야 한다.
 */
function contentChecksFor(input: ThisMonthInput): (llm: ThisMonthLlmOutput) => string[] {
  const records = new Map<string, ChatMessageRecord | PhotoRecord | DateRecord>()
  for (const r of [...input.messages, ...input.photos, ...input.dates]) records.set(`${r.kind}:${r.id}`, r)
  const facts = factsOf(input.messages, input.photos, input.dates)
  const known = [...facts.dates]
  return (llm) => {
    if (llm.kind !== 'theme') return []
    const t: ContentTarget[] = []
    t.push(...target('theme.headline', 'label', llm.theme.headline, facts, [], known))
    t.push(...target('theme.lead', 'text', llm.theme.lead, facts, [], known))
    llm.theme.signals.forEach((s, i) => t.push(...target(`theme.signals[${i}].value`, 'label', s.value, facts, [], known)))
    llm.articles.forEach((a, i) => {
      const ctx = a.evidence.flatMap((e) => {
        const key = e.type === 'message' ? `message:${e.messageId}` : e.type === 'photo' ? `photo:${e.photoId}` : `date:${e.dateId}`
        const rec = records.get(key)
        return rec === undefined ? [] : recordDates(rec)
      })
      t.push(...target(`articles[${i}].title`, 'label', a.title, facts, ctx, known))
      t.push(...target(`articles[${i}].body`, 'text', a.body, facts, ctx, known))
    })
    t.push(...target('closing', 'text', llm.closing, facts, [], known))
    // R172-4 - 답의 편수 · 사진 근거로 변형을 계산해 그 상한(넘으면 다시 받기 · 자르기 0)
    return [...runContentChecks(t), ...findThisMonthBodyCapViolations(llm.articles)]
  }
}

function responseSpec(
  input: ThisMonthInput,
  context: CornerContext,
): CornerResponseSpec<ThisMonthLlmOutput, ThisMonthStored> {
  return {
    llmSchema: thisMonthLlmSchema,
    isExplicitEmpty: (llm) => llm.kind === 'none',
    references: THIS_MONTH_REFERENCES,
    derive: deriveFor(context),
    storedSchema: ThisMonthStoredSchema,
    // 84-a(R124-4): AI 문장 칸의 길이 상한 · 금지 표현(`valueChecks.ts`).
    valueRules: THIS_MONTH_VALUE_RULES,
    // 84-c(R133-4 · R133-5): 칸별 말투 · 숫자/시각 · 요일(`contentChecks.ts`).
    contentChecks: contentChecksFor(input),
  }
}

export const thisMonthModule: CornerModule<ThisMonthInput, ThisMonthLlmOutput, ThisMonthStored> = {
  cornerName: CORNER_TITLES.this_month.cornerName,
  pageTitle: CORNER_TITLES.this_month.pageTitle,
  // 17-0-5-D: 호출 전에는 기간 내 채팅·사진·데이트가 전부 0건인가만 본다. 경계값을 두지 않는다.
  hasMaterial: (input) => input.messages.length + input.photos.length + input.dates.length > 0,
  scopedRecords: (input) => [...input.messages, ...input.photos, ...input.dates],
  buildRequest,
  responseSpec,
}

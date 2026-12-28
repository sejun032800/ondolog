import { z } from 'zod'

/**
 * 코너 3종의 **저장 스키마** — `corners.content`에 들어가는 형태
 * (원본: docs/ONDOLOG_CORNER_CONTENT.md §0-3, §1, §2, §6, §7).
 *
 * LLM 출력 스키마와 다르다. LLM 출력 스키마는 코너 코드(`supabase/functions/_shared/corners/`)에 있고
 * 참조(ID)와 AI 문장만 담는다. 이 스키마는 파이프라인이 원문·수치·고정 문구를 채운 **뒤의** 모양이다
 * (MASTER 17-0-4-A, 17-0-7). 파이프라인은 이 스키마를 통과한 값에만 `ValidatedContent` 브랜드를 붙인다.
 *
 * 문서에 있는 규칙만 건다 - `aiCaption` 배타·`featured` 유일·질문 3종 고정(§2-2), 개수 범위(§6-1, §7),
 * `polarity`에 `negative` 없음(§7-2), §9-7-2의 길이 상한(`articles[].title` 20자·`theme.headline` 16자·
 * 코너 제목 7자). 문서에 길이 상한이 없는 필드에는 상한을 만들지 않는다.
 * 길이는 **코드포인트**로 센다(MASTER 17-0-7 "문자열 길이" - 한글 음절은 1자).
 *
 * 이 파일은 `zod`만 import하는 leaf다. 앱(루트 tsc, `.ts` 확장자 import 금지)과 Edge Function(전용 tsconfig,
 * 확장자 필요)이 둘 다 읽으므로 다른 파일을 import하지 않는다(MASTER 17-0-3-A, r22 "배타적"). 코너 이름·
 * 지면 제목 상수(`cornerTitles.ts`)의 값은 쓰지 않고 형태만 검사한다(길이·비어 있지 않음).
 */

/** CORNER_CONTENT §0-3 `schemaVersion` - 구조가 바뀌면 올린다. */
export const CORNER_SCHEMA_VERSION = '1.0'

// ---------------------------------------------------------------------------
// 길이: 코드포인트
// ---------------------------------------------------------------------------

/** 문자열 길이를 코드포인트로 센다(한글 음절 1자). 17-0-7 공통 결정. */
export function codePointLength(value: string): number {
  return Array.from(value).length
}

/** 코드포인트 상한이 걸린 비어 있지 않은 문자열. */
export function stringMaxCodePoints(max: number) {
  return z.string().min(1).refine((s) => codePointLength(s) <= max, { message: `${max}자(코드포인트)를 넘는다` })
}

// ---------------------------------------------------------------------------
// §1 공통 값 객체
// ---------------------------------------------------------------------------

const IsoDateTime = z.iso.datetime({ offset: true })
const IsoDate = z.iso.date()
/** 사진의 촬영 시각. 시각을 모르는 사진은 **날짜만** 적는다(R204-2) - 00:00을 지어내지 않는다. 진짜 자정은 시각까지 적힌다. */
const IsoInstantOrDate = z.union([IsoDateTime, IsoDate])

/** ink로 쓴 코너 표시(I2 나 0-2). 있으면 ink 틀로만 찍는다. 옛 호에는 없다. */
const EditionMark = z.literal('ink').optional()
/** ink 두 줄 제목 - 한 낱말이면 한 줄. */
const TitleLines = z.array(z.string().min(1)).min(1).max(2)

export const PhotoRefSchema = z.object({
  path: z.string().min(1),
  thumbPath: z.string().min(1).optional(),
  width: z.number(),
  height: z.number(),
  capturedAt: IsoDateTime.optional(),
})

export const UserNoteSchema = z.object({
  authorId: z.string(),
  authorName: z.string(),
  type: z.enum(['memo', 'drawing']),
  text: z.string().optional(),
  path: z.string().optional(),
})

export const ChatTurnSchema = z.object({
  /** 84-e(R137-1) - 원문의 메시지 행 id(유성이 지금 살아 있는 행을 다시 읽는다). 84-e 전에 발행된 호에는 없다 - 그때는 보낸 사람 + 시각으로 찾는다. */
  messageId: z.string().min(1).optional(),
  speaker: z.string().min(1),
  text: z.string().min(1),
  at: IsoDateTime,
})

export const AttributionSchema = z.object({
  display: z.string().min(1),
  at: IsoDateTime,
  source: z.enum(['chat', 'feed', 'story']),
})

export type PhotoRef = z.infer<typeof PhotoRefSchema>
export type UserNote = z.infer<typeof UserNoteSchema>
export type ChatTurn = z.infer<typeof ChatTurnSchema>
export type Attribution = z.infer<typeof AttributionSchema>

// ---------------------------------------------------------------------------
// §0-3 공통 봉투
// ---------------------------------------------------------------------------

/**
 * 봉투. `header.title`(지면 제목)은 §9-7-2에 따라 7자(코드포인트) 상한을 스키마에 둔다. 값 자체
 * (한글·공백만)는 상수 `PAGE_TITLE_PATTERN`이 테스트로 지킨다.
 */
export function cornerEnvelopeSchema<P extends z.ZodType>(payload: P) {
  return z.object({
    schemaVersion: z.literal(CORNER_SCHEMA_VERSION),
    header: z.object({
      cornerName: z.string().min(1),
      title: stringMaxCodePoints(7),
      subtitle: z.string().min(1).optional(),
      periodLabel: z.string().min(1),
    }),
    payload,
  })
}

// ---------------------------------------------------------------------------
// §2 date_archive - 데이트 아카이브
// ---------------------------------------------------------------------------

export const DateStopSchema = z
  .object({
    seq: z.number().int().min(0),
    /** 모르면 칸째 없다(R204-2) - 지면은 그 자리를 비운다. */
    time: z.string().min(1).optional(),
    placeName: z.string().min(1).nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
    photos: z.array(PhotoRefSchema),
    userNotes: z.array(UserNoteSchema),
    aiCaption: z.string().min(1).nullable(),
  })
  .refine((stop) => stop.userNotes.length === 0 || stop.aiCaption === null, {
    message: 'userNotes가 있는 구간의 aiCaption은 null이어야 한다 (유저 기록이 있으면 AI는 물러난다)',
    path: ['aiCaption'],
  })

export const ClosingQuestionSchema = z.object({
  type: z.enum(['rating', 'recall', 'suggestion']),
  text: z.string().min(1),
  basis: z.string().min(1).optional(),
  /** ink - 누가 쓴 물음인가: AI · 코드의 고정 문구 · AI가 못 썼을 때의 대체 문구. 옛 호에는 없다. */
  source: z.enum(['ai', 'fixed', 'fallback']).optional(),
})

export const DateArticleSchema = z
  .object({
    dateId: z.string().min(1),
    dateOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    region: z.string().min(1).nullable(),
    /** 20자(ink는 27자) - 상한은 `edition`을 아는 봉투(`DateArchiveStoredSchema`)가 본다. */
    title: z.string().min(1),
    /** ink - 제목 두 줄 · 데이트 여는 글. 옛 호에는 없다. */
    titleLines: TitleLines.optional(),
    /** ink - 코드가 만든 제목(AI 표시를 붙이지 않는다). */
    titleByCode: z.literal(true).optional(),
    opening: z.string().min(1).optional(),
    featured: z.boolean(),
    recalled: z.boolean(),
    recallReason: z.enum(['anniversary', 'sparse_month', 'never_featured']).optional(),
    stops: z.array(DateStopSchema),
    closingQuestions: z.array(ClosingQuestionSchema),
  })
  .refine(
    (a) => {
      const types = a.closingQuestions.map((q) => q.type).sort()
      return types.length === 3 && types[0] === 'rating' && types[1] === 'recall' && types[2] === 'suggestion'
    },
    { message: 'closingQuestions는 rating 1 + recall 1 + suggestion 1이어야 한다', path: ['closingQuestions'] },
  )

export const MapInfographicSchema = z.object({
  bounds: z.object({ north: z.number(), south: z.number(), east: z.number(), west: z.number() }),
  pins: z.array(
    z.object({
      lat: z.number(),
      lng: z.number(),
      label: z.string().min(1),
      dateOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      order: z.number().int().min(1),
    }),
  ),
})

export const DateArchivePayloadSchema = z
  .object({
    summary: z.object({
      dateCount: z.number().int().min(0),
      regionCount: z.number().int().min(0),
      regions: z.array(z.string().min(1)),
    }),
    articles: z.array(DateArticleSchema).min(1),
    mapInfographic: MapInfographicSchema.nullable(),
  })
  .refine((p) => p.articles.filter((a) => a.featured).length === 1, {
    message: 'featured는 articles 중 정확히 1개여야 한다',
    path: ['articles'],
  })

/** ink의 넓은 제목 상한 - 두 줄 제목을 띄어 이은 길이(13 + 1 + 13). */
export const DATE_TITLE_MAX = { basic: 20, ink: 27 } as const

export const DateArchiveStoredSchema = cornerEnvelopeSchema(DateArchivePayloadSchema)
  .extend({ edition: EditionMark })
  .superRefine((c, ctx) => {
    const max = DATE_TITLE_MAX[c.edition ?? 'basic']
    c.payload.articles.forEach((a, i) => {
      if (codePointLength(a.title) > max) ctx.addIssue({ code: 'custom', message: `${max}자(코드포인트)를 넘는다`, path: ['payload', 'articles', i, 'title'] })
    })
  })

export type DateArchivePayload = z.infer<typeof DateArchivePayloadSchema>
export type DateArchiveStored = z.infer<typeof DateArchiveStoredSchema>

// ---------------------------------------------------------------------------
// §6 sweet_words - 다정한 말들
// ---------------------------------------------------------------------------

export const SweetExcerptSchema = z.object({
  context: z.string().min(1),
  attribution: AttributionSchema,
  turns: z.array(ChatTurnSchema).min(1).max(4),
})

export const SweetSubSchema = z.object({
  /** 84-e(R137-1) - `ChatTurnSchema.messageId`와 같다. */
  messageId: z.string().min(1).optional(),
  attribution: AttributionSchema,
  speaker: z.string().min(1),
  text: z.string().min(1),
})

/**
 * 다정한 말들 payload. `main` 개수는 주기에 따른다 - 월간 1~3, 일간 1(MASTER 17-0-7). `sub`는 0~6.
 * `warmthIndex`는 입력이 싣는 값이다(0~100 또는 null). 산출식은 미결정이라 지금은 null이다.
 */
export function sweetWordsPayloadSchema(cadence: 'daily' | 'monthly') {
  return z.object({
    warmthIndex: z.number().min(0).max(100).nullable(),
    main: cadence === 'daily' ? z.array(SweetExcerptSchema).length(1) : z.array(SweetExcerptSchema).min(1).max(3),
    sub: z.array(SweetSubSchema).max(6),
  })
}

export function sweetWordsStoredSchema(cadence: 'daily' | 'monthly') {
  return cornerEnvelopeSchema(sweetWordsPayloadSchema(cadence))
}

export type SweetWordsPayload = z.infer<ReturnType<typeof sweetWordsPayloadSchema>>
export type SweetWordsStored = z.infer<ReturnType<typeof sweetWordsStoredSchema>>

// ---------------------------------------------------------------------------
// §7 this_month - 이달의 우리
// ---------------------------------------------------------------------------

/** §7-1 `MonthEvidence`. `type`별로 채워지는 필드가 다르다 - 원문(`message`)·경로(`photo`). */
export const MonthEvidenceSchema = z
  .object({
    type: z.enum(['message', 'photo', 'date']),
    at: z.union([IsoDateTime, IsoDate]),
    excerpt: z.string().min(1).optional(),
    /** 84-e(R137-1) - `type: 'message'`의 원문 메시지 행 id. 84-e 전에 발행된 호에는 없다. */
    messageId: z.string().min(1).optional(),
    attribution: AttributionSchema.optional(),
    photoPath: z.string().min(1).optional(),
    /** ink - 사진 설명의 사실 부분(그곳 이름 · 찍은 사람). 모르면 칸째 없다. */
    placeName: z.string().min(1).optional(),
    takenBy: z.string().min(1).optional(),
  })
  .superRefine((e, ctx) => {
    if (e.type === 'message' && (e.excerpt === undefined || e.attribution === undefined)) {
      ctx.addIssue({ code: 'custom', message: "type 'message'는 excerpt와 attribution이 필요하다" })
    }
    if (e.type === 'photo' && e.photoPath === undefined) {
      ctx.addIssue({ code: 'custom', message: "type 'photo'는 photoPath가 필요하다" })
    }
  })

export const ThisMonthPayloadSchema = z.object({
  theme: z.object({
    /** 16자(ink는 21자) - 상한은 `edition`을 아는 봉투(`ThisMonthStoredSchema`)가 본다. */
    headline: z.string().min(1),
    lead: z.string().min(1),
    /** ink - 두 줄 제목 · 여는 글의 짧은 판. 옛 호에는 없다. */
    headlineLines: TitleLines.optional(),
    /** ink - 코드가 만든 제목. AI가 쓴 글이 아니라 AI 표시를 붙이지 않는다. 기사의 `titleByCode`도 같다. */
    headlineByCode: z.literal(true).optional(),
    leadShort: z.string().min(1).optional(),
    /** ink - 코드가 장부로 만든 여는 글. */
    leadByCode: z.literal(true).optional(),
    /** 'negative'는 스키마상 허용하지 않는다(§7-1). */
    polarity: z.enum(['neutral', 'positive']),
    signals: z
      .array(
        z.object({
          kind: z.enum(['place', 'keyword', 'activity']),
          value: z.string().min(1),
          /** 파이프라인이 계산한 값 - 그 신호가 참조한 근거 ID 개수(17-0-7). */
          count: z.number().int().min(1),
        }),
      )
      .min(1),
  }),
  articles: z
    .array(
      z.object({
        seq: z.number().int().min(0),
        title: stringMaxCodePoints(20),
        /** I1 다 ③(N2 · R195-4) 제목 아래 사실 줄 - 칸만 둔다. 값은 I2의 사실 장부(R191-2)가 만들고, 그 전에는 늘 없다. */
        kicker: z.string().min(1).optional(),
        body: z.string().min(1),
        /** ink - 두 줄 제목 · 왼쪽과 오른쪽 글 · 넘칠 때 쓰는 짧은 판. `body`에는 왼쪽과 오른쪽을 문단으로 이어 넣는다. 옛 호에는 없다. */
        titleLines: TitleLines.optional(),
        titleByCode: z.literal(true).optional(),
        left: z.string().min(1).optional(),
        right: z.string().min(1).optional(),
        leftShort: z.string().min(1).optional(),
        rightShort: z.string().min(1).optional(),
        /** I1 다 ②(N1 · R188-6) 근거 대화 가운데 코드가 고른 한 줄 - 원문 그대로(따옴표도 붙이지 않는다). 맞는 말이 없으면 칸째 없다. */
        quote: z
          .object({
            /** 메시지의 원문이면 `messageId`, 메모의 원문이면(ink의 둘째 기사만) `memoId`. 둘 가운데 하나만 있다. */
            messageId: z.string().min(1).optional(),
            memoId: z.string().min(1).optional(),
            text: z.string().min(1),
            attribution: z.string().min(1),
            /** ink - 바로 이어서 주고받은 상대의 말(첫 기사만). */
            second: z.object({ messageId: z.string().min(1), text: z.string().min(1) }).optional(),
          })
          .refine((q) => (q.messageId === undefined) !== (q.memoId === undefined), 'messageId와 memoId 가운데 하나만 있어야 한다')
          .optional(),
        /** ink - 첫 기사의 근거 줄(사실 장부가 만든다). */
        evidenceLine: z.string().min(1).optional(),
        evidence: z.array(MonthEvidenceSchema).min(1),
      }),
    )
    .min(2)
    .max(4),
  closing: z.string().min(1),
  closingShort: z.string().min(1).optional(),
  /** ink - 코드가 장부로 만든 맺음. */
  closingByCode: z.literal(true).optional(),
  /** ink - 지면에 원문이 실린 메시지(큰 인용 · 본문 속 짧은 인용). 발행 노트가 센다. 메모는 넣지 않는다. */
  quotedMessageIds: z.array(z.string().min(1)).optional(),
})

/** ink의 넓은 테마 제목 상한 - 두 줄 제목을 띄어 이은 길이(10 + 1 + 10). 기사 제목은 ink도 20자 안이다(9 + 1 + 9). */
export const THEME_HEADLINE_MAX = { basic: 16, ink: 21 } as const

export const ThisMonthStoredSchema = cornerEnvelopeSchema(ThisMonthPayloadSchema)
  .extend({ edition: EditionMark })
  .superRefine((c, ctx) => {
    const max = THEME_HEADLINE_MAX[c.edition ?? 'basic']
    if (codePointLength(c.payload.theme.headline) > max) {
      ctx.addIssue({ code: 'custom', message: `${max}자(코드포인트)를 넘는다`, path: ['payload', 'theme', 'headline'] })
    }
  })

export type MonthEvidence = z.infer<typeof MonthEvidenceSchema>
export type ThisMonthPayload = z.infer<typeof ThisMonthPayloadSchema>
export type ThisMonthStored = z.infer<typeof ThisMonthStoredSchema>

// ---------------------------------------------------------------------------
// 매거진 2.0-A1 (위임 `m20-a1` · 계약 `docs/magazine-2-0/contracts/`) - 두 사람의 결 · 어림짐작 · 부록(+ 부속 3종 · 발행 노트 재료)
// 숫자 칸은 엔진(`src/engine/loveDna.ts` · `roughGuess.ts` · `issueSupplements.ts` · `chatMetrics.ts`)이 채우고 문장 칸만 LLM이 쓴다.
// ---------------------------------------------------------------------------

const Score0to100 = z.number().min(0).max(100)
const PairNumber = z.object({ a: z.number(), b: z.number() })

/** 두 사람의 결(`love_dna`) - 계약 `love_dna.json`. */
export const LoveDnaPayloadSchema = z.object({
  score: z.object({
    base: z.number().min(50).max(100),
    /** v0(R158-2 · dna_v0). 채팅 지표가 하나라도 없으면 null(채팅 반영 전 · 0으로 채우지 않음). */
    chatDelta: z.number().min(-10).max(25).nullable(),
    /** 2.0-NF(R199-3) - 답장 간격 몫 · 주고받기 몫(정수 · 합 = chatDelta). 그 전 호와 채팅 반영 전 호에는 없다. */
    chatDeltaParts: z.object({ reply: z.number().int(), balance: z.number().int() }).optional(),
    chatApplied: z.boolean(),
    total: z.number().min(50).max(100),
    coeffVersion: z.string().min(1),
    previousTotal: z.number().nullable(),
    delta: z.number().nullable(),
    firstIssue: z.boolean(),
  }),
  /**
   * `bigFive` = 그 사람의 빅5 다섯 값(정수 · 키 o c e a n - R161-8 PE 정리안 수락). 2.0-A2 ⑨ 전에 저장된 호에는 없다(선택).
   * 출처는 위 `bigFive[]`와 같은 값(같은 성격 검사) - 새로 모으는 개인정보 0. `name` = 다른 코너와 같은 표시 이름.
   */
  partners: z
    .array(
      z.object({
        name: z.string().min(1),
        labelKo: z.string().min(1).nullable(),
        bigFive: z.object({ o: Score0to100.int(), c: Score0to100.int(), e: Score0to100.int(), a: Score0to100.int(), n: Score0to100.int() }).optional(),
      }),
    )
    .length(2),
  bigFive: z
    .array(
      z.object({
        key: z.enum(['o', 'c', 'e', 'a', 'n']),
        label: z.string().min(1),
        a: Score0to100,
        b: Score0to100,
        gap: Score0to100,
        relation: z.enum(['close', 'apart']),
      }),
    )
    .length(5),
  sternberg: z.object({
    intimacy: PairNumber.extend({ shared: z.number() }),
    passion: PairNumber.extend({ shared: z.number() }),
    commitment: PairNumber.extend({ shared: z.number() }),
  }),
  attachment: z.object({
    a: z.enum(['secure', 'anxious', 'avoidant', 'fearful']),
    b: z.enum(['secure', 'anxious', 'avoidant', 'fearful']),
    /** 지면 짝 이름(엔진 `ATTACHMENT_PAIR_LABELS` · R158-8 ①). 2.0-D 전에 저장된 호에는 없다. */
    pairLabel: z.string().min(1).optional(),
  }),
  /** 2.0-NF - 25쪽 대화 칸(엔진 `src/engine/dnaChat.ts`). 채팅 반영 전이면 칸째 없음. 분 = 1분보다 짧으면 소수 한 자리. */
  chat: z
    .object({
      initiation: z.object({ a: z.number().int().min(0).max(100), b: z.number().int().min(0).max(100) }),
      /** 답장을 받은 비율(한 달 · 상대가 답한 차례의 몫). 답장이 하나도 없으면 칸 없음. */
      received: z.object({ a: z.number().int().min(0).max(100), b: z.number().int().min(0).max(100) }).optional(),
      replyWeekly: z.array(z.object({ weekLabel: z.string().min(1), a: z.number().min(0).nullable(), b: z.number().min(0).nullable() })).min(1),
      replyMedian: z.object({ a: z.number().min(0).nullable(), b: z.number().min(0).nullable() }),
      replyTrendLine: z.string().min(1).optional(),
      /** 번갈아 주고받은 비율(한 달 T × 100 · 자르기 전 · R217-2). ink 25쪽만 읽는다 - ink로 만든 호에만 있다. */
      turnTakingPercent: z.number().int().min(0).max(100).optional(),
    })
    .optional(),
  /** LLM 문장 칸(계약 길이 상한 = valueChecks `LOVE_DNA_VALUE_RULES`). */
  explain: stringMaxCodePoints(120),
  attachmentCombo: z.object({ headline: stringMaxCodePoints(30), body: stringMaxCodePoints(120) }),
  strengths: z.array(stringMaxCodePoints(40)).min(2).max(4),
  complements: z.array(stringMaxCodePoints(40)).min(2).max(4),
  /** 일치율 60 이하에서만(그 밖에는 빈 배열). */
  actionTips: z.array(stringMaxCodePoints(40)).max(2),
})

export const LoveDnaStoredSchema = cornerEnvelopeSchema(LoveDnaPayloadSchema)
export type LoveDnaPayload = z.infer<typeof LoveDnaPayloadSchema>
export type LoveDnaStored = z.infer<typeof LoveDnaStoredSchema>

const ProbabilityItemSchema = z.object({
  no: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(8)]),
  key: z.string().min(1),
  label: z.string().min(1),
  source: z.literal('estimate'),
  kind: z.literal('probability'),
  similar: z.boolean(),
  subject: z.string().min(1).nullable(),
  percent: z.number().int().min(50).max(100).nullable(),
  line: z.string().min(1),
})

const PairItemValueSchema = z.object({ name: z.string().min(1), value: z.number(), display: z.string().min(1) })
const PairItemSchema = z.object({
  no: z.union([z.literal(4), z.literal(5), z.literal(6)]),
  key: z.string().min(1),
  label: z.string().min(1),
  source: z.literal('measured'),
  kind: z.enum(['compare', 'gauge']),
  similar: z.boolean(),
  subject: z.string().min(1).nullable(),
  a: PairItemValueSchema,
  b: PairItemValueSchema,
  line: z.string().min(1),
})

/** 어림짐작(`rough_guess`) - 계약 `rough_guess.json`. 7번 한 줄(`busiestDay.line`)만 LLM. */
export const RoughGuessPayloadSchema = z.object({
  disclaimer: z.string().min(1),
  footnote: z.string().min(1),
  items: z.array(z.union([ProbabilityItemSchema, PairItemSchema])).min(3).max(6),
  busiestDay: z
    .object({
      no: z.literal(7),
      date: IsoDate,
      count: z.number().int().min(1),
      source: z.literal('measured'),
      /** "그날은 OO 얘기가 오갔습니다" - 추출 불가면 null(날짜만). */
      line: stringMaxCodePoints(20).nullable(),
    })
    .nullable(),
  monthlyTopic: z.object({ id: z.number().int().min(1).max(12), title: z.string().min(1), item: ProbabilityItemSchema }),
  /** 이모지가 든 메시지의 수(한 달 · 한 메시지에 여럿이어도 1 · R224-3). ink 29쪽 06만 읽는다 - ink로 만든 호에만 있다. */
  emojiMessages: z.object({ a: z.number().int().min(0), b: z.number().int().min(0) }).optional(),
})

export const RoughGuessStoredSchema = cornerEnvelopeSchema(RoughGuessPayloadSchema)
export type RoughGuessPayload = z.infer<typeof RoughGuessPayloadSchema>
export type RoughGuessStored = z.infer<typeof RoughGuessStoredSchema>

const PrintedPhotoSchema = z.object({ path: z.string().min(1), width: z.number(), height: z.number(), capturedAt: IsoInstantOrDate })
const CalendarMarkSchema = z.object({ date: IsoDate, label: z.string().min(1) })

/** 사진 한 장(부속) 후보 - 최대 2. */
const PhotoBreaksSchema = z
  .array(z.object({ photo: PrintedPhotoSchema, caption: z.string().min(1), captionSource: z.enum(['note', 'date_place']) }))
  .max(2)
/** 「다음 달」(부속) - 기념일이 없으면 null. */
const NextMonthSchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    monthNumber: z.number().int().min(1).max(12),
    milestones: z.array(CalendarMarkSchema).min(1),
    openingCorners: z.array(z.string().min(1)),
  })
  .nullable()
/** 「판권과 정오」(부속). */
const ColophonSchema = z.object({
  editionLabel: z.string().min(1),
  editionNumber: z.number().int().positive().nullable(),
  periodStart: IsoDate,
  periodEnd: IsoDate,
  maker: z.string().min(1),
  names: z.string().min(1),
  nickname: z.string().min(1).nullable(),
  correction: z.object({ path: z.string().min(1), email: z.string().min(1) }),
  /** ⓪-b(R165-7) 지난 호 정정 - 운영 스크립트 길로만(앱 쓰기 0). 없으면 칸째 없음(지면 정오 상자째 빠짐). */
  errata: z.array(z.object({ where: z.string().min(1).max(40), text: z.string().min(1).max(200) })).max(5).optional(),
  /** 2.0-NF - 호를 만들 때의 두 사람 이름표(편 이름 · 로마자 이름 · 성별 남/여만). 적은 값이 없는 칸은 키가 없다. */
  people: z
    .array(z.object({ name: z.string().min(1), sideLabel: stringMaxCodePoints(8).optional(), romanName: z.string().min(1).max(20).optional(), gender: z.enum(['male', 'female']).optional() }))
    .length(2)
    .optional(),
})
/** 발행 노트 새 재료 줄(숫자만 - 원문 · 메시지 id 0). */
const NoteMaterialsSchema = z.object({
  personality: z.object({ a: z.boolean(), b: z.boolean() }),
  chatSessions: z.number().int().min(0),
  chatMessages: z.number().int().min(0),
  chatMetricsVersion: z.string().min(1),
  photosCollected: z.number().int().min(0),
  /** 2.0-A2 리그 재료(주 수만 - 절대량 0). 2.0-A2 전에 저장된 호에는 없다. */
  league: z.object({ weekCount: z.number().int().min(1), chatWeekCount: z.number().int().min(0), chatApplied: z.boolean() }).optional(),
  /** 2.0-B 각자의 하루 재료(그달 기록 수 · 기록이 있는 날 수 · 실은 하루의 조각 수). 2.0-B 전 호에는 없다. */
  setlog: z.object({ entries: z.number().int().min(0), days: z.number().int().min(0), shown: z.number().int().min(0) }).optional(),
  /** 2.0-B 우리 사이 재료(회차 수 - "n회 중 m회" 꼴). 2.0-B 전 호에는 없다. */
  interview: z
    .object({
      monthRounds: z.number().int().min(0),
      openedInMonth: z.number().int().min(0),
      printed: z.number().int().min(0),
      carriedIn: z.number().int().min(0),
      /** 2.0-NF ④(R211-4) 모은 답의 수 - 호 전체의 수 하나(실은 회차의 답 + 공개되지 않은 회차의 답 개수). 어느 회차 · 누구 · 어느 문항인지는 적지 않는다. */
      answersCollected: z.number().int().min(0).optional(),
    })
    .optional(),
  /** 2.0-NF ④ 두 사람이 고른 게스트 답 가운데 코너에 담기지 않은 수(다른 링크 · 다른 꼴 · 코너가 빠진 달의 응원). 0이면 칸 없음 · 이름과 글은 적지 않는다. */
  guest: z.object({ textsLeft: z.number().int().min(0), marksLeft: z.number().int().min(0) }).optional(),
  /** 두 사람 모두의 승인을 받지 못한 게스트 글이 있는가(참 · 거짓만 · R216-5). ink 22쪽만 읽는다 - ink로 만든 호에만 있다. */
  guestTextUnapproved: z.boolean().optional(),
})

/**
 * 부록(`appendix`) - 계약 `appendix.json`(달력 · 엽서).
 * **옛 모양(2.0-A1 · A2)**: 부속 3종(`photo_break.json` · `next_issue.json`(→ 「다음 달」) · `colophon.json`) + 발행 노트 재료(`publication_note.json`)도
 * 이 행에 함께 실었다(enum 값이 없어서). **새 모양(2.0-B · R158-6)**: 부속은 제 코너 값의 행(`photo_break` · `next_month` · `colophon` ·
 * `publication_note`)에 싣고 이 행에는 달력 · 엽서만. 이미 저장된 호는 옮기지 않는다 - 그래서 네 칸은 선택(옛 행 읽기 · 검증 그대로).
 * LLM 0 - 전부 결정론.
 */
export const AppendixPayloadSchema = z.object({
  calendar: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    year: z.number().int(),
    monthNumber: z.number().int().min(1).max(12),
    days: z.number().int().min(28).max(31),
    firstWeekday: z.number().int().min(0).max(6),
    marks: z.array(CalendarMarkSchema),
  }),
  postcards: z.array(PrintedPhotoSchema).max(2),
  photoBreaks: PhotoBreaksSchema.optional(),
  nextMonth: NextMonthSchema.optional(),
  colophon: ColophonSchema.optional(),
  noteMaterials: NoteMaterialsSchema.optional(),
})

export const AppendixStoredSchema = cornerEnvelopeSchema(AppendixPayloadSchema)
export type AppendixPayload = z.infer<typeof AppendixPayloadSchema>
export type AppendixStored = z.infer<typeof AppendixStoredSchema>

// ---------------------------------------------------------------------------
// 2.0-B 부속 제 행(R158-6 · 마이그레이션 `20261130120000_m20b_enum_values.sql`) - 칸 이름은 옛 부록 행과 같다(렌더러가 두 모양을 같은 길로 읽는다)
// ---------------------------------------------------------------------------

export const PhotoBreakPayloadSchema = z.object({ photoBreaks: PhotoBreaksSchema })
export const PhotoBreakStoredSchema = cornerEnvelopeSchema(PhotoBreakPayloadSchema)
export const NextMonthPayloadSchema = z.object({ nextMonth: NextMonthSchema })
export const NextMonthStoredSchema = cornerEnvelopeSchema(NextMonthPayloadSchema)
export const ColophonPayloadSchema = z.object({ colophon: ColophonSchema })
export const ColophonStoredSchema = cornerEnvelopeSchema(ColophonPayloadSchema)
export const PublicationNotePayloadSchema = z.object({ noteMaterials: NoteMaterialsSchema })
export const PublicationNoteStoredSchema = cornerEnvelopeSchema(PublicationNotePayloadSchema)
export type PhotoBreakPayload = z.infer<typeof PhotoBreakPayloadSchema>
export type NextMonthPayload = z.infer<typeof NextMonthPayloadSchema>
export type ColophonPayload = z.infer<typeof ColophonPayloadSchema>
export type PublicationNotePayload = z.infer<typeof PublicationNotePayloadSchema>

// ---------------------------------------------------------------------------
// 2.0-B 각자의 하루(`offline_setlog`) - 계약 `offline_setlog.json`. 엔진 `src/engine/setlogDay.ts`(LLM 0) · 원문(한 문장)은 그대로
// ---------------------------------------------------------------------------

export const OfflineSetlogPayloadSchema = z.object({
  day: IsoDate,
  /** "9월 17일 수요일"(KST · 연도 없음). */
  dayText: z.string().min(1),
  /** 기록이 있는 사람만(1 또는 2) - 한쪽만이면 한 열(빈 열 0 · 17-7). */
  columns: z
    .array(
      z.object({
        name: z.string().min(1),
        entries: z
          .array(
            z.object({
              time: z.string().regex(/^\d{2}:\d{2}$/),
              photo: PrintedPhotoSchema,
              text: z.string().min(1),
              /** 2.0-NF - 사람이 적은 장소(선택). */
              placeName: stringMaxCodePoints(20).optional(),
              /** 표의 짧은 이름(선택) - I2 나가 채울 때까지 비어 있다(R199-8). */
              shortLabel: stringMaxCodePoints(10).optional(),
            }),
          )
          .min(1)
          .max(6),
      }),
    )
    .min(1)
    .max(2),
  /** 같은 시간대 한 쌍(두 열의 조각 번호) · 없으면 null. */
  overlap: z.object({ a: z.number().int().min(0), b: z.number().int().min(0) }).nullable(),
  overlapLine: z.string().min(1).nullable(),
  /** 한 열 상한(6)으로 싣지 않은 조각 수(발행 노트). */
  notShown: z.number().int().min(0),
})
export const OfflineSetlogStoredSchema = cornerEnvelopeSchema(OfflineSetlogPayloadSchema)
export type OfflineSetlogPayload = z.infer<typeof OfflineSetlogPayloadSchema>
export type OfflineSetlogStored = z.infer<typeof OfflineSetlogStoredSchema>

// ---------------------------------------------------------------------------
// 2.0-B 우리 사이(`couple_interview`) - 계약 `couple_interview.json`. 엔진 `src/engine/interviewRounds.ts`(LLM 0 - Q4 문장은 회차에 이미 저장된 것).
// 답 · 짐작은 원문 그대로(150자 - DB CHECK). 정오 · 개수 · 순위 칸 0(R158-9 `mostDivergent` 삭제).
// ---------------------------------------------------------------------------

const InterviewAnswerViewSchema = z.object({
  name: z.string().min(1),
  own: z.string().min(1),
  /** 이 사람이 짐작한 **상대의** 답(저장 뜻 그대로). 지면은 렌더러가 짝을 바꿔 싣는다. */
  predicted: z.string().min(1).nullable(),
})
export const CoupleInterviewPayloadSchema = z.object({
  rounds: z
    .array(
      z.object({
        label: z.string().min(1),
        periodStart: IsoDate,
        carried: z.boolean(),
        questions: z
          .array(
            z.object({
              ref: z.enum(['q1', 'q2', 'q3', 'q4']),
              text: stringMaxCodePoints(40),
              basis: stringMaxCodePoints(30).nullable(),
              answers: z.tuple([InterviewAnswerViewSchema, InterviewAnswerViewSchema]),
            }),
          )
          .min(1)
          .max(4),
      }),
    )
    .min(1)
    .max(12),
})
export const CoupleInterviewStoredSchema = cornerEnvelopeSchema(CoupleInterviewPayloadSchema)
export type CoupleInterviewPayload = z.infer<typeof CoupleInterviewPayloadSchema>
export type CoupleInterviewStored = z.infer<typeof CoupleInterviewStoredSchema>

// ---------------------------------------------------------------------------
// 2.0-A2 연애리그 별지(`league_monthly`) - 계약 `league_monthly.json`. 숫자 칸은 엔진(`src/engine/leagueSeason.ts`)이 채우고,
// 변동 해설(`statChanges[].explanation`)만 LLM 1회 · 인용(`evidence[].excerpt`)은 골격이 메시지 id로 원문을 채운다(R29-3 · R158-11).
// ---------------------------------------------------------------------------

const LeagueStatKey = z.enum(['pus', 'emp', 'att', 'def', 'tac', 'rea'])
const LeagueSixStatsSchema = z.object({ pus: Score0to100, emp: Score0to100, att: Score0to100, def: Score0to100, tac: Score0to100, rea: Score0to100 })
const LeagueSixDeltasSchema = z.object({ pus: z.number(), emp: z.number(), att: z.number(), def: z.number(), tac: z.number(), rea: z.number() })
const LeagueCardSchema = z.object({
  name: z.string().min(1),
  /** 사전 스탯(5문항) 기준 고정(R161-5). OVR 증감 칸은 두지 않는다(▲0 금지). */
  ovr: z.number().int().min(0).max(120),
  stats: LeagueSixStatsSchema,
  statDeltas: LeagueSixDeltasSchema.nullable(),
  /** 채팅 관측으로 고친 스탯이 있는가(PUS · EMP). */
  shrunk: z.boolean(),
})
const LeagueMetricTextSchema = z.object({ key: z.string().min(1), label: z.string().min(1), valueText: z.string().min(1) })

const PercentInt = z.number().int().min(0).max(100)
const CountPair = z.object({ a: z.number().int().min(0), b: z.number().int().min(0) })
const PercentPair = z.object({ a: PercentInt, b: PercentInt })

export const LeagueMonthlyPayloadSchema = z.object({
  season: z.object({ label: z.string().min(1), weekCount: z.number().int().min(1).max(31), chatWeekCount: z.number().int().min(0) }),
  /** 그달 마지막 주 카드 2장(R158-9). */
  current: z.object({ weekLabel: z.string().min(1), cards: z.array(LeagueCardSchema).length(2) }),
  weeklyCards: z.array(z.object({ weekLabel: z.string().min(1), chatWeek: z.boolean(), cards: z.array(LeagueCardSchema).length(2) })).min(1),
  /** 마지막 주 매치 리포트 7항목(R158-9 · R161-6). */
  matchReport: z.object({
    weekLabel: z.string().min(1),
    items: z
      .array(
        z.object({
          key: z.enum(['possession', 'shots_on_target', 'pass_accuracy', 'give_take_balance', 'substitution', 'late_night', 'assists']),
          term: z.string().min(1),
          label: z.string().min(1),
          valueText: z.string().min(1),
          measured: z.boolean(),
        }),
      )
      .length(7),
  }),
  /** 매치 리포트의 한 달치 값(R222-2 · 엔진 `src/engine/matchMonth.ts`). ink 31쪽만 읽는다 - ink로 만든 호에만 있다. LLM 요청에는 넣지 않는다. */
  matchMonth: z
    .object({
      possession: PercentPair.nullable(),
      received: PercentPair.nullable(),
      lateNight: z.object({ a: PercentInt.nullable(), b: PercentInt.nullable() }),
      rally: z.object({ roundTrips: z.number().int().min(0), date: IsoDate.nullable() }),
      switches: z.number().int().min(0),
      shots: CountPair,
      assists: CountPair,
    })
    .optional(),
  statChanges: z
    .array(
      z.object({
        side: z.enum(['a', 'b']),
        name: z.string().min(1),
        stat: LeagueStatKey,
        statLabel: z.string().min(1),
        from: Score0to100,
        to: Score0to100,
        delta: z.number().int(),
        /** LLM(계약 max_chars 120 · 합니다체 · 상황 귀속). */
        explanation: stringMaxCodePoints(120),
        evidence: z
          .array(
            z.object({
              weekLabel: z.string().min(1),
              metrics: z.array(LeagueMetricTextSchema),
              /** 원문 그대로(골격이 채움 · 자르지 않음). 다툼 · 화해 맥락 검사를 통과한 줄이 없으면 null(날짜 + 지표만). */
              excerpt: z.string().min(1).nullable(),
              messageId: z.string().min(1).nullable(),
              at: IsoDateTime.nullable(),
            }),
          )
          .min(1)
          .max(3),
      }),
    )
    .max(3),
  statBreakdown: z
    .array(
      z.object({
        statKey: LeagueStatKey,
        statLabel: z.string().min(1),
        a: z.object({ value: Score0to100, top: z.string().min(1) }),
        b: z.object({ value: Score0to100, top: z.string().min(1) }),
        parts: z.object({
          a: z.array(z.object({ source: z.string().min(1), sourceLabel: z.string().min(1), rawValue: z.number(), weight: z.number(), share: z.number().min(0).max(1) })),
          b: z.array(z.object({ source: z.string().min(1), sourceLabel: z.string().min(1), rawValue: z.number(), weight: z.number(), share: z.number().min(0).max(1) })),
        }),
      }),
    )
    .length(6),
  /** 시즌 개요(결정론 · 숫자 추이만 - 승패 0). */
  seasonTrend: z.array(
    z.object({ weekLabel: z.string().min(1), chatWeek: z.boolean(), ovr: z.array(z.number().int()).length(2), initiator: z.array(z.number().int()).length(2).nullable() }),
  ),
  chatApplied: z.boolean(),
  coeffVersion: z.string().min(1),
  normVersion: z.string().min(1),
  weeksVersion: z.string().min(1),
  publishMode: z.enum(['production', 'compressed']),
})

export const LeagueMonthlyStoredSchema = cornerEnvelopeSchema(LeagueMonthlyPayloadSchema)
export type LeagueMonthlyPayload = z.infer<typeof LeagueMonthlyPayloadSchema>
export type LeagueMonthlyStored = z.infer<typeof LeagueMonthlyStoredSchema>

// ---------------------------------------------------------------------------
// 2.0-C 바깥 코너(위임 `m20-c`) - LLM 0 · 결정론. 그달에 열린 코너만 행이 있다(R166-2 · `src/engine/outsideSchedule20c.ts`)
// ---------------------------------------------------------------------------

/** 특별 게스트 - 계약 `special_guest.json` · 엔진 `src/engine/guest20c.ts` `guestPagePayload`. 원문(닉네임 · 답)은 그대로(자르지 않음). */
export const SpecialGuestPayloadSchema = z.object({
  milestone: z.object({ label: z.string().regex(/^(\d+일|\d+주년)$/), date: IsoDate }),
  /** 새 꼴(진술 · 2.0-NF): ref a · b · c + `seq`(실린 문장만 1부터) + `statement`(= text · 이름과 조사까지 굳힌 문장). */
  questions: z
    .array(z.object({ ref: z.enum(['g1', 'g2', 'custom', 'a', 'b', 'c']), text: z.string().min(1).max(100), seq: z.number().int().min(1).max(3).optional(), statement: z.string().min(1).max(100).optional() }))
    .min(1)
    .max(3),
  responses: z
    .array(
      z.object({
        nickname: stringMaxCodePoints(20),
        relation: stringMaxCodePoints(12).optional(),
        answers: z.array(z.object({ text: z.string().refine((s) => codePointLength(s) <= 100), position: z.number().int().min(0).max(6).nullable().optional() })).min(1).max(3),
      }),
    )
    .min(1)
    .max(30),   // 링크 하나는 10명까지. 그달에 같은 물음으로 다시 만든 링크의 답까지 합칠 수 있다
  cheers: z.array(z.object({ message: stringMaxCodePoints(40), author: z.string().min(1) })).optional(),
  responderCount: z.number().int().min(1).max(30),
})
export const SpecialGuestStoredSchema = cornerEnvelopeSchema(SpecialGuestPayloadSchema)
export type SpecialGuestPayload = z.infer<typeof SpecialGuestPayloadSchema>

/** 어깨너머 - 계약 `over_shoulder.json`(ourValue 0 · R158-9) · 엔진 `src/engine/overShoulder20c.ts`. 칸마다 20쌍 이상만. */
export const OverShoulderPayloadSchema = z.object({
  activeCouples: z.number().int().min(100),
  activeCouplesText: z.string().min(1),
  cells: z
    .array(z.object({ key: z.string().regex(/^[a-z_]+$/), label: z.string().min(1), valueText: z.string().min(1), n: z.number().int().min(20), nText: z.string().min(1) }))
    .min(1)
    .max(6),
  redacted: z.number().int().min(0),
  redactedText: z.string(),
})
export const OverShoulderStoredSchema = cornerEnvelopeSchema(OverShoulderPayloadSchema)
export type OverShoulderPayload = z.infer<typeof OverShoulderPayloadSchema>

/** 협찬 - 계약 `sponsored.json`. 표기 "협찬" 고정(빠질 수 없음) · 운영 표 `sponsor_slots`에서만 · 커플 데이터 0. */
const SponsorImageSchema = z.object({ path: z.string().regex(/^sponsor\/\d{4}-\d{2}\/[A-Za-z0-9._-]{1,80}$/) })
export const SponsoredPayloadSchema = z.object({
  label: z.literal('협찬'),
  brand: z.string().min(1).max(20),
  headline: z.string().min(1).max(30),
  body: z.string().min(1).max(200).nullable(),
  image: SponsorImageSchema.nullable(),
  /** 34쪽 여는 글의 둘째 문장(R219-5) - 운영자가 적었을 때만. 적는 칸(DB)은 협찬이 처음 생길 때 만든다. 지금 저장하는 길은 없다. */
  monthLine: z.string().min(1).max(60).optional(),
  /** 2.0-NF - 그달 협찬 전부(자리 순서 · 1 ~ 10). 위 다섯 칸은 맨 앞 자리의 값이다. 그 전 호에는 없다. */
  sponsors: z
    .array(
      z.object({
        slotNo: z.number().int().min(1).max(10),
        name: z.string().min(1).max(20),
        nameEn: z.string().min(1).max(40).nullable(),
        category: z.string().min(1).max(20).nullable(),
        area: z.string().min(1).max(20).nullable(),
        headline: z.string().min(1).max(30),
        body: z.string().min(1).max(200).nullable(),
        benefit: z.string().min(1).max(80).nullable(),
        logo: SponsorImageSchema.nullable(),
        image: SponsorImageSchema.nullable(),
        word: z.string().regex(/^[A-Za-z]{1,7}$/).nullable(),
      }),
    )
    .min(1)
    .max(10)
    .optional(),
})
export const SponsoredStoredSchema = cornerEnvelopeSchema(SponsoredPayloadSchema)
export type SponsoredPayload = z.infer<typeof SponsoredPayloadSchema>

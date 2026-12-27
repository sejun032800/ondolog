/**
 * ink 데이트 아카이브 - 데이트 하나의 요청 · 응답 꼴 · 저장할 값(I2 나 10 · 11절). 전부 동기 순수 함수(정적 규칙 G). 부르는 차례와 판정은 `_shared/dateArchiveInkRun.ts`.
 *
 * - 데이트 하나에 요청 하나. 그 데이트 밖의 기록(다른 날 · 대화 · 다른 데이트)은 보내지 않는다. 사진은 정류장마다의 장수로 보내고,
 *   설명(`see`)이 있고 정류장에 묶인 사진만 한 줄씩 더 적는다(I2 다). 데이트에만 묶인 사진은 어느 곳의 것인지 모르므로 적지 않는다.
 * - 저장할 값은 v2.2.0과 같은 골격(id 풀기 · 기간 판정 · 기사 순서 · 요약 · 지도)을 지나고 그 위에 ink의 글을 얹는다. v2.2.0 모듈은 고치지 않는다.
 */
import { z } from 'zod'
import type { LlmRequest } from '../llmRequest.ts'
import type { CornerContext, CornerResponseSpec } from '../cornerPipeline.ts'
import { inkCommonFor } from './monthInkPrompts.ts'
import { DATE_BLOCK, DATE_BLOCK_WITH_PHOTOS } from './dateInkPrompts.ts'
import { dateArchiveModule, type DateArchiveInput } from './dateArchive.ts'
import { isDateOnly, jsonLine, type DateRecord } from './cornerCommon.ts'
import { photoMark, recordBook, type MonthInkInput, type RecordBook, type RewriteNote } from './thisMonthInk.ts'
import { TIME_OF_DAY_LABELS } from '../timeOfDayLabel.ts'
import { buildFactLedger, factListText } from '../../../../src/engine/corners/factLedger.ts'
import { DATE_FALLBACK_QUESTION, codeDateTitle } from '../../../../src/engine/corners/dateInk.ts'
import { DateArchiveStoredSchema, type DateArchiveStored } from '../../../../src/types/corners/storedContent.ts'

export interface DateInkInput {
  readonly source: MonthInkInput['source']
  readonly names: readonly [string, string]
  readonly whoOf: ReadonlyMap<string, 0 | 1>
  /** 크기를 몰라 실을 수 없는 사진이 한 장이라도 있는가 - 지난 데이트의 것인지는 조립이 알려 주지 않는다. */
  readonly sizeLessSomewhere: boolean
  /** 사진 설명(I2 다). 없으면 요청이 바이트까지 같다. */
  readonly photos?: MonthInkInput['photos']
}

export interface DateDesk {
  readonly date: DateRecord
  readonly book: RecordBook
  /** 이 글이 기댈 수 있는 기록 - 정류장과 메모, 설명과 함께 보낸 사진. */
  readonly records: readonly string[]
  /** 요청에 적힌 번호와 id. */
  readonly given: ReadonlySet<string>
  /** 설명이 있는 정류장 사진. */
  readonly seen: readonly string[]
}

/** 데이트 하나의 장부와 기록. 재소환 데이트도 여기서는 그날 하나가 전부라 같은 길을 쓴다. 장부를 만들 수 없으면 까닭. */
export function dateDesk(input: DateInkInput, date: DateRecord): { readonly ok: true; readonly desk: DateDesk } | { readonly ok: false; readonly detail: string } {
  const refs = [...(date.source.dateLevel?.photos ?? []), ...date.source.stops.flatMap((s) => s.photos)]
  const known = new Map(input.source.photos.map((p) => [p.source.path, p] as const))
  // 지난 데이트의 사진은 이번 달 사진 목록에 없다 - 데이트에 딸린 것으로 만든다(요청에는 장수만 간다)
  const photos = refs.map((r, i) => known.get(r.path) ?? { ...date, id: `${date.id}-photo${i + 1}`, kind: 'photo' as const, source: { path: r.path, at: r.capturedAt ?? date.source.dateOn } })
  const mine: MonthInkInput = {
    month: date.source.dateOn.slice(0, 7),
    names: input.names, whoOf: input.whoOf, recent: [], usedQuotes: new Set(), ...(input.photos === undefined ? {} : { photos: input.photos }),
    source: {
      messages: [], setlog: [], photos, dates: [{ ...date, recalled: false }],
      photoTimeKnown: Object.fromEntries(photos.map((p) => [p.id, input.source.photoTimeKnown[p.id] ?? !isDateOnly(p.source.at)])),
      sizeLessPhotos: input.source.sizeLessPhotos.filter((p) => p.dateId === date.id),
    },
  }
  const made = buildFactLedger(mine.source, { month: mine.month, timeBands: TIME_OF_DAY_LABELS, day: { photos: date.recalled !== true || !input.sizeLessSomewhere } })
  if (!made.ok) return { ok: false, detail: made.problems.join(' / ') }
  const book = recordBook(mine, made.ledger)
  const seen = book.expand([date.id]).filter((id) => book.kindOf(id) === 'photo' && book.stopOf(id) !== null && input.photos?.of(id)?.see !== undefined)
  const records = [...book.expand([date.id]).filter((id) => ['stop', 'note'].includes(book.kindOf(id) ?? '')), ...seen]
  const given = new Set([date.id, ...records, ...made.ledger.shown, ...[date.id, ...records].flatMap((id) => [made.ledger.refs[id].d, made.ledger.refs[id].t ?? made.ledger.refs[id].d])])
  return { ok: true, desk: { date, book, records, given, seen } }
}

/** 다시 쓸 때는 까닭과 함께 그 자리의 열쇠만 받는다. */
export function dateWriteRequest(desk: DateDesk, rewrite: readonly RewriteNote[] = []): LlmRequest {
  const facts = factListText(desk.book.ledger).split('\n').filter((l) => l !== '')
  // 쓰는 사이에 동의가 사라졌으면 설명도 없다
  const photos = desk.seen.flatMap((id) => {
    const { t, time, place, stop, see } = desk.book.forWriting(id)
    return see === undefined ? [] : [{ id, ...(t === undefined ? {} : { t, time }), ...(place === undefined ? {} : { place }), stop, see }]
  })
  return {
    ...photoMark(desk.book.input.photos),
    system: [inkCommonFor(photos), { ...(photos.length === 0 ? DATE_BLOCK : DATE_BLOCK_WITH_PHOTOS), cacheBreakpoint: true }],
    user: [
      ...(facts.length === 0 ? [] : [{ text: ['사실 목록(번호 | 뜻 | 값):', ...facts].join('\n') }]),
      { text: `데이트(stops는 들른 차례. stops의 id가 stopId에 쓰는 id다):\n${jsonLine({ ...desk.book.forWriting(desk.date.id), recalled: desk.date.recalled === true })}` },
      ...(photos.length === 0 ? [] : [{ text: ['사진(한 줄이 한 장. stop은 찍은 곳의 id다):', ...photos.map(jsonLine)].join('\n') }]),
      ...(rewrite.length === 0
        ? []
        : [{ text: ['다시 쓸 자리와 까닭. 여기 적힌 자리의 열쇠만 내고, 나머지 자리의 열쇠는 넣지 않는다:', ...rewrite.map((r) => `- ${r.part}: ${r.why.join(' / ')}`)].join('\n') }]),
    ],
  }
}

const Ids = z.array(z.string())
export const dateSentences = z.array(z.object({ x: z.string().min(1), e: Ids }).strict()).min(1)
export const dateTitle = z.object({ lines: z.array(z.string()), e: Ids }).strict()
export const dateCaption = z.object({ stopId: z.string(), s: dateSentences }).strict()
export const dateQuestion = z.object({ x: z.string().min(1), basis: z.string(), e: Ids }).strict()
/** 자리마다의 꼴은 따로 본다 - 한 자리가 깨졌다고 나머지까지 버리지 않는다. 모르는 자리가 있으면 통째로 틀린 답이다. */
export const dateWriteSchema = z.object({ title: z.unknown().optional(), opening: z.unknown().optional(), captions: z.unknown().optional(), question: z.unknown().optional() }).strict()

// ---------------------------------------------------------------------------
// 저장할 값
// ---------------------------------------------------------------------------

/** 데이트 하나에 실을 글. 없는 자리는 코드의 글이거나 빈칸이다. */
export interface DateInkText {
  /** null = 코드 제목. */
  readonly title: readonly string[] | null
  readonly opening: string | null
  /** 정류장 id → 캡션. */
  readonly captions: ReadonlyMap<string, string>
  /** null = 대체 문구. */
  readonly question: { readonly text: string; readonly basis: string | null } | null
}
const NOTHING: DateInkText = { title: null, opening: null, captions: new Map(), question: null }

/** 골격에 넣을 응답 - 글을 받지 않은 데이트도 모두 들어간다(지도와 요약이 세고, 저장 계약이 요구한다). */
export function dateArchiveAnswer(input: DateArchiveInput, leadId: string, texts: ReadonlyMap<string, DateInkText>): unknown {
  return {
    kind: 'articles',
    featuredDateId: leadId,
    articles: input.dates.map((d) => ({
      dateId: d.id,
      title: d.source.dateOn, // 자리만 채운다 - 제목과 물음은 아래 `derive`가 넣는다
      stopCaptions: d.source.stops.flatMap((s) => {
        const caption = texts.get(d.id)?.captions.get(s.id as string)
        return caption === undefined ? [] : [{ seq: s.seq, caption }]
      }),
      tailoredQuestion: { text: DATE_FALLBACK_QUESTION, basis: d.source.dateOn },
    })),
  }
}

export function dateArchiveInkSpec(input: DateArchiveInput, context: CornerContext, texts: ReadonlyMap<string, DateInkText>): CornerResponseSpec<unknown, DateArchiveStored> {
  const { llmSchema, isExplicitEmpty, references, derive } = dateArchiveModule.responseSpec(input, context)
  return {
    llmSchema, isExplicitEmpty, references,
    derive: (value) => {
      const base = derive(value)
      if (!base.ok) return base
      const stored = base.value as { payload: { articles: { dateId: string; closingQuestions: { type: string; text: string; basis?: string }[] }[] } }
      const articles = stored.payload.articles.map((a) => {
        const date = input.dates.find((d) => d.id === a.dateId) as DateRecord
        const { title, opening, question } = texts.get(a.dateId) ?? NOTHING
        const titleLines = [...(title ?? codeDateTitle(date))]
        return {
          ...a,
          title: titleLines.join(' '),
          titleLines,
          ...(title === null ? { titleByCode: true } : {}),
          ...(opening === null ? {} : { opening }),
          closingQuestions: a.closingQuestions.map((q) =>
            q.type !== 'suggestion' ? { ...q, source: 'fixed' }
              : question === null ? { type: q.type, text: DATE_FALLBACK_QUESTION, source: 'fallback' }
                : { type: q.type, text: question.text, ...(question.basis === null ? {} : { basis: question.basis }), source: 'ai' }),
        }
      })
      return { ok: true, value: { ...stored, payload: { ...stored.payload, articles } } }
    },
    storedSchema: DateArchiveStoredSchema,
  } as CornerResponseSpec<unknown, DateArchiveStored>
}

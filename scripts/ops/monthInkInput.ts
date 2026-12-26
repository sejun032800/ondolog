/**
 * ink 이달의 우리의 재료 모으기 - 조립한 입력 · 채팅 지표 · 저장된 다정한 말들 · 지난 세 호의 글을 `MonthInkInput` 하나로(I2 나 5절).
 * 읽기만 한다. LLM 0 · 쓰기 0.
 */
import type { AssembledInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import type { IssueExtras } from '../../supabase/functions/_shared/extrasAssembly.ts'
import type { MonthInkInput, RecentIssue } from '../../supabase/functions/_shared/corners/thisMonthInk.ts'
import { computeChatMetrics } from '../../src/engine/chatMetrics.ts'
import { splitSentences } from '../../src/engine/corners/contentChecks.ts'
import { dnaChatFacts } from '../../src/engine/dnaChat.ts'
import { splitLeagueWeeks } from '../../src/engine/leagueSeason.ts'
import { computeLoveDnaFacts } from '../../src/engine/loveDna.ts'
import type { OpsStore } from './opsStore.ts'

/** 되풀이하지 않게 보여 주는 지난 호의 수. */
const RECENT_ISSUES = 3

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** content 안의 `messageId` 전부. */
function messageIdsIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(messageIdsIn)
  if (!isRecord(value)) return []
  return Object.entries(value).flatMap(([k, v]) => (k === 'messageId' && typeof v === 'string' ? [v] : messageIdsIn(v)))
}

/** 이 호의 다정한 말들에 실린 메시지. 코너가 없거나 실패했으면 비어 있다(빼지 않는다). */
export async function sweetMessageIds(store: OpsStore, issueId: string): Promise<ReadonlySet<string>> {
  const row = (await store.listCorners(issueId)).find((c) => c.corner_type === 'sweet_words' && (c.status === 'ready' || c.status === 'published'))
  return new Set(messageIdsIn(row?.content))
}

function monthBefore(periodStart: string, n: number): string {
  const [y, m] = periodStart.split('-').map(Number)
  const at = y * 12 + (m - 1) - n
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}-01`
}

/** 지난 세 호의 테마 제목 · 기사 제목 · 기사 첫 문장(AI가 쓴 글만). */
export async function recentIssues(store: OpsStore, coupleId: string, periodStart: string): Promise<RecentIssue[]> {
  const out: RecentIssue[] = []
  for (let n = 1; n <= RECENT_ISSUES; n += 1) {
    const issue = await store.findIssue({ coupleId, issueType: 'monthly', periodStart: monthBefore(periodStart, n) })
    if (issue === null) continue
    const row = (await store.listCorners(issue.id)).find((c) => c.corner_type === 'this_month' && (c.status === 'ready' || c.status === 'published'))
    const payload = isRecord(row?.content) && isRecord(row.content.payload) ? row.content.payload : null
    if (payload === null || !isRecord(payload.theme) || typeof payload.theme.headline !== 'string') continue
    const articles = (Array.isArray(payload.articles) ? payload.articles : []).filter(isRecord)
      .flatMap((a) => (typeof a.title === 'string' && typeof a.body === 'string' ? [{ title: a.title, first: splitSentences(a.body)[0] ?? '' }] : []))
    out.push({ headline: payload.theme.headline, articles })
  }
  return out
}

/** 25쪽 대화 칸과 같은 함수 · 같은 조건으로 센 "받은 답장의 몫"(R214-2). 채팅 반영 전이면 없다. */
function receivedOf(extras: IssueExtras, periodStart: string, periodEndExclusive: string): MonthInkInput['received'] {
  const metrics = computeChatMetrics(extras.chatEvents, extras.people)
  const dna = computeLoveDnaFacts(extras.profiles, null, metrics)
  if (!dna.ok || !dna.facts.score.chatApplied) return undefined
  const chat = dnaChatFacts(metrics, splitLeagueWeeks(periodStart, periodEndExclusive, 'production'), extras.chatEvents, extras.people)
  return chat?.received === undefined ? undefined : { names: extras.names, a: chat.received.a, b: chat.received.b }
}

/** 메시지 · 메모 · 사진 id → 두 사람 가운데 누구인가(`extras.names`의 차례). 지난 데이트의 메모도 든다. */
export function whoWrote(assembled: AssembledInput, extras: IssueExtras): ReadonlyMap<string, 0 | 1> {
  const whoOf = new Map<string, 0 | 1>()
  const put = (id: string, person: string): void => {
    const i = extras.people.indexOf(person)
    if (i === 0 || i === 1) whoOf.set(id, i)
  }
  for (const e of extras.chatEvents) put(e.id, e.senderId)
  for (const [id, d] of extras.photoDetails) put(id, d.authorId)
  for (const d of assembled.dates) {
    for (const n of [...d.source.stops.flatMap((s) => s.userNotes), ...(d.source.dateLevel?.userNotes ?? [])]) put(n.id as string, n.authorId)
  }
  return whoOf
}

export function monthInkInput(from: {
  readonly assembled: AssembledInput
  readonly extras: IssueExtras
  readonly setlog: MonthInkInput['source']['setlog']
  readonly recent: readonly RecentIssue[]
  readonly usedQuotes: ReadonlySet<string>
  readonly periodStart: string
  readonly periodEndExclusive: string
}): MonthInkInput {
  const { assembled, extras } = from
  return {
    month: from.periodStart.slice(0, 7),
    source: { ...assembled, setlog: from.setlog },
    names: extras.names,
    whoOf: whoWrote(assembled, extras),
    recent: from.recent,
    usedQuotes: from.usedQuotes,
    received: receivedOf(extras, from.periodStart, from.periodEndExclusive),
  }
}

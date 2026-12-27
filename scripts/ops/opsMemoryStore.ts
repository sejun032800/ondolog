/**
 * 운영자 경로 시험용 메모리 저장소 - **테스트 전용**이다. 운영 코드가 이 파일을 import하지 않는다.
 *
 * 입력 조립이 읽는 테이블은 기존 가짜 클라이언트(`fakeClient`)에 맡기고, 호·코너·경보·미디어는 메모리에 둔다.
 * `callPublish`는 부른 횟수만 센다(`publishCalls`) - 거부가 "함수를 부르기 전"에 일어났는지 보이기 위해서다.
 */

import { fakeClient } from '../../supabase/functions/_shared/testFixtures/inputAssemblyFake.ts'
import type { AssemblyRow } from '../../supabase/functions/_shared/inputAssembly.ts'
import type {
  AlertRow,
  CornerRow,
  CoupleInfo,
  GuestPurgeCounts,
  IssueRow,
  MediaStore,
  NewAlert,
  NewCorner,
  NewIssue,
  OpsStore,
} from './opsStore.ts'

export interface MemoryStore extends OpsStore {
  readonly issues: IssueRow[]
  readonly corners: CornerRow[]
  readonly alerts: AlertRow[]
  publishCalls: number
  /** 2.0-C R169: 게스트 글 정리 세기 호출 수(지우기는 DB 함수 안 - 메모리 저장소는 세기만 흉내). */
  guestPurgeCalls: number
  /** 시험용: 그 호를 렌더된 것으로 만든다(렌더 명령이 채우는 세 필드). */
  markRendered(issueId: string): void
}

export interface MemoryMedia extends MediaStore {
  readonly objects: Set<string>
  readonly copies: string[]
  /** `버킷/경로` → 바이트. 적지 않은 객체는 빈 파일이다. */
  readonly bytes: Map<string, Uint8Array>
}

export function memoryMedia(initial: readonly string[] = []): MemoryMedia {
  const objects = new Set(initial)
  const copies: string[] = []
  const bytes = new Map<string, Uint8Array>()
  return {
    objects,
    copies,
    bytes,
    async exists(bucket, path) {
      return objects.has(`${bucket}/${path}`)
    },
    async download(bucket, path) {
      const key = `${bucket}/${path}`
      return objects.has(key) ? (bytes.get(key) ?? new Uint8Array()) : null
    },
    async copy(fromBucket, fromPath, toBucket, toPath) {
      if (!objects.has(`${fromBucket}/${fromPath}`)) throw new Error('원본 객체가 없다')
      objects.add(`${toBucket}/${toPath}`)
      copies.push(`${toBucket}/${toPath}`)
    },
  }
}

export function memoryStore(options: {
  readonly tables: Readonly<Record<string, readonly AssemblyRow[]>>
  readonly couple: CoupleInfo | null
  /** 84-a: `app_config.llm_provider` 값(없으면 null = 행 없음). 함수면 부를 때마다 계산(던지면 조회 오류). */
  readonly llmProvider?: unknown
  /** 2.0-C R169: `guest_purge_unpublished(그 호, false)`가 돌려줄 건수(없으면 0 · 0 · 0). */
  readonly guestPurge?: GuestPurgeCounts
}): MemoryStore {
  let seq = 0
  const nextId = (prefix: string) => `${prefix}-${(seq += 1)}`
  const issues: IssueRow[] = []
  const corners: CornerRow[] = []
  const alerts: AlertRow[] = []
  const entries = options.tables.data_entries ?? []

  const store: MemoryStore = {
    issues,
    corners,
    alerts,
    publishCalls: 0,
    guestPurgeCalls: 0,
    markRendered(issueId) {
      const i = issues.findIndex((x) => x.id === issueId)
      issues[i] = { ...issues[i], pdf_digital_path: `render/${issueId}.pdf`, page_count: 1, cover_path: `render/${issueId}-1.jpg` }
    },
    assemblyClient: fakeClient(options.tables),
    cornersTable: {
      from() {
        return {
          update(patch) {
            return {
              async eq(_column, value) {
                const index = corners.findIndex((c) => c.id === value)
                if (index < 0) return { error: { message: '코너 없음' } }
                corners[index] = { ...corners[index], ...patch } as CornerRow
                return { error: null }
              },
            }
          },
        }
      },
    },
    async getCouple() {
      return options.couple
    },
    async getIssue(issueId) {
      return issues.find((i) => i.id === issueId) ?? null
    },
    async findIssue(q) {
      return issues.find((i) => i.couple_id === q.coupleId && i.issue_type === q.issueType && i.period_start === q.periodStart) ?? null
    },
    async insertIssue(row: NewIssue) {
      const issue: IssueRow = {
        id: nextId('issue'),
        ...row,
        issue_number: null,
        is_trial: false,
        published_at: null,
        theme: null,
        pdf_digital_path: null,
        page_count: null,
        cover_path: null,
      }
      issues.push(issue)
      return issue
    },
    async listCorners(issueId) {
      return corners.filter((c) => c.issue_id === issueId)
    },
    async insertCorner(row: NewCorner) {
      const corner: CornerRow = {
        id: nextId('corner'),
        couple_id: row.couple_id,
        issue_id: row.issue_id,
        corner_type: row.corner_type,
        seq: row.seq,
        status: 'pending',
        skip_reason: null,
        last_error: null,
        generation_attempts: 0,
        engine_version: null,
        content: {},
        source_date_ids: [],
      }
      corners.push(corner)
      return corner
    },
    async openAlerts(issueId) {
      return alerts.filter((a) => a.issue_id === issueId && a.resolved_at === null)
    },
    async insertAlert(row: NewAlert) {
      const alert: AlertRow = { id: nextId('alert'), resolved_at: null, ...row }
      alerts.push(alert)
      return alert
    },
    async setCornerSourceDates(cornerId, dateIds) {
      const i = corners.findIndex((c) => c.id === cornerId)
      corners[i] = { ...corners[i], source_date_ids: [...dateIds] }
    },
    async clearRender(issueId) {
      const i = issues.findIndex((x) => x.id === issueId && x.published_at === null)
      if (i >= 0) issues[i] = { ...issues[i], pdf_digital_path: null, page_count: null, cover_path: null }
    },
    async resetCornerPending(cornerId, lastError) {
      const i = corners.findIndex((c) => c.id === cornerId)
      corners[i] = { ...corners[i], status: 'pending', last_error: lastError }
    },
    async entrySourcePaths(coupleId, entryIds) {
      const wanted = new Set(entryIds)
      const map = new Map<string, string>()
      for (const e of entries) {
        if (e.couple_id === coupleId && wanted.has(String(e.id)) && (e.deleted_at ?? null) === null && typeof e.storage_path === 'string') {
          map.set(String(e.id), e.storage_path)
        }
      }
      return map
    },
    async callPublish() {
      store.publishCalls += 1
    },
    async guestPurgeCount() {
      store.guestPurgeCalls += 1
      return options.guestPurge ?? { invites: 0, purge: 0, keep: 0 }
    },
    async llmProviderConfig() {
      const v = options.llmProvider
      return typeof v === 'function' ? (v as () => unknown)() : (v ?? null)
    },
    async setCornerUsage(cornerId, usage) {
      const index = corners.findIndex((c) => c.id === cornerId)
      if (index >= 0) corners[index] = { ...corners[index], llm_usage: usage }
    },
  }
  return store
}

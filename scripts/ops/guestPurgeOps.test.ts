/// <reference types="jest" />
/**
 * 2.0-C 후속(ROADMAP r169 R169-3) - 발행 명령의 게스트 글 정리 줄 · `--preview`.
 * 지우기 자체는 DB 함수 안(`__tests__/db/guestPurgeOnPublish20cl.test.ts`). 여기서는 메모리 저장소 위에서 명령 로직만 본다.
 */
import fs from 'fs'
import path from 'path'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { COUPLE_ID, FIXTURE_YEAR, SEJUN_ID, SEOYOUNG_ID, buildTables } from './fixtures/m1-month/dataset.ts'
import { generateSampleIssue, type GenerateParams } from './generateIssue.ts'
import { guestPurgeLine, parseGuestPurgeCounts } from './guestPurge.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'
import { previewGuestPurge, publishIssue } from './publishIssue.ts'

const AGREED = '2026-01-01T00:00:00+09:00'
const PARAMS: GenerateParams = { coupleId: COUPLE_ID, periodStart: `${FIXTURE_YEAR}-09-01`, periodEndExclusive: `${FIXTURE_YEAR}-10-01`, cadence: 'monthly' }
const COUNTS = { invites: 1, purge: 3, keep: 2 }

function world() {
  const tables = buildTables()
  const store = memoryStore({
    tables,
    couple: { id: COUPLE_ID, status: 'active', nickname: 'test-m2b-couple', members: [{ id: SEJUN_ID, ai_usage_agreed_at: AGREED }, { id: SEOYOUNG_ID, ai_usage_agreed_at: AGREED }] },
    guestPurge: COUNTS,
  })
  const media = memoryMedia(tables.data_entries.filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  return { store, media }
}

describe('게스트 글 정리 줄 - 숫자만', () => {
  it('미리 보기 · 발행 직전 기준 문구', () => {
    expect(guestPurgeLine(COUNTS, true)).toBe('게스트 글 정리(미리 보기): 초대 1 · 지울 예정 3 · 남김 2')
    expect(guestPurgeLine(COUNTS, false)).toBe('게스트 글 정리(발행 직전 기준): 초대 1 · 지움 3 · 남김 2')
  })

  it('RPC 반환 읽기: 세 칸 정수만 · 다른 칸은 버림 · 모양이 다르면 던지되 값은 싣지 않음', () => {
    expect(parseGuestPurgeCounts({ invites: 1, purge: 3, keep: 2, nickname: '민수' })).toEqual(COUNTS)
    for (const bad of [null, {}, { invites: 1, purge: '3', keep: 2 }, { invites: 1, purge: -1, keep: 2 }, { invites: 1.5, purge: 0, keep: 0 }]) {
      expect(() => parseGuestPurgeCounts(bad)).toThrow(/^guest_purge_unpublished 반환 모양이 다르다\((invites|purge|keep)\)$/)
    }
  })

  it('정적: 정리 모듈 · 발행 명령에 닉네임 · 글 · 토큰 · 이메일 칸 이름 0', () => {
    for (const f of ['guestPurge.ts', 'publishIssueCli.ts']) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8')
      expect(src).not.toMatch(/nickname|answer_|token|email|invite_id|guest_responses/)
    }
  })
})

describe('발행 명령', () => {
  it('--preview: 발행 0 · 삭제 0(세기만 한 번) · 건수만', async () => {
    const { store, media } = world()
    const { issueId } = await generateSampleIssue({ store, media }, PARAMS)
    store.markRendered(issueId)
    expect(await previewGuestPurge(store, issueId)).toEqual(COUNTS)
    expect(store.publishCalls).toBe(0)
    expect(store.guestPurgeCalls).toBe(1)
    expect(store.issues.find((i) => i.id === issueId)?.published_at).toBeNull()
  })

  it('--preview: 없는 호는 거부(세기 0)', async () => {
    const { store } = world()
    await expect(previewGuestPurge(store, 'no-such-issue')).rejects.toThrow(/없는 호/)
    expect(store.guestPurgeCalls).toBe(0)
  })

  it('기본 실행: 발행 직전에 한 번 세고 발행 · 보고에 건수', async () => {
    const { store, media } = world()
    const { issueId } = await generateSampleIssue({ store, media }, PARAMS)
    store.markRendered(issueId)
    const order: string[] = []
    const count = store.guestPurgeCount.bind(store)
    const publish = store.callPublish.bind(store)
    store.guestPurgeCount = async (id) => { order.push('count'); return count(id) }
    store.callPublish = async (id) => { order.push('publish'); return publish(id) }
    const report = await publishIssue({ store, media }, issueId)
    expect(order).toEqual(['count', 'publish'])
    expect(report.guestPurge).toEqual(COUNTS)
  })

  it('발행 전 확인에서 멈추면(렌더 안 됨) 세기 0 · 발행 0', async () => {
    const { store, media } = world()
    const { issueId } = await generateSampleIssue({ store, media }, PARAMS)
    await expect(publishIssue({ store, media }, issueId)).rejects.toThrow(/렌더되지 않은 호/)
    expect(store.guestPurgeCalls).toBe(0)
    expect(store.publishCalls).toBe(0)
  })
})

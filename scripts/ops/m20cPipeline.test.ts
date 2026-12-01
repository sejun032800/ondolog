/// <reference types="jest" />
/**
 * 2.0-C 호 생성 파이프라인 - 특별 게스트 · 어깨너머 · 협찬(LLM 0)과 "그달에 열리지 않으면 행 0"(R166-2 · 위임 `m20-c` ⓪-c · ⑧).
 * 메모리 저장소 + 합성 데이터셋(`fixtures/m1-month`)에 **합성 게스트 · 집계 · 협찬 행**을 더한다(실제 사람 · 실제 협찬 0 · 네트워크 0 · LLM 0).
 */
import { OverShoulderStoredSchema, SpecialGuestStoredSchema, SponsoredStoredSchema } from '../../src/types/corners/storedContent.ts'
import { COUPLE_ID, FIXTURE_YEAR, SEJUN_ID, SEOYOUNG_ID, buildTables } from './fixtures/m1-month/dataset.ts'
import { generateIssue, type GenerateParams } from './generateIssue.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'

const AGREED = '2026-01-01T00:00:00+09:00'
const Y = FIXTURE_YEAR
const PARAMS: GenerateParams = { coupleId: COUPLE_ID, periodStart: `${Y}-09-01`, periodEndExclusive: `${Y}-10-01`, cadence: 'monthly' }
const couple = {
  id: COUPLE_ID, status: 'active', nickname: 'test-m20c',
  members: [{ id: SEJUN_ID, ai_usage_agreed_at: AGREED }, { id: SEOYOUNG_ID, ai_usage_agreed_at: AGREED }],
}
const minusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * 86400_000).toISOString().slice(0, 10)
/** 9월 27일 = 100일째(기념일 있는 달) · 없으면 9월 = 41 ~ 70일째. */
const START_MILESTONE = minusDays(`${Y}-09-27`, 99)
const START_NONE = minusDays(`${Y}-09-01`, 40)

const resp = (id: string, nickname: string, g1: string | null, a: boolean, b: boolean, at: string, filtered = false) => ({
  id, invite_id: 'inv-1', couple_id: COUPLE_ID, nickname, answer_g1: g1, answer_g2: null, answer_custom: id === 'r-1' ? '축하해요' : null, filtered,
  approved_by_a: a, approved_by_b: b, responded_at: at,
})

function world(o: { milestone: boolean; guests?: boolean; active?: number; cellCouples?: number; sponsor?: boolean }) {
  const base = buildTables()
  const tables: Record<string, readonly Record<string, unknown>[]> = {
    ...base,
    couples: (base.couples as Record<string, unknown>[]).map((c) => ({ ...c, relationship_start_date: o.milestone ? START_MILESTONE : START_NONE })),
    guest_invites: o.guests
      ? [{ id: 'inv-1', couple_id: COUPLE_ID, milestone_type: 'days', milestone_days: 100, milestone_date: `${Y}-09-27`, question_codes: ['G1'], custom_question: '한마디?', created_at: `${Y}-09-21T10:00:00+09:00` },
         // 다른 커플 초대 - 커플 조건으로 걸러진다
         { id: 'inv-x', couple_id: 'other-couple', milestone_type: 'days', milestone_days: 100, milestone_date: `${Y}-09-27`, question_codes: ['G1'], custom_question: null, created_at: `${Y}-09-21T10:00:00+09:00` }]
      : [],
    guest_responses: o.guests
      ? [
          resp('r-1', '회사 동기', ' 처음부터 편해 보였어요 ', true, true, `${Y}-09-22T10:00:00+09:00`),
          resp('r-2', '한쪽만', '한 사람만 고른 글', true, false, `${Y}-09-22T11:00:00+09:00`),
          resp('r-3', '욕', '걸러진 글', true, true, `${Y}-09-22T12:00:00+09:00`, true),
        ]
      : [],
    over_shoulder_cells: o.active === undefined
      ? []
      : [
          { period_month: `${Y}-09-01`, metric: 'active', cell: 'all', couples: o.active, value: null },
          { period_month: `${Y}-09-01`, metric: 'date_photo', cell: 'ratio', couples: o.cellCouples ?? 40, value: 0.5 },
        ],
    sponsor_slots: o.sponsor ? [{ period_month: `${Y}-09-01`, label: '협찬', brand: '시험상점', headline: '시험상점이 이 지면을 함께합니다', body: null, image_path: null }] : [],
  }
  const store = memoryStore({ tables, couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
  const media = memoryMedia((tables.data_entries as Record<string, unknown>[]).filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  return { store, media }
}
const rowOf = (store: ReturnType<typeof world>['store'], t: string) => store.corners.find((c) => c.corner_type === t)

describe('2.0-C 파이프라인', () => {
  it('기념일 달 · 협찬 있음 · 기준선 뒤: 세 코너가 LLM 0으로 실리고 두 사람 모두 고른 글만 · 원문 그대로', async () => {
    const { store, media } = world({ milestone: true, guests: true, active: 150, sponsor: true })
    const report = await generateIssue({ store, media }, PARAMS)
    expect(report.realApiCalls).toBe(0)
    for (const t of ['special_guest', 'over_shoulder', 'sponsored']) expect(report.corners.find((c) => c.cornerType === t)).toMatchObject({ outcome: 'ready', realApiCalls: 0 })
    const g = SpecialGuestStoredSchema.parse(rowOf(store, 'special_guest')?.content)
    expect(g.header).toMatchObject({ cornerName: '특별 게스트', title: '특별 게스트' })
    expect(g.payload.responses).toEqual([{ nickname: '회사 동기', answers: [{ text: ' 처음부터 편해 보였어요 ' }, { text: '축하해요' }] }])
    expect(g.payload.responderCount).toBe(1)
    expect(JSON.stringify(g)).not.toMatch(/한 사람만 고른 글|걸러진 글/)
    const s = SponsoredStoredSchema.parse(rowOf(store, 'sponsored')?.content)
    expect(s.payload.label).toBe('협찬')
    const os = OverShoulderStoredSchema.parse(rowOf(store, 'over_shoulder')?.content)
    expect(os.payload.cells.map((c) => c.valueText)).toEqual(['50%'])
  })

  it('기념일 없는 달 · 협찬 없음 · 기준선 전: 세 코너 모두 행 0(노트 줄 0 - R166-2)', async () => {
    const { store, media } = world({ milestone: false, active: 99 })
    const report = await generateIssue({ store, media }, PARAMS)
    for (const t of ['special_guest', 'over_shoulder', 'sponsored']) {
      expect(rowOf(store, t)).toBeUndefined()
      expect(report.corners.find((c) => c.cornerType === t)).toBeUndefined()
    }
  })

  it('열린 달 재료 없음: 기념일 달 승인 0 · 기준선 뒤 칸 모두 20쌍 미만 → skipped(insufficient_input) · 협찬은 행 0', async () => {
    const { store, media } = world({ milestone: true, guests: false, active: 300, cellCouples: 19 })
    await generateIssue({ store, media }, PARAMS)
    for (const t of ['special_guest', 'over_shoulder']) expect(rowOf(store, t)).toMatchObject({ status: 'skipped', skip_reason: 'insufficient_input' })
    expect(rowOf(store, 'sponsored')).toBeUndefined()
  })
})

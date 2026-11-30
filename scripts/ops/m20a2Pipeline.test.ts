/// <reference types="jest" />
/**
 * 2.0-A2 호 생성 파이프라인 - 연애리그 별지(위임 `m20-a2` ⑧ · 검증). 메모리 저장소 + 합성 데이터셋(`fixtures/m1-month`) + 합성 성격 행
 * (Q1 · Q2 포함 - 실제 사람 0). 실제 모드는 진짜 `createLlmClient`에 가짜 fetch · 시계 - 네트워크 0 · LLM 호출 0.
 */

import * as fs from 'fs'
import * as path from 'path'
import { assembleCornerInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { REQUEST_BODY_KEYS, createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { estimateRequestTokens } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { ISSUE_BUDGET_USD, worstCallCostUsd } from '../../src/engine/corners/llmSafety.ts'
import { LeagueMonthlyStoredSchema, PublicationNoteStoredSchema } from '../../src/types/corners/storedContent.ts'
import { LEAGUE_V0 } from '../../src/engine/leagueSeason.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { COUPLE_ID, FIXTURE_YEAR, SEJUN_ID, SEOYOUNG_ID, buildTables, periodOf } from './fixtures/m1-month/dataset.ts'
import { CORNER_TABLE, LEAGUE_ENTRY, LEAGUE_ENGINE_VERSION, generateIssue, type GenerateParams, type LiveDeps } from './generateIssue.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'
import { sampleLeague } from './sampleOutputs.ts'

const NORM: NormData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/engine/data/norm-synthetic-v3.json'), 'utf8'))
const AGREED = '2026-01-01T00:00:00+09:00'
const PARAMS: GenerateParams = { coupleId: COUPLE_ID, periodStart: `${FIXTURE_YEAR}-09-01`, periodEndExclusive: `${FIXTURE_YEAR}-10-01`, cadence: 'monthly' }
const USAGE = { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 300, cache_read_input_tokens: 400 }
const couple = {
  id: COUPLE_ID,
  status: 'active',
  nickname: 'test-m20a2',
  members: [
    { id: SEJUN_ID, ai_usage_agreed_at: AGREED },
    { id: SEOYOUNG_ID, ai_usage_agreed_at: AGREED },
  ],
}

/** 합성 성격 행 - `quiz`가 false면 Q1 · Q2 칸이 없다(A1 시험 행과 같은 꼴 → 리그만 빠짐). */
function personalityTables(quiz: boolean) {
  const assessment = (id: string, userId: string, over: Record<string, unknown>) => ({
    id,
    user_id: userId,
    seq: 1,
    mbti: 'ENFJ',
    ...(quiz ? { q1: 'A', q2: 'B' } : {}),
    big_o: 60, big_c: 70, big_e: 80, big_a: 50, big_n: 40,
    stern_intimacy: 70, stern_passion: 60, stern_commitment: 80,
    attach_anxiety: 40, attach_avoidance: 30,
    attachment: 'secure',
    enneagram_core: 7,
    engine_version: 'synthetic',
    ...over,
  })
  return {
    personality_assessments: [
      assessment('pa-sejun', SEJUN_ID, {}),
      assessment('pa-seoyoung', SEOYOUNG_ID, { mbti: 'INTP', big_e: 20, big_c: 40, attachment: 'avoidant', attach_avoidance: 75, enneagram_core: 5, ...(quiz ? { q1: 'C', q2: 'A' } : {}) }),
    ],
    personality_profiles: [
      { user_id: SEJUN_ID, active_assessment_id: 'pa-sejun', enneagram_effective: 7, love_type_code: 'AAA', attachment: 'secure' },
      { user_id: SEOYOUNG_ID, active_assessment_id: 'pa-seoyoung', enneagram_effective: 5, love_type_code: 'BBB', attachment: 'avoidant' },
    ],
    love_type_labels: [
      { code: 'AAA', label_ko: '예시 라벨 가' },
      { code: 'BBB', label_ko: '예시 라벨 나' },
    ],
  }
}

function world(quiz = true) {
  const tables = { ...buildTables(), ...personalityTables(quiz) }
  const store = memoryStore({ tables, couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
  const media = memoryMedia(tables.data_entries.filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path}`))
  return { tables, store, media }
}

const DNA_TEXT = JSON.stringify({
  explain: '이번 일치율은 두 분의 성격 검사 결과만으로 냈습니다.',
  attachmentCombo: { headline: '조용함과 다정함의 조합', body: '한 분은 자기 세계를 아끼고 한 분은 마음을 먼저 건넵니다.' },
  strengths: ['두 분 모두 약속을 오래 지키는 편입니다.', '친밀감의 값이 서로 가깝습니다.'],
  complements: ['모이는 쪽과 쉬는 쪽이 번갈아 갑니다.', '말을 꺼내는 속도가 서로 다릅니다.'],
  tryTogether: [],
})
const GUESS_TEXT = JSON.stringify({ line: '그날은 저녁 메뉴 얘기가 오갔습니다' })

/** 3코너 샘플 + 2.0 두 코너 응답 + (리그 변동이 있으면) 리그 응답 - 만들어진 클라이언트 순서. */
async function liveDeps(tables: Record<string, readonly Record<string, unknown>[]>, leagueText: string | null) {
  const assembled = await assembleCornerInput(memoryStore({ tables, couple }).assemblyClient, { coupleId: COUPLE_ID, cadence: 'monthly', period: periodOf() }, 'issue-1')
  const texts = [...CORNER_TABLE.map((e) => JSON.stringify(e.sampleOf(e.inputOf(assembled)))), DNA_TEXT, GUESS_TEXT, ...(leagueText === null ? [] : [leagueText])]
  const bodies: Record<string, unknown>[] = []
  const worst: number[] = []
  let clock = 1_000_000
  let created = 0
  const deps: LiveDeps = {
    now: () => clock,
    seedCoupleIds: new Set([COUPLE_ID]),
    createClient: (config) => {
      const index = created++
      return createLlmClient({
        apiKey: 'fake-key-for-test-only',
        model: config.model,
        beforeAttempt: (request) => {
          worst.push(worstCallCostUsd(config.model, estimateRequestTokens(request, 'high')))
          return config.beforeAttempt(request)
        },
        onResponse: config.onResponse,
        sleepImpl: () => Promise.resolve(),
        nowImpl: () => clock,
        setTimerImpl: () => ({}),
        clearTimerImpl: () => undefined,
        fetchImpl: (async (_url: unknown, init?: RequestInit) => {
          bodies.push(JSON.parse(String(init?.body)))
          clock += 1000
          const body = { content: [{ type: 'text', text: texts[index] }], stop_reason: 'end_turn', usage: USAGE }
          return { ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body } as unknown as Response
        }) as typeof fetch,
      })
    },
  }
  return { deps, bodies, worst, created: () => created }
}

describe('2.0-A2 파이프라인 - 연애리그 별지', () => {
  it('v0(league_v0 · 기본): 샘플 모드 - 변동 해설은 샘플 응답 · OVR 사전값 · 매치 리포트 7 · 발행 노트 재료(주 수만)', async () => {
    const { store, media } = world()
    const report = await generateIssue({ store, media, league: { norm: NORM } }, PARAMS)
    const lg = report.corners.find((c) => c.cornerType === 'league_monthly')
    const content = LeagueMonthlyStoredSchema.parse(store.corners.find((c) => c.corner_type === 'league_monthly')?.content)
    expect(content.payload).toMatchObject({ chatApplied: true, coeffVersion: 'league_v0', normVersion: 'norm-synthetic-v3', publishMode: 'production' })
    expect(content.payload.matchReport.items.map((x) => x.key)).toEqual(['possession', 'shots_on_target', 'pass_accuracy', 'give_take_balance', 'substitution', 'late_night', 'assists'])
    expect(lg).toMatchObject({ outcome: 'ready', realApiCalls: 0, sampleResponses: content.payload.statChanges.length > 0 ? 1 : 0 })
    for (const w of content.payload.weeklyCards) for (const c of w.cards) expect('ovrDelta' in c).toBe(false)
    // 2.0-B(R158-6): 발행 노트 재료는 제 행(`publication_note`)
    const note = PublicationNoteStoredSchema.parse(store.corners.find((c) => c.corner_type === 'publication_note')?.content)
    expect(note.payload.noteMaterials.league).toEqual({ weekCount: content.payload.season.weekCount, chatWeekCount: content.payload.season.chatWeekCount, chatApplied: true })
  })

  it('계수 null(시험 경로 · 관측 끔): 리그 별지는 LLM 0으로 실린다 - 사전값 · 채팅 반영 전', async () => {
    const { store, media } = world()
    const report = await generateIssue({ store, media, league: { norm: NORM, coefficientsForTest: null } }, PARAMS)
    const lg = report.corners.find((c) => c.cornerType === 'league_monthly')
    expect(lg).toMatchObject({ outcome: 'ready', realApiCalls: 0, sampleResponses: 0 })
    const row = store.corners.find((c) => c.corner_type === 'league_monthly')
    expect(row?.engine_version).toBe(LEAGUE_ENGINE_VERSION)
    expect(row?.seq).toBe(7)
    const content = LeagueMonthlyStoredSchema.parse(row?.content)
    expect(content.header).toMatchObject({ cornerName: '연애리그', title: '연애리그' })
    expect(content.payload).toMatchObject({ chatApplied: false, coeffVersion: 'league_prior_only', normVersion: 'norm-synthetic-v3', publishMode: 'production', statChanges: [] })
    expect(content.payload.matchReport.items).toHaveLength(7)
    expect(content.payload.current.cards.map((c) => c.name)).toEqual(['세준', '서영'])
    // 2.0-B(R158-6): 발행 노트 재료는 제 행(`publication_note`)
    const note = PublicationNoteStoredSchema.parse(store.corners.find((c) => c.corner_type === 'publication_note')?.content)
    expect(note.payload.noteMaterials.league).toEqual({ weekCount: content.payload.season.weekCount, chatWeekCount: content.payload.season.chatWeekCount, chatApplied: false })
    expect(report.magazine20?.league).toMatchObject({ status: 'material', chatApplied: false, changes: 0 })
    // 원문 · 메시지 id 0(⑨ 전 - 인용 없음)
    expect(JSON.stringify(content)).not.toMatch(/"messageId":"[^"]/)
  })

  it('Q1 · Q2가 없는 성격 행이면 리그만 빠진다(호출 0) - 두 사람의 결 · 어림짐작은 그대로', async () => {
    const { store, media } = world(false)
    const report = await generateIssue({ store, media, league: { norm: NORM } }, PARAMS)
    expect(report.corners.find((c) => c.cornerType === 'league_monthly')).toMatchObject({ outcome: 'skipped_insufficient_input', realApiCalls: 0 })
    expect(report.corners.find((c) => c.cornerType === 'love_dna')?.outcome).toBe('ready')
    expect(report.magazine20?.league?.status).toBe('no_personality')
  })

  it('규준을 주지 않은 실행(옛 호출)은 리그 행을 만들지 않는다 - 2.0-A1 결과 그대로', async () => {
    const a = world()
    const b = world()
    const ra = await generateIssue({ store: a.store, media: a.media }, PARAMS)
    const rb = await generateIssue({ store: b.store, media: b.media, league: { norm: NORM } }, PARAMS)
    expect(a.store.corners.some((c) => c.corner_type === 'league_monthly')).toBe(false)
    expect(ra.magazine20?.league).toBeNull()
    // 3코너 + 두 사람의 결 · 어림짐작 content는 리그가 있든 없든 같다(회귀 0)
    // 발행 노트 재료 행(2.0-B · R158-6)은 리그 재료 줄이 있어 다르다 - 부록과 같이 뺀다
    const five = (s: typeof a.store) => s.corners.filter((c) => c.corner_type !== 'appendix' && c.corner_type !== 'publication_note' && c.corner_type !== 'league_monthly').map((c) => c.content)
    expect(five(a.store)).toEqual(five(b.store))
    expect(ra.corners.slice(0, 5)).toEqual(rb.corners.slice(0, 5))
  })

  it('관측을 켠 v0 안(시험 전용 주입): 변동 해설 LLM 1회 · 요청 본문 4키 · CostMeter 최악 계산에 변동 해설이 든다', async () => {
    const { store, media, tables } = world()
    // 리그 응답 = 샘플(사실 문장 · 인용 0) - 입력은 생성 중에 정해지므로 같은 엔진 · 같은 입력으로 미리 만든다
    const dry = world()
    await generateIssue({ store: dry.store, media: dry.media, league: { norm: NORM, coefficientsForTest: LEAGUE_V0 } }, PARAMS)
    const dryLeague = LeagueMonthlyStoredSchema.parse(dry.store.corners.find((c) => c.corner_type === 'league_monthly')?.content)
    expect(dryLeague.payload.statChanges.length).toBeGreaterThan(0)
    const leagueText = JSON.stringify({ changes: dryLeague.payload.statChanges.map((c) => ({ key: `${c.side}.${c.stat}`, explanation: c.explanation, excerpt: null })) })

    const live = await liveDeps(tables, leagueText)
    const report = await generateIssue({ store, media, live: live.deps, league: { norm: NORM, coefficientsForTest: LEAGUE_V0 } }, { ...PARAMS, mode: 'live' })
    expect(report.corners.map((c) => [c.cornerType, c.outcome, c.realApiCalls])).toEqual([
      ['date_archive', 'ready', 1],
      ['sweet_words', 'ready', 1],
      ['this_month', 'ready', 1],
      ['love_dna', 'ready', 1],
      ['rough_guess', 'ready', 1],
      ['offline_setlog', 'skipped_insufficient_input', 0],
      ['couple_interview', 'skipped_insufficient_input', 0],
      ['appendix', 'ready', 0],
      ['photo_break', 'ready', 0],
      ['next_month', 'ready', 0],
      ['colophon', 'ready', 0],
      ['publication_note', 'ready', 0],
      ['league_monthly', 'ready', 1],
    ])
    expect(live.bodies).toHaveLength(6)
    for (const b of live.bodies) expect(Object.keys(b).sort()).toEqual([...REQUEST_BODY_KEYS].sort())
    expect(live.worst).toHaveLength(6)   // CostMeter: 시도 직전 최악 비용 - 변동 해설 포함
    expect(report.costUsd).toBeLessThan(ISSUE_BUDGET_USD)
    const saved = LeagueMonthlyStoredSchema.parse(store.corners.find((c) => c.corner_type === 'league_monthly')?.content)
    expect(saved.payload.chatApplied).toBe(true)
    expect(saved.payload.coeffVersion).toBe('league_v0')
    expect(saved.payload.statChanges.map((c) => c.explanation)).toEqual(dryLeague.payload.statChanges.map((c) => c.explanation))
    // 변동 해설 요청의 스탯 이름에 "질투" · "집착" 0
    expect(JSON.stringify(live.bodies[5])).not.toMatch(/질투|집착|신경성/)
  })

  it('리그 엔트리 · 샘플 응답', () => {
    expect(LEAGUE_ENTRY.kind).toBe('league_monthly')
    expect(sampleLeague({ facts: null, changes: [] })).toEqual({ changes: [] })
  })
})

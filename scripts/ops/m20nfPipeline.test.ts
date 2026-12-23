/// <reference types="jest" />
/**
 * 2.0-NF ②(위임 `m20-nf`) 호 생성 파이프라인 - 새 필드가 저장 꼴에 담기고 **LLM 요청에는 한 글자도 더해지지 않는다**(R199-11 · R201-2).
 * 메모리 저장소 + 합성 데이터. 진짜 `createLlmClient`에 가짜 fetch - 네트워크 0 · 실제 호출 0.
 */
import { assembleCornerInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { ColophonStoredSchema, LoveDnaStoredSchema, OfflineSetlogStoredSchema, SpecialGuestStoredSchema, SponsoredStoredSchema } from '../../src/types/corners/storedContent.ts'
import { COUPLE_ID, FIXTURE_YEAR as Y, SEJUN_ID, SEOYOUNG_ID, buildTables, periodOf } from './fixtures/m1-month/dataset.ts'
import { CORNER_TABLE, generateIssue, type GenerateParams, type LiveDeps } from './generateIssue.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'

type Row = Record<string, unknown>
const AGREED = '2026-01-01T00:00:00+09:00'
const PARAMS: GenerateParams = { coupleId: COUPLE_ID, periodStart: `${Y}-09-01`, periodEndExclusive: `${Y}-10-01`, cadence: 'monthly', mode: 'live' }
const couple = { id: COUPLE_ID, status: 'active', nickname: 'test-m20nf', members: [{ id: SEJUN_ID, ai_usage_agreed_at: AGREED }, { id: SEOYOUNG_ID, ai_usage_agreed_at: AGREED }] }
const START = new Date(Date.parse(`${Y}-09-27T00:00:00Z`) - 99 * 86400_000).toISOString().slice(0, 10)

/** 어떤 요청에도 나오면 안 되는 글자(지인이 남긴 것 · 이름표 · 장소 · 협찬). */
const SECRET = { nick: '표식닉네임', rel: '표식관계', text: '표식게스트글', cheer: '표식응원', side: '표식편이름', roman: 'Markroman', place: '표식장소', stmt: '표식문장', ad: '표식상점' }

function assessment(id: string, userId: string, over: Row): Row {
  return { id, user_id: userId, seq: 1, mbti: 'ENFJ', big_o: 60, big_c: 70, big_e: 80, big_a: 50, big_n: 40, stern_intimacy: 70, stern_passion: 60, stern_commitment: 80,
    attach_anxiety: 40, attach_avoidance: 30, attachment: 'secure', enneagram_core: 2, engine_version: 'synthetic', ...over }
}

function world(filled: boolean) {
  const base = buildTables() as unknown as Record<string, Row[]>
  const entry = (id: string, author: string, h: string, place: string | null): Row => ({
    id, couple_id: COUPLE_ID, author_id: author, entry_type: 'setlog', storage_path: `${COUPLE_ID}/${id}/o.jpg`, width: 900, height: 1200, text_content: '하루 한 문장', lat: null, lng: null,
    date_id: null, date_stop_id: null, captured_at: `${Y}-09-17T${h}:00+09:00`, created_at: `${Y}-09-17T${h}:00+09:00`, deleted_at: null, access_locked: false, place_name: filled ? place : null,
  })
  const part = (id: string, reply: string, p: string, position: number | null, body: string | null, ok = true): Row => ({ id, reply_id: reply, couple_id: COUPLE_ID, part: p, position, body, approved_by_a: true, approved_by_b: ok })
  const reply = (id: string, nickname: string, at: string): Row => ({ id, invite_id: 'inv-s', couple_id: COUPLE_ID, nickname, relation: SECRET.rel, filtered: false, responded_at: `${Y}-09-2${at}:00+00:00` })
  const slot = (n: number, brand: string): Row => ({ period_month: `${Y}-09-01`, slot_no: n, label: '협찬', brand, headline: `${brand} 문구`, body: null, image_path: null, name_en: 'Shop', category: '꽃집', area: '망원', benefit: '첫 주문 10%', logo_path: `sponsor/${Y}-09/logo${n}.svg`, word_en: 'Bloom' })
  const tables: Record<string, Row[]> = {
    ...base,
    couples: base.couples.map((c) => ({ ...c, relationship_start_date: START })),
    profiles: base.profiles.map((p, i) => (filled ? { ...p, side_label: i === 0 ? SECRET.side : null, roman_name: SECRET.roman, gender: i === 0 ? 'male' : 'other' } : p)),
    data_entries: [...base.data_entries, entry('sl-1', SEJUN_ID, '08:20', SECRET.place), entry('sl-2', SEOYOUNG_ID, '09:10', null)],
    personality_assessments: [assessment('pa-1', SEJUN_ID, {}), assessment('pa-2', SEOYOUNG_ID, { mbti: 'INTP', big_e: 20, attachment: 'avoidant', enneagram_core: 5 })],
    personality_profiles: [
      { user_id: SEJUN_ID, active_assessment_id: 'pa-1', enneagram_effective: 2, love_type_code: 'AAA', attachment: 'secure' },
      { user_id: SEOYOUNG_ID, active_assessment_id: 'pa-2', enneagram_effective: 5, love_type_code: 'BBB', attachment: 'avoidant' },
    ],
    love_type_labels: [{ code: 'AAA', label_ko: '예시 라벨 가' }, { code: 'BBB', label_ko: '예시 라벨 나' }],
    guest_invites: filled
      ? [{ id: 'inv-s', couple_id: COUPLE_ID, form: 'statement', milestone_type: 'days', milestone_days: 100, milestone_date: `${Y}-09-27`, question_codes: [], custom_question: null, created_at: `${Y}-09-21T10:00:00+09:00`,
          statement_a: 'A01', statement_b: 'B01', statement_b_who: 'b', statement_c: 'C01', statement_a_text: `${SECRET.stmt} 가다.`, statement_b_text: `${SECRET.stmt} 서영이다.`, statement_c_text: `${SECRET.stmt} 다다.` }]
      : [],
    guest_responses: [],
    // 넣은 차례를 일부러 섞는다 - 보낸 차례(같은 시각이면 id)로 실려야 한다
    guest_replies: filled ? [reply('r3', '셋째', '4T10:00'), reply('r2', `${SECRET.nick}`, '3T10:00'), reply('r1', '첫째', '3T10:00')] : [],
    guest_reply_parts: filled
      ? [part('p5', 'r3', 'A', 6, null), part('p1', 'r1', 'A', 5, SECRET.text), part('p2', 'r1', 'B', 1, '한쪽만 고른 글', false), part('p3', 'r2', 'A', 0, '글'), part('p4', 'r2', 'cheer', null, SECRET.cheer)]
      : [],
    over_shoulder_cells: [],
    sponsor_slots: filled ? [slot(2, '둘째상점'), slot(1, SECRET.ad)] : [],
  }
  const store = memoryStore({ tables, couple, llmProvider: { provider: 'anthropic', model: 'claude-sonnet-5-5' } })
  const media = memoryMedia(tables.data_entries.filter((e) => typeof e.storage_path === 'string').map((e) => `${ENTRIES_BUCKET}/${e.storage_path as string}`))
  return { tables, store, media }
}

const DNA_TEXT = JSON.stringify({
  explain: '이번 일치율은 두 사람의 성격 검사와 대화의 결로 냈습니다.', attachmentCombo: { body: '한 사람은 자기 세계를 아끼고 한 사람은 마음을 먼저 건넵니다.' },
  strengths: ['두 사람 모두 약속을 오래 지키는 편입니다.', '친밀감의 값이 서로 가깝습니다.'], complements: ['모이는 쪽과 쉬는 쪽이 번갈아 갑니다.', '말을 꺼내는 속도가 서로 다릅니다.'], tryTogether: [],
})

async function run(filled: boolean) {
  const { tables, store, media } = world(filled)
  const assembled = await assembleCornerInput(memoryStore({ tables, couple }).assemblyClient, { coupleId: COUPLE_ID, cadence: 'monthly', period: periodOf() }, 'issue-1')
  const texts = [...CORNER_TABLE.map((e) => JSON.stringify(e.sampleOf(e.inputOf(assembled)))), DNA_TEXT, JSON.stringify({ line: '그날은 저녁 메뉴 얘기가 오갔습니다' })]
  const bodies: string[] = []
  let clock = 1_000_000
  let created = 0
  const live: LiveDeps = {
    now: () => clock,
    seedCoupleIds: new Set([COUPLE_ID]),
    createClient: (config) => {
      const index = created++
      return createLlmClient({
        apiKey: 'fake-key-for-test-only', model: config.model, beforeAttempt: config.beforeAttempt, onResponse: config.onResponse,
        sleepImpl: () => Promise.resolve(), nowImpl: () => clock, setTimerImpl: () => ({}), clearTimerImpl: () => undefined,
        fetchImpl: (async (_url: unknown, init?: RequestInit) => {
          bodies.push(String(init?.body))
          clock += 1000
          const body = { content: [{ type: 'text', text: texts[index] }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }
          return { ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body } as unknown as Response
        }) as typeof fetch,
      })
    },
  }
  const report = await generateIssue({ store, media, live }, PARAMS)
  const content = (t: string) => store.corners.find((c) => c.corner_type === t)?.content
  return { report, bodies, content }
}

describe('2.0-NF 파이프라인', () => {
  it('새 필드가 가득한 달과 빈 달의 LLM 요청이 바이트까지 같다 · 지인 글 · 이름표 · 장소 · 새 숫자 칸 0', async () => {
    const [on, off] = [await run(true), await run(false)]
    expect(on.bodies).toHaveLength(5)
    expect(on.bodies).toEqual(off.bodies)
    for (const b of on.bodies) {
      for (const s of Object.values(SECRET)) expect(b).not.toContain(s)
      expect(b).not.toMatch(/chatDeltaParts|replyWeekly|replyMedian|initiation|gender|sideLabel|romanName/)
    }
  }, 60_000)

  it('저장 꼴: 보낸 차례 · 승인된 묶음만 · 장소 · 이름표 · 자리 순서 · 1번 값 · 대화 칸', async () => {
    const { report, content } = await run(true)
    for (const t of ['love_dna', 'offline_setlog', 'special_guest', 'sponsored', 'colophon']) expect(report.corners.find((c) => c.cornerType === t)).toMatchObject({ outcome: 'ready' })
    const g = SpecialGuestStoredSchema.parse(content('special_guest')).payload
    expect(g.responses.map((r) => [r.nickname, r.answers])).toEqual([['첫째', [{ text: SECRET.text, position: 5 }]], [SECRET.nick, [{ text: '글', position: 0 }]], ['셋째', [{ text: '', position: 6 }]]])
    expect(g.questions).toEqual([{ ref: 'a', text: `${SECRET.stmt} 가다.`, seq: 1, statement: `${SECRET.stmt} 가다.` }])
    expect(g.cheers).toEqual([{ message: SECRET.cheer, author: `${SECRET.rel} ${SECRET.nick}` }])
    expect(JSON.stringify(g)).not.toContain('한쪽만 고른 글')
    const s = OfflineSetlogStoredSchema.parse(content('offline_setlog')).payload
    expect(s.columns.map((c) => c.entries.map((e) => e.placeName ?? null))).toEqual([[SECRET.place], [null]])
    expect(ColophonStoredSchema.parse(content('colophon')).payload.colophon.people).toEqual([
      { name: '세준', sideLabel: SECRET.side, romanName: SECRET.roman, gender: 'male' }, { name: '서영', romanName: SECRET.roman },
    ])
    const ad = SponsoredStoredSchema.parse(content('sponsored')).payload
    expect(ad).toMatchObject({ brand: SECRET.ad, headline: `${SECRET.ad} 문구`, image: null })
    expect(ad.sponsors?.map((x) => [x.slotNo, x.name, x.logo?.path])).toEqual([[1, SECRET.ad, `sponsor/${Y}-09/logo1.svg`], [2, '둘째상점', `sponsor/${Y}-09/logo2.svg`]])
    const d = LoveDnaStoredSchema.parse(content('love_dna')).payload
    expect((d.score.chatDeltaParts?.reply ?? NaN) + (d.score.chatDeltaParts?.balance ?? NaN)).toBe(d.score.chatDelta)
    expect((d.chat?.initiation.a ?? 0) + (d.chat?.initiation.b ?? 0)).toBe(100)
    expect(d.chat?.replyWeekly.length).toBeGreaterThanOrEqual(4)
    expect((d.chat?.received?.a ?? NaN) + (d.chat?.received?.b ?? NaN)).toBe(100)
  }, 60_000)

  it('적은 값이 없는 달에는 새 칸도 없다', async () => {
    const { content } = await run(false)
    expect(content('sponsored')).toBeUndefined()
    expect(ColophonStoredSchema.parse(content('colophon')).payload.colophon).not.toHaveProperty('people')
    expect(JSON.stringify(content('offline_setlog'))).not.toContain('placeName')
  }, 60_000)
})

/// <reference types="jest" />
/**
 * I2 다 ① - 읽힐 사진 고르기 · 사본 · 사진이 든 요청(위임 `phase-7/m20-i2c-dispatch-photo-reading.md`). 지어낸 12월 재료 + 지어낸 바이트.
 * 네트워크 0 · LLM 0 · 파이썬 0(명령 자체는 `render/tests/test_i2c_photo_copy.py`).
 */
import { assembleIssueExtras } from '../../supabase/functions/_shared/extrasAssembly.ts'
import { assembleCornerInput, type AssembledInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { createLlmClient, InvalidLlmRequestError, type LlmResponseInfo } from '../../supabase/functions/_shared/llmClient.ts'
import type { LlmRequest } from '../../supabase/functions/_shared/llmRequest.ts'
import { ENTRIES_BUCKET } from '../../supabase/functions/_shared/mediaPath.ts'
import { assembleParticipation } from '../../supabase/functions/_shared/participationAssembly.ts'
import { estimateRequestTokens, imageTokens } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { PHOTO_READ_MAX, pickPhotosToRead, type PhotoReadSource } from '../../src/engine/corners/photoReadPick.ts'
import { INTERVIEW_V0 } from '../../src/engine/interviewRounds.ts'
import { chooseSetlogDay } from '../../src/engine/setlogDay.ts'
import { DEC_RAW, buildDecTables } from './fixtures/dec2026/tables.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from './fixtures/m1-month/dataset.ts'
import { memoryMedia, memoryStore } from './opsMemoryStore.ts'
import { jpegSize, makePhotoCopies, type RunPhotoCopy } from './photoCopy.ts'
import { orderForPicking } from './photoStage.ts'
import { processCornerResponse } from '../../supabase/functions/_shared/cornerPipeline.ts'
import { sweetWordsModule } from '../../supabase/functions/_shared/corners/sweetWords.ts'
import { CHAT_MESSAGES, MONTHLY_CONTEXT } from '../../supabase/functions/_shared/testFixtures/cornerFixtures.ts'
import type { PhotoNote } from '../../src/engine/corners/photoNote.ts'

const context = { coupleId: COUPLE_ID, cadence: 'monthly' as const, period: { start: new Date('2026-12-01T00:00:00+09:00'), end: new Date('2027-01-01T00:00:00+09:00') } }
const couple = { id: COUPLE_ID, status: 'active', nickname: 'test-i2c', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: null })) }
type Tables = ReturnType<typeof buildDecTables>

async function sourceOf(change: (t: Tables) => Tables = (t) => t): Promise<PhotoReadSource & { readonly assembled: AssembledInput }> {
  const store = memoryStore({ tables: change(buildDecTables()), couple })
  const assembled = await assembleCornerInput(store.assemblyClient, context, 'issue-1')
  const extras = await assembleIssueExtras(store.assemblyClient, context, assembled.photos.map((p) => p.id))
  const { setlog } = await assembleParticipation(store.assemblyClient, context, 'issue-1', INTERVIEW_V0.carryoverIssues)
  const day = chooseSetlogDay({ entries: setlog, people: extras.people as [string, string], names: extras.names as [string, string] })
  return { assembled, dates: assembled.dates, photos: assembled.photos, setlog: day?.columns.flatMap((c) => c.entries) ?? [] }
}
/** 재료의 사진 번호로 - 각자의 하루는 기록의 id가 사진의 id와 다르다. */
const photoNo = (ids: readonly string[]): string[] => ids.map((id) => DEC_RAW.setlog.find((s) => s.id === id)?.photoId ?? id)
const p = (...n: number[]): string[] => n.map((x) => `p${String(x).padStart(2, '0')}`)

describe('사진 고르기', () => {
  it('12월 재료에서 정확히 40장 - 대표 데이트 → 지면에 실릴 하루 → 정류장마다 한 장 → 남은 사진', async () => {
    const s = await sourceOf()
    expect(photoNo(pickPhotosToRead(s))).toEqual([
      ...p(4, 5, 6, 7, 8, 9),
      ...p(37, 41, 38, 42, 39, 43, 40),
      ...p(1, 2, 10, 12, 14, 15, 17, 18, 20, 21, 22, 23, 24, 25, 26, 27, 29, 30, 31, 32),
      ...p(3, 11, 13, 16, 19, 28, 33),
    ])
    // 묶이지 않은 25일 사진은 이달의 사진 목록에는 있다 - 목록을 그대로 쓰지 않았다는 뜻이다
    expect(s.assembled.photos.map((x) => x.id)).toContain('p34')
  })

  it('입력의 차례를 섞어도 같다', async () => {
    const s = await sourceOf()
    const flip = <T>(xs: readonly T[]): T[] => [...xs].reverse()
    const mixed: PhotoReadSource = { dates: flip(s.dates).map((d) => ({ ...d, source: { ...d.source, stops: flip(d.source.stops).map((x) => ({ ...x, photos: flip(x.photos) })) } })), photos: flip(s.photos), setlog: flip(s.setlog) }
    expect(pickPhotosToRead(mixed)).toEqual(pickPhotosToRead(s))
  })

  it('데이트에 붙었어도 지난달에 찍은 사진 · 지운 사진 · 스토리에서 온 사진 · 지난 데이트의 사진은 0 · 40장을 넘지 않는다', async () => {
    const s = await sourceOf((t) => ({
      ...t,
      stories: [{ id: 'st1', couple_id: COUPLE_ID, archived_entry_id: 'p05' }],
      data_entries: [
        ...t.data_entries.map((e) => (e.id === 'p04' ? { ...e, captured_at: '2026-11-30T23:59:00+09:00' } : e.id === 'p06' ? { ...e, deleted_at: '2026-12-31T00:00:00+09:00' } : e)),
        ...Array.from({ length: 60 }, (_, i) => ({ ...(t.data_entries.find((e) => e.id === 'p31') as object), id: `x${i}`, storage_path: `${COUPLE_ID}/x${i}.jpg` })),
      ],
    }))
    const ids = pickPhotosToRead(s)
    expect(ids).toHaveLength(PHOTO_READ_MAX)
    for (const gone of ['p04', 'p05', 'p06', 'p34']) expect(ids).not.toContain(gone)

    const recalled = await sourceOf((t) => ({ ...t, dates: t.dates.filter((d) => String(d.date_on) < '2026-12' || d.id === 'd30') }))
    const wide = { ...recalled, dates: [...recalled.dates, { ...recalled.dates[0], id: 'old', recalled: true }], setlog: [] }
    expect(photoNo(pickPhotosToRead(wide)).sort()).toEqual(p(31, 32, 33))
  })

  it('0장인 달 · 정류장에 묶지 않은 데이트 사진은 맨 뒤', async () => {
    expect(pickPhotosToRead({ dates: [], photos: [], setlog: [] })).toEqual([])
    const s = await sourceOf((t) => ({ ...t, data_entries: t.data_entries.map((e) => (e.id === 'p04' ? { ...e, date_stop_id: null } : e)) }))
    expect(photoNo(pickPhotosToRead(s)).at(-1)).toBe('p04')
  })
})

/** 크기만 적힌 JPEG 머리(APP0 + SOF0). */
const head = (width: number, height: number): Uint8Array =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])

describe('사본', () => {
  const at = (id: string): string => `${ENTRIES_BUCKET}/${COUPLE_ID}/${id}.jpg`
  const world = (run: RunPhotoCopy) => {
    const media = memoryMedia([at('p01'), at('p02'), at('p04')])
    media.bytes.set(at('p01'), Uint8Array.of(1)).set(at('p02'), Uint8Array.of(2)).set(at('p04'), Uint8Array.of(4))
    return { media, deps: { store: memoryStore({ tables: buildDecTables(), couple }), media, run } }
  }

  it('열지 못하는 사진과 사라진 원본만 빼고 이어 간다 · 저장소에 쓰는 것 0', async () => {
    const { media, deps } = world(async (b) => (b[0] === 2 ? { code: 3, stdout: new Uint8Array() } : { code: 0, stdout: head(750, 1000) }))
    const before = [...media.objects]
    const r = await makePhotoCopies(deps, COUPLE_ID, ['p01', 'p02', 'p03', 'p04', 'no-such-entry'])
    expect(r.copies.map(({ id, width, height }) => [id, width, height])).toEqual([['p01', 750, 1000], ['p04', 750, 1000]])
    expect(r.skipped).toEqual({ missing: 2, unreadable: 1 })
    expect([[...media.objects], media.copies]).toEqual([before, []])
  })

  it('명령이 돌지 못하거나 이상한 것을 내면 멈춘다 - 오류에 사진의 id나 낸 글이 없다', async () => {
    for (const bad of [{ code: 4, stdout: new Uint8Array() }, { code: 0, stdout: new TextEncoder().encode('비밀') }, { code: 0, stdout: head(1001, 750) }]) {
      const error = await makePhotoCopies(world(async () => bad).deps, COUPLE_ID, ['p01']).catch((e: Error) => e)
      expect(String(error)).toMatch(/사진 사본 명령이 제대로 돌지 않았다 \(끝 코드 \d\)$/)
    }
  })

  it('JPEG의 크기', () => {
    expect([jpegSize(head(640, 480)), jpegSize(new Uint8Array()), jpegSize(Uint8Array.of(0xff, 0xd8, 0xff))]).toEqual([{ width: 640, height: 480 }, null, null])
  })
})

describe('사진이 든 요청', () => {
  const jpeg = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) & 255)
  const withPhoto: LlmRequest = { system: [{ text: '규칙' }], user: [{ text: '사진 1 (750x1000)', image: { jpeg, width: 750, height: 1000 } }, { text: '답한다' }] }
  async function send(request: LlmRequest, reply: () => Promise<Response>, model = 'claude-sonnet-5-6') {
    const calls: { url: string; body: string }[] = []
    const infos: LlmResponseInfo[] = []
    const client = createLlmClient({
      apiKey: 'k', model, sleepImpl: async () => undefined, setTimerImpl: () => 0, clearTimerImpl: () => undefined, onResponse: (i) => infos.push(i),
      fetchImpl: (async (url: unknown, init?: RequestInit) => { calls.push({ url: String(url), body: String(init?.body) }); return reply() }) as typeof fetch,
    })
    return { result: await client.call(request), calls, infos }
  }
  const reply = (status: number, body: unknown) => async (): Promise<Response> => ({ ok: status < 300, status, text: async () => JSON.stringify(body), json: async () => body }) as unknown as Response
  const done = reply(200, { content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn' })

  it('번호 글 바로 뒤에 사진을 요청 안에 담는다 · Files API 0', async () => {
    const { calls } = await send(withPhoto, done)
    expect(calls.map((c) => c.url)).toEqual(['https://api.anthropic.com/v1/messages'])
    expect(calls[0].body).not.toMatch(/file_id|"file"|"url"/)
    expect(JSON.parse(calls[0].body).messages).toEqual([{ role: 'user', content: [
      { type: 'text', text: '사진 1 (750x1000)' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(jpeg).toString('base64') } },
      { type: 'text', text: '답한다' },
    ] }])
  })

  it('다른 모델 · system의 사진 · 캐시 표시 · 빈 사진은 보내기 전에 던진다', async () => {
    const image = { jpeg, width: 1, height: 1 }
    for (const model of ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-opus-5-6']) await expect(send(withPhoto, done, model)).rejects.toBeInstanceOf(InvalidLlmRequestError)
    for (const bad of [{ system: [{ text: 'a', image }], user: [{ text: 'b' }] }, { system: [], user: [{ text: 'b', image, cacheBreakpoint: true as const }] }, { system: [], user: [{ text: 'b', image: { ...image, jpeg: new Uint8Array() } }] }]) {
      await expect(send(bad, done)).rejects.toBeInstanceOf(InvalidLlmRequestError)
    }
  })

  it('오류에는 종류와 HTTP 상태만 - 사진 자료와 설명이 든 서버의 문장과 예외의 글이 남지 않는다', async () => {
    const leak = `see: 탁자 위에 놓인 유리컵 ${Buffer.from(jpeg).toString('base64').slice(0, 60)}`
    const results = [
      await send(withPhoto, reply(400, { error: { type: 'invalid_request_error', message: leak } })),
      await send(withPhoto, async () => { throw new Error(leak) }),
      await send(withPhoto, async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError(leak) } }) as unknown as Response),
      await send(withPhoto, reply(200, { content: [{ type: 'text', text: leak }], stop_reason: leak })),
    ]
    expect(results.map((r) => (r.result.ok ? '' : r.result.detail))).toEqual(['HTTP 400', '통신 오류', '통신 오류', '멈춤 이유: 모르는 값'])
    // 사진은 없고 설명만 든 요청(글쓰기 · 교정)도 같다. 표시는 보내지 않는다
    const about = await send({ system: [], user: [{ text: leak }], aboutPhotos: true }, reply(400, { error: { type: 'invalid_request_error', message: leak } }))
    expect(about.result).toMatchObject({ detail: 'HTTP 400' })
    expect(about.calls[0].body).not.toContain('aboutPhotos')
    // 글만 있는 요청의 상세는 지금 그대로다
    const plain = await send({ system: [], user: [{ text: 'a' }] }, reply(400, { error: { type: 'invalid_request_error', message: 'bad' } }))
    expect(plain.result).toMatchObject({ detail: 'HTTP 400: invalid_request_error: bad' })
  })

  it('사진의 토큰을 어림에 더한다 - 글만 있으면 그대로', () => {
    expect([imageTokens({ width: 750, height: 1000 }), imageTokens({ width: 1000, height: 750 }), imageTokens({ width: 1, height: 28 })]).toEqual([972, 972, 1])
    const textOnly = { ...withPhoto, user: withPhoto.user.map(({ text }) => ({ text })) }
    for (const band of ['low', 'mid', 'high'] as const) expect(estimateRequestTokens(withPhoto, band) - estimateRequestTokens(textOnly, band)).toBe(972)
  })
})

it('온도록이 고르는 자리 - skip이 있으면 쓰지 않고, 셋 이상이거나 모르면 맨 뒤 · 읽지 못한 사진은 쓸 수 있다', () => {
  const n = (over: Partial<PhotoNote>): PhotoNote => ({ kind: 'view', people: 0, subject: null, faces: [], writing: [], skip: null, ...over })
  const notes: Record<string, PhotoNote> = { cover: n({ skip: 'document' }), many: n({ people: 3 }), unknown: n({ people: null }), two: n({ people: 2 }), view: n({}) }
  expect(orderForPicking(['cover', 'many', 'unknown', 'two', 'unread', 'view'], (id) => notes[id])).toEqual(['two', 'unread', 'view', 'many', 'unknown'])
})

it('응답 검증이 실패한 상세에 응답의 글이 없다', () => {
  const secret = '탁자 위에 놓인 유리컵'
  const check = (raw: string): string => {
    const r = processCornerResponse(sweetWordsModule, raw, { warmthIndex: null, messages: CHAT_MESSAGES }, MONTHLY_CONTEXT)
    if (r.ok) throw new Error('통과하면 안 된다')
    return r.detail
  }
  const main = [{ context: 'c', turns: [{ messageId: secret }], conflict: false }]
  const details = [
    check(`${secret} {`), check(JSON.stringify({ kind: secret })), check(JSON.stringify({ kind: 'excerpts', main, sub: [] })), check(JSON.stringify({ kind: 'excerpts', main: secret, sub: [], [secret]: 1 })),
    check(JSON.stringify({ kind: 'excerpts', main: [], sub: [], [`rating ${secret}`]: { rating: secret } })),
  ]
  expect(details.join('\n')).not.toMatch(/탁자|유리컵/)
  expect(details.every((d) => d.length > 0)).toBe(true)
})

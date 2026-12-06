/**
 * @jest-environment node
 *
 * 2.0-C (위임 `m20-c` ① · ROADMAP R164-7 · R165-5 C1 ~ C10) 로컬 시험: 게스트 2표 RLS · 받기 · 승인 · 무효화 · 어깨너머 집계 · 협찬 칸 · 알림 3종 · 해제 경로.
 * supabase/migrations/ 전체를 PGlite에 적용(원격 0 - `scripts/db/pgliteMigrations.ts`). anon · authenticated 는 `set role` + request.jwt.claim.sub 로 흉내 낸다.
 * pg_net · Vault 는 이 시험 안에서만 스텁(net.http_post = 호출을 표에 적기만). **해제 · 보관 함수는 부르지 않는다**(정의만 본다 - R34-3).
 */
import { closeAllServers, createMigratedDb, listMigrationFiles, type PgClient } from '../../scripts/db/pgliteMigrations'
import { GUEST_BLOCKED_WORDS, guestExpiresAt, guestTextFiltered } from '../../src/engine/guest20c'
import fs from 'fs'
import path from 'path'

// D2 A5: 시험 하나 = 단독 최대 0.1초인데 CPU 부하 아래(전체 jest + 코어 18개 부하) 5초 기본 한도 초과 재현 1/4.
// 한도를 넘긴 시험 본문은 jest가 멈추지 않고 뒤에서 계속 돌아, 다음 시험의 질의가 그 시험의 `set role`(anon · authenticated) 아래에서 실행된다
// → 이어지는 9건이 "permission denied for schema auth / net"으로 같이 실패. 원인 = 시간 한도. 이 파일만 한도를 둔다(beforeAll 180초와 같은 결).
jest.setTimeout(60_000)

let db: PgClient
let n = 0
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const one = async (s: string, p?: unknown[]): Promise<Row> => (await db.query<Row>(s, p)).rows[0]
const rows = async (s: string, p?: unknown[]): Promise<Row[]> => (await db.query<Row>(s, p)).rows
const q = (s: string) => `'${s.replace(/'/g, "''")}'`
const CR = String.fromCharCode(13)
const MIGRATION = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20261201120000_m20c_outside.sql'), 'utf8').split(CR).join('')

async function user(name?: string): Promise<string> {
  n++
  const id = (await one(`insert into auth.users(email) values ($1) returning id`, [`gc${n}@x.test`])).id as string
  await db.query(`insert into profiles(id,display_name,gender,birth_date,terms_agreed_at,privacy_agreed_at) values ($1,$2,'other','2000-01-01',now(),now())`, [id, name ?? 'P' + n])
  return id
}
/** 이번 달(KST) 1일이 100일째가 되게(= 기념일 있는 달). start = null이면 기념일 없음. */
async function couple(a: string, b: string | null, opts: { status?: string; milestone?: boolean } = {}): Promise<string> {
  const start = opts.milestone === false
    ? `(date_trunc('month', now() at time zone 'Asia/Seoul')::date - 49)`   // 이번 달 = 50 ~ 80일째 → 100 · 365 없음
    : `(date_trunc('month', now() at time zone 'Asia/Seoul')::date - 99)`   // 1일 = 100일째
  return (await one(
    `insert into couples(user_a_id,user_b_id,invite_code,status,relationship_start_date,start_date_set_by) values ($1,$2,$3,$4::couple_status, ${start}, $1) returning id`,
    [a, b, 'G' + String(++n).padStart(7, '0'), opts.status ?? 'active'],
  )).id as string
}
async function withRole<T>(role: 'authenticated' | 'anon', uid: string | null, f: () => Promise<T>): Promise<T> {
  await db.query(`set role ${role}`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try {
    return await f()
  } finally {
    await db.query(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
/** 한 문장 - 'ok:행수' 또는 SQLSTATE. */
const as = (uid: string, stmt: string) => withRole('authenticated', uid, async () => (await one(`select public.t_try($1) as r`, [stmt])).r as string)
const asAnon = (stmt: string) => withRole('anon', null, async () => (await one(`select public.t_try($1) as r`, [stmt])).r as string)
const readAs = (uid: string, sql: string) => withRole('authenticated', uid, () => rows(sql))
const anonReceive = (token: string | null, sub?: unknown) =>
  withRole('anon', null, async () => {
    try {
      return (await one(`select public.fn_guest_receive($1, $2::jsonb) as r`, [token, sub === undefined ? null : JSON.stringify(sub)])).r as Row
    } catch {
      return null
    }
  }).then(async (r) => r ?? { error: await asAnon(`select public.fn_guest_receive(${token === null ? 'null' : q(token)}, ${q(JSON.stringify(sub))}::jsonb)`) })
async function createInvite(uid: string, codes = ['G1', 'G2'], custom: string | null = '우리한테 해 주고 싶은 말이 있다면요?'): Promise<Row> {
  return withRole('authenticated', uid, async () =>
    (await one(`select public.fn_guest_create_invite($1::text[], $2) as r`, [`{${codes.join(',')}}`, custom])).r as Row)
}
const send = (token: string, nickname: string, answers: Record<string, string>) => anonReceive(token, { nickname, answers })

beforeAll(async () => {
  const m = await createMigratedDb()
  db = m.db
  expect(m.applied).toEqual(listMigrationFiles())
  await db.exec(`
    create or replace function public.t_try(stmt text) returns text language plpgsql as $$
    declare k int; begin execute stmt; get diagnostics k = row_count; return 'ok:' || k; exception when others then return sqlstate; end $$;
    grant execute on function public.t_try(text) to authenticated, anon;
    create schema if not exists net;
    create table net.calls (seq serial primary key, url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000)
      returns bigint language sql as $f$ insert into net.calls(url, body, headers) values (url, body, headers) returning seq::bigint $f$;
    create schema if not exists vault;
    create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
    insert into vault.decrypted_secrets values ('ondolog_push_url', 'https://push.invalid/fn'), ('ondolog_push_secret', 's3cret');
  `)
}, 180_000)

afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

describe('C1 · C2 표 모양 - 개인 식별 칸 0 · 생일 0', () => {
  it('guest_responses에 이메일 · 전화 · 계정 · IP 칸이 없다 · 집계 표에 커플 id 칸 0', async () => {
    const cols = async (t: string) => (await rows(`select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`, [t])).map((r) => r.column_name)
    const resp = await cols('guest_responses')
    expect(resp).toEqual(['id', 'invite_id', 'couple_id', 'nickname', 'answer_g1', 'answer_g2', 'answer_custom', 'filtered', 'approved_by_a', 'approved_by_b', 'responded_at'])
    for (const t of ['guest_invites', 'guest_responses']) {
      expect((await cols(t)).filter((c) => /email|phone|ip|user_agent|account|device|birth/i.test(c))).toEqual([])
    }
    // 7. 집계 표 - 커플 · 사람 id 칸 0
    expect(await cols('over_shoulder_cells')).toEqual(['period_month', 'metric', 'cell', 'couples', 'value', 'computed_at'])
  })

  it('10. 생일로 초대를 만들 수 없다 - milestone_type은 days · years 뿐 · 기념일 없는 달이면 링크 만들기 거부', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b, { milestone: false })
    expect(await as(a, `select public.fn_guest_create_invite('{G1}'::text[], null)`)).toBe('23514')
    expect(await as(a, `insert into guest_invites(couple_id, token, milestone_type, milestone_date, milestone_days, question_codes, expires_at) values (${q(c)}, ${q('a'.repeat(64))}, 'birthday', now()::date, 100, '{G1}', now())`)).toBe('42501')
    await expect(db.query(`insert into guest_invites(couple_id, token, milestone_type, milestone_date, milestone_days, question_codes, expires_at) values ($1, $2, 'birthday', now()::date, 100, '{G1}', now())`, [c, 'b'.repeat(64)])).rejects.toThrow()
    expect(MIGRATION).not.toMatch(/birth_date/)
  })

  it('11. 만료일 = min(만든 시각 + 7일, 그달 말 KST) - DB 함수 = 엔진(같은 입력 6)', async () => {
    const cases = ['2026-10-14T06:00:00Z', '2026-10-27T15:00:00Z', '2026-10-31T14:59:59Z', '2026-10-31T15:00:00Z', '2026-12-28T00:00:00Z', '2027-02-25T10:00:00Z']
    for (const t of cases) {
      const got = (await one(`select to_char(public.guest_expires_at($1::timestamptz) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as e`, [t])).e
      expect(got).toBe(guestExpiresAt(t))
    }
    expect(guestExpiresAt('2026-10-14T06:00:00Z')).toBe('2026-10-21T06:00:00Z')   // +7일이 먼저
    expect(guestExpiresAt('2026-10-27T15:00:00Z')).toBe('2026-10-31T15:00:00Z')   // 11월 1일 0시 KST가 먼저
    expect(guestExpiresAt('2026-10-31T15:00:00Z')).toBe('2026-11-07T15:00:00Z')   // KST 11월 1일 0시에 만들면 11월
  })
})

describe('C3 게스트 받기 - anon은 받기 함수 하나만', () => {
  it('1. anon은 guest_* · 집계 · 협찬 표를 직접 읽기 · 쓰기 0 · 승인 · 무효화 · 링크 만들기 함수 0', async () => {
    for (const t of ['guest_invites', 'guest_responses', 'over_shoulder_cells', 'sponsor_slots']) {
      expect(await asAnon(`select 1 from public.${t}`)).toBe('42501')
      expect(await asAnon(`delete from public.${t}`)).toBe('42501')
    }
    expect(await asAnon(`insert into public.guest_responses(invite_id, couple_id, nickname, answer_g1) values (gen_random_uuid(), gen_random_uuid(), 'x', 'y')`)).toBe('42501')
    expect(await asAnon(`select public.fn_guest_approve(gen_random_uuid(), true)`)).toBe('42501')
    expect(await asAnon(`select public.fn_guest_revoke(gen_random_uuid())`)).toBe('42501')
    expect(await asAnon(`select public.fn_guest_create_invite('{G1}'::text[], null)`)).toBe('42501')
    expect(await asAnon(`select public.guest_text_filtered('x')`)).toBe('42501')
    // anon이 부를 수 있는 public 함수 = fn_guest_receive 하나(이 마이그레이션이 만든 것 중)
    const anonFns = await rows(`select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.proname not in ('t_try')
        and (p.proname like 'fn_guest%' or p.proname like 'guest%' or p.proname like 'over_shoulder%' or p.proname like 'push_%')`)
    expect(anonFns.map((r) => r.proname)).toEqual(['fn_guest_receive'])
    expect(await rows(`select 1 from pg_publication_tables where tablename in ('guest_invites','guest_responses','over_shoulder_cells','sponsor_slots')`)).toEqual([])
  })

  it('보기 · 보내기 · 빈 토큰 · 다른 토큰 · 모양이 틀린 토큰', async () => {
    const a = await user('세준')
    const b = await user('서영')
    await couple(a, b)
    const inv = await createInvite(a)
    expect(inv.token).toMatch(/^[0-9a-f]{64}$/)
    expect(inv.milestoneLabel).toBe('100일')
    const view = await anonReceive(inv.token)
    expect(view.state).toBe('open')
    expect(view.names).toEqual(['세준', '서영'])
    expect(view.questions.map((x: Row) => x.ref)).toEqual(['g1', 'g2', 'custom'])
    expect(view.questions[0].text).toBe('두 사람을 처음 함께 봤을 때 어땠어요?')
    expect(view.remaining).toBe(10)
    expect(Object.keys(view).sort()).toEqual(['closesOn', 'issueMonth', 'milestoneLabel', 'names', 'questions', 'remaining', 'state'])
    expect(await anonReceive(null)).toEqual({ state: 'invalid' })
    expect(await anonReceive('')).toEqual({ state: 'invalid' })
    expect(await anonReceive('f'.repeat(64))).toEqual({ state: 'invalid' })   // 없는 토큰
    expect(await anonReceive(inv.token.toUpperCase())).toEqual({ state: 'invalid' })
    expect(await anonReceive(inv.token + 'a')).toEqual({ state: 'invalid' })
    const sent = await send(inv.token, '회사 동기 민수', { g1: '처음부터 편해 보였어요' })
    expect(sent.state).toBe('sent')
    // 원문 그대로(자르지 않음 · 앞뒤 공백 그대로)
    expect((await one(`select nickname, answer_g1, answer_g2, filtered, approved_by_a, approved_by_b from guest_responses where invite_id = $1`, [inv.id]))).toEqual(
      { nickname: '회사 동기 민수', answer_g1: '처음부터 편해 보였어요', answer_g2: null, filtered: false, approved_by_a: false, approved_by_b: false })
  })

  it('길이 · 빈 답 · 모르는 질문은 22023 - 닉네임 20 · 답 100 경계', async () => {
    const a = await user()
    const b = await user()
    await couple(a, b)
    const inv = await createInvite(a, ['G1'], null)
    expect((await send(inv.token, '가'.repeat(21), { g1: '좋아요' })).error).toBe('22023')
    expect((await send(inv.token, '  ', { g1: '좋아요' })).error).toBe('22023')
    expect((await send(inv.token, '친구', { g1: '가'.repeat(101) })).error).toBe('22023')
    expect((await send(inv.token, '친구', { g1: '   ' })).error).toBe('22023')
    expect((await send(inv.token, '친구', { g2: '없는 질문' })).error).toBe('22023')
    expect((await send(inv.token, '친구', { custom: '커플 질문 없음' })).error).toBe('22023')
    expect((await send(inv.token, '가'.repeat(20), { g1: '가'.repeat(100) })).state).toBe('sent')
  })

  it('2 · 6. 만료 · 즉시 무효화 · 해제 유예 커플 → closed / 3. 금칙어 글 = filtered · 목록에 안 보임 · 10개에 셈 → full', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    const inv = await createInvite(a)
    for (let i = 0; i < 3; i++) expect((await send(inv.token, `씨 발${i}`, { g1: '축하해' })).state).toBe('sent')   // 닉네임에 금칙어(띄어 써도)
    for (let i = 0; i < 7; i++) expect((await send(inv.token, `친구${i}`, { g2: '좋은 장면' })).state).toBe('sent')
    expect(await anonReceive(inv.token)).toEqual({ state: 'full' })
    expect((await send(inv.token, '늦은 친구', { g1: '축하' })).state).toBe('full')
    expect((await one(`select count(*)::int as n, count(*) filter (where filtered)::int as f from guest_responses where invite_id = $1`, [inv.id]))).toEqual({ n: 10, f: 3 })
    expect((await readAs(a, `select nickname from guest_responses where couple_id = '${c}'`)).length).toBe(7)
    // 승인 함수도 금칙어 글은 없는 것과 같다
    const fid = (await one(`select id from guest_responses where invite_id = $1 and filtered limit 1`, [inv.id])).id
    expect(await as(a, `select public.fn_guest_approve(${q(fid)}, true)`)).toBe('42501')

    // 6. 즉시 무효화 → closed(닫히는 날만)
    const a2 = await user()
    const b2 = await user()
    await couple(a2, b2)
    const inv2 = await createInvite(a2)
    expect(await as(b2, `select public.fn_guest_revoke(${q(inv2.id)})`)).toBe('ok:1')
    const closed = await anonReceive(inv2.token)
    expect(Object.keys(closed).sort()).toEqual(['closesOn', 'state'])
    expect(closed.state).toBe('closed')
    expect((await send(inv2.token, '친구', { g1: '안녕' })).state).toBe('closed')
    // 무효화 뒤 새 링크는 새 토큰
    const inv3 = await createInvite(a2)
    expect(inv3.token).not.toBe(inv2.token)

    // 2. 만료(시각이 지남)
    await db.query(`update guest_invites set expires_at = now() - interval '1 second' where id = $1`, [inv3.id])
    expect((await anonReceive(inv3.token)).state).toBe('closed')

    // 해제 유예(dissolving) 커플 → closed
    const a4 = await user()
    const b4 = await user()
    const c4 = await couple(a4, b4)
    const inv4 = await createInvite(a4)
    await db.query(`update couples set status = 'dissolving' where id = $1`, [c4])
    expect((await anonReceive(inv4.token)).state).toBe('closed')
  })

  it('열린 링크가 있으면 같은 행 · 질문 0개 거부 · 커플 질문 60자', async () => {
    const a = await user()
    const b = await user()
    await couple(a, b)
    const x = await createInvite(a)
    const y = await createInvite(b, ['G2'], null)
    expect(y.id).toBe(x.id)
    const a2 = await user()
    const b2 = await user()
    await couple(a2, b2)
    expect(await as(a2, `select public.fn_guest_create_invite('{}'::text[], null)`)).toBe('22023')
    expect(await as(a2, `select public.fn_guest_create_invite('{G3}'::text[], null)`)).toBe('22023')
    expect(await as(a2, `select public.fn_guest_create_invite('{}'::text[], ${q('가'.repeat(61))})`)).toBe('22023')
    expect(await as(a2, `select public.fn_guest_create_invite('{}'::text[], ${q('가'.repeat(60))})`)).toBe('ok:1')
  })
})

describe('C4 승인 · 다른 커플', () => {
  it('4. 다른 커플은 초대 · 응답 0 / 5. 승인은 내 칸만 · 상대 칸 0 · 상대가 고른 것은 보인다', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    const inv = await createInvite(a)
    await send(inv.token, '동생', { g1: '축하해' })
    const rid = (await one(`select id from guest_responses where invite_id = $1`, [inv.id])).id
    const x = await user()
    const y = await user()
    await couple(x, y)
    expect(await readAs(x, `select id from guest_invites where couple_id = '${c}'`)).toEqual([])
    expect(await readAs(x, `select id from guest_responses where couple_id = '${c}'`)).toEqual([])
    expect(await as(x, `select public.fn_guest_approve(${q(rid)}, true)`)).toBe('42501')
    expect(await as(x, `select public.fn_guest_revoke(${q(inv.id)})`)).toBe('42501')
    // 직접 쓰기 0(내 커플이어도)
    expect(await as(a, `update guest_responses set approved_by_b = true where id = ${q(rid)}`)).toBe('42501')
    expect(await as(a, `update guest_invites set revoked_at = now()`)).toBe('42501')
    expect(await as(a, `delete from guest_responses`)).toBe('42501')
    // 내 칸만
    expect(await as(a, `select public.fn_guest_approve(${q(rid)}, true)`)).toBe('ok:1')
    expect(await readAs(b, `select approved_by_a, approved_by_b from guest_responses where id = '${rid}'`)).toEqual([{ approved_by_a: true, approved_by_b: false }])
    expect(await as(b, `select public.fn_guest_approve(${q(rid)}, true)`)).toBe('ok:1')
    expect(await as(a, `select public.fn_guest_approve(${q(rid)}, false)`)).toBe('ok:1')
    expect(await readAs(a, `select approved_by_a, approved_by_b from guest_responses where id = '${rid}'`)).toEqual([{ approved_by_a: false, approved_by_b: true }])
  })
})

describe('C5 어깨너머 집계 - service_role 전용 · 커플 id 0', () => {
  it('7. 앱 읽기 0 · 함수 = service_role만 · 칸 · 쌍 수 · 비율(합성 25쌍 · 시험 데이터)', async () => {
    const base = await one(`select date_trunc('month', now() at time zone 'Asia/Seoul')::date as m`)
    const month = String(base.m).slice(0, 10)
    // 합성 커플 25쌍: 데이트 1 · 그중 10쌍만 사진 · 메시지 1(월요일 KST)
    for (let i = 0; i < 25; i++) {
      const a = await user()
      const b = await user()
      const c = await couple(a, b, { milestone: false })
      const d = (await one(`insert into dates(couple_id, date_on) values ($1, $2::date + 2) returning id`, [c, month])).id
      if (i < 10) await db.query(`insert into data_entries(couple_id, author_id, entry_type, storage_path, date_id, captured_at) values ($1,$2,'photo','x.jpg',$3, ($4::date + 2)::timestamp at time zone 'Asia/Seoul' + interval '20 hours')`, [c, a, d, month])
    }
    const someone = await user()
    expect(await as(someone, `select public.over_shoulder_aggregate(${q(month)}::date)`)).toBe('42501')
    expect(await as(someone, `select * from over_shoulder_cells`)).toBe('42501')
    expect(await asAnon(`select public.over_shoulder_aggregate(${q(month)}::date)`)).toBe('42501')
    expect((await one(`select has_function_privilege('service_role', 'public.over_shoulder_aggregate(date)', 'execute') as ok`)).ok).toBe(true)
    const written = (await one(`select public.over_shoulder_aggregate($1::date) as n`, [month])).n
    expect(written).toBeGreaterThan(0)
    const again = (await one(`select public.over_shoulder_aggregate($1::date) as n`, [month])).n
    expect(again).toBe(written)   // 멱등
    const active = await one(`select couples, value from over_shoulder_cells where period_month = $1 and metric = 'active'`, [month])
    expect(active.couples).toBeGreaterThanOrEqual(25)
    expect(active.value).toBeNull()
    const photo = await one(`select couples, value from over_shoulder_cells where period_month = $1 and metric = 'date_photo'`, [month])
    expect(Number(photo.couples)).toBeGreaterThanOrEqual(25)
    expect(Number(photo.value)).toBeGreaterThan(0)
    expect(Number(photo.value)).toBeLessThan(1)
    const band = await rows(`select cell, value from over_shoulder_cells where period_month = $1 and metric = 'photo_timeband' order by cell::int`, [month])
    expect(band.map((r) => r.cell)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7'])
    expect(band.reduce((s, r) => s + Number(r.value), 0)).toBeCloseTo(1, 3)
  })
})

describe('C6 협찬 칸 - 앱 0', () => {
  it('8. sponsor_slots 앱 읽기 · 쓰기 0 · 표기 "협찬"만 · 그달 한 줄', async () => {
    const u = await user()
    expect(await as(u, `select * from sponsor_slots`)).toBe('42501')
    expect(await as(u, `insert into sponsor_slots(period_month, brand, headline) values ('2026-12-01', '가게', '문구')`)).toBe('42501')
    await db.query(`insert into sponsor_slots(period_month, brand, headline) values ('2026-12-01', '가게', '가게가 이 지면을 함께합니다')`)
    expect((await one(`select label from sponsor_slots where period_month = '2026-12-01'`)).label).toBe('협찬')
    await expect(db.query(`insert into sponsor_slots(period_month, label, brand, headline) values ('2027-01-01', '광고', '가게', '문구')`)).rejects.toThrow()
    await expect(db.query(`insert into sponsor_slots(period_month, brand, headline) values ('2026-12-01', '다른', '문구')`)).rejects.toThrow()
    await expect(db.query(`insert into sponsor_slots(period_month, brand, headline, image_path) values ('2027-02-01', '가게', '문구', '../x.jpg')`)).rejects.toThrow()
    expect((await one(`select has_table_privilege('service_role', 'public.sponsor_slots', 'select') as ok`)).ok).toBe(true)
  })
})

describe('C7 · C8 알림 - 재촉 0 · 끈 사람 0통 · 하루 한 번', () => {
  const calls = async (kind?: string): Promise<Row[]> =>
    rows(`select body from net.calls ${kind ? `where body->>'kind' = '${kind}'` : ''} order by seq`)
  beforeEach(async () => {
    await db.query(`delete from net.calls`)
  })

  it('기본값: 인터뷰 2종 켬 · 셋로그 꺼짐 · 21:00 · 30분 단위만', async () => {
    const u = await user()
    await db.query(`insert into notification_settings(user_id) values ($1)`, [u])
    expect(await one(`select interview_question, interview_revealed, setlog, setlog_time::text from notification_settings where user_id = $1`, [u])).toEqual(
      { interview_question: true, interview_revealed: true, setlog: false, setlog_time: '21:00:00' })
    expect(await as(u, `update notification_settings set setlog_time = '21:15' where user_id = ${q(u)}`)).toBe('23514')
    expect(await as(u, `update notification_settings set setlog_time = '07:30', setlog = true where user_id = ${q(u)}`)).toBe('ok:1')
    // push_daily kind 새 값 3 · 재촉 종류 0
    const def = (await one(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'push_daily_kind_check'`)).d as string
    for (const k of ['interview_question', 'interview_revealed', 'setlog']) expect(def).toContain(k)
    expect(MIGRATION).not.toMatch(/partner_answered|remind|nudge/i)
  })

  it('질문 도착: 연결된 커플 두 사람에게 각자 · 끈 사람 0통 · 받는 사람 = 본인(상대 아님)', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    for (const u of [a, b]) await db.query(`insert into push_tokens(user_id, device_id, token, platform) values ($1, $2, $3, 'android')`, [u, 'dev-' + u.slice(0, 8), 'tok-' + u])
    await db.query(`insert into notification_settings(user_id, interview_question) values ($1, false)`, [b])
    const before = (await calls('interview_question')).length
    await db.query(`select public.push_interview_weekly()`)
    const mine = (await calls('interview_question')).filter((r) => r.body.couple_id === c)
    expect(mine.map((r) => r.body.actor_id)).toEqual([a])
    expect((await calls('interview_question')).length).toBeGreaterThan(before)
    expect((await one(`select public.push_recipient('interview_question', $1, $2) as r`, [c, a])).r).toBe(a)
    expect((await one(`select public.push_recipient('interview_question', $1, $2) as r`, [c, b])).r).toBeNull()
  })

  it('함께 열림: open → revealed 순간 두 사람에게 · 다시 저장해도 더 보내지 않음', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    for (const u of [a, b]) await db.query(`insert into push_tokens(user_id, device_id, token, platform) values ($1, $2, $3, 'android')`, [u, 'dev-' + u.slice(0, 8), 'tok-' + u])
    const r = (await one(`insert into interview_rounds(couple_id, period_start, period_end, question_ids)
      values ($1, date '2026-11-30', date '2026-12-06', public.interview_pick_questions($1, date '2026-11-30')) returning id`, [c])).id
    await db.query(`update interview_rounds set status = 'revealed', revealed_at = now() where id = $1`, [r])
    await db.query(`update interview_rounds set status = 'revealed' where id = $1`, [r])
    expect((await calls('interview_revealed')).map((x) => x.body.actor_id).sort()).toEqual([a, b].sort())
  })

  it('셋로그: 켠 사람에게만 · 고른 시각 칸에만(하루 한 번) · 그날 기록했거나 데이트가 있으면 건너뜀', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    const x = await user()
    const y = await user()
    const c2 = await couple(x, y)
    for (const u of [a, b, x]) await db.query(`insert into push_tokens(user_id, device_id, token, platform) values ($1, $2, $3, 'android')`, [u, 'dev-' + u.slice(0, 8), 'tok-' + u])
    await db.query(`insert into notification_settings(user_id, setlog, setlog_time) values ($1, true, '21:00'), ($2, false, '21:00'), ($3, true, '21:00')`, [a, b, x])
    const at = (kst: string) => db.query(`select public.push_setlog_due(($1::timestamp) at time zone 'Asia/Seoul')`, [kst])
    await at('2026-12-02 20:30')
    expect(await calls('setlog')).toEqual([])
    await at('2026-12-02 21:00')
    await at('2026-12-02 21:17')   // 같은 칸(21:00 ~ 21:29)이 또 돌면 또 보낸다 - cron은 칸마다 한 번(0,30분)만 돈다
    const got = (await calls('setlog')).map((r) => r.body.actor_id)
    expect(got.filter((u) => u === b)).toEqual([])          // 끈 사람 0통
    expect(got.filter((u) => u === a).length).toBe(2)
    await db.query(`delete from net.calls`)
    // 그날 이미 기록 → 건너뜀
    await db.query(`insert into data_entries(couple_id, author_id, entry_type, storage_path, text_content, captured_at) values ($1, $2, 'setlog', 's.jpg', '하늘', ($3::timestamp) at time zone 'Asia/Seoul')`, [c, a, '2026-12-03 09:00'])
    // 그날 데이트가 있음 → 건너뜀
    await db.query(`insert into dates(couple_id, date_on) values ($1, '2026-12-03')`, [c2])
    await at('2026-12-03 21:00')
    expect(await calls('setlog')).toEqual([])
    await at('2026-12-04 21:00')
    expect((await calls('setlog')).map((r) => r.body.actor_id).sort()).toEqual([a, x].sort())
    // 예약: 월 01:00 UTC(= 월 10:00 KST) · 30분마다
    const jobs = await rows(`select jobname, schedule from cron.job where jobname in ('push-interview-weekly', 'push-setlog-daily') order by jobname`)
    expect(jobs).toEqual([{ jobname: 'push-interview-weekly', schedule: '0 1 * * 1' }, { jobname: 'push-setlog-daily', schedule: '0,30 * * * *' }])
  })
})

describe('C9 해제 · 탈퇴 · 정리 경로(정의만 - 호출 0)', () => {
  const def = async (fn: string) => (await one(`select pg_get_functiondef($1::regprocedure) as d`, [fn])).d as string
  it('9. execute_dissolution이 게스트 초대 행을 지운다(응답은 cascade) · 나머지 본문은 2.0-B와 같음 · 커플 삭제 cascade', async () => {
    const now = await def('public.execute_dissolution(uuid)')
    expect(now).toContain('delete from public.guest_invites where couple_id = d.couple_id;')
    const prev = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20261130120100_m20b_participation.sql'), 'utf8').split(CR).join('')
    const body = (s: string) => s.slice(s.indexOf('declare', s.indexOf('function public.execute_dissolution')), s.indexOf('end;\n$$;', s.indexOf('function public.execute_dissolution')))
    const mine = body(MIGRATION).split('\n').filter((l) => !body(prev).split('\n').includes(l))
    expect(mine).toEqual(['  delete from public.guest_invites where couple_id = d.couple_id;'])
    const fks = await rows(`select conrelid::regclass::text as t, confrelid::regclass::text as r, confdeltype as del from pg_constraint
      where contype = 'f' and conrelid::regclass::text in ('guest_invites', 'guest_responses') order by 1, 2`)
    expect(fks).toEqual([
      { t: 'guest_invites', r: 'couples', del: 'c' }, { t: 'guest_invites', r: 'profiles', del: 'n' },
      { t: 'guest_responses', r: 'couples', del: 'c' }, { t: 'guest_responses', r: 'guest_invites', del: 'c' },
    ])
  })

  it('싣지 않은 글 정리(R169 - 20261202120000_m20cl): 옛 인자 없는 함수 없음 · 새 함수(그 호 하나) = service_role만 실행', async () => {
    expect((await one(`select to_regprocedure('public.guest_purge_unpublished()') is null as gone`)).gone).toBe(true)
    const d = await def('public.guest_purge_unpublished(uuid, boolean)')
    expect(d).toContain('not (r.approved_by_a and r.approved_by_b)')
    expect(d).toContain('i.milestone_date between v_issue.period_start and v_issue.period_end')
    for (const [role, ok] of [['anon', false], ['authenticated', false], ['service_role', true]] as const) {
      expect((await one(`select has_function_privilege($1, 'public.guest_purge_unpublished(uuid, boolean)', 'execute') as ok`, [role])).ok).toBe(ok)
    }
  })
})

describe('결정론 금칙어 - DB = 엔진', () => {
  it('목록이 같다 · 같은 입력에 같은 판정(띄어쓰기 · 기호 · 대문자)', async () => {
    const m = /unnest\(array\[([\s\S]*?)\]\) as w\(word\)/.exec(MIGRATION)
    const dbWords = [...(m?.[1] ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1])
    expect(dbWords).toEqual([...GUEST_BLOCKED_WORDS])
    for (const t of ['씨 발', '씨.발', 'F U C K', '개-새끼', '처음부터 편해 보였어요', '시바견이 귀여워요', '', '축하해!!', 'ㅅ ㅂ']) {
      expect((await one(`select public.guest_text_filtered($1) as f`, [t])).f).toBe(guestTextFiltered(t))
    }
  })
})

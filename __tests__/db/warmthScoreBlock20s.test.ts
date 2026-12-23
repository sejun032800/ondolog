/**
 * @jest-environment node
 *
 * 2.0-S A6(ROADMAP r173 R173-3 · r174 R174-4 · R137-5) 시험: 커플(authenticated)은 messages.warmth_score · sentiment 를 INSERT · UPDATE로 쓸 수 없다.
 * 다른 칸(앱이 쓰는 보내기 · 사진 보내기 · 읽음)은 그대로 · service_role은 통과 · 정책(구성원 범위)은 그대로.
 * 앱 동작 "그대로"는 이 마이그레이션 **전** DB에서 같은 동작을 돌린 결과와 대조한다.
 * supabase/migrations/ 전체를 PGlite에 적용(원격 0 - `scripts/db/pgliteMigrations.ts` · `interviewRls20b.test.ts`와 같은 방식).
 */
import { applyRemaining, closeAllServers, createMigratedDb, listMigrationFiles, type PgClient } from '../../scripts/db/pgliteMigrations'

let db: PgClient
let n = 0
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const one = async (s: string, p?: unknown[]): Promise<Row> => (await db.query<Row>(s, p)).rows[0]

async function user(): Promise<string> {
  n++
  const id = (await one(`insert into auth.users(email) values ($1) returning id`, [`ws${n}@x.test`])).id as string
  await db.query(`insert into profiles(id,display_name,gender,birth_date,terms_agreed_at,privacy_agreed_at) values ($1,$2,'other','2000-01-01',now(),now())`, [id, 'P' + n])
  return id
}
async function couple(a: string, b: string): Promise<string> {
  return (await one(`insert into couples(user_a_id,user_b_id,invite_code,status) values ($1,$2,$3,'active') returning id`, [a, b, 'W' + String(++n).padStart(7, '0')])).id as string
}
/** 역할 · uid로 한 문장 - 'ok:행수' 또는 SQLSTATE. */
async function as(role: 'authenticated' | 'service_role', uid: string, stmt: string): Promise<string> {
  await db.query(`set role ${role}`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid])
  try {
    return (await one(`select public.t_try($1) as r`, [stmt])).r as string
  } finally {
    await db.query(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const q = (s: string) => `'${s.replace(/'/g, "''")}'`

let A: string, B: string, X: string, C: string, msg: string
const THIS = '20261206120000_m20s_warmth_score_write_block.sql'
let before: string[] = []

/** 앱이 messages에 하는 쓰기(보내기 · 읽음 · 사진 보내기) · 지우기 표시 · 지우기 · 남의 커플 쓰기를 새 커플에서 돌린 결과. */
async function appOps(): Promise<string[]> {
  const a = await user()
  const b = await user()
  const x = await user()
  const c = await couple(a, b)
  await couple(x, await user())
  const m0 = (await one(`insert into messages(couple_id, sender_id, body) values ($1,$2,'처음') returning id`, [c, a])).id as string
  const out = [
    await as('authenticated', a, `insert into messages(couple_id, sender_id, body, media_path, client_msg_id) values (${q(c)}, ${q(a)}, '보냄', null, gen_random_uuid())`),
    await as('authenticated', b, `update messages set read_at = now() where couple_id = ${q(c)} and sender_id <> ${q(b)} and read_at is null`),
    await as('authenticated', a, `insert into messages(couple_id, sender_id, body, media_path, client_msg_id) values (${q(c)}, ${q(a)}, null, 'c/x.jpg', gen_random_uuid())`),
    await as('authenticated', a, `update messages set deleted_at = now() where id = ${q(m0)}`),
    await as('authenticated', a, `delete from messages where id = ${q(m0)}`),
    await as('authenticated', x, `update messages set read_at = now() where id = ${q(m0)}`),
    await as('authenticated', x, `insert into messages(couple_id, sender_id, body) values (${q(c)}, ${q(x)}, '침입')`),
  ]
  return out
}

beforeAll(async () => {
  const files = listMigrationFiles()
  const m = await createMigratedDb({ throughFile: files[files.indexOf(THIS) - 1] })
  db = m.db
  await db.exec(`
    create or replace function public.t_try(stmt text) returns text language plpgsql as $$
    declare k int; begin execute stmt; get diagnostics k = row_count; return 'ok:' || k; exception when others then return sqlstate; end $$;
    grant execute on function public.t_try(text) to authenticated, service_role;
  `)
  before = await appOps()
  expect((await applyRemaining(m))[0]).toBe(THIS)   // 뒤에 더해진 마이그레이션까지 모두 적용한 상태로 견준다
  expect(m.applied).toEqual(files)
  A = await user()
  B = await user()
  X = await user()
  C = await couple(A, B)
  await couple(X, await user())
  msg = (await one(`insert into messages(couple_id, sender_id, body) values ($1,$2,'안녕') returning id`, [C, A])).id as string
}, 180_000)

afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

const warmth = async () => (await one(`select warmth_score, read_at, sentiment, deleted_at from messages where id = $1`, [msg]))

describe('A6 - 커플은 warmth_score · sentiment를 쓰지 못한다', () => {
  it('마이그레이션 파일이 있다', () => {
    const files = listMigrationFiles()
    expect(files).toContain('20261206120000_m20s_warmth_score_write_block.sql')
  })

  it('UPDATE로 warmth_score 바꾸기 - 커플 둘 다 거부(42501) · 값 그대로', async () => {
    expect(await as('authenticated', A, `update messages set warmth_score = 0.99 where id = ${q(msg)}`)).toBe('42501')
    expect(await as('authenticated', B, `update messages set warmth_score = 0.99, read_at = now() where id = ${q(msg)}`)).toBe('42501')
    expect(await as('authenticated', B, `update messages set warmth_score = null where id = ${q(msg)}`)).toBe('42501')
    const r = await warmth()
    expect(r.warmth_score).toBeNull()
    expect(r.read_at).toBeNull()
  })

  it('INSERT에서 warmth_score 값 정하기 - 거부(42501 · null을 적어도)', async () => {
    expect(await as('authenticated', A, `insert into messages(couple_id, sender_id, body, warmth_score) values (${q(C)}, ${q(A)}, '높게', 1)`)).toBe('42501')
    expect(await as('authenticated', A, `insert into messages(couple_id, sender_id, body, warmth_score) values (${q(C)}, ${q(A)}, '비움', null)`)).toBe('42501')
    expect((await one(`select count(*)::int as k from messages where body in ('높게', '비움')`)).k).toBe(0)
  })

  it('sentiment도 같다(R174-4) - UPDATE 거부 · INSERT 거부(42501) · 값 그대로', async () => {
    expect(await as('authenticated', A, `update messages set sentiment = '{"k":1}'::jsonb where id = ${q(msg)}`)).toBe('42501')
    expect(await as('authenticated', A, `insert into messages(couple_id, sender_id, body, sentiment) values (${q(C)}, ${q(A)}, '감정', '{"k":1}'::jsonb)`)).toBe('42501')
    expect((await warmth()).sentiment).toBeNull()
    expect((await one(`select count(*)::int as k from messages where body = '감정'`)).k).toBe(0)
  })

  it('앱 동작 7가지는 이 마이그레이션 전과 같다 - 보내기 · 읽음 · 사진 보내기 · 지우기 표시 · 지우기 · 남의 커플 둘', async () => {
    // 지우기 표시(deleted_at)는 전에도 42501 - SELECT 정책(deleted_at is null)이 새 행에 걸림(기존 동작 · 앱은 메시지를 지우지 않음)
    // DELETE는 정책이 없어 0행(기존 동작)
    expect(before).toEqual(['ok:1', 'ok:2', 'ok:1', '42501', 'ok:0', 'ok:0', '42501'])
    expect(await appOps()).toEqual(before)
  })

  it('구성원 범위(정책)는 그대로 - 남의 커플 메시지는 읽음 갱신 0행 · 남의 커플로 보내기 거부', async () => {
    expect(await as('authenticated', X, `update messages set read_at = now() where id = ${q(msg)}`)).toBe('ok:0')
    expect(await as('authenticated', X, `insert into messages(couple_id, sender_id, body) values (${q(C)}, ${q(X)}, '침입')`)).toBe('42501')
  })

  it('service_role은 warmth_score · sentiment를 쓴다(서버 쪽 길 그대로)', async () => {
    expect(await as('service_role', '', `update messages set warmth_score = 0.42 where id = ${q(msg)}`)).toBe('ok:1')
    expect(Number((await warmth()).warmth_score)).toBeCloseTo(0.42)
    expect(await as('service_role', '', `insert into messages(couple_id, sender_id, body, warmth_score) values (${q(C)}, ${q(A)}, '서버', 0.5)`)).toBe('ok:1')
    expect(await as('service_role', '', `update messages set sentiment = '{"k":2}'::jsonb where id = ${q(msg)}`)).toBe('ok:1')
    expect((await warmth()).sentiment).toEqual({ k: 2 })
  })

  it('권한 표 - authenticated는 warmth_score · sentiment만 INSERT · UPDATE 없음 · anon은 INSERT · UPDATE 0', async () => {
    const priv = async (role: string, col: string, p: string) =>
      (await one(`select has_column_privilege($1, 'public.messages', $2, $3) as ok`, [role, col, p])).ok as boolean
    for (const p of ['INSERT', 'UPDATE']) {
      expect(await priv('authenticated', 'warmth_score', p)).toBe(false)
      expect(await priv('authenticated', 'sentiment', p)).toBe(false)
      for (const col of ['body', 'media_path', 'client_msg_id', 'read_at', 'deleted_at']) expect(await priv('authenticated', col, p)).toBe(true)
      expect(await priv('anon', 'body', p)).toBe(false)
      expect(await priv('service_role', 'warmth_score', p)).toBe(true)
      expect(await priv('service_role', 'sentiment', p)).toBe(true)
    }
    expect(await priv('authenticated', 'warmth_score', 'SELECT')).toBe(true)
    expect(await priv('authenticated', 'sentiment', 'SELECT')).toBe(true)
  })
})

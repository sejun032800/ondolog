/**
 * @jest-environment node
 *
 * 2.0-C 후속(ROADMAP r169 R169-1 ~ R169-4 · R168-4 · R167-4) 로컬 시험: 싣지 않은 게스트 글 정리를 발행에 묶기.
 * 마이그레이션 `20261202120000_m20cl_guest_purge_on_publish.sql` - 새 guest_purge_unpublished(p_issue_id, p_apply) ·
 * fn_publish_issue 끝 한 줄 · 옛 인자 없는 함수 DROP. supabase/migrations/ 전체를 PGlite에 적용(원격 0).
 */
import { closeAllServers, createMigratedDb, listMigrationFiles, type PgClient } from '../../scripts/db/pgliteMigrations'
import fs from 'fs'
import path from 'path'

let db: PgClient
let n = 0
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const one = async (s: string, p?: unknown[]): Promise<Row> => (await db.query<Row>(s, p)).rows[0]
const CR = String.fromCharCode(13)
const MIG_DIR = path.join(__dirname, '..', '..', 'supabase', 'migrations')
const read = (f: string) => fs.readFileSync(path.join(MIG_DIR, f), 'utf8').split(CR).join('')
const PURGE_LINE = '  perform public.guest_purge_unpublished(p_issue_id, true);   -- 2.0-C R169-1: 싣지 않은 게스트 글 정리(같은 트랜잭션)'

async function user(): Promise<string> {
  n++
  const id = (await one(`insert into auth.users(email) values ($1) returning id`, [`gp${n}@x.test`])).id as string
  await db.query(`insert into profiles(id,display_name,gender,birth_date,terms_agreed_at,privacy_agreed_at) values ($1,$2,'other','2000-01-01',now(),now())`, [id, 'P' + n])
  return id
}
async function couple(): Promise<string> {
  const a = await user()
  const b = await user()
  return (await one(
    `insert into couples(user_a_id,user_b_id,invite_code,status,relationship_start_date,start_date_set_by) values ($1,$2,$3,'active','2026-07-07',$1) returning id`,
    [a, b, 'P' + String(++n).padStart(7, '0')],
  )).id as string
}
async function issue(c: string, start = '2026-10-01', end = '2026-10-31'): Promise<string> {
  const id = (await one(
    `insert into issues(couple_id,issue_type,issue_number,period_start,period_end) values ($1,(enum_range(null::issue_type))[1],1,$2,$3) returning id`,
    [c, start, end],
  )).id as string
  await db.query(`insert into corners(couple_id,issue_id,corner_type,period_start,period_end,status,content) values ($1,$2,(enum_range(null::corner_type))[1],$3,$4,'ready','{"k":1}')`, [c, id, start, end])
  return id
}
async function invite(c: string, milestone: string): Promise<string> {
  return (await one(
    `insert into guest_invites(couple_id,token,milestone_type,milestone_date,milestone_days,question_codes,expires_at)
     values ($1, md5(random()::text) || md5(random()::text), 'days', $2, 100, '{G1}', now() + interval '7 days') returning id`,
    [c, milestone],
  )).id as string
}
async function reply(inv: string, c: string, a: boolean, b: boolean, filtered = false): Promise<void> {
  await db.query(`insert into guest_responses(invite_id,couple_id,nickname,answer_g1,filtered,approved_by_a,approved_by_b) values ($1,$2,$3,'글',$4,$5,$6)`,
    [inv, c, '게스트' + ++n, filtered, a, b])
}
const count = async (where = 'true') => Number((await one(`select count(*)::int as k from guest_responses where ${where}`)).k)
const purge = async (issueId: string, apply: boolean) => (await one(`select public.guest_purge_unpublished($1, $2) as r`, [issueId, apply])).r as Row
const tryStmt = async (stmt: string) => (await one(`select public.t_try($1) as r`, [stmt])).r as string
const asRole = async <T>(role: string, f: () => Promise<T>): Promise<T> => {
  await db.query(`set role ${role}`)
  try { return await f() } finally { await db.query('reset role') }
}

let C1: string, C2: string, I1: string, I2: string, invIn: string, invOut: string, invOther: string

beforeAll(async () => {
  const m = await createMigratedDb()
  db = m.db
  expect(m.applied).toEqual(listMigrationFiles())
  await db.exec(`
    create or replace function public.t_try(stmt text) returns text language plpgsql as $$
    declare k int; begin execute stmt; get diagnostics k = row_count; return 'ok:' || k; exception when others then return sqlstate; end $$;
    grant execute on function public.t_try(text) to authenticated, anon, service_role;
  `)
  C1 = await couple()
  C2 = await couple()
  I1 = await issue(C1)                                   // 10월호
  I2 = await issue(C2)                                   // 다른 커플 · 같은 기간
  invIn = await invite(C1, '2026-10-15')                 // 그 호 기간 안
  invOut = await invite(C1, '2026-11-20')                // 그 커플 · 기간 밖(다음 호)
  invOther = await invite(C2, '2026-10-15')              // 다른 커플 · 같은 날
  await reply(invIn, C1, true, true)                     // 둘 다 고름 → 남김
  await reply(invIn, C1, true, false)                    // 한 사람만 → 지움
  await reply(invIn, C1, false, true)                    // 한 사람만(B) → 지움
  await reply(invIn, C1, false, false)                   // 안 고름 → 지움
  await reply(invIn, C1, false, false, true)             // 금칙어 글 → 지움
  await reply(invOut, C1, false, false)
  await reply(invOther, C2, false, false)
}, 120_000)

afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

describe('guest_purge_unpublished(p_issue_id, p_apply) - 그 호 하나', () => {
  it('발행 전 호: p_apply=false → 건수는 나옴(이 호가 발행되면) · p_apply=true → 삭제 0 · 0건', async () => {
    expect(await purge(I1, false)).toEqual({ invites: 1, purge: 4, keep: 1 })
    expect(await purge(I1, true)).toEqual({ invites: 0, purge: 0, keep: 0 })
    expect(await count()).toBe(7)
  })

  it('반환 = 숫자 세 칸뿐(닉네임 · 글 · 토큰 · id 0)', async () => {
    const r = await purge(I1, false)
    expect(Object.keys(r).sort()).toEqual(['invites', 'keep', 'purge'])
    expect(Object.values(r).every((v) => Number.isInteger(v))).toBe(true)
  })

  it('없는 호는 오류', async () => {
    expect(await tryStmt(`select public.guest_purge_unpublished('00000000-0000-0000-0000-000000000000', false)`)).toBe('P0001')
  })

  it('anon · authenticated 거부(42501) · service_role 실행 · 옛 인자 없는 시그니처 없음', async () => {
    const stmt = `select public.guest_purge_unpublished('${I1}', false)`
    expect(await asRole('anon', () => tryStmt(stmt))).toBe('42501')
    expect(await asRole('authenticated', () => tryStmt(stmt))).toBe('42501')
    expect(await asRole('service_role', () => tryStmt(stmt))).toBe('ok:1')
    expect((await one(`select to_regprocedure('public.guest_purge_unpublished()') is null as gone`)).gone).toBe(true)
    expect(await tryStmt(`select public.guest_purge_unpublished()`)).toBe('42883')
  })
})

describe('fn_publish_issue 안의 정리(같은 트랜잭션)', () => {
  it('발행 실패(열린 경보) → 정리 0 · 발행 0', async () => {
    const alert = await one(`insert into ops_alerts(issue_id, kind) values ($1, 'usage_over') returning id`, [I1])
    expect(await tryStmt(`select public.fn_publish_issue('${I1}')`)).toBe('P0001')
    expect(await count()).toBe(7)
    expect((await one(`select published_at from issues where id = $1`, [I1])).published_at).toBeNull()
    await db.query(`update ops_alerts set resolved_at = now() where id = $1`, [alert.id])
  })

  it('정리 실패 → 발행도 되돌아감(published_at · 코너 상태 · 글 그대로)', async () => {
    await db.exec(`
      create function public.t_block_delete() returns trigger language plpgsql as $$ begin raise exception 'blocked'; end $$;
      create trigger t_block before delete on public.guest_responses for each row execute function public.t_block_delete();
    `)
    expect(await tryStmt(`select public.fn_publish_issue('${I1}')`)).toBe('P0001')
    await db.exec(`drop trigger t_block on public.guest_responses; drop function public.t_block_delete();`)
    expect((await one(`select published_at from issues where id = $1`, [I1])).published_at).toBeNull()
    expect((await one(`select count(*)::int as k from corners where issue_id = $1 and status = 'ready'`, [I1])).k).toBe(1)
    expect(await count()).toBe(7)
  })

  it('발행 성공 → 그 호 기간 초대의 글 중 둘 다 고른 것만 남음 · 기간 밖 · 다른 커플 0', async () => {
    await db.query(`select public.fn_publish_issue($1)`, [I1])
    expect((await one(`select published_at is not null as ok from issues where id = $1`, [I1])).ok).toBe(true)
    expect(await count(`invite_id = '${invIn}'`)).toBe(1)
    expect(await count(`invite_id = '${invIn}' and approved_by_a and approved_by_b`)).toBe(1)
    expect(await count(`invite_id = '${invOut}'`)).toBe(1)
    expect(await count(`invite_id = '${invOther}'`)).toBe(1)
  })

  it('두 번째: 정리 다시 적용 0건 · 발행 다시 부름은 지금처럼 거부(already published) · 글 그대로', async () => {
    expect(await purge(I1, true)).toEqual({ invites: 1, purge: 0, keep: 1 })
    expect(await tryStmt(`select public.fn_publish_issue('${I1}')`)).toBe('P0001')
    expect(await count()).toBe(3)
  })

  it('다른 커플 호 발행은 그 커플 초대만', async () => {
    expect(await purge(I2, false)).toEqual({ invites: 1, purge: 1, keep: 0 })
    await db.query(`select public.fn_publish_issue($1)`, [I2])
    expect(await count(`invite_id = '${invOther}'`)).toBe(0)
    expect(await count(`couple_id = '${C1}'`)).toBe(2)
  })
})

describe('마이그레이션 범위(R169-4)', () => {
  const NEW = '20261202120000_m20cl_guest_purge_on_publish.sql'
  const body = (s: string) => {
    const from = s.indexOf('create or replace function public.fn_publish_issue(p_issue_id uuid)')
    expect(from).toBeGreaterThanOrEqual(0)
    return s.slice(from, s.indexOf('end;\n$$;', from) + 9).split('\n')
  }

  it('fn_publish_issue = 022 본문 + 정리 한 줄(빠진 줄 0) · 반환 void · security invoker · 권한 그대로', async () => {
    const before = body(read('022_publish_path.sql'))
    const after = body(read(NEW))
    expect(after.filter((l) => !before.includes(l))).toEqual([PURGE_LINE])
    expect(before.filter((l) => !after.includes(l))).toEqual([])
    expect(after.length).toBe(before.length + 1)
    const f = await one(`select prorettype::regtype::text as ret, prosecdef from pg_proc where oid = 'public.fn_publish_issue(uuid)'::regprocedure`)
    expect(f).toEqual({ ret: 'void', prosecdef: false })
    for (const [role, ok] of [['anon', false], ['authenticated', false], ['service_role', true]] as const) {
      expect((await one(`select has_function_privilege($1, 'public.fn_publish_issue(uuid)', 'execute') as ok`, [role])).ok).toBe(ok)
    }
  })

  it('새 파일이 만드는 것 = 함수 2개 정의 · 옛 함수 drop 1 · 권한 2줄 - 표 · RLS · 다른 함수 0', () => {
    const sql = read(NEW).split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    expect(sql.match(/create (or replace )?function public\.\w+/g)).toEqual(['create function public.guest_purge_unpublished', 'create or replace function public.fn_publish_issue'])
    expect(sql.match(/drop function[^;]*;/g)).toEqual(['drop function if exists public.guest_purge_unpublished();'])
    expect(sql).not.toMatch(/create table|alter table|create policy|drop policy|create trigger|create view|create index/i)
    expect(sql.match(/^(grant|revoke)[^;]*;/gm)).toEqual([
      'revoke all on function public.guest_purge_unpublished(uuid, boolean) from public, anon, authenticated;',
      'grant execute on function public.guest_purge_unpublished(uuid, boolean) to service_role;',
    ])
  })
})

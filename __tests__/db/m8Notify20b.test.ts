/**
 * @jest-environment node
 *
 * 2.0-B M8 (ROADMAP r163 R163-3) 시험: `notification_settings.setlog`(boolean · not null · 기본 false · 본인 행만) +
 * `log_app_error` 허용 화면에 2.0-B 새 화면 3개(그 밖 본문 · 권한은 80-m1 그대로). supabase/migrations/ 전체를 PGlite에 적용(원격 0).
 */
import fs from 'fs'
import path from 'path'
import { closeAllServers, createMigratedDb, listMigrationFiles, type PgClient } from '../../scripts/db/pgliteMigrations'

let db: PgClient
let n = 0
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const one = async (s: string, p?: unknown[]): Promise<Row> => (await db.query<Row>(s, p)).rows[0]
const rows = async (s: string, p?: unknown[]): Promise<Row[]> => (await db.query<Row>(s, p)).rows
const q = (v: string) => `'${v.replace(/'/g, "''")}'`

const M8 = '20261130120200_m20b_m8_notify_errorlog.sql'
const M1_ERRLOG = '20261117120000_m1_app_error_log.sql'
const MIG_DIR = path.resolve(__dirname, '../../supabase/migrations')

async function user(): Promise<string> {
  n++
  const id = (await one(`insert into auth.users(email) values ($1) returning id`, [`m8${n}@x.test`])).id as string
  await db.query(`insert into profiles(id,display_name,gender,birth_date,terms_agreed_at,privacy_agreed_at) values ($1,$2,'other','2000-01-01',now(),now())`, [id, 'P' + n])
  return id
}
/** uid(없으면 anon)로 한 문장 - 'ok:행수' 또는 SQLSTATE. */
async function as(uid: string | null, stmt: string): Promise<string> {
  await db.query(`set role ${uid ? 'authenticated' : 'anon'}`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try {
    return (await one(`select public.t_try($1) as r`, [stmt])).r as string
  } finally {
    await db.query(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}

beforeAll(async () => {
  const m = await createMigratedDb()
  db = m.db
  expect(m.applied).toEqual(listMigrationFiles())
  await db.exec(`
    create or replace function public.t_try(stmt text) returns text language plpgsql as $$
    declare k int; begin execute stmt; get diagnostics k = row_count; return 'ok:' || k; exception when others then return sqlstate; end $$;
    grant execute on function public.t_try(text) to anon, authenticated;
  `)
}, 120_000)

afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

describe('M8 - notification_settings.setlog', () => {
  it('열 하나 · boolean · not null · 기본 false', async () => {
    const c = await one(
      `select data_type, is_nullable, column_default from information_schema.columns
        where table_schema='public' and table_name='notification_settings' and column_name='setlog'`,
    )
    expect(c).toEqual({ data_type: 'boolean', is_nullable: 'NO', column_default: 'false' })
    const cols = (await rows(`select column_name from information_schema.columns where table_schema='public' and table_name='notification_settings' order by ordinal_position`)).map((r) => r.column_name)
    expect(cols).toEqual(['user_id', 'messages', 'changes', 'updated_at', 'setlog', 'interview_question', 'interview_revealed', 'setlog_time'])   // 2.0-C C7 칸 3
  })

  it('본인 행만 넣기 · 고치기 · 읽기(78-m1 RLS 그대로) - 다른 칸은 서버 기본값', async () => {
    const a = await user()
    const b = await user()
    expect(await as(a, `insert into notification_settings(user_id, setlog) values (${q(a)}, true) on conflict (user_id) do update set setlog = excluded.setlog`)).toBe('ok:1')
    expect(await one(`select messages, changes, setlog from notification_settings where user_id = $1`, [a])).toEqual({ messages: true, changes: true, setlog: true })
    expect(await as(b, `update notification_settings set setlog = false where user_id = ${q(a)}`)).toBe('ok:0')
    expect(await as(b, `insert into notification_settings(user_id, setlog) values (${q(a)}, false)`)).toBe('42501')
    expect(await as(b, `select 1 from notification_settings where user_id = ${q(a)}`)).toBe('ok:0')
    expect(await as(a, `update notification_settings set setlog = false where user_id = ${q(a)}`)).toBe('ok:1')
    expect(await as(null, `select 1 from notification_settings`)).toBe('42501')
  })
})

describe('M8 - log_app_error 허용 화면', () => {
  it('새 화면 3개는 제 이름으로 · 목록 밖은 other', async () => {
    await db.query(`delete from app_error_daily`)
    for (const s of ['magazine-production', 'interview', 'setlog', 'not-a-screen']) {
      expect(await as(null, `select public.log_app_error(${q(s)}, 'uncaught', '0.1.0', 'web')`)).toBe('ok:1')
    }
    const got = (await rows(`select screen from app_error_daily order by screen`)).map((r) => r.screen)
    expect(got).toEqual(['interview', 'magazine-production', 'other', 'setlog'])
  })

  it('본문은 80-m1과 목록 한 줄만 다르다 · 권한 같음(anon · authenticated 실행 · public 0)', () => {
    const body = (f: string) => {
      const s = fs.readFileSync(path.join(MIG_DIR, f), 'utf8').replace(/\r\n/g, '\n')
      const at = s.indexOf('create or replace function public.log_app_error(')
      return s.slice(at).split('\n')
    }
    const before = body(M1_ERRLOG)
    const after = body(M8)
    expect(after.length).toBe(before.length + 1)
    const added = after.filter((l, i) => l !== before[i] && !before.includes(l))
    expect(added).toEqual(["      'magazine-production', 'interview', 'setlog',"])
    expect(after.filter((l) => l !== added[0])).toEqual(before)
  })

  it('M8 밖 변경 0 - 표 하나 열 하나 · 함수 하나(발송 · 정책 · publication 0)', () => {
    const s = fs.readFileSync(path.join(MIG_DIR, M8), 'utf8').replace(/--.*$/gm, '').toLowerCase()
    expect((s.match(/alter table/g) ?? []).length).toBe(1)
    expect((s.match(/create or replace function/g) ?? []).length).toBe(1)
    expect(s).not.toMatch(/create policy|drop policy|publication|storage\.|push_enqueue|push_recipient|create table/)
  })
})

/**
 * @jest-environment node
 *
 * 2.0-NF ① (위임 `m20-nf` · ROADMAP R197-6 · R197-7 · R199-5 · R199-7 · R201-4) 로컬 시험: 게스트 진술 · 묶음 승인 · 정리 · 프로필 두 칸 · 셋로그 장소 · 협찬 여러 자리.
 * supabase/migrations/ 전체를 PGlite에 적용(원격 0). anon · authenticated 는 `set role`로 흉내 낸다. **해제 · 보관 함수는 부르지 않는다**(정의와 외래키만 본다).
 * 옛 꼴의 초대 · 답이 그대로인지는 `guestOutside20c.test.ts` · `guestPurgeOnPublish20cl.test.ts`(고치지 않음)가 본다.
 */
import { closeAllServers, createMigratedDb, listMigrationFiles, type PgClient } from '../../scripts/db/pgliteMigrations'
import fs from 'fs'
import path from 'path'

jest.setTimeout(60_000)

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
let db: PgClient
let n = 0
const ROOT = path.join(__dirname, '..', '..')
const CR = String.fromCharCode(13)
const readFile = (...p: string[]) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').split(CR).join('')
const FILE = '20261223120000_m20nf_new_fields.sql'
const rows = async (s: string, p?: unknown[]): Promise<Row[]> => (await db.query<Row>(s, p)).rows
const one = async (s: string, p?: unknown[]): Promise<Row> => (await rows(s, p))[0]
const q = (s: string | null) => (s === null ? 'null' : `'${s.replace(/'/g, "''")}'`)

async function user(name?: string): Promise<string> {
  n++
  const id = (await one(`insert into auth.users(email) values ($1) returning id`, [`nf${n}@x.test`])).id as string
  await db.query(`insert into profiles(id,display_name,gender,birth_date,terms_agreed_at,privacy_agreed_at) values ($1,$2,'other','2000-01-01',now(),now())`, [id, name ?? 'P' + n])
  return id
}
/** 이번 달(KST) 1일이 100일째인 커플. */
async function pair(nameA?: string, nameB?: string): Promise<{ a: string; b: string; c: string }> {
  const a = await user(nameA)
  const b = await user(nameB)
  const c = (await one(
    `insert into couples(user_a_id,user_b_id,invite_code,status,relationship_start_date,start_date_set_by)
     values ($1,$2,$3,'active',(date_trunc('month', now() at time zone 'Asia/Seoul')::date - 99),$1) returning id`,
    [a, b, 'N' + String(++n).padStart(7, '0')],
  )).id as string
  return { a, b, c }
}
async function withRole<T>(role: string, uid: string | null, f: () => Promise<T>): Promise<T> {
  await db.query(`set role ${role}`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try {
    return await f()
  } finally {
    await db.query(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const attempt = async (stmt: string) => (await one(`select public.t_try($1) as r`, [stmt])).r as string
const as = (uid: string, stmt: string) => withRole('authenticated', uid, () => attempt(stmt))
const asAnon = (stmt: string) => withRole('anon', null, () => attempt(stmt))
const readAs = (uid: string, sql: string) => withRole('authenticated', uid, () => rows(sql))
/** 받기 함수 - 결과 또는 { error: SQLSTATE }. */
async function receive(token: string, sub?: unknown): Promise<Row> {
  const call = `public.fn_guest_receive(${q(token)}, ${sub === undefined ? 'null' : q(JSON.stringify(sub))}::jsonb)`
  return withRole('anon', null, async () => {
    try {
      return (await one(`select ${call} as r`)).r as Row
    } catch {
      return { error: await attempt(`select ${call}`) }
    }
  })
}
const create = (uid: string, a = 'A01', b = 'B01', who = 'a', c = 'C01') =>
  withRole('authenticated', uid, async () => (await one(`select public.fn_guest_create_statement_invite($1,$2,$3,$4) as r`, [a, b, who, c])).r as Row)
const change = (id: string, a = 'A02', b = 'B02', who = 'b', c = 'C02') => `select public.fn_guest_change_statements(${q(id)}, ${q(a)}, ${q(b)}, ${q(who)}, ${q(c)})`
const three = (pos: [unknown, unknown, unknown], texts: (string | null)[] = []) =>
  Object.fromEntries(['A', 'B', 'C'].map((p, i) => [p, { position: pos[i], ...(texts[i] === undefined ? {} : { text: texts[i] }) }]))
async function send(token: string, nickname: string, extra: Row = {}): Promise<Row> {
  const key = (await receive(token)).key
  return receive(token, { nickname, key, statements: three([0, 3, 6]), ...extra })
}
const partId = async (nickname: string, part: string) =>
  (await one(`select p.id from guest_reply_parts p join guest_replies r on r.id = p.reply_id where r.nickname = $1 and p.part = $2`, [nickname, part])).id as string
const approve = (uid: string, id: string, on = true) => as(uid, `select public.fn_guest_approve_part(${q(id)}, ${on})`)

beforeAll(async () => {
  const m = await createMigratedDb()
  db = m.db
  expect(m.applied).toEqual(listMigrationFiles())
  await db.exec(`
    create or replace function public.t_try(stmt text) returns text language plpgsql as $$
    declare k int; begin execute stmt; get diagnostics k = row_count; return 'ok:' || k; exception when others then return sqlstate; end $$;
    grant execute on function public.t_try(text) to authenticated, anon, service_role;
  `)
}, 180_000)

afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

describe('진술 문장 풀', () => {
  it('승인본 30개와 글자까지 같다 · 앱은 읽기만 · anon 0', async () => {
    const doc = [...readFile('.claude', 'state', 'prompts', 'phase-7', 'guest-statement-pool-approved.md').matchAll(/^\| ([ABC]\d\d)(?: ◎)? \| (.+?) \|$/gm)].map((m) => ({ code: m[1], text: m[2] }))
    expect(doc).toHaveLength(30)
    expect(await rows(`select code, text from guest_statements order by code`)).toEqual(doc)
    const { a } = await pair()
    expect(await readAs(a, `select count(*)::int as k from guest_statements`)).toEqual([{ k: 30 }])
    expect(await as(a, `update guest_statements set text = 'x'`)).toBe('42501')
    expect(await as(a, `insert into guest_statements values ('A11', 'A', 'x')`)).toBe('42501')
    expect(await asAnon(`select 1 from guest_statements`)).toBe('42501')
  })

  it('이름 뒤 조사: 받침 없으면 "다" · 있으면 "이다" · 한글이 아니면 "이다"', async () => {
    const t = async (name: string) => (await one(`select public.guest_statement_text('B01', $1) as t`, [name])).t
    expect(await t('지호')).toBe('먼저 연락하는 쪽은 늘 지호다.')
    expect(await t('세준')).toBe('먼저 연락하는 쪽은 늘 세준이다.')
    expect(await t('서영 ')).toBe('먼저 연락하는 쪽은 늘 서영이다.')
    expect(await t('Jun')).toBe('먼저 연락하는 쪽은 늘 Jun이다.')
    for (const r of await rows(`select public.guest_statement_text(code, '나래') as t from guest_statements`)) expect(r.t).not.toMatch(/[{}]|나래이다/)
  })
})

describe('새 꼴의 초대', () => {
  it('풀 밖 · 갈래가 틀린 문장 · 모르는 사람 거부 · 기념일 없는 달 거부 · 열린 링크는 하나', async () => {
    const { a, b, c } = await pair()
    const make = (...v: (string | null)[]) => `select public.fn_guest_create_statement_invite(${v.map(q).join(',')})`
    for (const bad of [['A11', 'B01', 'a', 'C01'], ['B01', 'B01', 'a', 'C01'], ['A01', 'C01', 'a', 'C01'], ['A01', 'B01', 'c', 'C01'], ['A01', 'B01', null, 'C01'], [null, 'B01', 'a', 'C01'], ['A01', 'B01', 'a', 'C00']]) {
      expect(await as(a, make(...bad))).toBe('22023')
    }
    expect(await asAnon(make('A01', 'B01', 'a', 'C01'))).toBe('42501')
    expect(await as(await user(), make('A01', 'B01', 'a', 'C01'))).toBe('42501')
    const x = await create(a)
    expect(x.form).toBe('statement')
    expect((await create(b, 'A05')).id).toBe(x.id)
    // 직접 쓰기 0 · 꼴이 섞인 행 0
    expect(await as(a, `update guest_invites set statement_a = 'A03'`)).toBe('42501')
    expect(await attempt(`update guest_invites set question_codes = '{G1}' where id = ${q(x.id)}`)).toBe('23514')
    expect(await attempt(`update guest_invites set statement_c = null where id = ${q(x.id)}`)).toBe('23514')
    expect(await attempt(`update guest_invites set statement_a = 'A11' where id = ${q(x.id)}`)).toBe('23514')
    await db.query(`update guest_invites set revoked_at = now() where id = $1`, [x.id])
    await db.query(`update couples set relationship_start_date = date_trunc('month', now() at time zone 'Asia/Seoul')::date - 49 where id = $1`, [c])
    expect(await as(a, make('A01', 'B01', 'a', 'C01'))).toBe('23514')
  })

  it('보기: 문장 셋 · 지문 · 빈 questions(배포된 게스트 웹이 읽는 칸은 모두 있음)', async () => {
    const { a } = await pair('세준', '지호')
    const inv = await create(a, 'A01', 'B01', 'b', 'C01')
    const v = await receive(inv.token)
    expect(v).toMatchObject({ state: 'open', form: 'statement', names: ['세준', '지호'], milestoneLabel: '100일', questions: [], remaining: 10 })
    expect(v.statements).toEqual([
      { part: 'A', text: '두 사람은 처음 봤을 때부터 잘 어울렸다.' },
      { part: 'B', text: '먼저 연락하는 쪽은 늘 지호다.' },
      { part: 'C', text: '10년 뒤에도 두 사람은 지금처럼 장난치며 지낼 것이다.' },
    ])
    for (const k of ['closesOn', 'issueMonth', 'milestoneLabel', 'names', 'questions', 'remaining', 'state']) expect(v).toHaveProperty(k)
  })

  it('바꾸기: 첫 답 전에는 두 사람 누구나 · 다른 커플 0 · 첫 답 뒤 거부 · 문장은 굳고 이름을 바꿔도 그대로', async () => {
    const { a, b } = await pair('세준', '지호')
    const other = await pair()
    const inv = await create(a)
    expect(await as(b, change(inv.id))).toBe('ok:1')
    expect(await as(a, change(inv.id, 'A03', 'B01', 'b', 'C03'))).toBe('ok:1')
    expect(await as(a, change(inv.id, 'A03', 'B11', 'b', 'C03'))).toBe('22023')
    expect(await as(other.a, change(inv.id))).toBe('42501')
    expect(await asAnon(change(inv.id))).toBe('42501')
    expect((await send(inv.token, '친구')).state).toBe('sent')
    for (const u of [a, b]) expect(await as(u, change(inv.id))).toBe('23514')
    await db.query(`update profiles set display_name = '하람' where id = $1`, [b])
    expect((await receive(inv.token)).statements[1].text).toBe('먼저 연락하는 쪽은 늘 지호다.')
    expect(await one(`select statement_b_text from guest_invites where id = $1`, [inv.id])).toEqual({ statement_b_text: '먼저 연락하는 쪽은 늘 지호다.' })
  })

  it('금칙어에 걸린 답도 첫 답이다 · 닫힌 링크는 바꾸기 거부 · 옛 초대는 바꿀 문장이 없다', async () => {
    const { a, b } = await pair()
    const inv = await create(a)
    expect((await send(inv.token, '시 발')).state).toBe('sent')
    expect(await as(b, change(inv.id))).toBe('23514')
    const p2 = await pair()
    const inv2 = await create(p2.a)
    expect(await as(p2.b, `select public.fn_guest_revoke(${q(inv2.id)})`)).toBe('ok:1')
    expect(await as(p2.a, change(inv2.id))).toBe('23514')
    expect((await receive(inv2.token)).state).toBe('closed')
    const p3 = await pair()
    const old = await withRole('authenticated', p3.a, async () => (await one(`select public.fn_guest_create_invite('{G1}'::text[], null) as r`)).r as Row)
    expect(await as(p3.a, change(old.id))).toBe('22023')
  })

  it('보는 사이에 문장이나 이름이 바뀌면 넣지 않고 새 보기를 준다 · 두 함수 모두 초대 행을 잠근다', async () => {
    const { a, b } = await pair('세준', '지호')
    const inv = await create(a, 'A01', 'B01', 'b', 'C01')
    const seen = (await receive(inv.token)).key
    expect(await as(b, change(inv.id, 'A02', 'B01', 'b', 'C01'))).toBe('ok:1')
    const r = await receive(inv.token, { nickname: '친구', key: seen, statements: three([0, 0, 0]) })
    expect(r.state).toBe('changed')
    expect(r.statements[0].text).toBe('두 사람은 웃는 포인트가 같다.')
    await db.query(`update profiles set display_name = '하람' where id = $1`, [b])
    expect((await receive(inv.token, { nickname: '친구', key: r.key, statements: three([0, 0, 0]) })).state).toBe('changed')
    expect(await one(`select count(*)::int as k from guest_replies where invite_id = $1`, [inv.id])).toEqual({ k: 0 })
    for (const [fn, where] of [['fn_guest_receive(text, jsonb)', 'token = p_token'], ['fn_guest_change_statements(uuid, text, text, text, text)', 'id = p_invite_id']]) {
      expect((await one(`select pg_get_functiondef($1::regprocedure) as d`, ['public.' + fn])).d).toContain(`from public.guest_invites where ${where} for update;`)
    }
  })
})

describe('새 꼴의 답', () => {
  it('칸 0 ~ 6 정수 필수 - 7 · 빈 칸 · 소수 · 글자 · 빠진 문장 거부 / 글 100 · 관계 12 · 응원 40 경계', async () => {
    const { a } = await pair()
    const inv = await create(a)
    const bad = async (extra: Row) => (await send(inv.token, '친구', extra)).error
    for (const p of [7, -1, null, 2.5, '3', true]) expect(await bad({ statements: three([0, p, 0]) })).toBe('22023')
    expect(await bad({ statements: { A: { position: 0 }, B: { position: 1 } } })).toBe('22023')
    expect(await bad({ statements: { A: {}, B: { position: 1 }, C: { position: 1 } } })).toBe('22023')
    expect(await bad({ statements: { ...three([0, 0, 0]), D: { position: 1 } } })).toBe('22023')
    expect(await bad({ statements: three([0, 0, 0], ['가'.repeat(101)]) })).toBe('22023')
    expect(await bad({ relation: '가'.repeat(13) })).toBe('22023')
    expect(await bad({ cheer: '가'.repeat(41) })).toBe('22023')
    expect(await bad({ key: null })).toBe('22023')
    expect((await send(inv.token, ' ')).error).toBe('22023')
    expect((await send(inv.token, '가'.repeat(21))).error).toBe('22023')
    expect(await one(`select count(*)::int as k from guest_replies where invite_id = $1`, [inv.id])).toEqual({ k: 0 })
    expect((await send(inv.token, '경계', { relation: '가'.repeat(12), cheer: '나'.repeat(40), statements: three([0, 3, 6], ['다'.repeat(100), ' ', null]) })).state).toBe('sent')
    expect(await rows(`select p.part, p.position, p.body, p.approved_by_a or p.approved_by_b as ok from guest_reply_parts p join guest_replies r on r.id = p.reply_id where r.nickname = '경계' order by p.part`)).toEqual([
      { part: 'A', position: 0, body: '다'.repeat(100), ok: false }, { part: 'B', position: 3, body: null, ok: false },
      { part: 'C', position: 6, body: null, ok: false }, { part: 'cheer', position: null, body: '나'.repeat(40), ok: false },
    ])
    // 관계 · 응원은 선택
    expect((await send(inv.token, '간단', { relation: '  ' })).state).toBe('sent')
    expect(await one(`select relation, (select count(*)::int from guest_reply_parts where reply_id = r.id) as k from guest_replies r where nickname = '간단'`)).toEqual({ relation: null, k: 3 })
  })

  it('옛 초대에는 옛 꼴로만 · 새 초대에는 새 꼴로만', async () => {
    const p = await pair()
    const inv = await create(p.a)
    expect((await receive(inv.token, { nickname: '친구', answers: { g1: '좋아요' } })).error).toBe('22023')
    expect((await send(inv.token, '친구', { answers: { g1: '좋아요' } })).error).toBe('22023')
    const p2 = await pair()
    const old = await withRole('authenticated', p2.a, async () => (await one(`select public.fn_guest_create_invite('{G1}'::text[], null) as r`)).r as Row)
    expect((await receive(old.token, { nickname: '친구', key: 'x', statements: three([0, 0, 0]) })).error).toBe('22023')
    expect((await receive(old.token, { nickname: '친구', answers: { g1: '좋아요' }, cheer: '축하해' })).error).toBe('22023')
    expect((await receive(old.token, { nickname: '친구', answers: { g1: '좋아요' } })).state).toBe('sent')
    expect(await one(`select form, statement_a_text from guest_invites where id = $1`, [old.id])).toEqual({ form: 'question', statement_a_text: null })
  })

  it('금칙어: 닉네임 · 관계 · 글 · 응원 어디든 → 두 사람 목록에 안 보임 · 승인 불가 · 10개에는 셈', async () => {
    const { a, b } = await pair()
    const inv = await create(a)
    await send(inv.token, '병신')
    await send(inv.token, '걸림1', { relation: '지 랄' })
    await send(inv.token, '걸림2', { cheer: '씨.발' })
    await send(inv.token, '걸림3', { statements: three([1, 1, 1], [null, null, '꺼져 bitch']) })
    for (let i = 0; i < 6; i++) expect((await send(inv.token, `보임${i}`)).state).toBe('sent')
    expect(await receive(inv.token)).toEqual({ state: 'full' })
    for (const u of [a, b]) {
      expect(await readAs(u, `select nickname from guest_replies where nickname not like '보임%'`)).toEqual([])
      expect(await readAs(u, `select count(*)::int as k from guest_reply_parts`)).toEqual([{ k: 18 }])
    }
    expect(await approve(a, await partId('걸림2', 'cheer'))).toBe('42501')
  })

  it('승인: 묶음마다 · 응원도 따로 · 내 칸만 · 다른 커플 0 · 직접 쓰기 0 · anon 0', async () => {
    const { a, b, c } = await pair()
    const other = await pair()
    const inv = await create(a)
    await send(inv.token, '승인친구', { cheer: '오래오래' })
    const A = await partId('승인친구', 'A')
    const cheer = await partId('승인친구', 'cheer')
    expect(await approve(a, A)).toBe('ok:1')
    expect(await approve(b, cheer)).toBe('ok:1')
    const state = `select part, approved_by_a as a, approved_by_b as b from guest_reply_parts where couple_id = '${c}' order by part`
    expect(await readAs(b, state)).toEqual([
      { part: 'A', a: true, b: false }, { part: 'B', a: false, b: false }, { part: 'C', a: false, b: false }, { part: 'cheer', a: false, b: true },
    ])
    expect(await approve(a, A, false)).toBe('ok:1')
    expect((await readAs(a, state))[0]).toEqual({ part: 'A', a: false, b: false })
    for (const id of [A, cheer]) {
      expect(await approve(other.a, id)).toBe('42501')
      expect(await asAnon(`select public.fn_guest_approve_part(${q(id)}, true)`)).toBe('42501')
      expect(await as(a, `update guest_reply_parts set approved_by_b = true where id = ${q(id)}`)).toBe('42501')
    }
    for (const t of ['guest_replies', 'guest_reply_parts']) {
      expect(await readAs(other.b, `select 1 from ${t} where couple_id = '${c}'`)).toEqual([])
      for (const s of [`select 1 from ${t}`, `delete from ${t}`]) expect(await asAnon(s)).toBe('42501')
      expect(await as(a, `delete from ${t}`)).toBe('42501')
    }
  })
})

describe('발행 뒤 정리', () => {
  it('승인된 묶음만 남는다 · 모두 지워진 사람은 행도 지움 · 기간 밖 · 옛 답은 그 규칙 그대로 · 되풀이 0', async () => {
    const { a, b, c } = await pair()
    const inv = await create(a)
    await send(inv.token, '일부', { cheer: '축하' })
    await send(inv.token, '전부아님')
    await send(inv.token, '한쪽만')
    await send(inv.token, '병신')
    for (const u of [a, b]) for (const p of ['B', 'cheer']) await approve(u, await partId('일부', p))
    await approve(a, await partId('한쪽만', 'A'))
    // 같은 달의 옛 꼴 초대 하나(무효화한 것) - 둘 다 고른 글 1 · 아닌 글 1
    const day = (await one(`select milestone_date::text as d from guest_invites where id = $1`, [inv.id])).d as string
    const old = (await one(`insert into guest_invites(couple_id,token,milestone_type,milestone_date,milestone_days,question_codes,expires_at,revoked_at) values ($1, md5('o1') || md5('o2'), 'days', $2, 100, '{G1}', now(), now()) returning id`, [c, day])).id
    await db.query(`insert into guest_responses(invite_id,couple_id,nickname,answer_g1,approved_by_a,approved_by_b) values ($1,$2,'옛1','글',true,true), ($1,$2,'옛2','글',true,false)`, [old, c])
    const month = day.slice(0, 7)
    const issue = (await one(`insert into issues(couple_id,issue_type,issue_number,period_start,period_end) values ($1,(enum_range(null::issue_type))[1],1,$2::date,($2::date + interval '1 month - 1 day')::date) returning id`, [c, month + '-01'])).id
    await db.query(`insert into corners(couple_id,issue_id,corner_type,period_start,period_end,status,content) select $1,$2,(enum_range(null::corner_type))[1],period_start,period_end,'ready','{"k":1}' from issues where id = $2`, [c, issue])
    const purge = async (apply: boolean) => (await one(`select public.guest_purge_unpublished($1, $2) as r`, [issue, apply])).r
    const others = async () => (await one(`select count(*)::int as k from guest_reply_parts where couple_id <> $1`, [c])).k
    const before = await others()
    // 새 꼴 13묶음 가운데 2 남김 + 옛 글 2 가운데 1 남김
    expect(await purge(false)).toEqual({ invites: 2, purge: 12, keep: 3 })
    expect(await purge(true)).toEqual({ invites: 0, purge: 0, keep: 0 })   // 발행 전에는 지우지 않는다
    await db.query(`select public.fn_publish_issue($1)`, [issue])
    expect(await rows(`select r.nickname, p.part from guest_replies r left join guest_reply_parts p on p.reply_id = r.id where r.couple_id = $1 order by 2`, [c])).toEqual([
      { nickname: '일부', part: 'B' }, { nickname: '일부', part: 'cheer' },
    ])
    expect(await rows(`select nickname from guest_responses where couple_id = $1`, [c])).toEqual([{ nickname: '옛1' }])
    expect(await purge(true)).toEqual({ invites: 2, purge: 0, keep: 3 })
    expect(await others()).toBe(before)
  })
})

describe('프로필 두 칸', () => {
  it('비어 있어도 됨 · 길이와 글자 · 본인만 고침 · 상대는 읽기만 · 다른 커플 0', async () => {
    const { a, b } = await pair()
    const other = await pair()
    expect(await one(`select side_label, roman_name from profiles where id = $1`, [a])).toEqual({ side_label: null, roman_name: null })
    const set = (col: string, v: string | null, id = a) => `update profiles set ${col} = ${q(v)} where id = ${q(id)}`
    expect(await as(a, set('side_label', '가'.repeat(8)))).toBe('ok:1')
    for (const v of ['가'.repeat(9), '', '  ']) expect(await as(a, set('side_label', v))).toBe('23514')
    for (const v of ['Sejun', 'Seo-yeong Kim', 'a'.repeat(20)]) expect(await as(a, set('roman_name', v))).toBe('ok:1')
    for (const v of ['세준', 'Jun1', ' Jun', 'Jun-', 'a'.repeat(21), '']) expect(await as(a, set('roman_name', v))).toBe('23514')
    expect(await as(b, set('side_label', '내것'))).toBe('ok:0')
    expect(await readAs(b, `select roman_name from profiles where id = '${a}'`)).toEqual([{ roman_name: 'a'.repeat(20) }])
    expect(await readAs(other.a, `select roman_name from profiles where id = '${a}'`)).toEqual([])
    expect(await as(a, set('side_label', null))).toBe('ok:1')
    expect(await as(a, `update profiles set birth_date = '1999-01-01' where id = ${q(a)}`)).toBe('42501')   // 다른 칸의 권한은 그대로
  })
})

describe('각자의 하루 장소', () => {
  const setlog = (c: string, u: string, place?: string | null) =>
    `insert into data_entries(couple_id, author_id, entry_type, storage_path, text_content${place === undefined ? '' : ', place_name'}) values (${q(c)}, ${q(u)}, 'setlog', 'c/e/x.jpg', '한 문장'${place === undefined ? '' : ', ' + q(place)})`
  it('선택 · 20자까지 · 21자 거부 · 빈 값 저장 · 데이트 기록의 장소는 한도 그대로', async () => {
    const { a, c } = await pair()
    for (const p of [undefined, null, '', '집', '가'.repeat(20)]) expect(await as(a, setlog(c, a, p))).toBe('ok:1')
    expect(await as(a, setlog(c, a, '가'.repeat(21)))).toBe('23514')
    expect(await as(a, `insert into data_entries(couple_id, author_id, entry_type, storage_path, place_name) values (${q(c)}, ${q(a)}, 'photo', 'c/e/y.jpg', ${q('가'.repeat(60))})`)).toBe('ok:1')
  })

  it('상대의 셋로그는 장소도 문장도 못 고침 · 사진을 셋로그로 바꾸는 길 0 · 데이트 사진의 위치 보정은 지금처럼 상대도 됨', async () => {
    const { a, b, c } = await pair()
    await as(a, setlog(c, a, '집'))
    const mine = `where couple_id = ${q(c)} and entry_type = 'setlog'`
    expect(await as(b, `update data_entries set place_name = '회사' ${mine}`)).toBe('ok:0')
    expect(await as(b, `update data_entries set text_content = '바꿈' ${mine}`)).toBe('ok:0')
    expect(await as(a, `update data_entries set place_name = '회사 앞' ${mine}`)).toBe('ok:1')
    expect(await as(a, `update data_entries set author_id = ${q(b)} ${mine}`)).toBe('42501')
    await as(a, `insert into data_entries(couple_id, author_id, entry_type, storage_path, text_content) values (${q(c)}, ${q(a)}, 'photo', 'c/e/z.jpg', '글')`)
    const photo = `where couple_id = ${q(c)} and entry_type = 'photo'`
    expect(await as(b, `update data_entries set place_name = '망원' ${photo}`)).toBe('ok:1')
    expect(await as(b, `update data_entries set entry_type = 'setlog' ${photo}`)).toBe('42501')
    // 지우기는 문장과 같은 길(본인 기록 지우기 함수) - 지운 기록은 두 사람 모두에게 안 보인다
    const id = (await one(`select id from data_entries ${mine}`)).id
    expect(await as(b, `select public.fn_delete_own_entry(${q(id)})`)).toBe('42501')
    expect(await as(a, `select public.fn_delete_own_entry(${q(id)})`)).toBe('ok:1')
    expect(await readAs(b, `select place_name from data_entries where id = '${id}'`)).toEqual([])
  })
})

describe('협찬 여러 자리', () => {
  it('자리 1 ~ 10 · 같은 자리 둘 0 · 옛 넣기 = 1번 · 새 칸의 막음 값 · 앱 읽기 · 쓰기 0', async () => {
    const { a } = await pair()
    const put = (slot: number, more = '', vals = '') => `insert into sponsor_slots(period_month, slot_no, brand, headline${more}) values ('2027-03-01', ${slot}, '가게', '문구'${vals})`
    expect(await attempt(`insert into sponsor_slots(period_month, brand, headline) values ('2027-03-01', '가게', '문구')`)).toBe('ok:1')
    expect(await attempt(put(1))).toBe('23505')
    expect(await attempt(put(10, ', name_en, category, area, benefit, logo_path, word_en', `, 'Shop', '꽃집', '망원', '첫 주문 10%', 'sponsor/2027-03/logo.svg', 'Letters'`))).toBe('ok:1')
    for (const s of [0, 11]) expect(await attempt(put(s))).toBe('23514')
    expect(await attempt(put(2, ', word_en', `, 'Flowers1'`))).toBe('23514')
    expect(await attempt(put(2, ', logo_path', `, '../logo.svg'`))).toBe('23514')
    for (const s of [`select benefit from sponsor_slots`, put(3), `delete from sponsor_slots`]) {
      expect(await as(a, s)).toBe('42501')
      expect(await asAnon(s)).toBe('42501')
    }
    // 운영 스크립트의 upsert 모양
    expect(readFile('scripts', 'ops', 'sponsorSlot.ts')).toContain(`onConflict: 'period_month,slot_no'`)
    expect(await withRole('service_role', null, () => attempt(`insert into sponsor_slots(period_month, slot_no, brand, headline) values ('2027-03-01', 1, '새 가게', '문구') on conflict (period_month, slot_no) do update set brand = excluded.brand`))).toBe('ok:1')
  })
})

describe('공통', () => {
  it('새 표 RLS 100% · realtime 0 · anon이 부를 수 있는 새 함수 0', async () => {
    const tables = ['guest_reply_parts', 'guest_replies', 'guest_statements']
    expect(await rows(`select relname, relrowsecurity as rls from pg_class where relname = any($1) order by 1`, [tables.sort()])).toEqual(
      ['guest_replies', 'guest_reply_parts', 'guest_statements'].map((relname) => ({ relname, rls: true })).sort((x, y) => (x.relname < y.relname ? -1 : 1)))
    expect(await rows(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = any($1)`, [tables])).toEqual([])
    const fns = [...readFile('supabase', 'migrations', FILE).matchAll(/^create or replace function public\.(\w+)/gm)].map((m) => m[1])
    expect(fns).toHaveLength(9)
    const can = async (role: string) => (await rows(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($2) and has_function_privilege($1, p.oid, 'execute') order by 1`, [role, fns])).map((r) => r.proname)
    expect(await can('anon')).toEqual(['fn_guest_receive'])
    expect(await can('authenticated')).toEqual(['fn_guest_approve_part', 'fn_guest_change_statements', 'fn_guest_create_statement_invite'])
    expect(await can('service_role')).toEqual(['guest_purge_unpublished'])
  })

  it('해제 · 탈퇴: 초대 → 답 → 묶음 cascade · 커플 cascade · 해제 함수가 초대를 지움(정의만 - 호출 0)', async () => {
    expect(await rows(`select conrelid::regclass::text as t, confrelid::regclass::text as r, confdeltype as del from pg_constraint
      where contype = 'f' and conrelid::regclass::text in ('guest_replies', 'guest_reply_parts') order by 1, 2`)).toEqual([
      { t: 'guest_replies', r: 'couples', del: 'c' }, { t: 'guest_replies', r: 'guest_invites', del: 'c' },
      { t: 'guest_reply_parts', r: 'couples', del: 'c' }, { t: 'guest_reply_parts', r: 'guest_replies', del: 'c' },
    ])
    const def = (await one(`select pg_get_functiondef('public.execute_dissolution(uuid)'::regprocedure) as d`)).d
    expect(def).toContain('delete from public.guest_invites where couple_id = d.couple_id;')
    expect(def).toContain('delete from public.data_entries where couple_id = d.couple_id and author_id = d.initiated_by;')
    // 실제로 초대 행을 지우면 새 두 표에 남는 행 0
    const { a, c } = await pair()
    const inv = await create(a)
    await send(inv.token, '지워질이', { cheer: '축하' })
    await db.query(`delete from guest_invites where couple_id = $1`, [c])
    expect(await one(`select (select count(*)::int from guest_replies where couple_id = $1) as r, (select count(*)::int from guest_reply_parts where couple_id = $1) as p`, [c])).toEqual({ r: 0, p: 0 })
  })

  it('파일 범위: 파괴 함수 호출 0 · 얼굴 벡터 칸 0 · 받기 함수의 옛 본문 줄은 셈 한 줄 말고 모두 그대로', () => {
    const now = readFile('supabase', 'migrations', FILE)
    const code = now.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    expect(code).not.toMatch(/execute_dissolution|apply_retention_policy|run_due_dissolutions|embedding|descriptor|face_/i)
    const body = (s: string) => s.slice(s.indexOf('create or replace function public.fn_guest_receive('), s.indexOf('\n$$;', s.indexOf('create or replace function public.fn_guest_receive('))).split('\n')
    const before = body(readFile('supabase', 'migrations', '20261201120000_m20c_outside.sql'))
    const after = body(now)
    expect(before.filter((l) => !after.includes(l))).toEqual(['  select count(*) into v_count from public.guest_responses where invite_id = v_inv.id;'])
  })
})

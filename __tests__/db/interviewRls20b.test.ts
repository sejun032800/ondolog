/**
 * @jest-environment node
 *
 * 2.0-B (위임 `m20-b` ① · ROADMAP R162-7 M1 ~ M7) 시험: 셋로그 행 모양 · 인터뷰 3표 RLS · 공개 전 차단 · 함수 · 해제 경로.
 * supabase/migrations/ 전체를 PGlite에 적용(원격 0 - `scripts/db/pgliteMigrations.ts`, 다른 PGlite 시험과 같은 방식 `__tests__/db/pushNotify78m1.test.ts`).
 * 요청 사용자는 request.jwt.claim.sub 설정값 + `set role authenticated`로 흉내 낸다. **해제 · 보관 함수는 부르지 않는다**(정의만 본다 - R34-3).
 */
import fs from 'fs'
import path from 'path'
import { closeAllServers, createMigratedDb, listMigrationFiles, type PgClient } from '../../scripts/db/pgliteMigrations'
import { INTERVIEW_QUESTION_POOL } from '../../src/constants/interviewQuestionPool'
import { pickInterviewQuestions } from '../../src/engine/interviewRounds'
import { fnv1a32 } from '../../src/engine/roughGuess'

// D2-b ③(R176-2 · D2 A5와 같은 처리): "60주 동안 매주 DB가 고른 3개 …" = 단독 통과인데 CPU 부하 아래(전체 jest + 코어 부하) 5초 기본 한도 초과(D2 기록 6회 중 3회).
// 한도를 넘긴 본문은 jest가 멈추지 않아 다음 시험과 섞일 수 있다. 원인 = 시간 한도. 이 파일만 한도를 둔다(beforeAll 180초 · guestOutside20c 60초와 같은 결).
jest.setTimeout(60_000)

let db: PgClient
let n = 0
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const one = async (s: string, p?: unknown[]): Promise<Row> => (await db.query<Row>(s, p)).rows[0]
const rows = async (s: string, p?: unknown[]): Promise<Row[]> => (await db.query<Row>(s, p)).rows

async function user(): Promise<string> {
  n++
  const id = (await one(`insert into auth.users(email) values ($1) returning id`, [`iv${n}@x.test`])).id as string
  await db.query(`insert into profiles(id,display_name,gender,birth_date,terms_agreed_at,privacy_agreed_at) values ($1,$2,'other','2000-01-01',now(),now())`, [id, 'P' + n])
  return id
}
async function couple(a: string, b: string | null, status = 'active'): Promise<string> {
  return (await one(`insert into couples(user_a_id,user_b_id,invite_code,status) values ($1,$2,$3,$4::couple_status) returning id`, [a, b, 'I' + String(++n).padStart(7, '0'), status])).id as string
}
/** uid로 한 문장 - 'ok:행수' 또는 SQLSTATE. */
async function as(uid: string, stmt: string): Promise<string> {
  await db.query(`set role authenticated`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid])
  try {
    return (await one(`select public.t_try($1) as r`, [stmt])).r as string
  } finally {
    await db.query(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
/** uid로 읽기(RLS 적용). */
async function readAs(uid: string, sql: string): Promise<Row[]> {
  await db.query(`set role authenticated`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid])
  try {
    return await rows(sql)
  } finally {
    await db.query(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const q = (s: string) => `'${s.replace(/'/g, "''")}'`

/** 소유자 권한으로 회차 하나(시작일 지정 - 함수는 오늘 주만 만들므로 시험은 직접 넣는다). */
async function round(coupleId: string, start: string): Promise<string> {
  return (
    await one(
      `insert into interview_rounds(couple_id, period_start, period_end, question_ids)
       values ($1, $2::date, $2::date + 6, public.interview_pick_questions($1, $2::date)) returning id`,
      [coupleId, start],
    )
  ).id as string
}
const answer = (uid: string, roundId: string, coupleId: string, ref: string, own: string | null, predicted: string | null) =>
  as(uid, `insert into interview_answers(round_id, couple_id, user_id, question_ref, own_answer, predicted_partner_answer)
           values (${q(roundId)}, ${q(coupleId)}, ${q(uid)}, ${q(ref)}, ${own === null ? 'null' : q(own)}, ${predicted === null ? 'null' : q(predicted)})`)

beforeAll(async () => {
  const m = await createMigratedDb()
  db = m.db
  expect(m.applied).toEqual(listMigrationFiles())
  await db.exec(`
    create or replace function public.t_try(stmt text) returns text language plpgsql as $$
    declare k int; begin execute stmt; get diagnostics k = row_count; return 'ok:' || k; exception when others then return sqlstate; end $$;
    grant execute on function public.t_try(text) to authenticated;
  `)
}, 180_000)

afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

describe('M1 · M2 enum 값 · 셋로그 행 모양', () => {
  it('entry_type에 setlog · corner_type에 부속 4값이 있다(셋로그 · 인터뷰 코너 값은 002 그대로)', async () => {
    const e = (await rows(`select unnest(enum_range(null::entry_type))::text as v`)).map((r) => r.v)
    expect(e).toEqual(['photo', 'memo', 'drawing', 'setlog'])
    const c = (await rows(`select unnest(enum_range(null::corner_type))::text as v`)).map((r) => r.v)
    expect(c.slice(-4)).toEqual(['photo_break', 'next_month', 'colophon', 'publication_note'])
    expect(c).toEqual(expect.arrayContaining(['offline_setlog', 'couple_interview']))
  })

  it('셋로그 행 = 사진 + 한 문장(60자) · 데이트에 붙지 않음 - 사진 · 메모 · 그림 행은 그대로 들어간다', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    const ins = (type: string, extra: string) =>
      as(a, `insert into data_entries(couple_id, author_id, entry_type, ${extra.split('=')[0]}) values (${q(c)}, ${q(a)}, '${type}', ${extra.split('=')[1]})`)
    expect(await as(a, `insert into data_entries(couple_id, author_id, entry_type, storage_path, text_content, captured_at) values (${q(c)}, ${q(a)}, 'setlog', 'c/s1.jpg', '퇴근길 하늘', now())`)).toBe('ok:1')
    expect(await as(a, `insert into data_entries(couple_id, author_id, entry_type, storage_path) values (${q(c)}, ${q(a)}, 'setlog', 'c/s2.jpg')`)).toBe('23514')   // 문장 없음
    expect(await as(a, `insert into data_entries(couple_id, author_id, entry_type, text_content) values (${q(c)}, ${q(a)}, 'setlog', '사진 없음')`)).toBe('23514')
    expect(await as(a, `insert into data_entries(couple_id, author_id, entry_type, storage_path, text_content) values (${q(c)}, ${q(a)}, 'setlog', 'c/s3.jpg', ${q('가'.repeat(61))})`)).toBe('23514')
    expect(await as(a, `insert into data_entries(couple_id, author_id, entry_type, storage_path, text_content) values (${q(c)}, ${q(a)}, 'setlog', 'c/s4.jpg', ${q('가'.repeat(60))})`)).toBe('ok:1')
    expect(await ins('photo', 'storage_path=\'c/p.jpg\'')).toBe('ok:1')
    expect(await ins('memo', 'text_content=\'메모\'')).toBe('ok:1')
    expect(await ins('drawing', 'drawing_path=\'c/d.png\'')).toBe('ok:1')
  })
})

describe('M3 질문 풀 - 승인본 60 원문 그대로', () => {
  it('DB 씨앗 = 상수 표 = 문서(코드 · 유형 · 문장 · 계절)', async () => {
    const dbPool = await rows(`select code, category, text, season from interview_questions order by code`)
    const constPool = [...INTERVIEW_QUESTION_POOL].sort((x, y) => (x.code < y.code ? -1 : 1)).map((x) => ({ ...x }))
    expect(dbPool).toEqual(constPool)
    const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'magazine-2-0', 'interview-question-pool-r157.md'), 'utf8')
    const docRows = [...doc.matchAll(/^\| ([TOR]\d\d) \| (.+?) \|\s*$/gm)].map((m) => ({ code: m[1], text: m[2].replace(/\s*※(겨울|여름|봄|가을)$/, '') }))
    expect(docRows).toHaveLength(60)
    expect(docRows.map((r) => r.text)).toEqual(INTERVIEW_QUESTION_POOL.map((r) => r.text))
    expect(INTERVIEW_QUESTION_POOL.filter((r) => r.season !== null).map((r) => [r.code, r.season])).toEqual([['T19', 'winter'], ['T20', 'summer']])
  })

  it('로그인 사용자는 읽기만 - 쓰기 0', async () => {
    const a = await user()
    expect((await readAs(a, `select count(*)::int as n from interview_questions`))[0].n).toBe(60)
    expect(await as(a, `insert into interview_questions(code, category, text) values ('T99', 'taste', '시험')`)).toBe('42501')
    expect(await as(a, `update interview_questions set text = '바꿈' where code = 'T01'`)).toBe('42501')
    expect(await as(a, `delete from interview_questions where code = 'T01'`)).toBe('42501')
  })
})

describe('② 질문 고르기 - DB 함수 = 엔진(같은 규칙)', () => {
  it('fnv1a32 값이 엔진과 같다', async () => {
    for (const s of ['', 'a', 'couple|2026-09-14|taste', '11111111-2222-3333-4444-555555555555|2026-12-07|relation', '가나다']) {
      expect(Number((await one(`select public.interview_fnv1a32($1) as h`, [s])).h)).toBe(fnv1a32(s))
    }
  })

  it('60주 동안 매주 DB가 고른 3개 = 엔진이 고른 3개 · 26주 안 반복 0 · 계절 태그 · 고갈 뒤 가장 오래전 것', async () => {
    const a = await user()
    const b = await user()
    const c = await couple(a, b)
    const codeOf = new Map((await rows(`select id, code from interview_questions`)).map((r) => [r.id as string, r.code as string]))
    const history: { periodStart: string; codes: string[] }[] = []
    let start = new Date('2026-01-05T00:00:00Z')   // 월요일
    for (let w = 0; w < 60; w += 1) {
      const s = start.toISOString().slice(0, 10)
      const id = await round(c, s)
      const ids = (await one(`select question_ids from interview_rounds where id = $1`, [id])).question_ids as string[]
      const codes = ids.map((x) => codeOf.get(x) as string)
      expect(codes).toEqual(pickInterviewQuestions({ coupleId: c, periodStart: s, pool: INTERVIEW_QUESTION_POOL, history }))
      const month = Number(s.slice(5, 7))
      if (codes.includes('T19')) expect([12, 1, 2]).toContain(month)
      if (codes.includes('T20')) expect([6, 7, 8]).toContain(month)
      history.push({ periodStart: s, codes })
      start = new Date(start.getTime() + 7 * 86_400_000)
    }
    // 26주 안 반복 0 - 후보가 남아 있는 동안(유형마다 18 ~ 19개라 19주째부터는 고갈 규칙)
    for (let i = 0; i < 18; i += 1) {
      for (let j = i + 1; j < 18; j += 1) for (const code of history[i].codes) expect(history[j].codes).not.toContain(code)
    }
  })
})

describe('M4 ~ M6 우리 사이 RLS · 공개 전 차단', () => {
  let a: string, b: string, x: string, y: string, c: string, other: string, r: string

  beforeAll(async () => {
    a = await user()
    b = await user()
    x = await user()
    y = await user()
    c = await couple(a, b)
    other = await couple(x, y)
    r = await round(c, '2026-09-14')
    expect(await answer(a, r, c, 'q1', '가을', '여름')).toBe('ok:1')
    expect(await answer(a, r, c, 'q2', '집 앞 공원', null)).toBe('ok:1')
    expect(await answer(b, r, c, 'q1', '여름', '가을')).toBe('ok:1')
  })

  it('회차 표: 그 커플 두 사람만 읽고 직접 쓰기 0', async () => {
    expect(await readAs(a, `select id from interview_rounds`)).toHaveLength(1)
    expect(await readAs(x, `select id from interview_rounds`)).toHaveLength(0)
    expect(await as(a, `update interview_rounds set status = 'revealed', revealed_at = now()`)).toBe('42501')
    expect(await as(a, `insert into interview_rounds(couple_id, period_start, period_end, question_ids) values (${q(c)}, '2026-09-21', '2026-09-27', '{}')`)).toBe('42501')
    expect(await as(a, `delete from interview_rounds`)).toBe('42501')
  })

  it('1. 공개 전 상대 답 직접 select 0행(내 행은 읽힘)', async () => {
    expect(await readAs(a, `select user_id from interview_answers where user_id = ${q(b)}`)).toHaveLength(0)
    expect(await readAs(a, `select user_id from interview_answers`)).toHaveLength(2)
    expect((await readAs(a, `select distinct user_id from interview_answers`)).map((z) => z.user_id)).toEqual([a])
  })

  it('2. 공개 전 상대 답을 함수 · 뷰 · 조인으로 우회해도 0', async () => {
    expect(await readAs(a, `select r.id from interview_rounds r join interview_answers x on x.round_id = r.id where x.user_id = ${q(b)}`)).toHaveLength(0)
    expect((await readAs(a, `select count(*)::int as n from interview_answers where round_id = ${q(r)}`))[0].n).toBe(2)   // 집계도 내 행만
    // 새 표 이름을 본문에 담은 security definer 함수 · 뷰가 없다(공개 전환 함수 · 지킴이 트리거 · 해제 실행 · 회차 열기 외)
    const fns = (await rows(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                              where n.nspname = 'public' and p.prosecdef and pg_get_functiondef(p.oid) ~ 'interview_answers' order by 1`)).map((z) => z.proname)
    expect(fns).toEqual(['execute_dissolution', 'fn_interview_submit', 'tg_interview_answers_guard'])
    expect(await rows(`select viewname from pg_views where schemaname = 'public' and definition ~ 'interview_'`)).toEqual([])
    // 상대 행은 고쳐지지도 않는다(0행)
    expect(await as(a, `update interview_answers set own_answer = '바꿈' where user_id = ${q(b)}`)).toBe('ok:0')
    // 남의 이름으로 넣기 0
    expect(await as(a, `insert into interview_answers(round_id, couple_id, user_id, question_ref, own_answer) values (${q(r)}, ${q(c)}, ${q(b)}, 'q3', '대신')`)).toBe('42501')
  })

  it('3. 공개 전 상대 제출 여부를 알 수 있는 칸 0 - 회차 행 · 집계 · 함수 결과', async () => {
    const roundCols = (await rows(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'interview_rounds' order by ordinal_position`)).map((z) => z.column_name)
    expect(roundCols).toEqual(['id', 'couple_id', 'period_start', 'period_end', 'question_ids', 'generated_question', 'status', 'opened_at', 'revealed_at'])
    // b가 제출해도 a가 보는 회차 행은 바뀌지 않는다
    const before = await readAs(a, `select * from interview_rounds where id = ${q(r)}`)
    expect(await as(b, `select public.fn_interview_submit(${q(r)})`)).toBe('ok:1')
    const after = await readAs(a, `select * from interview_rounds where id = ${q(r)}`)
    expect(after).toEqual(before)
    expect(after[0].status).toBe('open')
    // 제출 시각 칸은 앱이 쓰지 못한다(열 권한 0)
    expect(await as(a, `update interview_answers set submitted_at = now() where user_id = ${q(a)}`)).toBe('42501')
    expect(await readAs(a, `select user_id from interview_answers where submitted_at is not null`)).toHaveLength(0)   // a에게 b의 제출 0
  })

  it('150자 넘으면 거부(답 · 짐작 각각) - 150자는 들어간다', async () => {
    expect(await answer(a, r, c, 'q3', '가'.repeat(151), null)).toBe('23514')
    expect(await answer(a, r, c, 'q3', '가', '나'.repeat(151))).toBe('23514')
    expect(await answer(a, r, c, 'q3', '가'.repeat(150), '나'.repeat(150))).toBe('ok:1')
    expect(await answer(a, r, c, 'q4', 'Q4 없음', null)).toBe('23514')   // Q4가 없는 회차
  })

  it('4. 공개 뒤 읽힘 - 두 사람 모두 제출하면 함수가 revealed로 바꾼다', async () => {
    expect((await readAs(a, `select public.fn_interview_submit(${q(r)}) as s`))[0].s).toBe('revealed')
    const seen = await readAs(a, `select user_id, question_ref, own_answer, predicted_partner_answer from interview_answers where user_id = ${q(b)}`)
    expect(seen).toEqual([{ user_id: b, question_ref: 'q1', own_answer: '여름', predicted_partner_answer: '가을' }])
    expect((await readAs(b, `select count(*)::int as n from interview_answers`))[0].n).toBe(4)
  })

  it('5. 공개 뒤 내 답 수정 0 · 새 답 0', async () => {
    expect(await as(a, `update interview_answers set own_answer = '겨울' where user_id = ${q(a)} and question_ref = 'q1'`)).toBe('ok:0')
    expect(await answer(b, r, c, 'q2', '늦게 쓴 답', null)).toBe('42501')
    expect((await readAs(a, `select own_answer from interview_answers where user_id = ${q(a)} and question_ref = 'q1'`))[0].own_answer).toBe('가을')
  })

  it('6. 다른 커플은 0(공개 뒤에도) · 다른 커플 회차에 쓰기 · 제출 0', async () => {
    expect(await readAs(x, `select id from interview_answers`)).toHaveLength(0)
    expect(await readAs(x, `select id from interview_rounds`)).toHaveLength(0)
    const r2 = await round(c, '2026-09-21')
    expect(await as(x, `insert into interview_answers(round_id, couple_id, user_id, question_ref, own_answer) values (${q(r2)}, ${q(c)}, ${q(x)}, 'q1', '침입')`)).toBe('42501')
    expect(await as(x, `insert into interview_answers(round_id, couple_id, user_id, question_ref, own_answer) values (${q(r2)}, ${q(other)}, ${q(x)}, 'q1', '커플 바꿔치기')`)).toBe('42501')
    expect(await as(x, `select public.fn_interview_submit(${q(r2)})`)).toBe('42501')
  })

  it('제출은 내 답이 하나 이상일 때만 · 이번 주 회차 열기는 활성 커플만(해제 유예 · 혼자 0) · 두 번 불러도 한 행', async () => {
    const r3 = await round(c, '2026-09-28')
    expect(await as(a, `select public.fn_interview_submit(${q(r3)})`)).toBe('23514')
    const first = await readAs(a, `select public.fn_interview_current_round() as id`)
    const again = await readAs(b, `select public.fn_interview_current_round() as id`)
    expect(first[0].id).toBe(again[0].id)
    const solo = await user()
    await couple(solo, null, 'pending')
    expect(await as(solo, `select public.fn_interview_current_round()`)).toBe('42501')
    const d1 = await user()
    const d2 = await user()
    await couple(d1, d2, 'dissolving')
    expect(await as(d1, `select public.fn_interview_current_round()`)).toBe('42501')
    expect(await as(a, `select public.fn_interview_current_round()`)).toBe('ok:1')
  })

  it('anon은 함수를 부를 수 없다 · 새 표는 realtime publication 밖', async () => {
    const grants = await rows(`select routine_name, grantee from information_schema.routine_privileges
                               where routine_name in ('fn_interview_current_round', 'fn_interview_submit', 'interview_pick_questions', 'interview_fnv1a32') order by 1, 2`)
    expect(grants.filter((g) => g.grantee === 'anon' || g.grantee === 'PUBLIC')).toEqual([])
    expect(grants.filter((g) => g.grantee === 'authenticated').map((g) => g.routine_name)).toEqual(['fn_interview_current_round', 'fn_interview_submit'])
    expect(await rows(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename like 'interview%'`)).toEqual([])
  })
})

describe('M7 해제 · 탈퇴 경로가 새 표 행을 지운다(정의 시험 - 함수 호출 0)', () => {
  it('execute_dissolution 본문에 개시자 인터뷰 답 삭제 한 줄 - 030 본문과 차이는 그 한 줄뿐', async () => {
    const def = (await one(`select pg_get_functiondef('public.execute_dissolution(uuid)'::regprocedure) as d`)).d as string
    expect(def).toContain('delete from public.interview_answers where couple_id = d.couple_id and user_id = d.initiated_by;')
    const body = (sql: string) => sql.slice(sql.indexOf('as $$') + 5, sql.indexOf('$$;', sql.indexOf('as $$') + 5))
    const f030 = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '030_dissolution_batch_fix.sql'), 'utf8')
    const f20b = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20261130120100_m20b_participation.sql'), 'utf8')
    const old = body(f030.slice(f030.indexOf('create or replace function public.execute_dissolution')))
    const neu = body(f20b.slice(f20b.indexOf('create or replace function public.execute_dissolution')))
    const oldLines = old.split('\n')
    const newLines = neu.split('\n')
    expect(newLines.filter((l) => !oldLines.includes(l))).toEqual(['  delete from public.interview_answers where couple_id = d.couple_id and user_id = d.initiated_by;'])
    expect(oldLines.filter((l) => !newLines.includes(l))).toEqual([])
  })

  it('FK: 커플 삭제 → 회차 · 답 cascade · 회차 삭제 → 답 cascade · 프로필 삭제(탈퇴) → 답 cascade', async () => {
    const fks = await rows(`select conrelid::regclass::text as tbl, confrelid::regclass::text as ref, confdeltype as del
                              from pg_constraint where contype = 'f' and conrelid in ('public.interview_rounds'::regclass, 'public.interview_answers'::regclass) order by 1, 2`)
    expect(fks).toEqual([
      { tbl: 'interview_answers', ref: 'couples', del: 'c' },
      { tbl: 'interview_answers', ref: 'interview_rounds', del: 'c' },
      { tbl: 'interview_answers', ref: 'profiles', del: 'c' },
      { tbl: 'interview_rounds', ref: 'couples', del: 'c' },
    ])
  })

  it('해제 실행 · 보관 정책 · 예정 해제 일괄 실행은 여전히 앱 · 서비스 키가 부를 수 없다', async () => {
    const grants = await rows(`select routine_name, grantee from information_schema.routine_privileges
                               where routine_name in ('execute_dissolution', 'apply_retention_policy', 'run_due_dissolutions') and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')`)
    expect(grants.filter((g) => g.routine_name === 'execute_dissolution')).toEqual([])
  })
})

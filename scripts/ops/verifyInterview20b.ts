/**
 * 2.0-B 우리 사이(인터뷰) 원격 RLS 시험 1~7 + `fn_interview_*` 실제 역할 확인 (ROADMAP r163 R163-9 · 위임 `m20-b` ⑨ 2차) - 원격 **개발** DB · Deno 전용.
 * 사람이 PC에서 실행한다(M1~M8 push 뒤). 앱 · web은 부르지 않는다.
 *
 * 세션 규칙(R40-5 · R42-4 - `verifyDissolution68.ts`와 같다): 시험 계정은 service_role로 **만들기만**(계정 생성 · 로그인 링크) 하고,
 * 가입 · 연결 · 회차 열기 · 답 · 제출 · 읽기 · 우회 시도는 전부 그 계정의 **사용자 세션**이다. service_role로 하는 일은 그 두 가지와
 * "service_role로 부르면 사용자 함수가 사용자 없음으로 멈춘다"는 확인 하나뿐이다.
 * 계정: `test-20b-<run>-{a,b,c,d}@example.com` 4개 = 커플 두 쌍(a·b 시험 · c·d 다른 커플). 지우기는 기존 시험 계정 길(`resetTestPattern.ts` 패턴 모드).
 * 금지: execute_dissolution · apply_retention_policy · run_due_dissolutions 호출 0 · demo_responses 0 · 표 직접 쓰기(service_role) 0 · LLM 0.
 * 출력: 시험 번호 · 숫자 · ok/FAIL 뿐. id · 이메일 · ref · 키 · 답 원문 0(답은 `가`/`나` 반복 글자).
 *
 * 시험(위임 ⑨ 1차 보고 2번 목록):
 *   1 공개 전 상대 답 직접 select 0행
 *   2 우회 0 - 회차에 답 끼워 읽기 · 수 세기(head count) · 내부 함수(interview_pick_questions · interview_fnv1a32) · 상대 이름으로 넣기 · 상대 행 고치기
 *   3 상대 제출 여부 칸 0 - 상대가 제출하기 전후로 내가 보는 회차 행 · 답 수 · 함수 결과가 같다 · 회차 행에 사람별 칸 없음
 *   4 공개 뒤 두 사람의 답이 읽힘
 *   5 공개 뒤 수정 0(고치기 · 새로 넣기)
 *   6 다른 커플 0(회차 · 답 · 함수가 주는 회차가 다름)
 *   7 150자 통과 · 151자 거부
 *   F fn_interview_current_round · fn_interview_submit: authenticated 실행(멱등 · 두 사람 같은 회차) · anon 거부 · service_role은 사용자 없음으로 거부 ·
 *     직접 쓰기(회차 insert · status update · submitted_at update) 거부
 *
 * 환경변수: ONDOLOG_SUPABASE_URL · ONDOLOG_SUPABASE_SERVICE_ROLE_KEY · ONDOLOG_SUPABASE_ANON_KEY · ONDOLOG_M20B_APPLIED=1
 * 사용(저장소 루트, PowerShell 한 줄씩 - ref는 supabase/.temp/project-ref에서 읽는다):
 *   $ref = (Get-Content supabase/.temp/project-ref).Trim(); $env:ONDOLOG_M20B_APPLIED='1'
 *   deno run --no-check --no-lock --unstable-sloppy-imports --config supabase/functions/deno.json --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY,ONDOLOG_SUPABASE_ANON_KEY,ONDOLOG_M20B_APPLIED --allow-net="$ref.supabase.co" --allow-read=supabase/.temp/linked-project.json,src,scripts/ops/out --allow-write=scripts/ops/out scripts/ops/verifyInterview20b.ts
 * 출력 원문: scripts/ops/out/20b-interview-rls.txt (추적 안 함 · 숫자만)
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { printer } from './opsCli.ts'
import { connectOps } from './supabaseOps.ts'

// deno-lint-ignore no-explicit-any
type Db = any
type Err = { code?: string; message?: string } | null

const REFS = ['q1', 'q2', 'q3'] as const

async function main(): Promise<void> {
  if (Deno.env.get('ONDOLOG_M20B_APPLIED') !== '1') {
    throw new Error('M1~M8 push 전에는 실행하지 않는다. push · 확인 SQL 뒤 ONDOLOG_M20B_APPLIED=1 로 실행')
  }
  const ops = await connectOps() // 개발 프로젝트 확인(접속 전)
  const admin: Db = ops.client
  const url = Deno.env.get('ONDOLOG_SUPABASE_URL') as string
  const anonKey = Deno.env.get('ONDOLOG_SUPABASE_ANON_KEY')
  if (!anonKey) throw new Error('환경변수 ONDOLOG_SUPABASE_ANON_KEY가 없다')
  const secrets = [...ops.secrets, anonKey]
  const say = printer(secrets)
  const out: string[] = []
  let failures = 0
  const line = (s: string) => {
    out.push(s)
    say(s)
  }
  const code = (e: Err) => (e ? (e.code ?? '?') : '오류 없음')
  /** 기대와 같으면 ok. 값은 숫자 · 오류 코드 · true/false만 넣는다. */
  const check = (no: string, what: string, got: unknown, want: unknown) => {
    const ok = JSON.stringify(got) === JSON.stringify(want)
    if (!ok) failures += 1
    line(`${no} ${what}: ${JSON.stringify(got)} (기대 ${JSON.stringify(want)}) ${ok ? 'ok' : 'FAIL'}`)
  }
  const isErr = (e: Err) => e !== null && e !== undefined

  // ── 준비: 시험 계정 4 · 사용자 세션 · 프로필 · 커플 두 쌍 ─────────────────────────────
  const run = Date.now().toString(36)
  const ids: Record<string, string> = {}
  const dbs: Record<string, Db> = {}
  async function makeUser(label: string): Promise<void> {
    const email = `test-20b-${run}-${label}@example.com`
    const created = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { test: true } })
    if (created.error) throw new Error(`계정 생성 실패(${label}): ${code(created.error)}`)
    ids[label] = created.data.user.id
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (link.error) throw new Error(`링크 생성 실패(${label}): ${code(link.error)}`)
    const c: Db = createClient(url, anonKey as string, { auth: { persistSession: false, autoRefreshToken: false } })
    const v = await c.auth.verifyOtp({ email, token: link.data.properties.email_otp, type: 'email' })
    if (v.error) throw new Error(`로그인 실패(${label}): ${code(v.error)}`)
    secrets.push(v.data.session?.access_token ?? '', v.data.session?.refresh_token ?? '')
    dbs[label] = c
  }
  const signupProfile = (label: string) => {
    const now = new Date().toISOString()
    return dbs[label].from('profiles').insert({
      id: ids[label], display_name: `test-20b-${label}`, gender: 'other', birth_date: '1995-01-01', mbti: 'INFJ',
      onboarding_step: 3, terms_agreed_at: now, privacy_agreed_at: now, ai_usage_agreed_at: now,
    })
  }
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const randomCode = () => Array.from({ length: 8 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
  async function connectPair(a: string, b: string): Promise<string> {
    const i = await dbs[a].from('couples').insert({ user_a_id: ids[a], invite_code: randomCode() }).select().single()
    if (i.error) throw new Error(`초대 발급 실패: ${code(i.error)}`)
    const r = await dbs[b].rpc('fn_connect_couple', { p_invite_code: i.data.invite_code })
    if (r.error) throw new Error(`연결 실패: ${code(r.error)}`)
    return r.data as string
  }

  for (const l of ['a', 'b', 'c', 'd']) await makeUser(l)
  for (const l of ['a', 'b', 'c', 'd']) {
    const r = await signupProfile(l)
    if (r.error) throw new Error(`프로필 생성 실패(${l}): ${code(r.error)}`)
  }
  const coupleAB = await connectPair('a', 'b')
  await connectPair('c', 'd')
  line(`준비: 시험 계정 4 · 커플 2 (이메일 접두 test-20b-${run}-)`)

  const A = dbs.a
  const B = dbs.b
  const C = dbs.c
  const anon: Db = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // ── F 회차 열기(실제 역할) ───────────────────────────────────────────────────────────
  const ra1 = await A.rpc('fn_interview_current_round')
  const ra2 = await A.rpc('fn_interview_current_round')
  const rb = await B.rpc('fn_interview_current_round')
  const rc = await C.rpc('fn_interview_current_round')
  check('F1', 'authenticated 회차 열기 오류 수', [ra1.error, ra2.error, rb.error, rc.error].filter(isErr).length, 0)
  check('F2', '같은 사람 두 번 · 상대 = 같은 회차', ra1.data === ra2.data && ra1.data === rb.data, true)
  check('F3', '다른 커플 = 다른 회차', rc.data !== ra1.data, true)
  const roundId = ra1.data as string
  const an1 = await anon.rpc('fn_interview_current_round')
  const an2 = await anon.rpc('fn_interview_submit', { p_round_id: roundId })
  check('F4', 'anon 두 함수 거부 수', [an1.error, an2.error].filter(isErr).length, 2)
  const sr1 = await admin.rpc('fn_interview_current_round')
  const sr2 = await admin.rpc('fn_interview_submit', { p_round_id: roundId })
  check('F5', 'service_role 두 함수 거부 수(사용자 없음)', [sr1.error, sr2.error].filter(isErr).length, 2)
  const internal1 = await A.rpc('interview_pick_questions', { p_couple_id: coupleAB, p_start: '2026-11-30' })
  const internal2 = await A.rpc('interview_fnv1a32', { p: 'x' })
  check('F6', '내부 함수 사용자 실행 거부 수', [internal1.error, internal2.error].filter(isErr).length, 2)

  const roundRow = await A.from('interview_rounds').select('*').eq('id', roundId).single()
  check('F7', '회차 질문 수', (roundRow.data?.question_ids ?? []).length, 3)
  check('F8', '회차 행에 사람별 칸(submitted · answered · user) 수', Object.keys(roundRow.data ?? {}).filter((k) => /submit|answered|user/.test(k)).length, 0)
  const insRound = await A.from('interview_rounds').insert({ couple_id: coupleAB, period_start: '2026-12-07', period_end: '2026-12-13', question_ids: roundRow.data?.question_ids })
  const updStatus = await A.from('interview_rounds').update({ status: 'revealed' }).eq('id', roundId).select()
  check('F9', '회차 직접 넣기 거부', isErr(insRound.error), true)
  check('F10', '회차 status 직접 고치기 바뀐 행', updStatus.error ? 0 : (updStatus.data ?? []).length, 0)

  // ── 7 · 답 넣기 ─────────────────────────────────────────────────────────────────────
  const ans = (db: Db, who: string, ref: string, own: string, predicted: string | null) =>
    db.from('interview_answers').insert({ round_id: roundId, couple_id: coupleAB, user_id: ids[who], question_ref: ref, own_answer: own, predicted_partner_answer: predicted }).select('id')
  const over = await ans(B, 'b', 'q1', '나'.repeat(151), null)
  check('7a', '151자 넣기 거부', isErr(over.error), true)
  const exact = await ans(B, 'b', 'q1', '나'.repeat(150), '나'.repeat(150))
  check('7b', '150자 넣기 통과 행', exact.error ? 0 : (exact.data ?? []).length, 1)
  const overUpd = await B.from('interview_answers').update({ predicted_partner_answer: '나'.repeat(151) }).eq('round_id', roundId).eq('question_ref', 'q1').select('id')
  check('7c', '151자로 고치기 거부', isErr(overUpd.error), true)
  for (const ref of REFS) {
    const r = await ans(A, 'a', ref, '가'.repeat(10), '가'.repeat(5))
    if (r.error) throw new Error(`a 답 넣기 실패: ${code(r.error)}`)
  }
  for (const ref of ['q2', 'q3']) {
    const r = await ans(B, 'b', ref, '나'.repeat(10), '나'.repeat(5))
    if (r.error) throw new Error(`b 답 넣기 실패: ${code(r.error)}`)
  }

  // ── 1 · 2 공개 전 차단 · 우회 ─────────────────────────────────────────────────────────
  const bSeesA = await B.from('interview_answers').select('id').eq('user_id', ids.a)
  check('1', '공개 전 상대 답 직접 select 행', (bSeesA.data ?? []).length, 0)
  const embed = await B.from('interview_rounds').select('id, interview_answers(user_id)').eq('id', roundId).single()
  const embeddedOther = (embed.data?.interview_answers ?? []).filter((x: { user_id: string }) => x.user_id !== ids.b).length
  check('2a', '회차에 답 끼워 읽기 - 상대 행', embed.error ? 0 : embeddedOther, 0)
  const headCount = await B.from('interview_answers').select('id', { count: 'exact', head: true }).eq('round_id', roundId)
  check('2b', '회차 답 수 세기(내 것만 3)', headCount.count, 3)
  const asA = await B.from('interview_answers').insert({ round_id: roundId, couple_id: coupleAB, user_id: ids.a, question_ref: 'q1', own_answer: 'x' })
  check('2c', '상대 이름으로 넣기 거부', isErr(asA.error), true)
  const updA = await B.from('interview_answers').update({ own_answer: 'x' }).eq('user_id', ids.a).select('id')
  check('2d', '상대 행 고치기 바뀐 행', updA.error ? 0 : (updA.data ?? []).length, 0)
  const subAt = await B.from('interview_answers').update({ submitted_at: new Date().toISOString() }).eq('user_id', ids.b).select('id')
  check('2e', 'submitted_at 직접 고치기 거부', isErr(subAt.error), true)

  // ── 3 상대 제출 여부 누출 0: a 제출 전후로 b가 보는 것이 같다 ─────────────────────────────
  const snapshot = async () => {
    const r = await B.from('interview_rounds').select('*').eq('id', roundId).single()
    const n = await B.from('interview_answers').select('id', { count: 'exact', head: true }).eq('round_id', roundId)
    const f = await B.rpc('fn_interview_current_round')
    return JSON.stringify([r.data, n.count, f.data])
  }
  const before = await snapshot()
  const subA = await A.rpc('fn_interview_submit', { p_round_id: roundId })
  check('F11', 'a 제출 결과(아직 열리지 않음)', subA.error ? code(subA.error) : subA.data, 'open')
  const after = await snapshot()
  check('3', '상대 제출 전후 b가 보는 회차 · 답 수 · 함수 결과 같음', before === after, true)
  const bSeesA2 = await B.from('interview_answers').select('id').eq('user_id', ids.a)
  check('1b', '상대 제출 뒤에도 공개 전 상대 답 행', (bSeesA2.data ?? []).length, 0)

  // ── 6 다른 커플 ──────────────────────────────────────────────────────────────────────
  const cRound = await C.from('interview_rounds').select('id').eq('id', roundId)
  const cAns = await C.from('interview_answers').select('id').eq('round_id', roundId)
  const cSub = await C.rpc('fn_interview_submit', { p_round_id: roundId })
  check('6a', '다른 커플이 보는 회차 · 답 행', (cRound.data ?? []).length + (cAns.data ?? []).length, 0)
  check('6b', '다른 커플 제출 거부', isErr(cSub.error), true)

  // ── 4 공개 ───────────────────────────────────────────────────────────────────────────
  const subB = await B.rpc('fn_interview_submit', { p_round_id: roundId })
  check('F12', 'b 제출 결과(둘 다 → 공개)', subB.error ? code(subB.error) : subB.data, 'revealed')
  const aAll = await A.from('interview_answers').select('id').eq('round_id', roundId)
  const bAll = await B.from('interview_answers').select('id').eq('round_id', roundId)
  check('4', '공개 뒤 두 사람이 읽는 답 행(a · b)', [(aAll.data ?? []).length, (bAll.data ?? []).length], [6, 6])
  const cAfter = await C.from('interview_answers').select('id').eq('round_id', roundId)
  check('6c', '공개 뒤에도 다른 커플 답 행', (cAfter.data ?? []).length, 0)

  // ── 5 공개 뒤 수정 0 ─────────────────────────────────────────────────────────────────
  const fix = await A.from('interview_answers').update({ own_answer: '가' }).eq('user_id', ids.a).eq('question_ref', 'q1').select('id')
  check('5a', '공개 뒤 내 답 고치기 바뀐 행', fix.error ? 0 : (fix.data ?? []).length, 0)
  const late = await ans(A, 'a', 'q4', '가', null)
  check('5b', '공개 뒤 새로 넣기 거부', isErr(late.error), true)
  const same = await A.from('interview_answers').select('own_answer').eq('user_id', ids.a).eq('question_ref', 'q1').single()
  check('5c', '공개 뒤 내 답 그대로(글자 수)', Array.from(same.data?.own_answer ?? '').length, 10)

  line(`\n어긋남 ${failures}건`)
  line('정리: 기존 시험 계정 길 - resetTestPattern.ts 패턴 모드(--created-before 내일 날짜 · 미리 보기 → --expect-users N --apply)')
  await Deno.mkdir('scripts/ops/out', { recursive: true })
  await Deno.writeTextFile('scripts/ops/out/20b-interview-rls.txt', out.join('\n') + '\n')
  if (failures > 0) Deno.exit(1)
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`멈춤: ${e instanceof Error ? e.message.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<id>') : 'unknown'}`)
    Deno.exit(1)
  })
}

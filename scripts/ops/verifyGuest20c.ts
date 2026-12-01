/**
 * 2.0-C 특별 게스트 · 어깨너머 · 협찬 · 알림 칸 원격 RLS 시험 (위임 `m20-c` ① · ⑨ 2차) - 원격 **개발** DB · Deno 전용. 사람이 push 뒤 실행한다.
 * 규칙은 2.0-B `verifyInterview20b.ts`와 같다: 개발 프로젝트 확인(`connectOps`) · 시험 계정은 service_role로 **만들기만** ·
 * 그 밖의 일은 시험 계정의 사용자 세션 · **anon 경로는 실제 anon(publishable) 키**로. service_role로 하는 일 = 계정 만들기 · 로그인 링크 ·
 * 만료 시험용 expires_at 한 줄 당기기(G7 - 표 쓰기는 이것 하나) · "service_role로 사용자 함수를 부르면 멈춘다" 확인.
 * 계정: `test-20c-<run>-{a,b,c,d}@example.com` 4개 = 커플 두 쌍. 지우기는 기존 시험 계정 길(`resetTestPattern.ts` 패턴 모드).
 * 금지: execute_dissolution · apply_retention_policy · run_due_dissolutions · guest_purge_unpublished · over_shoulder_aggregate 호출 0 ·
 *       demo_responses 0 · LLM 0 · 발송 0(알림 예약 함수 호출 0).
 * 출력: 시험 번호 · 숫자 · ok/FAIL 뿐. id · 이메일 · 토큰 · ref · 키 · 글 원문 0(글은 `가` 반복 글자 · 닉네임 `시험`).
 *
 * 시험(위임 ① 1 ~ 11 원격판):
 *   G1 anon은 guest_* · over_shoulder_cells · sponsor_slots 직접 읽기 · 쓰기 0 / 승인 · 무효화 · 링크 만들기 함수 거부
 *   G2 받기 함수: 빈 토큰 · 모양 틀림 · 없는 토큰 = invalid · 보기 = open(질문 3 · 남은 10)
 *   G3 금칙어 글 = 커플 목록에 안 보임 · 10개 한도에는 셈 → full
 *   G4 다른 커플은 초대 · 응답 0 · 승인 거부
 *   G5 승인은 내 칸만 · 상대 칸 0 · 직접 고치기 0
 *   G6 즉시 무효화 뒤 받기 = closed
 *   G7 만료(expires_at 당김) 뒤 받기 = closed
 *   G8 집계 표 · 집계 함수 앱(authenticated) 0
 *   G9 sponsor_slots 앱 읽기 · 쓰기 0
 *   G10 기념일 없는 커플은 링크 만들기 거부(생일 칸 0)
 *   G11 만료일 = min(+7일, 그달 말 KST) - 엔진 `guestExpiresAt`과 같음
 *   N  알림 칸 기본값(인터뷰 2 켬 · 셋로그 끔 · 21:00) · 30분 단위 밖 거부 · 상대 행 0
 *
 * 환경변수: ONDOLOG_SUPABASE_URL · ONDOLOG_SUPABASE_SERVICE_ROLE_KEY · ONDOLOG_SUPABASE_ANON_KEY · ONDOLOG_M20C_APPLIED=1
 * 사용(저장소 루트, PowerShell 한 줄씩):
 *   $ref = (Get-Content supabase/.temp/project-ref).Trim(); $env:ONDOLOG_M20C_APPLIED='1'
 *   deno run --no-check --no-lock --unstable-sloppy-imports --config supabase/functions/deno.json --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY,ONDOLOG_SUPABASE_ANON_KEY,ONDOLOG_M20C_APPLIED --allow-net="$ref.supabase.co" --allow-read=supabase/.temp/linked-project.json,src,scripts/ops/out --allow-write=scripts/ops/out scripts/ops/verifyGuest20c.ts
 * 출력 원문: scripts/ops/out/20c-guest-rls.txt (추적 안 함 · 숫자만)
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { guestExpiresAt } from '../../src/engine/guest20c.ts'
import { printer } from './opsCli.ts'
import { redactSecrets } from './opsGuards.ts'
import { connectOps } from './supabaseOps.ts'

// deno-lint-ignore no-explicit-any
type Db = any
type Err = { code?: string; message?: string } | null

/** 이번 달(KST) 1일이 100일째가 되는 시작일(= 기념일 있는 달) · 50일째가 되는 시작일(= 기념일 없는 달). */
function startDates(nowMs: number): { milestone: string; none: string } {
  const kst = new Date(nowMs + 9 * 3600_000)
  const first = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1)
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  return { milestone: day(first - 99 * 86400_000), none: day(first - 49 * 86400_000) }
}

async function main(): Promise<void> {
  if (Deno.env.get('ONDOLOG_M20C_APPLIED') !== '1') {
    throw new Error('2.0-C 마이그레이션 push 전에는 실행하지 않는다. push · 확인 SQL 뒤 ONDOLOG_M20C_APPLIED=1 로 실행')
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
  /**
   * 준비 단계 멈춤 줄용: 코드 · HTTP 상태 · 메시지(한 줄 · 200자). 값 가림 = 키 · 세션 토큰(secrets) · id · 이메일 · 64자 토큰 · JWT · sb_ 키 · 프로젝트 주소.
   * (`code`는 시험 비교값이라 그대로 둔다. 응답 본문이 JSON이 아니면 supabase-js 오류에 code 칸이 없다 - 그래서 '?'만 찍혔다.)
   */
  const why = (e: (Err & { status?: number }) | undefined, status?: number) => {
    if (!e) return '오류 없음'
    const msg = redactSecrets(String(e.message ?? ''), secrets)
      .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<id>')
      .replace(/[0-9a-f]{64}/gi, '<token>')
      .replace(/[^\s@<>"']+@[^\s@<>"']+/g, '<email>')
      .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<jwt>')
      .replace(/sb_(secret|publishable)_[\w-]+/gi, '<key>')
      .replace(/[a-z0-9-]+\.supabase\.(co|in)/gi, '<host>')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200)
    return `code=${e.code === undefined || e.code === '' ? '없음' : e.code} status=${status ?? e.status ?? '?'} message=${msg === '' ? '(빈 문장)' : msg}`
  }
  const check = (no: string, what: string, got: unknown, want: unknown) => {
    const ok = JSON.stringify(got) === JSON.stringify(want)
    if (!ok) failures += 1
    line(`${no} ${what}: ${JSON.stringify(got)} (기대 ${JSON.stringify(want)}) ${ok ? 'ok' : 'FAIL'}`)
  }
  const isErr = (e: Err) => e !== null && e !== undefined

  // ── 준비: 시험 계정 4 · 커플 두 쌍(a·b = 기념일 있는 달 · c·d = 기념일 없는 달) ──────────────
  const run = Date.now().toString(36)
  const ids: Record<string, string> = {}
  const dbs: Record<string, Db> = {}
  async function makeUser(label: string): Promise<void> {
    const email = `test-20c-${run}-${label}@example.com`
    const created = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { test: true } })
    if (created.error) throw new Error(`계정 생성 실패(${label}): ${why(created.error)}`)
    ids[label] = created.data.user.id
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (link.error) throw new Error(`링크 생성 실패(${label}): ${why(link.error)}`)
    const c: Db = createClient(url, anonKey as string, { auth: { persistSession: false, autoRefreshToken: false } })
    const v = await c.auth.verifyOtp({ email, token: link.data.properties.email_otp, type: 'email' })
    if (v.error) throw new Error(`로그인 실패(${label}): ${why(v.error)}`)
    secrets.push(v.data.session?.access_token ?? '', v.data.session?.refresh_token ?? '')
    dbs[label] = c
  }
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const randomCode = () => Array.from({ length: 8 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
  async function connectPair(a: string, b: string, start: string): Promise<string> {
    const i = await dbs[a].from('couples').insert({ user_a_id: ids[a], invite_code: randomCode() }).select().single()
    if (i.error) throw new Error(`초대 발급 실패: ${why(i.error, i.status)}`)
    const r = await dbs[b].rpc('fn_connect_couple', { p_invite_code: i.data.invite_code })
    if (r.error) throw new Error(`연결 실패: ${why(r.error, r.status)}`)
    const s = await dbs[a].from('couples').update({ relationship_start_date: start, start_date_set_by: ids[a] }).eq('id', r.data).is('relationship_start_date', null)
    if (s.error) throw new Error(`사귄 날 정하기 실패: ${why(s.error, s.status)}`)
    return r.data as string
  }
  for (const l of ['a', 'b', 'c', 'd']) await makeUser(l)
  for (const l of ['a', 'b', 'c', 'd']) {
    const now = new Date().toISOString()
    const r = await dbs[l].from('profiles').insert({
      id: ids[l], display_name: `test-20c-${l}`, gender: 'other', birth_date: '1995-01-01', mbti: 'INFJ',
      onboarding_step: 3, terms_agreed_at: now, privacy_agreed_at: now, ai_usage_agreed_at: now,
    })
    if (r.error) throw new Error(`프로필 생성 실패(${l}): ${why(r.error, r.status)}`)
  }
  const starts = startDates(Date.now())
  const coupleAB = await connectPair('a', 'b', starts.milestone)
  await connectPair('c', 'd', starts.none)
  line(`준비: 시험 계정 4 · 커플 2 (이메일 접두 test-20c-${run}-)`)
  const A = dbs.a
  const B = dbs.b
  const C = dbs.c
  const anon: Db = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // ── G10 · G11 링크 만들기 ───────────────────────────────────────────────────────────
  const noMs = await C.rpc('fn_guest_create_invite', { p_question_codes: ['G1'], p_custom_question: null })
  check('G10', '기념일 없는 달 링크 만들기 오류 코드', code(noMs.error), '23514')
  const inv = await A.rpc('fn_guest_create_invite', { p_question_codes: ['G1', 'G2'], p_custom_question: '가가가' })
  check('G11a', '링크 만들기 오류 수', isErr(inv.error) ? 1 : 0, 0)
  const token = inv.data?.token as string
  const invId = inv.data?.id as string
  check('G11b', '토큰 길이 · 모양(16진수 64)', /^[0-9a-f]{64}$/.test(token ?? ''), true)
  const row = await A.from('guest_invites').select('created_at, expires_at, milestone_type').eq('id', invId).single()
  const createdIso = new Date(row.data?.created_at).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const expIso = new Date(row.data?.expires_at).toISOString().replace(/\.\d{3}Z$/, 'Z')
  check('G11c', '만료 = 엔진 min(+7일, 그달 말 KST)', expIso === guestExpiresAt(createdIso), true)
  check('G11d', '기념일 종류(생일 아님)', ['days', 'years'].includes(row.data?.milestone_type), true)
  const again = await B.rpc('fn_guest_create_invite', { p_question_codes: ['G2'], p_custom_question: null })
  check('G11e', '열린 링크가 있으면 같은 링크', again.data?.id === invId, true)

  // ── G1 anon 표 직접 접근 0 · 함수 거부 ─────────────────────────────────────────────
  let direct = 0
  for (const t of ['guest_invites', 'guest_responses', 'over_shoulder_cells', 'sponsor_slots']) {
    const r = await anon.from(t).select('*').limit(1)
    if (!isErr(r.error) && (r.data ?? []).length > 0) direct += 1
  }
  check('G1a', 'anon 직접 읽기로 행이 보인 표 수', direct, 0)
  const anonIns = await anon.from('guest_responses').insert({ invite_id: invId, couple_id: coupleAB, nickname: '시험', answer_g1: '가' })
  check('G1b', 'anon 직접 넣기 거부', isErr(anonIns.error), true)
  const anonFns = await Promise.all([
    anon.rpc('fn_guest_approve', { p_response_id: invId, p_approve: true }),
    anon.rpc('fn_guest_revoke', { p_invite_id: invId }),
    anon.rpc('fn_guest_create_invite', { p_question_codes: ['G1'], p_custom_question: null }),
    anon.rpc('guest_text_filtered', { p_text: '가' }),
  ])
  check('G1c', 'anon 함수 4 거부 수', anonFns.filter((r) => isErr(r.error)).length, 4)

  // ── G2 받기 ─────────────────────────────────────────────────────────────────────────
  const recv = (t: string | null, sub?: unknown) => anon.rpc('fn_guest_receive', { p_token: t, p_submission: sub ?? null })
  const bad = await Promise.all([recv(''), recv('xyz'), recv('f'.repeat(64)), recv(token.toUpperCase())])
  check('G2a', '빈 · 모양 틀림 · 없는 · 대문자 토큰 = invalid 수', bad.filter((r) => r.data?.state === 'invalid').length, 4)
  const view = await recv(token)
  check('G2b', '보기 상태 · 질문 수 · 남은 칸', [view.data?.state, (view.data?.questions ?? []).length, view.data?.remaining], ['open', 3, 10])
  const svc = await admin.rpc('fn_guest_receive', { p_token: token, p_submission: null })
  check('G2c', 'service_role 받기 함수 거부', isErr(svc.error), true)
  const tooLong = await recv(token, { nickname: '시험', answers: { g1: '가'.repeat(101) } })
  check('G2d', '101자 답 거부 코드', code(tooLong.error), '22023')

  // ── G3 금칙어 · 10개 ─────────────────────────────────────────────────────────────────
  const sent: string[] = []
  for (let i = 0; i < 2; i++) sent.push((await recv(token, { nickname: `시험${i}`, answers: { g1: '씨 발' } })).data?.state)
  for (let i = 0; i < 8; i++) sent.push((await recv(token, { nickname: `시험${i}`, answers: { g2: '가'.repeat(10) } })).data?.state)
  check('G3a', '보낸 10개 = sent', sent.filter((s) => s === 'sent').length, 10)
  check('G3b', '11번째 = full', (await recv(token, { nickname: '시험', answers: { g1: '가' } })).data?.state, 'full')
  const listA = await A.from('guest_responses').select('id, approved_by_a, approved_by_b').eq('invite_id', invId)
  check('G3c', '커플 목록에 보이는 글(금칙어 2 빠짐)', (listA.data ?? []).length, 8)

  // ── G4 다른 커플 · G5 승인 ────────────────────────────────────────────────────────────
  const rid = listA.data?.[0]?.id as string
  const cInv = await C.from('guest_invites').select('id').eq('couple_id', coupleAB)
  const cResp = await C.from('guest_responses').select('id').eq('couple_id', coupleAB)
  const cAppr = await C.rpc('fn_guest_approve', { p_response_id: rid, p_approve: true })
  check('G4', '다른 커플 초대 · 응답 행 · 승인 거부', [(cInv.data ?? []).length, (cResp.data ?? []).length, isErr(cAppr.error)], [0, 0, true])
  const ap = await A.rpc('fn_guest_approve', { p_response_id: rid, p_approve: true })
  const seen = await B.from('guest_responses').select('approved_by_a, approved_by_b').eq('id', rid).single()
  check('G5a', 'a 승인 → (a, b) 칸', [isErr(ap.error), seen.data?.approved_by_a, seen.data?.approved_by_b], [false, true, false])
  const direct2 = await A.from('guest_responses').update({ approved_by_b: true }).eq('id', rid).select('id')
  check('G5b', '상대 칸 직접 고치기 바뀐 행', direct2.error ? 0 : (direct2.data ?? []).length, 0)

  // ── G6 즉시 무효화 · G7 만료 ──────────────────────────────────────────────────────────
  const rv = await B.rpc('fn_guest_revoke', { p_invite_id: invId })
  check('G6', '무효화 뒤 받기', [isErr(rv.error), (await recv(token)).data?.state], [false, 'closed'])
  const inv2 = await A.rpc('fn_guest_create_invite', { p_question_codes: ['G1'], p_custom_question: null })
  const t2 = inv2.data?.token as string
  check('G7a', '무효화 뒤 새 링크 = 새 토큰', t2 !== token && /^[0-9a-f]{64}$/.test(t2 ?? ''), true)
  const pull = await admin.from('guest_invites').update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('id', inv2.data?.id)
  check('G7b', '만료 뒤 받기', [isErr(pull.error), (await recv(t2)).data?.state], [false, 'closed'])

  // ── G8 · G9 집계 · 협찬 앱 0 ──────────────────────────────────────────────────────────
  const os1 = await A.from('over_shoulder_cells').select('*').limit(1)
  const os2 = await A.rpc('over_shoulder_aggregate', { p_month: '2026-12-01' })
  check('G8', '집계 표 읽기 · 집계 함수(앱) 거부', [isErr(os1.error), isErr(os2.error)], [true, true])
  const sp1 = await A.from('sponsor_slots').select('*').limit(1)
  const sp2 = await A.from('sponsor_slots').insert({ period_month: '2099-01-01', brand: '가', headline: '가' })
  check('G9', '협찬 표 읽기 · 쓰기(앱) 거부', [isErr(sp1.error), isErr(sp2.error)], [true, true])

  // ── N 알림 칸 ─────────────────────────────────────────────────────────────────────────
  const n1 = await A.from('notification_settings').upsert({ user_id: ids.a }, { onConflict: 'user_id' }).select('interview_question, interview_revealed, setlog, setlog_time').single()
  check('N1', '기본값(인터뷰 2 켬 · 셋로그 끔 · 21:00)', [n1.data?.interview_question, n1.data?.interview_revealed, n1.data?.setlog, n1.data?.setlog_time], [true, true, false, '21:00:00'])
  const n2 = await A.from('notification_settings').update({ setlog_time: '21:15' }).eq('user_id', ids.a)
  check('N2', '30분 단위 밖 시각 거부', isErr(n2.error), true)
  const n3 = await B.from('notification_settings').select('user_id').eq('user_id', ids.a)
  check('N3', '상대 알림 칸 읽기 행', (n3.data ?? []).length, 0)

  line(`\n어긋남 ${failures}건`)
  line('정리: 기존 시험 계정 길 - resetTestPattern.ts 패턴 모드(--created-before 내일 날짜 · 미리 보기 → --expect-users N --apply)')
  await Deno.mkdir('scripts/ops/out', { recursive: true })
  await Deno.writeTextFile('scripts/ops/out/20c-guest-rls.txt', out.join('\n') + '\n')
  if (failures > 0) Deno.exit(1)
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`멈춤: ${e instanceof Error ? e.message.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<id>').replace(/[0-9a-f]{64}/gi, '<token>').replace(/[^\s@<>"']+@[^\s@<>"']+/g, '<email>') : 'unknown'}`)
    Deno.exit(1)
  })
}

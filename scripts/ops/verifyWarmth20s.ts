/**
 * 2.0-S A6(ROADMAP r173 R173-3 · r174 R174-4) 원격 확인 - 커플은 messages.warmth_score · sentiment를 INSERT · UPDATE로 쓰지 못하고, 앱 동작(보내기 · 읽음)은 그대로.
 * 원격 **개발** DB · Deno 전용. 사람이 `20261206120000_m20s_warmth_score_write_block.sql` push 뒤 실행한다. 앱 · web은 부르지 않는다.
 *
 * 규칙은 `verifyInterview20b.ts` · `verifyGuest20c.ts`와 같다: 개발 프로젝트 확인(`connectOps`) · 시험 계정은 service_role로 **만들기만**
 * (계정 생성 · 로그인 링크) · 그 밖의 일은 전부 시험 계정의 사용자 세션 · anon 경로는 실제 anon(publishable) 키.
 * service_role로 표를 읽거나 쓰는 일 0.
 * 계정: `test-20s-<run>-{a,b,c,d}@example.com` 4개 = 커플 두 쌍(a·b 시험 · c·d 다른 커플). 지우기는 기존 시험 계정 길(`resetTestPattern.ts` 패턴 모드).
 * 금지: execute_dissolution · apply_retention_policy · run_due_dissolutions 호출 0 · LLM 0 · 발송 0.
 * 출력: 시험 번호 · 숫자 · 오류 코드 · ok/FAIL 뿐. id · 이메일 · 토큰 · ref · 키 · 글 원문 0(글은 `가` 반복 글자).
 *
 * 시험:
 *   W1 a 보내기(앱 칸 couple_id · sender_id · body · media_path · client_msg_id) 통과
 *   W2 a · b가 warmth_score 고치기 = 42501 · W3 warmth_score를 정해 보내기 = 42501(null을 적어도)
 *   W4 b 읽음 표시(read_at) 통과 · 1행
 *   S1 a · b가 sentiment 고치기 = 42501 · S2 sentiment를 정해 보내기 = 42501
 *   W5 a가 읽은 그 행 warmth_score · sentiment = null(바뀌지 않음) · read_at 있음
 *   W6 다른 커플 c는 a·b 메시지 읽기 0행 · 읽음 갱신 0행
 *   W7 anon 보내기 거부
 *
 * 환경변수: ONDOLOG_SUPABASE_URL · ONDOLOG_SUPABASE_SERVICE_ROLE_KEY · ONDOLOG_SUPABASE_ANON_KEY · ONDOLOG_M20S_APPLIED=1
 * 사용(저장소 루트, PowerShell 한 줄씩 - 키는 화면에 남기지 않는다 · R168-2):
 *   $env:ONDOLOG_SUPABASE_URL = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString)).Password
 *   $env:ONDOLOG_SUPABASE_SERVICE_ROLE_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString)).Password
 *   $env:ONDOLOG_SUPABASE_SERVICE_ROLE_KEY.StartsWith('sb_secret_')        # True 여야 한다
 *   $env:ONDOLOG_SUPABASE_ANON_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString)).Password
 *   $env:ONDOLOG_SUPABASE_ANON_KEY.StartsWith('sb_publishable_')           # True 여야 한다
 *   $ref = (Get-Content supabase/.temp/project-ref).Trim(); $env:ONDOLOG_M20S_APPLIED='1'
 *   deno run --no-check --no-lock --unstable-sloppy-imports --config supabase/functions/deno.json --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY,ONDOLOG_SUPABASE_ANON_KEY,ONDOLOG_M20S_APPLIED --allow-net="$ref.supabase.co" --allow-read=supabase/.temp/linked-project.json,scripts/ops/out --allow-write=scripts/ops/out scripts/ops/verifyWarmth20s.ts
 * 출력 원문: scripts/ops/out/20s-warmth-rls.txt (추적 안 함 · 숫자만)
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { printer } from './opsCli.ts'
import { connectOps } from './supabaseOps.ts'

// deno-lint-ignore no-explicit-any
type Db = any
type Err = { code?: string; message?: string } | null

async function main(): Promise<void> {
  if (Deno.env.get('ONDOLOG_M20S_APPLIED') !== '1') {
    throw new Error('A6 마이그레이션 push 전에는 실행하지 않는다. push 뒤 ONDOLOG_M20S_APPLIED=1 로 실행')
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
  const check = (no: string, what: string, got: unknown, want: unknown) => {
    const ok = JSON.stringify(got) === JSON.stringify(want)
    if (!ok) failures += 1
    line(`${no} ${what}: ${JSON.stringify(got)} (기대 ${JSON.stringify(want)}) ${ok ? 'ok' : 'FAIL'}`)
  }

  // ── 준비: 시험 계정 4 · 사용자 세션 · 프로필 · 커플 두 쌍 ─────────────────────────────
  const run = Date.now().toString(36)
  const ids: Record<string, string> = {}
  const dbs: Record<string, Db> = {}
  async function makeUser(label: string): Promise<void> {
    const email = `test-20s-${run}-${label}@example.com`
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
      id: ids[label], display_name: `test-20s-${label}`, gender: 'other', birth_date: '1995-01-01', mbti: 'INFJ',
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
  line(`준비: 시험 계정 4 · 커플 2 (이메일 접두 test-20s-${run}-)`)

  const A = dbs.a
  const B = dbs.b
  const C = dbs.c
  const anon: Db = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // ── W1 보내기(앱 칸 그대로 - src/services/chatCore.ts sendMessage) ─────────────────────
  const sent = await A.from('messages')
    .insert({ couple_id: coupleAB, sender_id: ids.a, body: '가가가', media_path: null, client_msg_id: crypto.randomUUID() })
    .select('id')
    .single()
  check('W1', 'a 보내기 오류', code(sent.error), '오류 없음')
  const msgId = sent.data?.id as string

  // ── W2 · W3 warmth_score 쓰기 ─────────────────────────────────────────────────────────
  const upA = await A.from('messages').update({ warmth_score: 0.99 }).eq('id', msgId).select('id')
  const upB = await B.from('messages').update({ warmth_score: 0.99, read_at: new Date().toISOString() }).eq('id', msgId).select('id')
  check('W2', 'warmth_score 고치기 오류 코드(a · b)', [code(upA.error), code(upB.error)], ['42501', '42501'])
  const insHigh = await A.from('messages').insert({ couple_id: coupleAB, sender_id: ids.a, body: '가', client_msg_id: crypto.randomUUID(), warmth_score: 1 })
  const insNull = await A.from('messages').insert({ couple_id: coupleAB, sender_id: ids.a, body: '가', client_msg_id: crypto.randomUUID(), warmth_score: null })
  check('W3', 'warmth_score 정해 보내기 오류 코드(값 · null)', [code(insHigh.error), code(insNull.error)], ['42501', '42501'])

  // ── S1 · S2 sentiment 쓰기(R174-4) ─────────────────────────────────────────────────────
  const sA = await A.from('messages').update({ sentiment: { k: 1 } }).eq('id', msgId).select('id')
  const sB = await B.from('messages').update({ sentiment: { k: 1 } }).eq('id', msgId).select('id')
  check('S1', 'sentiment 고치기 오류 코드(a · b)', [code(sA.error), code(sB.error)], ['42501', '42501'])
  const sIns = await A.from('messages').insert({ couple_id: coupleAB, sender_id: ids.a, body: '가', client_msg_id: crypto.randomUUID(), sentiment: { k: 1 } })
  check('S2', 'sentiment 정해 보내기 오류 코드', code(sIns.error), '42501')

  // ── W4 읽음(앱 칸 그대로 - markMessagesRead) ──────────────────────────────────────────
  const read = await B.from('messages').update({ read_at: new Date().toISOString() }).eq('couple_id', coupleAB).neq('sender_id', ids.b).is('read_at', null).select('id')
  check('W4', 'b 읽음 표시 오류 · 행', [code(read.error), (read.data ?? []).length], ['오류 없음', 1])

  // ── W5 값 그대로 ─────────────────────────────────────────────────────────────────────
  const row = await A.from('messages').select('warmth_score, sentiment, read_at').eq('id', msgId).single()
  check('W5', 'warmth_score null · sentiment null · read_at 있음', [row.data?.warmth_score ?? null, row.data?.sentiment ?? null, row.data?.read_at !== null], [null, null, true])
  const count = await A.from('messages').select('id').eq('couple_id', coupleAB)
  check('W5b', 'a·b 메시지 행(거부된 보내기 0)', (count.data ?? []).length, 1)

  // ── W6 다른 커플 ─────────────────────────────────────────────────────────────────────
  const cRead = await C.from('messages').select('id').eq('couple_id', coupleAB)
  const cUp = await C.from('messages').update({ read_at: new Date().toISOString() }).eq('id', msgId).select('id')
  check('W6', '다른 커플 읽기 · 읽음 갱신 행', [(cRead.data ?? []).length, (cUp.data ?? []).length], [0, 0])

  // ── W7 anon ──────────────────────────────────────────────────────────────────────────
  const an = await anon.from('messages').insert({ couple_id: coupleAB, sender_id: ids.a, body: '가', client_msg_id: crypto.randomUUID() })
  check('W7', 'anon 보내기 거부', an.error !== null && an.error !== undefined, true)

  line(`\n어긋남 ${failures}건`)
  line('정리: 기존 시험 계정 길 - resetTestPattern.ts 패턴 모드(--created-before 내일 날짜 · 미리 보기 → --expect-users N --apply)')
  await Deno.mkdir('scripts/ops/out', { recursive: true })
  await Deno.writeTextFile('scripts/ops/out/20s-warmth-rls.txt', out.join('\n') + '\n')
  if (failures > 0) Deno.exit(1)
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`멈춤: ${e instanceof Error ? e.message.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<id>') : 'unknown'}`)
    Deno.exit(1)
  })
}

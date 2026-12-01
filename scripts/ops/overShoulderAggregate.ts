/**
 * 2.0-C 어깨너머 집계(위임 `m20-c` ③) - 운영자(사람) 실행 · Deno 전용 · 원격 **개발** 프로젝트(`connectOps` 확인) · service_role 전용 함수
 * `over_shoulder_aggregate(p_month)`(마이그레이션 `20261201120000_m20c_outside.sql`)를 **호 생성 전에** 한 번 부른다(집계 시점 안 - ⑨ PM 결정).
 * 기본은 미리 보기(그달 집계 행 수 · 활성 커플 수 · 기준선 넘음 여부만). `--apply`일 때만 함수를 부른다(그달 행을 지우고 다시 씀 - 멱등).
 * 출력: 숫자만(커플 · 사람 id 0 - 표에 그런 칸이 없다). 칸마다 20쌍 미만 지우기 · 기준선 판정은 호 생성 때 엔진(`src/engine/overShoulder20c.ts`)이 한다.
 *
 * 사용: deno run --no-check --no-lock --config supabase/functions/deno.json --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY
 *         --allow-net=$h --allow-read=supabase/.temp/linked-project.json scripts/ops/overShoulderAggregate.ts --month 2027-01 [--apply]
 */
import { parseFlags, printer, requireFlag } from './opsCli.ts'
import { connectOps } from './supabaseOps.ts'

async function main(): Promise<void> {
  const apply = Deno.args.includes('--apply')
  const flags = parseFlags(Deno.args.filter((a) => a !== '--apply'), ['month'])
  const month = requireFlag(flags, 'month')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('--month는 YYYY-MM')
  const ops = await connectOps()
  const say = printer(ops.secrets)
  const db = ops.client
  const read = async () => {
    const r = await db.from('over_shoulder_cells').select('metric, cell, couples').eq('period_month', `${month}-01`)
    if (r.error) throw new Error(`집계 표 읽기 실패: ${r.error.code ?? '?'}`)
    const rows = (r.data ?? []) as { metric: string; cell: string; couples: number }[]
    const active = rows.find((x) => x.metric === 'active')?.couples ?? null
    return `행 ${rows.length} · 활성 커플 ${active ?? '집계 없음'} · 기준선(100쌍) ${active !== null && active >= 100 ? '넘음' : '전'}`
  }
  say(`지금: ${await read()}`)
  if (!apply) return say('미리 보기 - --apply로 집계 함수를 부른다')
  const r = await db.rpc('over_shoulder_aggregate', { p_month: `${month}-01` })
  if (r.error) throw new Error(`집계 실패: ${r.error.code ?? '?'}`)
  say(`집계 뒤: ${await read()}`)
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`멈춤: ${e instanceof Error ? e.message : 'unknown'}`)
    Deno.exit(1)
  })
}

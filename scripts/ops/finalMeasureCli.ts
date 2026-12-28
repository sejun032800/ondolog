/**
 * 2.0-X 마지막 실측 명령(Deno) - 위임 `m20-x-dispatch-final-measurement.md` · ROADMAP r170 R170-7. 몸통은 `finalMeasureCore.ts`.
 *
 * **원격 DB 0**(메모리 저장소 · 합성 world) · **실제 사람 데이터 0** · 산출(원문 포함)은 `scripts/ops/out/m20x/`(git 무시)에만.
 *
 *   plan    LLM 0 · 키 0 · 네트워크 0 - 네 호를 샘플 응답으로 끝까지 짜 경로를 확인하고, 실제 모드에서 부를 요청과 최악 비용 표를 낸다.
 *           산출 out/m20x/plan/<호>.json (렌더 확인용 - `render/final_measure_render.py plan`)
 *   run     실제 모델(Sonnet 5.5) - 키는 환경변수 `ONDOLOG_LLM_API_KEY`에서만(파일 · 로그 · 출력 0 - 화면 줄에서 지움).
 *           먼저 plan을 메모리에서 다시 돌려 단계 최악을 정하고, 명령 전체 $10 · 호 $2 · Q4 회차 $2 안에서만 부른다.
 *           산출 out/m20x/run/<호>.json · out/m20x/run/summary.json(숫자만)
 *   report  LLM 0 - run 산출 + 렌더 요약(out/m20x/render/summary.json)을 읽어 out/m20x/report.md(③ 표 · 숫자) ·
 *           out/m20x/pm-originals.md(⑤ PM 원문 확인 - 합성 데이터)를 쓴다.
 *
 * 사용(저장소 루트):
 *   deno run --no-lock --unstable-sloppy-imports --config supabase/functions/deno.json \
 *     --allow-read=src/engine/data/norm-synthetic-v3.json,scripts/ops/out/m20x --allow-write=scripts/ops/out/m20x \
 *     scripts/ops/finalMeasureCli.ts plan
 *   (run) 위에 --allow-env=ONDOLOG_LLM_API_KEY --allow-net=api.anthropic.com 를 더하고 `run`
 *   (report) --allow-read=scripts/ops/out/m20x --allow-write=scripts/ops/out/m20x 로 `report`
 *
 * 12월 재현(I3): `--set dec` - 지어낸 12월 재료로 ink 한 권. 인자와 산출은 `finalMeasureInkCli.ts`(산출 `scripts/ops/out/m20dec/`). 이 파일의 나머지는 부르지 않는다.
 *
 * 2.0-X2(R171-11) 작은 재실측: 끝에 `--set x2` - B · C 두 호만 · 산출 `scripts/ops/out/m20x2/`(권한 경로도 m20x2로).
 */
import { createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { OpsStopError } from './opsGuards.ts'
import { printer } from './opsCli.ts'
import {
  MEASURE_BUDGET_USD,
  MEASURE_MODEL,
  measureWorlds,
  planOfReport,
  planQ4,
  runWorld,
  stepWorst,
  type IssueOutcome,
  type PlanCall,
} from './finalMeasureCore.ts'
import { renderMeasureReport } from './finalMeasureReport.ts'
import { ISSUE_BUDGET_USD } from '../../src/engine/corners/llmSafety.ts'
import { memoryStore } from './opsMemoryStore.ts'
import { decMain } from './finalMeasureInkCli.ts'

const NORM_FILE = 'src/engine/data/norm-synthetic-v3.json'
const cmd = Deno.args[0]
if (Deno.args.some((a, i) => a === '--set' && Deno.args[i + 1] === 'dec')) {
  await decMain(Deno.args)
  Deno.exit()
}
const SET: 'x' | 'x2' = Deno.args.slice(1).join(' ') === '--set x2' ? 'x2' : 'x'
if (!['plan', 'run', 'report'].includes(cmd ?? '') || (Deno.args.length > 1 && SET !== 'x2')) {
  throw new OpsStopError('사용: finalMeasureCli.ts plan | run | report [--set x2]')
}
const OUT = SET === 'x2' ? 'scripts/ops/out/m20x2' : 'scripts/ops/out/m20x'

async function writeJson(path: string, value: unknown, hidden: readonly string[]): Promise<void> {
  await Deno.mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true })
  let text = JSON.stringify(value, null, 1)
  for (const h of hidden) if (h.length > 0) text = text.split(h).join('[지움]')
  await Deno.writeTextFile(path, text + '\n')
}

/** 샘플 모드로 네 호를 짜고 계획 표(호마다 · Q4 회차마다 요청 · 최악)를 만든다 - LLM 0. */
async function plan(norm: NormData): Promise<{ outcomes: IssueOutcome[]; planned: Map<string, PlanCall[]> }> {
  const planned = new Map<string, PlanCall[]>()
  const outcomes: IssueOutcome[] = []
  for (const world of measureWorlds(SET)) {
    const res = await runWorld(world, { mode: 'sample', norm, now: () => 0 }, { usd: 0 })
    outcomes.push(...res)
    for (const o of res) if (o.report !== null) planned.set(o.key, planOfReport(o.report))
    // Q4 - 그 주 데이트 기록이 있는 회차만 부른다(재료 없음 = 호출 0)
    const store = memoryStore({ tables: world.tables, couple: null })
    for (const issue of world.issues) {
      planned.set(`${issue.key}:q4`, await planQ4(store.assemblyClient, issue, (world.tables.interview_rounds ?? []) as { id: string; period_start: string }[]))
    }
  }
  return { outcomes, planned }
}

function planTable(planned: Map<string, PlanCall[]>, outcomes: readonly IssueOutcome[]): string[] {
  const lines = ['| 호 · 단계 | LLM 요청(재료 있는 코너) | 최대 요청 | 최악(상한 적용) |', '|---|---|---|---|']
  let total = 0
  for (const o of outcomes) {
    const q4 = planned.get(`${o.key}:q4`) ?? []
    for (const c of q4) {
      const w = stepWorst([c], 2)
      total += w
      lines.push(`| ${o.key} · ${c.what} | 입력 추정 ${c.inputTokensHigh} | ${c.maxRequests} | $${w.toFixed(3)} |`)
    }
    const calls = planned.get(o.key) ?? []
    const w = stepWorst(calls, ISSUE_BUDGET_USD)
    total += w
    lines.push(`| ${o.key} · 호 생성 | ${calls.map((c) => `${c.what}(${c.inputTokensHigh})`).join(' · ') || '없음'} | ${calls.reduce((s, c) => s + c.maxRequests, 0)} | $${w.toFixed(3)} |`)
  }
  lines.push(`| **합계(명령 1회)** | | | **$${total.toFixed(3)}** (상한 $${MEASURE_BUDGET_USD}) |`)
  return lines
}

if (cmd === 'report') {
  const say = printer([])
  const runs: IssueOutcome[] = []
  for await (const e of Deno.readDir(`${OUT}/run`)) {
    if (e.isFile && e.name.endsWith('.json') && e.name !== 'summary.json') runs.push(JSON.parse(await Deno.readTextFile(`${OUT}/run/${e.name}`)))
  }
  runs.sort((a, b) => a.key.localeCompare(b.key))
  let render: unknown = null
  try {
    render = JSON.parse(await Deno.readTextFile(`${OUT}/render/summary.json`))
  } catch {
    say('렌더 요약이 없다(render/final_measure_render.py run 먼저) - ③-3 칸은 비운다')
  }
  const { report, originals } = renderMeasureReport(runs, render)
  await Deno.writeTextFile(`${OUT}/report.md`, report)
  await Deno.writeTextFile(`${OUT}/pm-originals.md`, originals)
  say(`report.md · pm-originals.md 씀 (${OUT})`)
  Deno.exit(0)
}

let norm: NormData
try {
  norm = JSON.parse(await Deno.readTextFile(NORM_FILE)) as NormData
} catch {
  throw new OpsStopError(`규준 파일을 읽지 못했다 - --allow-read에 ${NORM_FILE}`)
}

// 키는 run만 - 연결 전에 확인(없으면 아무것도 하지 않고 멈춤)
let apiKey: string | null = null
if (cmd === 'run') {
  apiKey = Deno.env.get('ONDOLOG_LLM_API_KEY') ?? null
  if (apiKey === null || apiKey.length === 0) throw new OpsStopError('실제 모드: 환경변수 ONDOLOG_LLM_API_KEY가 없다')
}
const hidden = apiKey === null ? [] : [apiKey]
const say = printer(hidden)

const { outcomes: planOutcomes, planned } = await plan(norm)
say(`계획(LLM 0): 호 ${planOutcomes.length} · 모델 ${MEASURE_MODEL}`)
for (const line of planTable(planned, planOutcomes)) say(line)

if (cmd === 'plan') {
  for (const o of planOutcomes) await writeJson(`${OUT}/plan/${o.key}.json`, o, hidden)
  say(`산출: ${OUT}/plan/ (렌더 확인: render/.venv/Scripts/python.exe -B render/final_measure_render.py plan${SET === 'x2' ? ' --set x2' : ''})`)
  Deno.exit(0)
}

// run - 실제 모델
const spent = { usd: 0 }
const all: IssueOutcome[] = []
for (const world of measureWorlds(SET)) {
  const res = await runWorld(
    world,
    {
      mode: 'live', norm, now: () => Date.now(), say,
      createClient: (config) => createLlmClient({ apiKey: apiKey as string, model: config.model, beforeAttempt: config.beforeAttempt, onResponse: config.onResponse }),
    },
    spent,
    planned,
  )
  for (const o of res) await writeJson(`${OUT}/run/${o.key}.json`, o, hidden)
  all.push(...res)
  if (res.some((o) => o.stop !== null)) break
}
const summary = all.map((o) => ({
  key: o.key, costUsd: Number(o.costUsd.toFixed(4)), realApiCalls: (o.report?.realApiCalls ?? 0) + o.q4.reduce((s, x) => s + x.realApiCalls, 0),
  stop: o.stop, corners: o.corners.map((c) => `${c.corner_type}:${c.status}${c.skip_reason ? `(${c.skip_reason})` : ''}`),
}))
await writeJson(`${OUT}/run/summary.json`, { model: MEASURE_MODEL, totalUsd: Number(spent.usd.toFixed(4)), budgetUsd: MEASURE_BUDGET_USD, issues: summary }, hidden)
say(`실측 끝: 호 ${all.length} · 합계 $${spent.usd.toFixed(4)} / $${MEASURE_BUDGET_USD} · 산출 ${OUT}/run/ (다음: render/final_measure_render.py run → finalMeasureCli.ts report${SET === 'x2' ? ' · 둘 다 --set x2' : ''})`)

/**
 * 재현용 명령(I2 다 ②) - 지어낸 재료 파일 + 운영자 PC의 사진 폴더로 ink 한 호를 만든다. DB 접속 0(접속하는 코드를 부르지 않는다).
 *
 *   plan   LLM 0 · 키 0 · 네트워크 0 - 목록에 있는 사진을 고르고 사본을 만들어 장수 · 크기 · 어림 비용만 낸다.
 *   run    실제 모델(Sonnet 5.6)로 만든다. 키는 환경 변수 `ONDOLOG_LLM_API_KEY`에서만. 산출은 `scripts/ops/out/i2c/`(git 밖).
 *
 * 사진은 "보내도 되는 사진 목록"(`--list` · 저장소 밖 · 한 줄에 파일 이름 하나)에 있는 것만 읽는다. 재료에 파일 이름이 없는 사진은 id가 이름이다(`p02.jpg`).
 *
 * 사용(저장소 루트. `$m` = 재료 파일 · `$p` = 사진 폴더 · `$l` = 목록 파일 · `$y` = `<홈>/.ondolog/layout`):
 *   deno run --no-lock --unstable-sloppy-imports --config supabase/functions/deno.json \
 *     --allow-read=$m,$p,$l --allow-run=render/.venv/Scripts/python.exe \
 *     scripts/ops/photoReplayCli.ts plan --material $m --photos $p --list $l
 *   (run) 위에 `--allow-read`에 `src/engine/data/norm-synthetic-v3.json,$y` · `--allow-write=scripts/ops/out/i2c,$y` ·
 *         `--allow-env=ONDOLOG_LLM_API_KEY,USERPROFILE,HOME` · `--allow-net=api.anthropic.com`을 더하고 `run`
 */
import { createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { assembleCornerInput } from '../../supabase/functions/_shared/inputAssembly.ts'
import { assembleIssueExtras } from '../../supabase/functions/_shared/extrasAssembly.ts'
import { assembleParticipation } from '../../supabase/functions/_shared/participationAssembly.ts'
import { PHOTOS_PER_REQUEST, photoReadRequest } from '../../supabase/functions/_shared/corners/photoPrompts.ts'
import { estimateRequestTokens } from '../../supabase/functions/_shared/tokenEstimate.ts'
import { chooseSetlogDay } from '../../src/engine/setlogDay.ts'
import { INTERVIEW_V0 } from '../../src/engine/interviewRounds.ts'
import { pickPhotosToRead } from '../../src/engine/corners/photoReadPick.ts'
import { worstCallCostUsd } from '../../src/engine/corners/llmSafety.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { COUPLE_ID, SEJUN_ID, SEOYOUNG_ID } from './fixtures/m1-month/dataset.ts'
import { decTables, type DecRaw } from './fixtures/dec2026/rows.ts'
import { generateIssue } from './generateIssue.ts'
import { parseFlags, printer, requireFlag, writeJson } from './opsCli.ts'
import { OpsStopError } from './opsGuards.ts'
import { makePhotoCopies } from './photoCopy.ts'
import { runPhotoCopy, runPhotoMeasure } from './photoCopyDeno.ts'
import { layoutFolder } from './photoLayoutDeno.ts'
import { photoReplay } from './photoReplay.ts'

const [command, ...rest] = Deno.args
if (command !== 'plan' && command !== 'run') throw new OpsStopError('사용: photoReplayCli.ts plan | run --material <재료> --photos <폴더> --list <목록>')
const flags = parseFlags(rest, ['material', 'photos', 'list'])
const folder = requireFlag(flags, 'photos').replace(/[\\/]+$/, '')

const raw = JSON.parse(await Deno.readTextFile(requireFlag(flags, 'material'))) as DecRaw
if (raw.meta?.synthetic !== true) throw new OpsStopError('지어낸 재료 파일이 아니다(meta.synthetic)')
const [year, month] = raw.meta.month.split('-').map(Number)
const periodStart = `${raw.meta.month}-01`
const periodEndExclusive = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`

const fileOf = new Map<string, string | null>(raw.photos.map((p) => [p.id, p.file]))
for (const s of raw.setlog) fileOf.set(s.id, fileOf.get(s.photoId) ?? null)
const list = await Deno.readTextFile(requireFlag(flags, 'list')).catch(() => null)
const replay = photoReplay({
  tables: decTables(raw), fileOf,
  couple: { id: COUPLE_ID, status: 'active', nickname: 'test', members: [SEJUN_ID, SEOYOUNG_ID].map((id) => ({ id, ai_usage_agreed_at: `${periodStart}T00:00:00+09:00` })) },
}, list, (name) => Deno.readFile(`${folder}/${name}`).catch(() => null))

if (command === 'plan') {
  const say = printer([])
  const context = { coupleId: COUPLE_ID, cadence: 'monthly' as const, period: { start: new Date(`${periodStart}T00:00:00+09:00`), end: new Date(`${periodEndExclusive}T00:00:00+09:00`) } }
  const assembled = await assembleCornerInput(replay.store.assemblyClient, context, 'plan')
  const { names, people } = await assembleIssueExtras(replay.store.assemblyClient, context, assembled.photos.map((p) => p.id))
  const { setlog } = await assembleParticipation(replay.store.assemblyClient, context, 'plan', INTERVIEW_V0.carryoverIssues)
  const entries = (chooseSetlogDay({ entries: setlog, people, names })?.columns.flatMap((c) => c.entries) ?? []).filter((e) => replay.mayRead(e.entryId))
  const ids = pickPhotosToRead({ dates: assembled.dates, photos: assembled.photos.filter((p) => replay.mayRead(p.id)), setlog: entries })
  const { copies, skipped } = await makePhotoCopies({ store: replay.store, media: replay.media, run: runPhotoCopy }, COUPLE_ID, ids)
  say(`고른 사진 ${ids.length} · 사본 ${copies.length} · 파일 없음 ${skipped.missing} · 열지 못함 ${skipped.unreadable}`)
  for (let at = 0; at < copies.length; at += PHOTOS_PER_REQUEST) {
    const batch = copies.slice(at, at + PHOTOS_PER_REQUEST)
    const request = photoReadRequest(batch)
    const bytes = batch.reduce((n, c) => n + c.jpeg.length, 0)
    say(`요청 ${at / PHOTOS_PER_REQUEST + 1}: ${batch.length}장 · 사본 ${(bytes / 1024).toFixed(0)}KB · 어림 입력 ${estimateRequestTokens(request, 'mid')}토큰 · 최악 $${worstCallCostUsd('claude-sonnet-5-6', estimateRequestTokens(request, 'high')).toFixed(3)}`)
  }
  Deno.exit(0)
}

const apiKey = Deno.env.get('ONDOLOG_LLM_API_KEY') ?? ''
if (apiKey === '') throw new OpsStopError('환경변수 ONDOLOG_LLM_API_KEY가 없다')
const say = printer([apiKey])
const norm = JSON.parse(await Deno.readTextFile('src/engine/data/norm-synthetic-v3.json')) as NormData
const report = await generateIssue(
  {
    store: replay.store, media: replay.media, league: { norm },
    live: { now: () => Date.now(), seedCoupleIds: new Set([COUPLE_ID]), createClient: (config) => createLlmClient({ apiKey, ...config }) },
    photos: { run: runPhotoCopy, measure: runPhotoMeasure, layout: layoutFolder(), replay },
  },
  { coupleId: COUPLE_ID, periodStart, periodEndExclusive, cadence: 'monthly', mode: 'live', edition: 'ink' },
)
say(`사진: ${JSON.stringify(report.photos ?? null)}`)
for (const c of report.corners) say(`코너 ${c.cornerType}: ${c.outcome} · 실제 호출 ${c.realApiCalls}`)
say(`비용 $${report.costUsd.toFixed(4)}`)
const file = `scripts/ops/out/i2c/${raw.meta.month}.json`
await Deno.mkdir('scripts/ops/out/i2c', { recursive: true })
await writeJson(file, { report, issue: await replay.store.getIssue(report.issueId), corners: await replay.store.listCorners(report.issueId) }, [apiKey])
say(`결과 파일: ${file}`)

/**
 * 12월 재현(I3)의 명령 - `finalMeasureCli.ts plan | run | report --set dec`가 부른다(Deno). 몸통은 `finalMeasureInk.ts`, 분석표는 `finalMeasureInkReport.ts`.
 *
 *   plan    LLM 0 · 키 0 · 네트워크 0. 지어낸 응답으로 실제 길을 끝까지 돌아 보낼 사진 · 요청 수 · 최악 비용을 적는다.
 *   run     `--round N`. 실제 모델(Sonnet 5.6). 키는 환경 변수 `ONDOLOG_LLM_API_KEY`에서만. 먼저 plan을 다시 돌려 막힌 것이 없을 때만 시작한다.
 *   report  LLM 0. 회차 기록과 렌더 결과로 분석표 · 문장 표 · 이름을 가린 PDF를 만든다.
 *
 * DB 접속 0 - 접속 주소와 서비스 키는 읽지 않는다. 사진은 저장소 밖 폴더(`--photos`를 여러 번)와 보내도 되는 사진 목록(`--list`)에서만 읽는다.
 * 산출은 `scripts/ops/out/m20dec/`(git 밖).
 */
import type { NormData } from '../../src/engine/normPercentile.ts'
import type { DecVolumeRaw } from './fixtures/dec2026/volume.ts'
import { TEST_VALUES } from './fixtures/dec2026/volume.ts'
import { volumeResponder } from './fixtures/dec2026/volumeReplies.ts'
import {
  EXPERIMENT_BUDGET_USD, VOLUME_BUDGET_USD, beforeRun, experimentUsd, makeVolume, parseEffort, parseRound, planVolume, resultName, stateName,
  type DecPlan, type RoundFiles,
} from './finalMeasureInk.ts'
import { reportMarkdown, sentencesMarkdown, type PlanCost, type RoundInput, type Samples } from './finalMeasureInkReport.ts'
import { printer } from './opsCli.ts'
import { OpsStopError, redactSecrets } from './opsGuards.ts'
import { PHOTO_PYTHON, runPhotoCopy, runPhotoMeasure } from './photoCopyDeno.ts'
import { layoutFolder } from './photoLayoutDeno.ts'
import { parseDecArgs } from './finalMeasureInkArgs.ts'

const OUT = 'scripts/ops/out/m20dec'
const FIXTURES = 'scripts/ops/fixtures/dec2026'
const NORM_FILE = 'src/engine/data/norm-synthetic-v3.json'

const readText = (path: string): string | null => { try { return Deno.readTextFileSync(path) } catch (e) { if (e instanceof Deno.errors.NotFound) return null; throw e } }
const readJson = <T>(path: string): T | null => { const t = readText(path); if (t === null) return null; try { return JSON.parse(t) as T } catch { return null } }
function writer(secrets: readonly string[]): (name: string, text: string) => void {
  return (name, text) => {
    const path = `${OUT}/${name}`
    Deno.mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true })
    // 다 쓴 다음에 이름을 바꾼다 - 쓰다가 꺼져도 앞의 금액이 남는다
    Deno.writeTextFileSync(`${path}.new`, redactSecrets(text, secrets))
    Deno.renameSync(`${path}.new`, path)
  }
}
function roundFiles(write: RoundFiles['write']): RoundFiles {
  return {
    read: (name) => readText(`${OUT}/${name}`), write,
    rounds: () => { try { return [...Deno.readDirSync(OUT)].flatMap((e) => { const m = /^round-(\d+)$/.exec(e.name); return m === null ? [] : [Number(m[1])] }).sort((a, b) => a - b) } catch (e) { if (e instanceof Deno.errors.NotFound) return []; throw e } },
  }
}
const isFolder = (path: string): boolean => { try { return Deno.statSync(path).isDirectory } catch (e) { if (e instanceof Deno.errors.NotFound) return false; throw e } }

/** 사진 폴더가 하나도 없을 때 `plan`만 쓰는 회색 그림. */
async function greyPhoto(): Promise<Uint8Array> {
  const code = "import io,sys\nfrom PIL import Image\nb=io.BytesIO()\nImage.new('RGB',(1800,2400),(110,110,110)).save(b,'JPEG')\nsys.stdout.buffer.write(b.getvalue())"
  const out = await new Deno.Command(PHOTO_PYTHON, { args: ['-B', '-c', code], clearEnv: true, stdin: 'null', stdout: 'piped', stderr: 'null' }).output()
  if (!out.success) throw new OpsStopError('합성 그림을 만들지 못했다')
  return out.stdout
}

function planLines(p: DecPlan, folders: readonly string[], gone: readonly string[], synthetic: boolean, spent: number): string[] {
  const { photos } = p
  const list = (names: readonly string[]): string => (names.length === 0 ? '0' : `${names.length} - ${names.join(' · ')}`)
  return [
    `사진 폴더 ${folders.length}${gone.length === 0 ? '' : ` · 없는 폴더 ${gone.length}`}${synthetic ? ' · 폴더가 하나도 없어 합성 그림으로 짰다' : ''}`,
    `재료의 사진 ${photos.count}(11월 2장 포함) · 보낼 사진 ${photos.sent}`,
    `빠진 사진 파일 ${synthetic ? '- (합성 그림)' : list(photos.missing)}`,
    `목록에 없어 보내지 않는 사진 ${list(photos.unlisted)}`,
    `열지 못한 사진 ${list(photos.unreadable)}`,
    `작은 사진(긴 변 1152 이하 - 큰 자리에는 놓이지 않음) ${list(photos.small)}`,
    '', '요청 | 수 | 코너의 상한 | 입력(어림 토큰) | 한 번이 가장 비쌀 때',
    ...p.requests.map((r) => `${r.step} | ${r.count} | ${r.max ?? '이달의 우리 · 데이트와 함께'} | ${r.inputTokens} | $${r.worstUsd.toFixed(3)}`),
    `요청 ${p.requests.reduce((n, r) => n + r.count, 0)} · 입력만의 어림 $${p.inputUsd.toFixed(2)}`,
    `가장 비쌀 때 $${Math.min(VOLUME_BUDGET_USD, p.worstUsd).toFixed(2)} (한 권의 상한 $${VOLUME_BUDGET_USD}. 모든 요청이 상한까지 되풀이되면 $${p.worstUsd.toFixed(2)}라 상한에서 멈춘다)`,
    `지금까지 쓴 돈 $${spent.toFixed(2)} / 시험 전체 $${EXPERIMENT_BUDGET_USD}`,
    '', `코너: ${p.corners.map((c) => `${c.corner} ${c.made ? '됨' : `빠짐(${c.why})`}`).join(' · ')}`,
    `지역을 비운 재료로도 ${p.withoutRegion.same ? '같은 코너가 선다' : `다르다${p.withoutRegion.stop === null ? '' : ` - ${p.withoutRegion.stop}`}`}`,
    `성격 값 ${p.personality.filter((r) => r.same).length} / ${p.personality.length} 같음${p.personality.filter((r) => !r.same).map((r) => ` · ${r.what} ${r.engine}(기대 ${r.expected})`).join('')}`,
    `요청 본문에 있으면 안 되는 것(meta · 사진 파일 이름 · 기대값 · 게스트 · 11월 기록 · 시험 값) ${p.leaks.length === 0 ? '0' : p.leaks.join(' · ')}`,
    `시험 값을 쓰는 칸: ${TEST_VALUES.map((t) => t.where).join(' / ')}`,
    p.blocked.length === 0 ? '막힌 것 없음' : `**막힘**: ${p.blocked.join(' · ')}`,
  ]
}

async function report(say: (line: string) => void): Promise<void> {
  const files = roundFiles(writer([]))
  const rounds = files.rounds()
  if (rounds.length === 0) throw new OpsStopError(`회차가 없다 (${OUT})`)
  const raw = readJson<DecVolumeRaw>(`${FIXTURES}/dec2026_raw.json`)!
  const expected = readJson<Record<string, unknown>>(`${FIXTURES}/dec2026_expected_counts.json`)!
  const inputs = rounds.map((n): RoundInput => ({
    round: n, state: readJson(`${OUT}/${stateName(n)}`), result: readJson(`${OUT}/${resultName(n)}`), pages: readJson(`${OUT}/round-${n}/render/facts.json`),
    leftOut: readJson(`${OUT}/round-${n}/render/left_out.json`), summary: readJson(`${OUT}/round-${n}/render/summary.json`),
  }))
  const samples = rounds.map((n) => readJson<Samples>(`${OUT}/round-${n}/render/samples.json`)).find((x) => x !== null) ?? {}
  files.write('report.md', reportMarkdown(raw, expected, inputs, samples, readJson<PlanCost>(`${OUT}/plan.json`), experimentUsd(files)))
  for (const r of inputs) files.write(`sentences-${r.round}.md`, sentencesMarkdown(raw, r))
  // 회차를 모르게 이름을 바꾼 PDF - 이름은 파일의 내용에서 나온다. 짝은 다른 자리의 파일 하나에만
  const key: Record<string, number> = {}
  Deno.mkdirSync(`${OUT}/blind`, { recursive: true })
  for (const old of Object.keys(readJson<Record<string, number>>(`${OUT}/blind-key.json`) ?? {})) if (/^[0-9a-f]{8}\.pdf$/.test(old)) await Deno.remove(`${OUT}/blind/${old}`).catch(() => undefined)
  for (const r of inputs) {
    if (r.state?.status !== 'done' || r.summary?.stopped !== null) continue
    const pdf = await Deno.readFile(`${OUT}/round-${r.round}/render/issue.pdf`).catch(() => null)
    if (pdf === null) continue
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', pdf))].map((b) => b.toString(16).padStart(2, '0')).join('')
    await Deno.writeFile(`${OUT}/blind/${hash.slice(0, 8)}.pdf`, pdf)
    key[`${hash.slice(0, 8)}.pdf`] = r.round
  }
  files.write('blind-key.json', JSON.stringify(Object.fromEntries(Object.entries(key).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n')
  for (const line of (readText(`${OUT}/report.md`) ?? '').split('\n').slice(2, 7 + rounds.length)) if (line !== '') say(line)
  say(`분석표 ${OUT}/report.md · 문장 표 ${OUT}/sentences-<회차>.md · 이름을 가린 PDF ${Object.keys(key).length}개 ${OUT}/blind/ · 짝 ${OUT}/blind-key.json`)
}

export async function decMain(argv: readonly string[]): Promise<void> {
  const args = parseDecArgs(argv)
  if (args.command === 'report') return report(printer([]))
  const effort = parseEffort(args.effort)
  const round = args.command === 'run' ? parseRound(args.round) : 0
  const apiKey = args.command === 'run' ? Deno.env.get('ONDOLOG_LLM_API_KEY') ?? '' : ''
  if (args.command === 'run' && apiKey === '') throw new OpsStopError('환경변수 ONDOLOG_LLM_API_KEY가 없다')
  const secrets = apiKey === '' ? [] : [apiKey]
  const say = printer(secrets)
  const files = roundFiles(writer(secrets))
  if (args.command === 'run' && files.rounds().includes(round)) throw new OpsStopError(`${round}회차가 이미 있다 - 덮어쓰지 않는다. 다른 번호를 적는다`)

  const gone = args.photos.filter((f) => !isFolder(f))
  const synthetic = gone.length === args.photos.length
  if (args.command === 'run' && gone.length > 0) throw new OpsStopError(`사진 폴더가 없다: ${gone.join(' · ')}`)
  const grey = synthetic ? await greyPhoto() : null
  const readPhoto = async (name: string): Promise<Uint8Array | null> => {
    if (grey !== null) return grey
    for (const f of args.photos) {
      if (gone.includes(f)) continue
      try { return await Deno.readFile(`${f}/${name}`) } catch (e) { if (!(e instanceof Deno.errors.NotFound)) throw e }
    }
    return null
  }
  const list = readText(args.list)
  if (list === null) throw new OpsStopError(`보내도 되는 사진 목록이 없다: ${args.list}`)
  const material = { raw: readJson<DecVolumeRaw>(`${FIXTURES}/dec2026_raw.json`)!, expected: readJson<Record<string, unknown>>(`${FIXTURES}/dec2026_expected_counts.json`)!, list, readPhoto }
  const norm = readJson<NormData>(NORM_FILE)!
  const now = (): number => Date.now()

  // 배치 파일은 메모리에만 - plan은 홈 폴더에 아무것도 쓰지 않는다
  const plan = await planVolume(material, { norm, now, photos: { run: runPhotoCopy, measure: runPhotoMeasure, layout: { ready: async () => undefined, write: async () => undefined } } }, () => volumeResponder() as never)
  for (const line of planLines(plan, args.photos, gone, synthetic, experimentUsd(files))) say(line)
  files.write('plan.json', JSON.stringify(plan, null, 1) + '\n')
  if (args.command === 'plan') return

  const before = beforeRun(files, round, plan)
  say(`${round}회차 시작 - 글쓰기 effort ${effort}`)
  const { state } = await makeVolume(material, { norm, now, apiKey, photos: { run: runPhotoCopy, measure: runPhotoMeasure, layout: layoutFolder() } }, { round, effort, before, write: files.write })
  for (const c of state.corners) say(`${c.type} ${c.status}${c.skipReason === null ? '' : `(${c.skipReason})`} ${c.seconds}초`)
  say(`${round}회차 ${state.status === 'done' ? '끝' : `멈춤 - ${state.stop}`} · 요청 ${state.calls.length} · $${state.spentUsd.toFixed(3)} · 시험 전체 $${experimentUsd(files).toFixed(2)} / $${EXPERIMENT_BUDGET_USD}`)
  if (state.status !== 'done') Deno.exitCode = 1
}

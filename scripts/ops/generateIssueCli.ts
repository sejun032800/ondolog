/**
 * 운영자 명령 1 - 생성. 위임: .claude/state/prompts/phase-7/54-corner-pipeline-operator-path.md
 * + .claude/state/prompts/phase-7/84-a-dispatch-llm-safety.md (실제 모드 인수, ROADMAP r124 R124-4)
 *
 * P0 초안 행 -> 입력 조립 -> 코너 3종(기존 검증기) -> 저장 -> 미디어 복제. 결과는 로컬 파일로 남긴다.
 * - **기본은 샘플 출력 모드**(실제 API 호출 0). `--mode live`일 때만 실제 LLM을 부른다.
 * - 어느 모드든 시험 커플(couples.nickname에 `test`)에만 돈다 - 가드는 `generateIssue.ts`가 먼저 본다.
 * - 실제 모드: 모델은 `app_config.llm_provider`(허용 목록 안일 때만 - fail-closed), 키는 환경변수 `ONDOLOG_LLM_API_KEY`에서만.
 *   키 값은 화면 · 파일 어디에도 쓰지 않는다(출력은 지울 값 목록을 거친다).
 *
 * 사용 (저장소 루트에서; 호스트는 ONDOLOG_SUPABASE_URL의 것 하나만 허용한다):
 *   샘플:
 *   deno run --no-lock --unstable-sloppy-imports --config supabase/functions/deno.json \
 *     --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY \
 *     --allow-net=$h \
 *     --allow-read=supabase/.temp/linked-project.json,src/engine/data/norm-synthetic-v3.json --allow-write=scripts/ops/out \
 *     scripts/ops/generateIssueCli.ts --couple-id <uuid> --period-start 2026-09-01 --period-end 2026-10-01 [--cadence monthly]
 *   실제(84-a): 위에 `--allow-env`에 `ONDOLOG_LLM_API_KEY` · `--allow-net`에 `api.anthropic.com`을 더하고 `--mode live`.
 *   84-f(R141-2): 실제 모드는 `--allow-read`에 `scripts/ops/out`도 더한다 - 로컬 시드 목록(`seed-m2b*.json`)의 커플 id만 대상으로 받는다
 *   (못 읽으면 목록이 비어 실제 모드는 멈춘다 - fail-closed).
 *   2.0-A1(m20-a1): `--unstable-sloppy-imports`가 **필요하다** - 생성이 `src/engine/`의 2.0 엔진(채팅 지표 · 두 사람의 결 · 어림짐작 · 부록)을
 *   부르고 그 파일들은 확장자 없는 import를 쓴다(`resetTestAccount.ts` · `purgeWithdrawn.ts`와 같은 실행 꼴). 빠뜨리면 실행 전에 Deno가 멈춘다.
 *   2.0-A2(m20-a2 ⑧): 연애리그 별지가 규준 파일을 읽는다 - `--allow-read`에 `src/engine/data/norm-synthetic-v3.json`을 더한다(못 읽으면 생성 직전에 멈춤 · 미리 보기 길은 읽지 않음).
 * 기간은 `[start, end)` KST 반열린 구간이고 운영자가 넘긴다.
 *   I2 다 사진(`--edition ink`): 커플의 사진 동의가 확인될 때만 읽는다. 동의 표(`2.0-PA`)가 없는 지금은 늘 0장이라 권한을 더할 것이 없다.
 *   생긴 뒤에는 `--allow-run=render/.venv/Scripts/python.exe` · `--allow-env`에 `USERPROFILE,HOME` · `--allow-read`와 `--allow-write`에
 *   `<홈>/.ondolog/layout`(배치 임시 파일)을 더한다. 지어낸 재료로 재현하는 길은 `photoReplayCli.ts`다.
 *
 * 51- ③(R141-3 · R143-4) 두 폰 커플 길 - `--allow-phone-test-couple`(값 없는 플래그). `--couple-id`는 주지 않는다(허용 목록으로 찾는다).
 *   `--allow-env`에 `ONDOLOG_RESET_ALLOWLIST,USERPROFILE,HOME` · `--allow-read`에 저장소 밖 75- 허용 목록 파일(`$al`)을 더한다.
 *   - 미리 보기: `--allow-phone-test-couple --dry-run`(`--mode` · 기간 · LLM 키 없이) - 쓰기 0 · LLM 0 · 날짜별 개수와 선행 검사만
 *   - 생성: `--allow-phone-test-couple --mode live --period-start … --period-end …`
 *   두 겹 잠금(`phoneTestCouple.ts`): 허용 목록 · 개발 프로젝트 확인은 접속 전, 대상 커플 찾기는 접속 뒤 읽기만 - 모두 DB 쓰기 · LLM 전.
 */

import { createLlmClient } from '../../supabase/functions/_shared/llmClient.ts'
import { generateIssue, resumeSteps, type LiveDeps } from './generateIssue.ts'
import type { NormData } from '../../src/engine/normPercentile.ts'
import { OpsStopError, isSeedListFile, seedListCoupleIds } from './opsGuards.ts'
import { CONNECTED_LINE, parseFlags, printer, requireFlag, writeJson } from './opsCli.ts'
import { DRY_RUN_FLAG, PHONE_TEST_COUPLE_FLAG, phoneAllowlistEmails, phoneRunKind, resolvePhoneTestCouple, splitSwitches } from './phoneTestCouple.ts'
import { previewPhoneCouple } from './phonePreview.ts'
import { phoneCouplePort, previewPort } from './phoneOpsAdapter.ts'
import { resolveAllowlistPath } from './resetAllowlist.ts'
import { connectOps } from './supabaseOps.ts'
import { runPhotoCopy, runPhotoMeasure } from './photoCopyDeno.ts'
import { layoutFolder } from './photoLayoutDeno.ts'

/** I2 나 4절: 다시 실행해도 이달의 우리를 못 쓸 때만 운영자가 직접 적는다. 환경 변수로는 받지 않는다. */
const WITHOUT_THIS_MONTH_FLAG = '--without-this-month'
const switches = splitSwitches(Deno.args, [PHONE_TEST_COUPLE_FLAG, DRY_RUN_FLAG, WITHOUT_THIS_MONTH_FLAG])
const flags = parseFlags(switches.rest, ['couple-id', 'period-start', 'period-end', 'cadence', 'mode', 'errata', 'edition'])
/** 2.0-C ⓪-b(R165-7) 지난 호 정정 - 운영자가 만든 JSON 파일([{ where, text }] · 5줄 · 40/200자). 이 인자를 줄 때만 읽는다(`--allow-read`에 그 파일을 더함). */
async function readErrata(path: string | undefined): Promise<{ where: string; text: string }[] | undefined> {
  if (path === undefined) return undefined
  const list = JSON.parse(await Deno.readTextFile(path)) as unknown
  if (!Array.isArray(list) || list.length > 5 || !list.every((e) => typeof e?.where === 'string' && typeof e?.text === 'string'
    && Array.from(e.where as string).length <= 40 && Array.from(e.text as string).length <= 200 && (e.text as string).trim() !== '')) {
    throw new Error('--errata 파일은 [{ where, text }] 5줄까지(where 40자 · text 200자)')
  }
  return list.map((e) => ({ where: String(e.where), text: String(e.text) }))
}
const cadence = flags.get('cadence') ?? 'monthly'
// I2 나 0-2: ink 틀에 맞는 글로 만들 때만 적는다. 환경 변수로는 받지 않는다 - 적지 않으면 지금 길 그대로.
const edition = flags.get('edition')
if (edition !== undefined && edition !== 'ink') throw new OpsStopError(`--edition은 ink만 받는다 (${edition})`)
if (cadence !== 'monthly' && cadence !== 'daily') throw new OpsStopError(`--cadence는 monthly 또는 daily다 (${cadence})`)
// 51- ③: 플래그 조합 - 접속 전(네트워크 0).
const runKind = phoneRunKind({
  allowPhone: switches.on.has(PHONE_TEST_COUPLE_FLAG),
  dryRun: switches.on.has(DRY_RUN_FLAG),
  mode: flags.get('mode'),
  hasCoupleId: flags.has('couple-id'),
})
const mode = runKind === 'phone_dry_run' ? 'sample' : flags.get('mode') ?? 'sample'
if (mode !== 'sample' && mode !== 'live') throw new OpsStopError(`--mode는 sample 또는 live다 (${mode})`)

/** 75- 0-6 허용 목록 본문(읽기만). 경로를 모르거나 · 없거나 · 권한이 없으면 null(-> 멈춤). 경로는 출력하지 않는다. */
async function readAllowlistText(): Promise<string | null> {
  const env = (name: string) => {
    try {
      return Deno.env.get(name)
    } catch {
      return undefined
    }
  }
  const path = resolveAllowlistPath(env)
  if (path === null) return null
  try {
    return await Deno.readTextFile(path)
  } catch {
    return null
  }
}

// 51- ③ 두 겹 잠금 (가) 앞 절반 - 허용 목록 · 개발 프로젝트 표시. 접속 전.
const phoneEmails = runKind === 'seed' ? null : phoneAllowlistEmails(await readAllowlistText(), Deno.env.get('ONDOLOG_SUPABASE_URL'))

// 실제 모드의 키 - 연결 전에 확인한다(없으면 아무것도 하지 않고 멈춤).
let apiKey: string | null = null
if (mode === 'live') {
  apiKey = Deno.env.get('ONDOLOG_LLM_API_KEY') ?? null
  if (apiKey === null || apiKey.length === 0) throw new OpsStopError('실제 모드: 환경변수 ONDOLOG_LLM_API_KEY가 없다')
}

const { client, store, media, secrets, projectRef } = await connectOps()
// A-27: ref는 출력하지 않는다 - 확인 줄에 넣지 않고, 지울 값 목록에도 더한다.
const hidden = [...secrets, projectRef]
if (apiKey !== null) hidden.push(apiKey) // 84-a: 실제 모드 키도 지울 값 목록에
if (phoneEmails !== null) hidden.push(...phoneEmails) // 51- ③: 허용 목록 이메일도 지울 값 목록에
const say = printer(hidden)
say(CONNECTED_LINE)

// 51- ③ 두 겹 잠금 (가) 뒤 절반 - 두 계정이 모두 허용 목록인 커플 정확히 하나(읽기만). 찾은 id는 출력하지 않는다.
const phoneTestCoupleId = phoneEmails === null ? null : await resolvePhoneTestCouple(phoneCouplePort(client), phoneEmails)
// 찾은 커플 id는 어느 화면 줄에도 넣지 않는다(미리 보기 · 결과 줄은 개수 · 호 id만). 로컬 결과 파일(git 밖)은 84-f와 같은 모양.
if (phoneTestCoupleId !== null) {
  say('두 폰 커플 길(51- ③): 허용 목록 계정 두 명의 커플 1개 - 확인됨 (id는 출력하지 않는다)')
}
if (runKind === 'phone_dry_run') {
  for (const line of await previewPhoneCouple(store, previewPort(client), phoneTestCoupleId as string)) say(line)
  Deno.exit(0)
}

/** 84-f: 로컬 시드 목록 파일들(`scripts/ops/out/seed-m2b*.json`)을 읽는다. 읽을 수 없으면 빈 목록(실제 모드 멈춤). */
async function readSeedLists(): Promise<{ name: string; text: string }[]> {
  const out: { name: string; text: string }[] = []
  try {
    for await (const e of Deno.readDir('scripts/ops/out')) {
      if (e.isFile && isSeedListFile(e.name)) out.push({ name: e.name, text: await Deno.readTextFile(`scripts/ops/out/${e.name}`) })
    }
  } catch {
    return []
  }
  return out
}

// 2.0-A2: 리그 OVR 규준(MASTER 10-8-3 - 호출부가 주입). 생성 직전에 읽는다(미리 보기 길은 읽지 않음) - 못 읽으면 멈춤(리그를 조용히 빼지 않는다)
const LEAGUE_NORM_FILE = 'src/engine/data/norm-synthetic-v3.json'
let leagueNorm: NormData
try {
  leagueNorm = JSON.parse(await Deno.readTextFile(LEAGUE_NORM_FILE)) as NormData
} catch {
  throw new OpsStopError(`규준 파일을 읽지 못했다 - --allow-read에 ${LEAGUE_NORM_FILE}를 더한다`)
}

const live: LiveDeps | undefined =
  apiKey === null
    ? undefined
    : {
        now: () => Date.now(),
        seedCoupleIds: seedListCoupleIds(await readSeedLists()),
        phoneTestCoupleId,
        createClient: (config) =>
          createLlmClient({ apiKey: apiKey as string, ...config }),
      }

const report = await generateIssue(
  { store, media, live, league: { norm: leagueNorm }, ...(edition === 'ink' ? { photos: { run: runPhotoCopy, measure: runPhotoMeasure, layout: layoutFolder() } } : {}) },
  {
    coupleId: phoneTestCoupleId ?? requireFlag(flags, 'couple-id'),
    periodStart: requireFlag(flags, 'period-start'),
    periodEndExclusive: requireFlag(flags, 'period-end'),
    cadence,
    mode,
    errata: await readErrata(flags.get('errata')),
    ...(edition === undefined ? {} : { edition }),
    ...(switches.on.has(WITHOUT_THIS_MONTH_FLAG) ? { withoutThisMonth: true } : {}),
  },
)

say(
  `호 ${report.issueId} (${report.issueCreated ? '새로 만듦' : '기존 초안 재사용'}) / ${report.mode === 'live' ? `실제 모드 (${report.model})` : '샘플 출력 모드'} / 실제 API 호출 ${report.realApiCalls}회 / 비용 $${report.costUsd.toFixed(4)} (이 호 합계 $${report.issueCostUsd.toFixed(4)})`,
)
say(`입력: 메시지 ${report.counts.messages} · 사진 ${report.counts.photos} · 데이트 ${report.counts.dates}`)
say(`제외 건수: ${JSON.stringify(report.exclusions)}`)
for (const c of report.corners) {
  say(`코너 ${c.cornerType}: ${c.outcome} (status=${c.status}${c.skipReason ? ', ' + c.skipReason : ''}) 추정 입력 토큰 ${c.estimatedInputTokens ?? '-'} · 실제 호출 ${c.realApiCalls}`)
}
say(`미디어 복제: 새로 ${report.media.copied} · 이미 있음 ${report.media.alreadyPresent} · 원본 없음 ${report.media.missingSources.length}`)
if (report.photos !== undefined) say(`사진 읽기: ${report.photos.outcome} · 고름 ${report.photos.picked} · 읽음 ${report.photos.log?.read ?? 0} · 읽지 못함 ${report.photos.log?.unread ?? 0} · 실제 호출 ${report.photos.realApiCalls}`)
if (report.alertIds.length > 0) {
  say(`운영 경보 ${report.alertIds.length}건: ${report.alertIds.join(', ')}`)
  for (const line of resumeSteps(report.alertIds, edition)) say(line)
}

const file = `scripts/ops/out/generate-${report.issueId}.json`
await writeJson(file, report, hidden)
say(`결과 파일: ${file}`)

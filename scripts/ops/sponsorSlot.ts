/**
 * 2.0-C 협찬 칸 넣기(위임 `m20-c` ⑤ · 기획서 2절 12) - 운영자(사람) 실행 · Deno 전용 · 원격 **개발** 프로젝트(`connectOps` 확인).
 * 앱 · web은 이 표에 쓰지도 읽지도 않는다(DB 권한 0). 그달 모든 호에 같은 지면(커플 데이터로 고르지 않음 · 맞춤 광고 0).
 *
 * - 표기 "협찬"은 상수(`SPONSOR_LABEL`) - 인자로 바꿀 수 없다(DB CHECK도 '협찬'만).
 * - 기본은 **미리 보기**(그달 칸 있음/없음 · 글자 수만). `--apply`일 때만 쓴다(그달 칸이 있으면 바꿔 쓴다 - 미리 보기에 "바꿈"으로 보임).
 * - 이미지(선택): 로컬 파일 → 매거진 버킷 `sponsor/YYYY-MM/<파일 이름>` 업로드 · 칸에는 경로만. 호 생성(`generateIssue.ts`)이 content에 경로를 스냅샷으로 남기고
 *   렌더러가 같은 버킷에서 읽는다(Storage 정책 0 - service_role 길만).
 * - `--remove`: 그달 칸 지우기(그 뒤 만드는 호는 협찬 빠짐 · 노트 줄 0). 이미 만든 호의 content는 그대로(스냅샷).
 * 금지: 가짜 · 예시 협찬 문구(시험 이름 · "견본" 문구를 실제 프로젝트에 넣지 않는다 - 사람이 판단) · 커플 표 읽기 0 · LLM 0.
 * 출력: 숫자 · 상태만(문구 원문 · 경로 · 키 · ref 0).
 *
 * 사용(저장소 루트):
 *   deno run --no-check --no-lock --config supabase/functions/deno.json --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY
 *     --allow-net=$h --allow-read=supabase/.temp/linked-project.json[,이미지 파일] scripts/ops/sponsorSlot.ts
 *     --month 2027-01 --brand … --headline … [--body …] [--image 로컬 파일] [--apply] | --month 2027-01 --remove [--apply]
 */
import { parseFlags, printer, requireFlag } from './opsCli.ts'
import { connectOps } from './supabaseOps.ts'

export const SPONSOR_LABEL = '협찬'
export const SPONSOR_LIMITS = { brand: 20, headline: 30, body: 200 } as const
const MAGAZINE_BUCKET = 'magazine'

export interface SponsorDraft {
  readonly periodMonth: string
  readonly brand: string
  readonly headline: string
  readonly body: string | null
  readonly imageName: string | null
}

/** 인자 → 넣을 칸(순수 · 시험). 표기는 늘 "협찬" - 넘겨받지 않는다. 틀리면 던진다(원문을 오류에 싣지 않는다). */
export function sponsorDraft(flags: Map<string, string>): SponsorDraft & { readonly label: typeof SPONSOR_LABEL } {
  const month = requireFlag(flags, 'month')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('--month는 YYYY-MM')
  const brand = requireFlag(flags, 'brand').trim()
  const headline = requireFlag(flags, 'headline').trim()
  const body = (flags.get('body') ?? '').trim() || null
  const len = (s: string) => Array.from(s).length
  if (len(brand) < 1 || len(brand) > SPONSOR_LIMITS.brand) throw new Error(`--brand 1 ~ ${SPONSOR_LIMITS.brand}자`)
  if (len(headline) < 1 || len(headline) > SPONSOR_LIMITS.headline) throw new Error(`--headline 1 ~ ${SPONSOR_LIMITS.headline}자`)
  if (body !== null && len(body) > SPONSOR_LIMITS.body) throw new Error(`--body ${SPONSOR_LIMITS.body}자까지`)
  const image = flags.get('image') ?? null
  const imageName = image === null ? null : (image.split(/[\\/]/).pop() ?? '')
  if (imageName !== null && !/^[A-Za-z0-9._-]{1,80}$/.test(imageName)) throw new Error('--image 파일 이름은 영문 · 숫자 · . _ - 80자까지')
  return { periodMonth: `${month}-01`, brand, headline, body, imageName, label: SPONSOR_LABEL }
}

async function main(): Promise<void> {
  // 값 없는 스위치(--apply · --remove)는 떼어 내고 나머지는 `--이름 값` 짝(opsCli 규칙)
  const apply = Deno.args.includes('--apply')
  const remove = Deno.args.includes('--remove')
  const flags = parseFlags(Deno.args.filter((a) => a !== '--apply' && a !== '--remove'), ['month', 'brand', 'headline', 'body', 'image'])
  const ops = await connectOps()
  const say = printer(ops.secrets)
  const db = ops.client
  const month = requireFlag(flags, 'month')
  const existing = await db.from('sponsor_slots').select('id').eq('period_month', `${month}-01`)
  if (existing.error) throw new Error(`협찬 칸 읽기 실패: ${existing.error.code ?? '?'}`)
  const has = (existing.data ?? []).length > 0
  if (remove) {
    say(`그달 칸: ${has ? '있음 → 지움' : '없음(할 일 0)'}`)
    if (!apply || !has) return say(apply ? '끝' : '미리 보기 - --apply로 지운다')
    const d = await db.from('sponsor_slots').delete().eq('period_month', `${month}-01`)
    if (d.error) throw new Error(`지우기 실패: ${d.error.code ?? '?'}`)
    return say('지움 1')
  }
  const draft = sponsorDraft(flags)
  const imagePath = draft.imageName === null ? null : `sponsor/${month}/${draft.imageName}`
  say(`그달 칸: ${has ? '있음 → 바꿈' : '없음 → 새로'} · 표기 "${SPONSOR_LABEL}" · 협찬사 ${Array.from(draft.brand).length}자 · 문구 ${Array.from(draft.headline).length}자 · 본문 ${draft.body === null ? 0 : Array.from(draft.body).length}자 · 이미지 ${imagePath === null ? '없음' : '있음'}`)
  if (!apply) return say('미리 보기 - --apply로 쓴다')
  if (imagePath !== null) {
    const bytes = await Deno.readFile(flags.get('image') as string)
    const up = await db.storage.from(MAGAZINE_BUCKET).upload(imagePath, bytes, { upsert: true, contentType: imagePath.endsWith('.png') ? 'image/png' : 'image/jpeg' })
    if (up.error) throw new Error('이미지 올리기 실패')
  }
  const row = { period_month: draft.periodMonth, slot_no: 1, brand: draft.brand, headline: draft.headline, body: draft.body, image_path: imagePath }
  const w = await db.from('sponsor_slots').upsert(row, { onConflict: 'period_month,slot_no' })
  if (w.error) throw new Error(`쓰기 실패: ${w.error.code ?? '?'}`)
  say(`씀 1 (${has ? '바꿈' : '새로'})`)
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`멈춤: ${e instanceof Error ? e.message : 'unknown'}`)
    Deno.exit(1)
  })
}

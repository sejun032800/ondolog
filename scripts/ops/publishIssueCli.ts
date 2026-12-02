/**
 * 운영자 명령 2 - 발행. 위임: .claude/state/prompts/phase-7/54-corner-pipeline-operator-path.md
 *
 * `fn_publish_issue` 한 번. 정상 흐름에서는 조판(`55-`) 뒤에 부른다 - 이번에는 M2-e 실증에만 쓴다.
 * 함수를 부르기 전에 시험 커플·열린 경보·미디어 복제 완료를 확인한다(`publishIssue.ts`).
 * 2.0-C R169: 발행 함수 안(같은 트랜잭션)에서 싣지 않은 게스트 글을 지운다 - 이 명령은 발행 직전에 센 건수 한 줄만 찍는다.
 * `--preview`: 발행 0 · 삭제 0 - 그 호가 발행되면 지울 · 남길 게스트 글 건수만(결과 파일 0).
 *
 * 사용 (저장소 루트에서):
 *   deno run --no-lock --config supabase/functions/deno.json \
 *     --allow-env=ONDOLOG_SUPABASE_URL,ONDOLOG_SUPABASE_SERVICE_ROLE_KEY \
 *     --allow-net=$h \
 *     --allow-read=supabase/.temp/linked-project.json --allow-write=scripts/ops/out \
 *     scripts/ops/publishIssueCli.ts --issue-id <uuid> [--preview]
 */

import { CONNECTED_LINE, parseFlags, printer, requireFlag, writeJson } from './opsCli.ts'
import { guestPurgeLine } from './guestPurge.ts'
import { previewGuestPurge, publishIssue } from './publishIssue.ts'
import { connectOps } from './supabaseOps.ts'

const preview = Deno.args.includes('--preview')
const flags = parseFlags(Deno.args.filter((a) => a !== '--preview'), ['issue-id'])
const { store, media, secrets, projectRef } = await connectOps()
// A-27: ref는 출력하지 않는다 - 확인 줄에 넣지 않고, 지울 값 목록에도 더한다.
const hidden = [...secrets, projectRef]
const say = printer(hidden)
say(CONNECTED_LINE)

if (preview) {
  say(guestPurgeLine(await previewGuestPurge(store, requireFlag(flags, 'issue-id')), true))
} else {
  const report = await publishIssue({ store, media }, requireFlag(flags, 'issue-id'))
  say(`발행됨: 호 ${report.issueId} 번호 ${report.issue.issue_number} is_trial=${report.issue.is_trial} published_at=${report.issue.published_at} theme=${report.issue.theme}`)
  say(`미디어: 새로 복제 ${report.media.copied} · 이미 있음 ${report.media.alreadyPresent}`)
  say(guestPurgeLine(report.guestPurge, false))

  const file = `scripts/ops/out/publish-${report.issueId}.json`
  await writeJson(file, report, hidden)
  say(`결과 파일: ${file}`)
}

/**
 * 2.0-C 후속(ROADMAP r169 R169-1 · R169-3 · R168-4 · R167-4) - 싣지 않은 게스트 글 정리 건수.
 *
 * 지우기는 DB가 한다: `fn_publish_issue`가 발행에 성공하는 같은 트랜잭션 끝에 `guest_purge_unpublished(그 호, true)`를 부른다
 * (마이그레이션 `20261202120000_m20cl_guest_purge_on_publish.sql`). 이 모듈은 **세기(p_apply=false)의 결과를 읽고 한 줄로 쓰기만** 한다.
 * - 발행 명령 기본 실행: 발행 직전에 센 값(발행 함수 반환은 void 그대로 - R169-1). 그 사이 새 글이 들어오면 실제와 어긋날 수 있다.
 * - `--preview`: 발행 0 · 삭제 0 · 건수만.
 * 출력은 숫자뿐 - 닉네임 · 글 · 토큰 · id · 이메일 0.
 */
import type { GuestPurgeCounts } from './opsStore.ts'

/** RPC 반환(jsonb `{invites, purge, keep}`)을 숫자 세 칸으로. 모양이 다르면 던진다(값은 싣지 않음). */
export function parseGuestPurgeCounts(data: unknown): GuestPurgeCounts {
  const r = (data ?? {}) as Record<string, unknown>
  const pick = (k: string): number => {
    const v = r[k]
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new Error(`guest_purge_unpublished 반환 모양이 다르다(${k})`)
    return v
  }
  return { invites: pick('invites'), purge: pick('purge'), keep: pick('keep') }
}

/** 발행 명령 출력 한 줄. preview = `--preview`(지울 예정) · 아니면 발행 직전 기준(지움). */
export function guestPurgeLine(c: GuestPurgeCounts, preview: boolean): string {
  return preview
    ? `게스트 글 정리(미리 보기): 초대 ${c.invites} · 지울 예정 ${c.purge} · 남김 ${c.keep}`
    : `게스트 글 정리(발행 직전 기준): 초대 ${c.invites} · 지움 ${c.purge} · 남김 ${c.keep}`
}

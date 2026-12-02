-- 2.0-C 후속(ROADMAP r169 R169-1 ~ R169-4 · R168-4 · R167-4): 싣지 않은 게스트 글 정리를 발행에 묶는다.
-- 이 파일이 하는 일 세 가지뿐(R169-4 - RLS · 표 · 다른 함수 0):
--   1. 옛 인자 없는 guest_purge_unpublished() DROP(R169-2 - 정의만 있고 부르는 곳 0이던 것).
--   2. 새 guest_purge_unpublished(p_issue_id uuid, p_apply boolean) - 그 호 하나 범위 · service_role만.
--   3. fn_publish_issue: 022 본문 그대로 + 끝에 정리 호출 한 줄(같은 트랜잭션 - 정리가 실패하면 발행도 되돌아간다).
--      반환(void) · security invoker · 권한(025 - service_role만)은 그대로(create or replace는 권한을 바꾸지 않는다).
-- 되돌리기(사람): 022의 fn_publish_issue 본문을 다시 create or replace · drop function public.guest_purge_unpublished(uuid, boolean)
--   · 20261201120000_m20c_outside.sql 의 옛 guest_purge_unpublished() 정의와 revoke 를 다시 실행.

-- ─────────────────────────────────────────────
-- 1. 옛 함수(인자 없음 · 모든 커플 · 실행 권한 0)
-- ─────────────────────────────────────────────
drop function if exists public.guest_purge_unpublished();

-- ─────────────────────────────────────────────
-- 2. 싣지 않은 게스트 글 정리 - 그 호 하나(기획서 2절 9 · 디자인 P03 "고르지 않은 글은 호가 나온 뒤 지워져요")
--   범위: 그 호의 커플 · 그 호 기간(period_start ~ period_end)에 기념일이 든 초대.
--   대상: 두 사람이 모두 고르지 않은 글 = not (approved_by_a and approved_by_b) - 한 사람만 고른 글 · 금칙어 글 포함.
--         두 사람이 모두 고른 글은 남긴다(지면에 실림 · 앱 P03에서 계속 보임).
--   p_apply = false: 세기만 - 발행 여부와 상관없이 "이 호가 발행되면 지울 · 남길 건수"(발행 명령 --preview · 발행 직전 건수).
--   p_apply = true : 호가 발행 전이면 지우지 않는다(0 · 0 · 0). 발행됐으면 지우고 그 건수.
--   반환: {"invites": 초대 수, "purge": 지울(지운) 글 수, "keep": 남길 글 수} - 숫자만(닉네임 · 글 · 토큰 · id 0).
--   되풀이해도 같음: 두 번째 적용은 purge 0.
-- ─────────────────────────────────────────────
create function public.guest_purge_unpublished(p_issue_id uuid, p_apply boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_issue   public.issues%rowtype;
  v_invites integer;
  v_purge   integer;
  v_keep    integer;
begin
  select * into v_issue from public.issues where id = p_issue_id;
  if not found then
    raise exception 'issue % not found', p_issue_id;
  end if;

  if p_apply and v_issue.published_at is null then
    return jsonb_build_object('invites', 0, 'purge', 0, 'keep', 0);
  end if;

  select count(*) into v_invites
    from public.guest_invites i
   where i.couple_id = v_issue.couple_id
     and i.milestone_date between v_issue.period_start and v_issue.period_end;

  select count(*) into v_keep
    from public.guest_responses r
    join public.guest_invites i on i.id = r.invite_id
   where i.couple_id = v_issue.couple_id
     and i.milestone_date between v_issue.period_start and v_issue.period_end
     and r.approved_by_a and r.approved_by_b;

  if p_apply then
    delete from public.guest_responses r
     using public.guest_invites i
     where r.invite_id = i.id
       and i.couple_id = v_issue.couple_id
       and i.milestone_date between v_issue.period_start and v_issue.period_end
       and not (r.approved_by_a and r.approved_by_b);
    get diagnostics v_purge = row_count;
  else
    select count(*) into v_purge
      from public.guest_responses r
      join public.guest_invites i on i.id = r.invite_id
     where i.couple_id = v_issue.couple_id
       and i.milestone_date between v_issue.period_start and v_issue.period_end
       and not (r.approved_by_a and r.approved_by_b);
  end if;

  return jsonb_build_object('invites', v_invites, 'purge', v_purge, 'keep', v_keep);
end;
$$;

revoke all on function public.guest_purge_unpublished(uuid, boolean) from public, anon, authenticated;
grant execute on function public.guest_purge_unpublished(uuid, boolean) to service_role;

-- ─────────────────────────────────────────────
-- 3. 발행 확정 함수 - 022 본문 그대로 + 끝에 정리 한 줄(R169-1)
-- ─────────────────────────────────────────────
create or replace function public.fn_publish_issue(p_issue_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_issue  public.issues%rowtype;
  v_next   integer;
  v_trial  boolean;
begin
  select * into v_issue from public.issues where id = p_issue_id for update;
  if not found then
    raise exception 'issue % not found', p_issue_id;
  end if;

  -- 같은 커플의 동시 발행이 같은 번호를 받지 않게 커플 행을 잠근다
  perform 1 from public.couples
   where id = v_issue.couple_id and status = 'active' for update;
  if not found then
    raise exception 'couple % is not active', v_issue.couple_id;
  end if;

  if v_issue.published_at is not null then
    raise exception 'issue % already published', p_issue_id;
  end if;
  if exists (select 1 from public.ops_alerts
              where issue_id = p_issue_id and resolved_at is null) then
    raise exception 'issue % has an open alert', p_issue_id;
  end if;
  if not exists (select 1 from public.corners
                  where issue_id = p_issue_id and status = 'ready') then
    raise exception 'issue % has no ready corner', p_issue_id;
  end if;

  select coalesce(max(issue_number), 0) + 1 into v_next
    from public.issues
   where couple_id = v_issue.couple_id and issue_type = v_issue.issue_type
     and published_at is not null;

  select not exists (select 1 from public.issues
                      where couple_id = v_issue.couple_id and published_at is not null)
    into v_trial;

  update public.corners set status = 'published'
   where issue_id = p_issue_id and status = 'ready';

  update public.dates d
     set last_featured_at = now(), feature_count = d.feature_count + 1
   where d.couple_id = v_issue.couple_id
     and d.id in (select unnest(c.source_date_ids) from public.corners c
                   where c.issue_id = p_issue_id
                     and c.corner_type = 'date_archive'
                     and c.status = 'published');

  update public.issues
     set issue_number = v_next, is_trial = v_trial, published_at = now()
   where id = p_issue_id;           -- §9-D-4 트리거가 theme를 채운다
  perform public.guest_purge_unpublished(p_issue_id, true);   -- 2.0-C R169-1: 싣지 않은 게스트 글 정리(같은 트랜잭션)
end;
$$;

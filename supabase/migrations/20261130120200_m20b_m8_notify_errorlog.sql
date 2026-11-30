-- 2.0-B M8 (ROADMAP r163 R163-3): 셋로그 알림 켬/끔 칸 하나 + 앱 오류 기록 허용 화면에 2.0-B 새 화면 3개.
--
-- 1) notification_settings.setlog - boolean not null default false(셋로그 매일 알림 · 기본 꺼짐 · R163-5).
--    저장만 한다. 발송은 2.0-C - push_recipient · push_enqueue · 발송 함수는 바꾸지 않는다.
--    표의 RLS · 권한은 78-m1 그대로(본인 행 select · insert · update - 표 단위 권한이라 새 열도 같다).
-- 2) log_app_error - 화면 허용 목록에 'magazine-production' · 'interview' · 'setlog'(web/src/app/routes.ts ALL_ROUTES) 추가.
--    본문은 20261117120000_m1_app_error_log.sql 와 같고 목록 한 줄만 다르다. 권한도 그 파일과 같게 다시 적는다.
-- 이 파일이 하지 않는 것: 그 밖의 표 · 열 · 함수 · 정책 · publication · Storage 변경.
--
-- 되돌리기(사람이 필요할 때만):
--   alter table public.notification_settings drop column setlog;
--   20261117120000_m1_app_error_log.sql 의 log_app_error 정의를 다시 실행.

-- ---------------------------------------------------------------------------
-- 1) 셋로그 알림 칸
-- ---------------------------------------------------------------------------
alter table public.notification_settings
  add column setlog boolean not null default false;

comment on column public.notification_settings.setlog is '2.0-B M8 셋로그 매일 알림 켬/끔(기본 꺼짐 · R163-5). 발송은 2.0-C.';

-- ---------------------------------------------------------------------------
-- 2) 오류 기록 허용 화면 (목록 외 본문은 80-m1 과 같다)
-- ---------------------------------------------------------------------------
create or replace function public.log_app_error(p_screen text, p_kind text, p_version text, p_platform text, p_count integer default 1)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_screen text;
  v_kind text;
  v_version text;
  v_platform text;
  v_count integer;
begin
  -- 화면 이름 = 앱 라우트 이름(web/src/app/routes.ts ALL_ROUTES) + 'unknown'. 앱 시험이 두 목록이 같은지 본다.
  v_screen := case when p_screen in (
      'intro', 'basic', 'mbti', 'quiz', 'brief', 'share-card', 'consent', 'underage', 'auth', 'callback', 'detail', 'invite', 'start-date',
      'main', 'chat', 'feed', 'magazine', 'settings',
      'couple-invite', 'start-date-recheck', 'date-detail', 'stop-edit',
      'settings-profile', 'settings-couple', 'settings-unlink', 'settings-personality', 'settings-result', 'retest',
      'settings-privacy', 'settings-about', 'settings-withdraw', 'withdraw-cancel',
      'sky', 'push-permission', 'settings-notify', 'nickname-recheck',
      'magazine-production', 'interview', 'setlog',
      'unknown'
    ) then p_screen else 'other' end;
  -- 오류 종류 = 앱이 보내는 고정 값(web/src/errorLog/errorLogRules.ts ERROR_KINDS).
  v_kind := case when p_kind in (
      'uncaught', 'unhandled_rejection', 'render_crash',
      'upload_fail', 'queue_giveup', 'push_register_fail', 'cache_fail', 'auth_return_fail'
    ) then p_kind else 'other' end;
  v_version := case when p_version is not null and char_length(p_version) <= 20 and p_version ~ '^[0-9]{1,4}(\.[0-9]{1,4}){0,3}$'
    then p_version else 'other' end;
  v_platform := case when p_platform in ('android', 'ios', 'web') then p_platform else 'other' end;
  v_count := greatest(1, least(coalesce(p_count, 1), 1000));

  insert into public.app_error_daily as d (day, screen, kind, app_version, platform, count)
  values ((now() at time zone 'Asia/Seoul')::date, v_screen, v_kind, v_version, v_platform, least(v_count, 10000))
  on conflict (day, screen, kind, app_version, platform)
  do update set count = least(d.count + excluded.count, 10000)
  where d.count < 10000;
end;
$$;

revoke execute on function public.log_app_error(text, text, text, text, integer) from public;
grant execute on function public.log_app_error(text, text, text, text, integer) to anon, authenticated;

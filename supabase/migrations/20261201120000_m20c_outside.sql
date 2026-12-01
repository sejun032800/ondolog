-- 2.0-C 바깥 · 운영 (위임 `phase-7/m20-c-dispatch-outside.md` · ROADMAP R164-7 · R165-5 허가 범위 C1 ~ C10 - 표 그대로) - 특별 게스트 · 어깨너머 집계 · 협찬 칸 · 알림 3종.
-- 001 ~ 030 · 앞선 날짜 파일은 고치지 않는다(R45-2). 새 표는 realtime publication에 넣지 않는다(C10). Storage 정책 0(협찬 이미지는 운영 스크립트 · 렌더러가 service_role로만 다룸).
--
-- ┌ C1  guest_invites     - 커플 · 토큰(무작위 256비트 · 추측 불가) · 기념일(100일 단위 · 연 단위만 - 생일 0 R157-6) · 질문(G1 · G2 고르기 + 커플 질문 1)
-- │                         · expires_at = min(만든 시각 + 7일, 그달 말 KST - 다음 달 1일 0시 KST) · max_responses 10 · revoked_at
-- ├ C2  guest_responses   - 닉네임 20자 · 질문마다 답 100자 CHECK · filtered(결정론 금칙어) · approved_by_a/b(기본 false) · responded_at.
-- │                         이메일 · 전화 · 계정 · IP 칸 0. 한 행 = 게스트 한 사람의 글(질문 1 ~ 3의 답) - 10개 한도 · 승인 단위(디자인 P03)
-- ├ C3  fn_guest_receive  - 게스트 받기(security definer · anon 실행). 토큰 확인 · 닫힘(만료 · 무효 · 해제) · 가득 참 · 금칙어 · 넣기.
-- │                         p_submission이 null이면 보기만(이름 · 기념일 · 질문 · 남은 칸). **anon이 부를 수 있는 것은 이 함수 하나**(표 권한 0)
-- ├ C4  fn_guest_create_invite · fn_guest_approve(내 칸만) · fn_guest_revoke(즉시 무효화) - authenticated · 그 커플만
-- ├ C5  over_shoulder_cells(기간 · 지표 · 칸 · 쌍 수 · 값 - 커플 id 칸 0) + over_shoulder_aggregate(service_role 전용)
-- ├ C6  sponsor_slots(기간 · 협찬사 · 문구 · 이미지 경로 · 표기 "협찬") - 앱 읽기 · 쓰기 0(운영 스크립트 · 호 생성만)
-- ├ C7  notification_settings + interview_question · interview_revealed(기본 true) · setlog_time(기본 21:00 KST · 30분 단위 · 사용자가 바꿈)
-- ├ C8  push_daily.kind 새 값 3(interview_question · interview_revealed · setlog) · 발송(지금 길 push_enqueue → pg_net → push-send) · pg_cron 예약 2
-- │     + 인터뷰 공개 순간 트리거(interview_rounds open → revealed - fn_interview_submit 본문은 그대로)
-- ├ C9  execute_dissolution 한 줄(게스트 초대 행 - 응답은 cascade) · 싣지 않은 게스트 글 정리 함수(guest_purge_unpublished - 정의만 · 호출 0)
-- └ C10 새 표 RLS 100% · realtime 0
--
-- 바꾸는 기존 정의(정의만 · 호출 0): push_daily · push_net_pending kind CHECK · push_daily_add(kind 목록) · push_recipient(새 종류 3 - 받는 사람 = 본인) ·
--   execute_dissolution(한 줄). push_enqueue · push_context · fn_interview_submit 본문은 그대로.
--
-- 되돌리기(주석 - 실행하지 않음):
--   select cron.unschedule('push-interview-weekly'); select cron.unschedule('push-setlog-daily');
--   drop trigger if exists tg_interview_rounds_push on public.interview_rounds; drop function if exists public.tg_interview_rounds_push();
--   drop function if exists public.push_interview_weekly(); drop function if exists public.push_setlog_due(timestamptz);
--   drop function if exists public.guest_purge_unpublished(); drop function if exists public.fn_guest_receive(text, jsonb);
--   drop function if exists public.fn_guest_create_invite(text[], text); drop function if exists public.fn_guest_approve(uuid, boolean);
--   drop function if exists public.fn_guest_revoke(uuid); drop function if exists public.guest_text_filtered(text);
--   drop function if exists public.guest_milestone_in_month(date, date); drop function if exists public.guest_expires_at(timestamptz);
--   drop function if exists public.over_shoulder_aggregate(date);
--   drop table if exists public.guest_responses; drop table if exists public.guest_invites; drop table if exists public.over_shoulder_cells; drop table if exists public.sponsor_slots;
--   alter table public.notification_settings drop column interview_question, drop column interview_revealed, drop column setlog_time;
--   push_daily · push_net_pending CHECK · push_daily_add · push_recipient 는 87-m1 · 78-m1 본문으로 다시. execute_dissolution 은 2.0-B(20261130120100) 본문으로 다시.

-- ─────────────────────────────────────────────
-- 1. (C1 · C3 · C4 공용) 결정론 도우미 - 만료 · 기념일 · 금칙어. 엔진 짝 `src/engine/guest20c.ts`(시험이 같은 입력으로 대조)
-- ─────────────────────────────────────────────

-- 만료 = min(만든 시각 + 7일, 만든 달(KST)의 다음 달 1일 0시 KST) (R157-8 b)
create or replace function public.guest_expires_at(p_created timestamptz)
returns timestamptz
language sql
immutable
set search_path = public, pg_temp
as $$
  select least(
    p_created + interval '7 days',
    (date_trunc('month', p_created at time zone 'Asia/Seoul') + interval '1 month') at time zone 'Asia/Seoul'
  )
$$;

-- 그달(p_month = 그달 1일) 안의 첫 관계 기념일(100일 단위 · 연 단위 - 생일 0). 날 세기 = 사귄 날 1일째(`relationshipMilestonesInMonth`와 같음).
-- 같은 날이 두 단위에 걸리면 연 단위(엔진과 같음). 없으면 0행.
create or replace function public.guest_milestone_in_month(p_start date, p_month date)
returns table (milestone_type text, milestone_date date, day_count integer)
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when (d - p_start + 1) % 365 = 0 then 'years' else 'days' end,
         d,
         (d - p_start + 1)
    from generate_series(date_trunc('month', p_month)::date,
                         (date_trunc('month', p_month) + interval '1 month - 1 day')::date,
                         interval '1 day') as g(t)
    cross join lateral (select g.t::date as d) x
   where p_start is not null
     and d - p_start + 1 > 0
     and ((d - p_start + 1) % 365 = 0 or (d - p_start + 1) % 100 = 0)
   order by d
   limit 1
$$;

-- 결정론 금칙어(LLM 0 · R157-8 · MASTER 17-8 "명백한 욕설 · 혐오"). 비교 전에 소문자 · 글자(한글 · 자모 · 영문 · 숫자) 밖을 지운다
-- (띄어 쓰거나 기호를 끼워 넣어도 잡히게). 목록 = `src/engine/guest20c.ts` `GUEST_BLOCKED_WORDS`(시험이 같은지 대조). 걸리면 true.
-- 보통 글에도 들어가는 낱말(시바견의 "시바" · "우리 새끼" · "불이 꺼져" · 걸레 등)은 넣지 않았다 - 걸리면 커플에게 아예 보이지 않으므로 넓게 잡지 않는다.
-- 최종 판단은 두 사람의 승인이다(MASTER 17-8). 목록을 늘리는 일은 PM · 법무(M4) 몫.
create or replace function public.guest_text_filtered(p_text text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from unnest(array[
        '씨발', '시발', '씨바', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '븅신', '좆', 'ㅈㄹ', '지랄', '개새끼', '개색기', '개새기',
        '미친놈', '미친년', '썅', '엿먹', '니애미', '느금', '창녀',
        '한남충', '김치녀', '된장녀', '맘충', '틀딱', '급식충', '흑형', '짱깨', '쪽바리', '장애새끼',
        'fuck', 'shit', 'bitch'
      ]) as w(word)
     where position(w.word in regexp_replace(lower(coalesce(p_text, '')), '[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]', '', 'g')) > 0
  )
$$;

revoke execute on function public.guest_expires_at(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.guest_milestone_in_month(date, date) from public, anon, authenticated, service_role;
revoke execute on function public.guest_text_filtered(text) from public, anon, authenticated, service_role;

-- ─────────────────────────────────────────────
-- 2. (C1) guest_invites - 직접 쓰기 0(함수만). 커플 두 사람만 읽기(링크를 다시 복사 · 공유하려면 토큰이 보여야 한다 - 디자인 P02)
-- ─────────────────────────────────────────────
create table public.guest_invites (
  id               uuid primary key default gen_random_uuid(),
  couple_id        uuid not null references public.couples(id) on delete cascade,
  -- 추측 불가 토큰 - gen_random_uuid() 두 개(각 122비트 무작위)의 16진수 64자. 웹 주소의 # 뒤에만 실린다(서버 · 호스팅 로그에 남지 않게)
  token            text not null unique check (token ~ '^[0-9a-f]{64}$'),
  milestone_type   text not null check (milestone_type in ('days', 'years')),   -- 100일 단위 · 연 단위만(생일 칸 · 값 0 - R157-6)
  milestone_date   date not null,
  milestone_days   integer not null check (milestone_days > 0),
  question_codes   text[] not null default '{}' check (question_codes <@ array['G1', 'G2']::text[]),
  custom_question  text check (custom_question is null or char_length(btrim(custom_question)) between 1 and 60),
  expires_at       timestamptz not null,
  max_responses    integer not null default 10 check (max_responses = 10),
  revoked_at       timestamptz,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint chk_guest_invite_some_question check (cardinality(question_codes) > 0 or custom_question is not null),
  constraint chk_guest_invite_milestone check (
    (milestone_type = 'years' and milestone_days % 365 = 0) or (milestone_type = 'days' and milestone_days % 100 = 0)
  )
);

create index idx_guest_invites_couple on public.guest_invites (couple_id, created_at desc);

comment on table public.guest_invites is
  '2.0-C 특별 게스트 링크(MASTER 17-8 · R157-8). 쓰기는 fn_guest_create_invite · fn_guest_revoke 만. 만료 = min(+7일, 그달 말 KST) · 응답 10 · 생일 0.';

-- ─────────────────────────────────────────────
-- 3. (C2) guest_responses - 게스트 한 사람의 글. 개인 식별 칸 0(이메일 · 전화 · 계정 · IP · 기기)
-- ─────────────────────────────────────────────
create table public.guest_responses (
  id              uuid primary key default gen_random_uuid(),
  invite_id       uuid not null references public.guest_invites(id) on delete cascade,
  couple_id       uuid not null references public.couples(id) on delete cascade,   -- RLS용(초대의 커플과 같음 - 받기 함수만 넣는다)
  nickname        text not null check (char_length(btrim(nickname)) between 1 and 20 and char_length(nickname) <= 20),
  -- 질문마다 답 100자(R160-5). 원문 그대로 - 자르지 않는다(R29-3). 답하지 않은 질문은 null
  answer_g1       text check (answer_g1 is null or (char_length(btrim(answer_g1)) between 1 and 100 and char_length(answer_g1) <= 100)),
  answer_g2       text check (answer_g2 is null or (char_length(btrim(answer_g2)) between 1 and 100 and char_length(answer_g2) <= 100)),
  answer_custom   text check (answer_custom is null or (char_length(btrim(answer_custom)) between 1 and 100 and char_length(answer_custom) <= 100)),
  filtered        boolean not null default false,   -- 결정론 금칙어에 걸림 - 커플 목록에 보이지 않음 · 10개 한도에는 셈(R165-7)
  approved_by_a   boolean not null default false,   -- couples.user_a_id 의 "실을래요"
  approved_by_b   boolean not null default false,
  responded_at    timestamptz not null default now(),
  constraint chk_guest_response_some check (coalesce(answer_g1, answer_g2, answer_custom) is not null)
);

create index idx_guest_responses_invite on public.guest_responses (invite_id, responded_at);

comment on table public.guest_responses is
  '2.0-C 게스트 글(한 행 = 한 사람). 넣기는 fn_guest_receive(anon) 만 · 승인은 fn_guest_approve(내 칸만). 두 사람 모두 승인한 글만 지면(R157-8 e).';

-- ─────────────────────────────────────────────
-- 4. (C10) RLS - 게스트 두 표
-- ─────────────────────────────────────────────
alter table public.guest_invites   enable row level security;
alter table public.guest_responses enable row level security;

create policy guest_invites_select on public.guest_invites
  for select to authenticated using (public.is_couple_member(couple_id));
-- 금칙어에 걸린 글은 커플 목록에 보이지 않는다(R165-7). 승인 안 한 글 · 상대가 고른 것은 보인다(디자인 P03)
create policy guest_responses_select on public.guest_responses
  for select to authenticated using (public.is_couple_member(couple_id) and filtered = false);
-- 쓰기 정책 0 - 함수만

revoke all on public.guest_invites   from public, anon, authenticated;
revoke all on public.guest_responses from public, anon, authenticated;
grant select on public.guest_invites   to authenticated;
grant select on public.guest_responses to authenticated;

-- ─────────────────────────────────────────────
-- 5. (C3) 게스트 받기 - anon. 결과 jsonb {state: invalid | closed | full | open | sent, ...}
--    invalid: 토큰 모양이 아니거나 없는 토큰(아무 정보도 돌려주지 않음) · closed: 무효화 · 만료 · 커플이 연결 상태가 아님(닫히는 날만) ·
--    full: 10개(금칙어 글 포함) · open: 보기(두 사람 이름 · 기념일 · 질문 · 남은 칸 · 닫히는 날) · sent: 넣음
--    잘못된 글(닉네임 · 길이 · 빈 답 · 모르는 질문)은 22023 - 원문을 오류에 싣지 않는다
-- ─────────────────────────────────────────────
create or replace function public.fn_guest_receive(p_token text, p_submission jsonb default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_inv    public.guest_invites%rowtype;
  v_c      public.couples%rowtype;
  v_names  jsonb;
  v_count  integer;
  v_qs     jsonb := '[]'::jsonb;
  v_nick   text;
  v_g1     text;
  v_g2     text;
  v_cu     text;
  v_close  date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'invalid');
  end if;
  select * into v_inv from public.guest_invites where token = p_token for update;
  if not found then
    return jsonb_build_object('state', 'invalid');
  end if;
  -- 닫히는 날(보이는 날짜) = 만료 시각 바로 전의 KST 날짜(그달 말 만료면 그달 마지막 날)
  v_close := ((v_inv.expires_at - interval '1 millisecond') at time zone 'Asia/Seoul')::date;
  select * into v_c from public.couples where id = v_inv.couple_id;
  if v_inv.revoked_at is not null or now() >= v_inv.expires_at or not found or v_c.status <> 'active' then
    return jsonb_build_object('state', 'closed', 'closesOn', v_close);
  end if;
  select count(*) into v_count from public.guest_responses where invite_id = v_inv.id;
  if v_count >= v_inv.max_responses then
    return jsonb_build_object('state', 'full');
  end if;

  select jsonb_build_array(
           (select p.display_name from public.profiles p where p.id = v_c.user_a_id),
           (select p.display_name from public.profiles p where p.id = v_c.user_b_id))
    into v_names;
  if 'G1' = any(v_inv.question_codes) then
    v_qs := v_qs || jsonb_build_object('ref', 'g1', 'text', '두 사람을 처음 함께 봤을 때 어땠어요?');
  end if;
  if 'G2' = any(v_inv.question_codes) then
    v_qs := v_qs || jsonb_build_object('ref', 'g2', 'text', '두 사람 하면 떠오르는 장면이 있나요?');
  end if;
  if v_inv.custom_question is not null then
    v_qs := v_qs || jsonb_build_object('ref', 'custom', 'text', v_inv.custom_question);
  end if;

  if p_submission is null then
    return jsonb_build_object(
      'state', 'open', 'names', v_names,
      'milestoneLabel', case when v_inv.milestone_type = 'years' then (v_inv.milestone_days / 365)::text || '주년' else v_inv.milestone_days::text || '일' end,
      'issueMonth', extract(month from v_inv.milestone_date)::integer,
      'questions', v_qs, 'remaining', v_inv.max_responses - v_count, 'closesOn', v_close);
  end if;

  if jsonb_typeof(p_submission) <> 'object' then
    raise exception 'guest submission shape' using errcode = '22023';
  end if;
  v_nick := p_submission->>'nickname';
  v_g1 := nullif(p_submission->'answers'->>'g1', '');
  v_g2 := nullif(p_submission->'answers'->>'g2', '');
  v_cu := nullif(p_submission->'answers'->>'custom', '');
  -- 공백만인 답 = 답하지 않음
  if v_g1 is not null and btrim(v_g1) = '' then v_g1 := null; end if;
  if v_g2 is not null and btrim(v_g2) = '' then v_g2 := null; end if;
  if v_cu is not null and btrim(v_cu) = '' then v_cu := null; end if;
  if v_nick is null or char_length(btrim(v_nick)) not between 1 and 20 or char_length(v_nick) > 20
     or (v_g1 is not null and (not 'G1' = any(v_inv.question_codes) or char_length(v_g1) > 100))
     or (v_g2 is not null and (not 'G2' = any(v_inv.question_codes) or char_length(v_g2) > 100))
     or (v_cu is not null and (v_inv.custom_question is null or char_length(v_cu) > 100))
     or coalesce(v_g1, v_g2, v_cu) is null then
    raise exception 'guest submission invalid' using errcode = '22023';
  end if;

  insert into public.guest_responses (invite_id, couple_id, nickname, answer_g1, answer_g2, answer_custom, filtered)
  values (v_inv.id, v_inv.couple_id, v_nick, v_g1, v_g2, v_cu,
          public.guest_text_filtered(v_nick) or public.guest_text_filtered(v_g1) or public.guest_text_filtered(v_g2) or public.guest_text_filtered(v_cu));
  return jsonb_build_object('state', 'sent', 'names', v_names, 'issueMonth', extract(month from v_inv.milestone_date)::integer);
end;
$$;

revoke all on function public.fn_guest_receive(text, jsonb) from public, authenticated, service_role;
grant execute on function public.fn_guest_receive(text, jsonb) to anon;

-- ─────────────────────────────────────────────
-- 6. (C4) 링크 만들기 · 승인 · 즉시 무효화 - authenticated · 그 커플(연결 상태)만
-- ─────────────────────────────────────────────

-- 링크 만들기: 이번 달(KST)에 관계 기념일이 있을 때만(생일 0) · 열린 링크(무효화 · 만료 전)가 이미 있으면 그 행을 그대로 돌려준다(두 사람이 같은 순간에 눌러도 하나).
-- 돌려주는 값: {id, token, expiresAt, milestoneDate, milestoneLabel}
create or replace function public.fn_guest_create_invite(p_question_codes text[], p_custom_question text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_c      public.couples%rowtype;
  v_now    timestamptz := now();
  v_month  date := date_trunc('month', v_now at time zone 'Asia/Seoul')::date;
  v_m      record;
  v_inv    public.guest_invites%rowtype;
  v_codes  text[] := coalesce(p_question_codes, '{}');
  v_custom text := nullif(btrim(coalesce(p_custom_question, '')), '');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_c from public.couples c
   where c.status = 'active' and c.user_a_id is not null and c.user_b_id is not null
     and (c.user_a_id = v_uid or c.user_b_id = v_uid)
   order by c.created_at desc limit 1
   for update;
  if not found then
    raise exception 'no active couple' using errcode = '42501';
  end if;
  select * into v_m from public.guest_milestone_in_month(v_c.relationship_start_date, v_month);
  if not found then
    raise exception 'no milestone this month' using errcode = '23514';
  end if;
  if not (v_codes <@ array['G1', 'G2']::text[]) or (cardinality(v_codes) = 0 and v_custom is null)
     or (v_custom is not null and char_length(v_custom) > 60) then
    raise exception 'guest invite questions invalid' using errcode = '22023';
  end if;
  select * into v_inv from public.guest_invites
   where couple_id = v_c.id and revoked_at is null and expires_at > v_now
   order by created_at desc limit 1;
  if not found then
    insert into public.guest_invites (couple_id, token, milestone_type, milestone_date, milestone_days, question_codes, custom_question, expires_at, created_by, created_at)
    values (v_c.id, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_m.milestone_type, v_m.milestone_date, v_m.day_count,
            (select coalesce(array_agg(x order by x), '{}') from (select distinct unnest(v_codes) as x) d), v_custom,
            public.guest_expires_at(v_now), v_uid, v_now)
    returning * into v_inv;
  end if;
  return jsonb_build_object('id', v_inv.id, 'token', v_inv.token, 'expiresAt', v_inv.expires_at, 'milestoneDate', v_inv.milestone_date,
    'milestoneLabel', case when v_inv.milestone_type = 'years' then (v_inv.milestone_days / 365)::text || '주년' else v_inv.milestone_days::text || '일' end);
end;
$$;

-- 승인: 부른 사람의 칸만(user_a → approved_by_a · user_b → approved_by_b). 상대 칸 · 다른 칸 0. 금칙어 글 · 다른 커플 글은 없는 것과 같다.
create or replace function public.fn_guest_approve(p_response_id uuid, p_approve boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.couples%rowtype;
  v_r   public.guest_responses%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_r from public.guest_responses where id = p_response_id and filtered = false;
  if not found then
    raise exception 'guest response not found' using errcode = '42501';
  end if;
  select * into v_c from public.couples where id = v_r.couple_id;
  if v_c.status <> 'active' or not (v_c.user_a_id = v_uid or v_c.user_b_id = v_uid) then
    raise exception 'not a member of this couple' using errcode = '42501';
  end if;
  if v_c.user_a_id = v_uid then
    update public.guest_responses set approved_by_a = coalesce(p_approve, false) where id = v_r.id;
  else
    update public.guest_responses set approved_by_b = coalesce(p_approve, false) where id = v_r.id;
  end if;
end;
$$;

-- 즉시 무효화: 그 커플의 링크면 revoked_at(이미 있으면 그대로). 그 뒤 받기는 closed.
create or replace function public.fn_guest_revoke(p_invite_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.guest_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_inv from public.guest_invites where id = p_invite_id for update;
  if not found or not exists (select 1 from public.couples c where c.id = v_inv.couple_id and (c.user_a_id = v_uid or c.user_b_id = v_uid)) then
    raise exception 'guest invite not found' using errcode = '42501';
  end if;
  update public.guest_invites set revoked_at = coalesce(revoked_at, now()) where id = v_inv.id;
end;
$$;

revoke all on function public.fn_guest_create_invite(text[], text) from public, anon, service_role;
revoke all on function public.fn_guest_approve(uuid, boolean)       from public, anon, service_role;
revoke all on function public.fn_guest_revoke(uuid)                 from public, anon, service_role;
grant execute on function public.fn_guest_create_invite(text[], text) to authenticated;
grant execute on function public.fn_guest_approve(uuid, boolean)       to authenticated;
grant execute on function public.fn_guest_revoke(uuid)                 to authenticated;

-- ─────────────────────────────────────────────
-- 7. (C5) 어깨너머 집계 - 커플 id 칸 0 · 앱 읽기 0 · 쓰기는 집계 함수(service_role)만
--    행 = (기간 · 지표 · 칸) → 쌍 수 · 값(비율 0 ~ 1). 'active' · 'all' 행 = 그달 활성 커플 수(값 null).
--    20쌍 미만 칸을 지우는 일은 엔진(`src/engine/overShoulder20c.ts`)이 지면을 만들 때 한다 - 지운 칸 수를 지면 바닥에 알려야 해서 표에는 남긴다.
-- ─────────────────────────────────────────────
create table public.over_shoulder_cells (
  period_month  date not null check (extract(day from period_month) = 1),
  metric        text not null check (metric ~ '^[a-z_]{1,32}$'),
  cell          text not null check (char_length(cell) between 1 and 16),
  couples       integer not null check (couples >= 0),
  value         numeric(5, 4) check (value is null or value between 0 and 1),
  computed_at   timestamptz not null default now(),
  primary key (period_month, metric, cell)
);

comment on table public.over_shoulder_cells is
  '2.0-C 어깨너머 익명 집계(기획서 2절 10). 커플 · 사람 id 칸 0 · 숫자만. 앱 역할 권한 0. 쓰기 = over_shoulder_aggregate(service_role).';

alter table public.over_shoulder_cells enable row level security;
revoke all on public.over_shoulder_cells from public, anon, authenticated, service_role;
grant select on public.over_shoulder_cells to service_role;

-- 활성 커플(⑨ PM 결정 대상 · 메인 세션 안): 그달 끝에 연결 상태(active)이고 두 사람이 모두 있고, 그달(KST) 안에 데이트 · 기록 · 메시지가 하나라도 있는 커플.
-- 지표 6(⑨ PM 결정 대상 · 비율 · 분포만 · 절대량 0 · 판정 0 · 우리 커플과 견주기 0):
--   date_photo        사진을 한 장 이상 남긴 데이트 (데이트 중 비율)
--   date_memo         메모를 남긴 데이트 (데이트 중 비율)
--   date_new_region   처음 가 본 동네가 있던 데이트 (데이트 중 비율 - dates.is_new_region)
--   chat_weekday      대화가 가장 많이 오간 요일 (메시지 요일 분포 · 칸 = 월 ~ 일)
--   photo_timeband    사진을 가장 많이 남긴 시간대 (촬영 시각 3시간 띠 분포 · 칸 = 0 ~ 7)
--   setlog_couples    각자의 하루를 남긴 커플 (활성 커플 중 비율)
-- 다시 돌리면 그달 행을 지우고 다시 쓴다(멱등). 돌려주는 값 = 쓴 행 수.
create or replace function public.over_shoulder_aggregate(p_month date)
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_from  timestamptz := v_month::timestamp at time zone 'Asia/Seoul';
  v_to    timestamptz := (v_month + interval '1 month')::timestamp at time zone 'Asia/Seoul';
  v_n     integer;
begin
  delete from public.over_shoulder_cells where period_month = v_month;

  create temporary table os_active on commit drop as
  select c.id
    from public.couples c
   where c.status = 'active' and c.user_a_id is not null and c.user_b_id is not null
     and (exists (select 1 from public.dates d where d.couple_id = c.id and d.deleted_at is null
                   and d.date_on >= v_month and d.date_on < (v_month + interval '1 month')::date)
          or exists (select 1 from public.data_entries e where e.couple_id = c.id and e.deleted_at is null
                      and coalesce(e.captured_at, e.created_at) >= v_from and coalesce(e.captured_at, e.created_at) < v_to)
          or exists (select 1 from public.messages m where m.couple_id = c.id and m.deleted_at is null
                      and m.sent_at >= v_from and m.sent_at < v_to));

  insert into public.over_shoulder_cells (period_month, metric, cell, couples, value)
  select v_month, 'active', 'all', count(*), null from os_active;

  -- 데이트 비율 셋
  create temporary table os_dates on commit drop as
  select d.id, d.couple_id, d.is_new_region,
         exists (select 1 from public.data_entries e where e.date_id = d.id and e.deleted_at is null and e.entry_type = 'photo') as has_photo,
         exists (select 1 from public.data_entries e where e.date_id = d.id and e.deleted_at is null and e.entry_type = 'memo') as has_memo
    from public.dates d
    join os_active a on a.id = d.couple_id
   where d.deleted_at is null and d.date_on >= v_month and d.date_on < (v_month + interval '1 month')::date;

  insert into public.over_shoulder_cells (period_month, metric, cell, couples, value)
  select v_month, x.metric, 'ratio', (select count(distinct couple_id) from os_dates), x.v
    from (select 'date_photo' as metric, round(avg(case when has_photo then 1 else 0 end)::numeric, 4) as v from os_dates
          union all select 'date_memo', round(avg(case when has_memo then 1 else 0 end)::numeric, 4) from os_dates
          union all select 'date_new_region', round(avg(case when is_new_region then 1 else 0 end)::numeric, 4) from os_dates) x
   where exists (select 1 from os_dates);

  -- 메시지 요일 분포(KST · 1 = 월 ~ 7 = 일)
  insert into public.over_shoulder_cells (period_month, metric, cell, couples, value)
  select v_month, 'chat_weekday', w.dow::text, t.couples, round(coalesce(w.n, 0)::numeric / nullif(t.total, 0), 4)
    from (select count(*) as total, count(distinct m.couple_id) as couples
            from public.messages m join os_active a on a.id = m.couple_id
           where m.deleted_at is null and m.sent_at >= v_from and m.sent_at < v_to) t
    cross join lateral (
      select g.dow, (select count(*) from public.messages m join os_active a on a.id = m.couple_id
                      where m.deleted_at is null and m.sent_at >= v_from and m.sent_at < v_to
                        and extract(isodow from (m.sent_at at time zone 'Asia/Seoul'))::integer = g.dow) as n
        from generate_series(1, 7) as g(dow)) w
   where t.total > 0;

  -- 사진 촬영 시각 3시간 띠 분포(KST · 0 = 0 ~ 3시 … 7 = 21 ~ 24시)
  insert into public.over_shoulder_cells (period_month, metric, cell, couples, value)
  select v_month, 'photo_timeband', b.band::text, t.couples, round(coalesce(b.n, 0)::numeric / nullif(t.total, 0), 4)
    from (select count(*) as total, count(distinct e.couple_id) as couples
            from public.data_entries e join os_active a on a.id = e.couple_id
           where e.deleted_at is null and e.entry_type = 'photo' and e.captured_at >= v_from and e.captured_at < v_to) t
    cross join lateral (
      select g.band, (select count(*) from public.data_entries e join os_active a on a.id = e.couple_id
                       where e.deleted_at is null and e.entry_type = 'photo' and e.captured_at >= v_from and e.captured_at < v_to
                         and floor(extract(hour from (e.captured_at at time zone 'Asia/Seoul')) / 3)::integer = g.band) as n
        from generate_series(0, 7) as g(band)) b
   where t.total > 0;

  -- 각자의 하루를 남긴 커플(활성 커플 중 비율)
  insert into public.over_shoulder_cells (period_month, metric, cell, couples, value)
  select v_month, 'setlog_couples', 'ratio', (select count(*) from os_active),
         round((select count(*) from os_active a where exists (
                  select 1 from public.data_entries e where e.couple_id = a.id and e.deleted_at is null and e.entry_type = 'setlog'
                     and coalesce(e.captured_at, e.created_at) >= v_from and coalesce(e.captured_at, e.created_at) < v_to))::numeric
               / (select count(*) from os_active), 4)
   where exists (select 1 from os_active);

  select count(*) into v_n from public.over_shoulder_cells where period_month = v_month;
  drop table if exists os_dates;
  drop table if exists os_active;
  return v_n;
end;
$$;

revoke execute on function public.over_shoulder_aggregate(date) from public, anon, authenticated;
grant execute on function public.over_shoulder_aggregate(date) to service_role;

-- ─────────────────────────────────────────────
-- 8. (C6) sponsor_slots - 앱 읽기 · 쓰기 0. 운영 스크립트(`scripts/ops/sponsorSlot.ts` --apply)와 호 생성(service_role)만
-- ─────────────────────────────────────────────
create table public.sponsor_slots (
  id            uuid primary key default gen_random_uuid(),
  period_month  date not null unique check (extract(day from period_month) = 1),   -- 그달 모든 호에 같은 지면(커플 데이터로 고르지 않음)
  label         text not null default '협찬' check (label = '협찬'),             -- 표기는 빠질 수 없다(기획서 2절 12)
  brand         text not null check (char_length(btrim(brand)) between 1 and 20),
  headline      text not null check (char_length(btrim(headline)) between 1 and 30),
  body          text check (body is null or char_length(btrim(body)) between 1 and 200),
  image_path    text check (image_path is null or image_path ~ '^sponsor/[0-9]{4}-[0-9]{2}/[A-Za-z0-9._-]{1,80}$'),
  created_at    timestamptz not null default now()
);

comment on table public.sponsor_slots is
  '2.0-C 협찬 칸(기획서 2절 12). 그달 한 줄 · 모든 커플 같은 내용 · 맞춤 광고 0. 앱 역할 권한 0 - 운영 스크립트 · 호 생성(service_role)만.';

alter table public.sponsor_slots enable row level security;
revoke all on public.sponsor_slots from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.sponsor_slots to service_role;

-- ─────────────────────────────────────────────
-- 9. (C7) 알림 칸 - 인터뷰 2종(기본 켬) · 셋로그 시각(기본 21:00 KST · 30분 단위)
--    setlog(켬/끔 · 기본 꺼짐)은 2.0-B M8 칸 그대로. RLS · 권한은 78-m1 표 단위(본인 행 select · insert · update) 그대로
-- ─────────────────────────────────────────────
alter table public.notification_settings
  add column interview_question boolean not null default true,
  add column interview_revealed   boolean not null default true,
  add column setlog_time        time    not null default '21:00'
    check (extract(second from setlog_time) = 0 and extract(minute from setlog_time)::integer in (0, 30));

comment on column public.notification_settings.setlog_time is
  '2.0-C 셋로그 매일 알림 시각(KST · 30분 단위 · 기본 21:00 R165-7). setlog = true 인 사람에게만 그 시각에 하루 한 번.';

-- ─────────────────────────────────────────────
-- 10. (C8) push_daily kind 새 값 · 받는 사람 판정 · 발송 예약
-- ─────────────────────────────────────────────
alter table public.push_daily drop constraint push_daily_kind_check;
alter table public.push_daily add constraint push_daily_kind_check
  check (kind in ('message', 'date', 'nickname', 'interview_question', 'interview_revealed', 'setlog', 'unknown'));
alter table public.push_net_pending drop constraint push_net_pending_kind_check;
alter table public.push_net_pending add constraint push_net_pending_kind_check
  check (kind in ('message', 'date', 'nickname', 'interview_question', 'interview_revealed', 'setlog'));

-- 87-m1 본문 + kind 목록 3(바뀐 줄 = v_kind 한 줄)
create or replace function public.push_daily_add(p_day date, p_kind text, p_status text, p_count integer)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := case when p_kind in ('message', 'date', 'nickname', 'interview_question', 'interview_revealed', 'setlog') then p_kind else 'unknown' end;
  v_count integer := greatest(0, least(coalesce(p_count, 0), 100000));
begin
  if v_count = 0 or p_day is null then
    return;
  end if;
  insert into public.push_daily as d (day, kind, status, count)
  values (p_day, v_kind, public.push_status_name(p_status), v_count)
  on conflict (day, kind, status)
  do update set count = least(d.count + excluded.count, 100000)
  where d.count < 100000;
end $$;

-- 78-m1 본문 + 새 종류 3. 새 종류는 받는 사람 = p_actor(그 사람 본인 - 상대에게 "상대가 답했어요"를 보내지 않는다 R163-5).
--   interview_question · interview_revealed: 행이 없거나 그 칸이 켬이면 보냄(기본 켬). setlog: 그 칸이 켬일 때만(행 없음 = 꺼짐).
create or replace function public.push_recipient(p_kind text, p_couple uuid, p_actor uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_to uuid;
  v_on boolean;
begin
  if p_actor is null or p_couple is null
     or p_kind not in ('message', 'date', 'nickname', 'interview_question', 'interview_revealed', 'setlog') then
    return null;
  end if;
  if p_kind in ('interview_question', 'interview_revealed', 'setlog') then
    select p_actor into v_to
      from public.couples c
     where c.id = p_couple and c.status = 'active' and c.user_a_id is not null and c.user_b_id is not null
       and (c.user_a_id = p_actor or c.user_b_id = p_actor);
  else
    select case when c.user_a_id = p_actor then c.user_b_id when c.user_b_id = p_actor then c.user_a_id end
      into v_to
      from public.couples c
     where c.id = p_couple and c.status = 'active';
  end if;
  if v_to is null then
    return null;
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_to and p.deleted_at is null) then
    return null;
  end if;
  select case p_kind
           when 'message' then s.messages
           when 'interview_question' then s.interview_question
           when 'interview_revealed' then s.interview_revealed
           when 'setlog' then s.setlog
           else s.changes end
    into v_on
    from public.notification_settings s
   where s.user_id = v_to;
  if v_on is false then
    return null;
  end if;
  if p_kind = 'setlog' and v_on is not true then   -- 셋로그 매일은 켠 사람에게만(행 없음 = 꺼짐 · R163-5)
    return null;
  end if;
  return v_to;
end $$;

revoke execute on function public.push_recipient(text, uuid, uuid) from public, anon, authenticated, service_role;
revoke execute on function public.push_daily_add(date, text, text, integer) from public, anon, authenticated, service_role;

-- 인터뷰 "함께 열림" - 회차가 open → revealed 로 바뀐 순간(fn_interview_submit 의 공개 전환) 두 사람에게 각자 한 통. 알림은 덤 - 공개를 막지 않는다.
create or replace function public.tg_interview_rounds_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c public.couples%rowtype;
begin
  begin
    if old.status = 'open' and new.status = 'revealed' then
      select * into v_c from public.couples where id = new.couple_id;
      if found then
        perform public.push_enqueue('interview_revealed', v_c.id, v_c.user_a_id);
        perform public.push_enqueue('interview_revealed', v_c.id, v_c.user_b_id);
      end if;
    end if;
  exception when others then
    return null;
  end;
  return null;
end $$;

create trigger tg_interview_rounds_push
  after update of status on public.interview_rounds
  for each row execute function public.tg_interview_rounds_push();

-- 질문 도착 - 매주 월요일 10:00 KST(R165-7). 회차는 앱 진입 때 만들어지므로 "이번 주 질문이 도착했어요"(질문 원문 0). 연결된 커플의 두 사람에게.
create or replace function public.push_interview_weekly()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_n integer := 0;
begin
  for r in
    select c.id, c.user_a_id, c.user_b_id from public.couples c
     where c.status = 'active' and c.user_a_id is not null and c.user_b_id is not null
     order by c.id
  loop
    perform public.push_enqueue('interview_question', r.id, r.user_a_id);
    perform public.push_enqueue('interview_question', r.id, r.user_b_id);
    v_n := v_n + 2;
  end loop;
  return v_n;
end $$;

-- 셋로그 매일 - 30분마다 돈다. 지금(KST)을 30분 칸으로 내린 시각 = 고른 시각인 사람만(하루 한 번 - 하루에 그 칸은 한 번만 온다).
-- 건너뜀: 그날(KST) 이미 셋로그를 남김(R165-7) · 그날 커플의 데이트가 있음(앱 문구 "데이트가 없던 날에만" - SetlogScreen `notifyDesc`).
create or replace function public.push_setlog_due(p_now timestamptz default now())
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Seoul';
  v_slot  time := make_time(extract(hour from v_local)::integer, (floor(extract(minute from v_local) / 30) * 30)::integer, 0);
  v_day   date := v_local::date;
  r record;
  v_n integer := 0;
begin
  for r in
    select s.user_id, c.id as couple_id
      from public.notification_settings s
      join public.couples c on c.status = 'active' and c.user_a_id is not null and c.user_b_id is not null
                           and (c.user_a_id = s.user_id or c.user_b_id = s.user_id)
     where s.setlog is true and s.setlog_time = v_slot
       and not exists (select 1 from public.data_entries e
                        where e.couple_id = c.id and e.author_id = s.user_id and e.entry_type = 'setlog' and e.deleted_at is null
                          and (coalesce(e.captured_at, e.created_at) at time zone 'Asia/Seoul')::date = v_day)
       and not exists (select 1 from public.dates d where d.couple_id = c.id and d.deleted_at is null and d.date_on = v_day)
     order by s.user_id
  loop
    perform public.push_enqueue('setlog', r.couple_id, r.user_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function public.tg_interview_rounds_push() from public, anon, authenticated, service_role;
revoke execute on function public.push_interview_weekly() from public, anon, authenticated, service_role;
revoke execute on function public.push_setlog_due(timestamptz) from public, anon, authenticated, service_role;

-- 예약(87-m1 push-net-count 와 같은 꼴 · 같은 이름이면 pg_cron 이 갱신). UTC 기준: 월 01:00 UTC = 월 10:00 KST
select cron.schedule('push-interview-weekly', '0 1 * * 1', $$ select public.push_interview_weekly(); $$);
select cron.schedule('push-setlog-daily', '0,30 * * * *', $$ select public.push_setlog_due(); $$);

-- ─────────────────────────────────────────────
-- 11. (C9) 해제 · 정리 경로
--   해제 실행: 그 커플의 게스트 초대 행을 지운다(응답은 cascade) - 게스트 글은 두 사람에게 온 것이라 한 사람이 떠나면 남길 사람이 없다.
--     발행된 호의 게스트 지면은 corners.content 스냅샷이라 그대로. 바뀐 줄 = "guest_invites" 한 줄(나머지는 2.0-B 본문 그대로).
--   탈퇴: 탈퇴 요청이 해제를 만든다(027) → 위 줄. 커플 행 삭제(두 사람 모두 떠남) → couple_id cascade. created_by 는 set null.
--   싣지 않은 글 정리: guest_purge_unpublished() - 정의만 · 호출 0(언제 부를지는 ⑨ PM 결정).
-- ─────────────────────────────────────────────
create or replace function public.execute_dissolution(p_dissolution_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d           record;
  v_partner   uuid;
  v_both_gone boolean;
begin
  select * into d from public.couple_dissolutions
   where id = p_dissolution_id
     and cancelled_at is null and executed_at is null
     and purge_scheduled_at <= now();
  if not found then return; end if;

  -- 개시자 파생 데이터만 파기. 상대 데이터는 유지.
  delete from public.data_entries where couple_id = d.couple_id and author_id = d.initiated_by;
  delete from public.messages     where couple_id = d.couple_id and sender_id = d.initiated_by;
  delete from public.stories      where couple_id = d.couple_id and author_id = d.initiated_by;
  delete from public.stat_snapshots where couple_id = d.couple_id and user_id = d.initiated_by;
  delete from public.interview_answers where couple_id = d.couple_id and user_id = d.initiated_by;
  delete from public.guest_invites where couple_id = d.couple_id;

  update public.profiles
     set reference_photo_path = null,
         biometric_consent_revoked_at = case when biometric_consent_at is not null then coalesce(biometric_consent_revoked_at, now()) else null end
   where id = d.initiated_by;

  -- 발행 매거진(issues/corners)은 보존한다.
  -- corners.content가 스냅샷이므로 원본 삭제와 무관하게 무결하다.

  select case when c.user_a_id = d.initiated_by then c.user_b_id else c.user_a_id end
    into v_partner
    from public.couples c where c.id = d.couple_id;

  select (v_partner is null)
      or exists (select 1 from public.profiles p
                  where p.id = v_partner and p.deleted_at is not null)
    into v_both_gone;

  if v_both_gone then
    -- 양쪽 모두 이탈 → 매거진까지 전부 파기
    delete from public.corners where couple_id = d.couple_id;
    delete from public.issues  where couple_id = d.couple_id;
    delete from public.dates   where couple_id = d.couple_id;
    delete from public.couples where id = d.couple_id;
  else
    update public.couples
       set status = 'dissolved', dissolved_at = now()
     where id = d.couple_id;
  end if;

  update public.couple_dissolutions set executed_at = now() where id = d.id;
end;
$$;

revoke execute on function public.execute_dissolution(uuid) from public, anon, authenticated, service_role;

-- 싣지 않은 게스트 글 정리(기획서 2절 9 · 디자인 P03 "고르지 않은 글은 호가 나온 뒤 지워져요").
-- 대상 = 기념일 날짜가 든 그 커플의 호가 발행된(published_at 있음) 초대의 글 중 두 사람이 모두 고르지 않은 것(금칙어 글 포함).
-- 두 사람이 모두 고른 글은 남는다(앱 P03에서 계속 보임 - 지면은 스냅샷). 돌려주는 값 = 지운 행 수. 정의만 - 호출 0.
create or replace function public.guest_purge_unpublished()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.guest_responses r
   using public.guest_invites i
   where r.invite_id = i.id
     and not (r.approved_by_a and r.approved_by_b)
     and exists (select 1 from public.issues s
                  where s.couple_id = i.couple_id and s.published_at is not null
                    and i.milestone_date between s.period_start and s.period_end);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function public.guest_purge_unpublished() from public, anon, authenticated, service_role;

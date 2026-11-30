-- 2.0-B 참여형 (위임 `phase-7/m20-b-dispatch-participation.md` · ROADMAP R162-7 허가 범위 M1 · M3 ~ M7) - 각자의 하루 · 우리 사이.
-- enum 값(M1 'setlog' · M2 부속 4값)은 앞 파일 `20261130120000_m20b_enum_values.sql`(같은 트랜잭션에서 새 값을 쓸 수 없어서 나눔).
-- 001 ~ 030 · 앞선 날짜 파일은 고치지 않는다(R45-2). realtime publication에 새 표를 넣지 않는다(위임 - RLS 경로가 하나 더 생김).
--
-- ┌ M1 동반  data_entries.chk_entry_payload 에 'setlog' 줄(사진 + 한 문장 60자 · 데이트 · 구간 0). 없으면 enum 값이 있어도 행을 넣을 수 없다.
-- ├ M3      interview_questions - 고정 풀 60(승인본 `docs/magazine-2-0/interview-question-pool-r157.md` · R157-9) · 계절 태그 칸
-- ├ M4      interview_rounds    - 커플 · 주(월요일 시작 KST) · 고정 질문 3 · Q4 jsonb · 상태(open → revealed)
-- ├ M5      interview_answers   - 회차 · 문항 · 사람 · 내 답 · 상대 답 짐작 · 답한 시각 · 각 150자 CHECK · 제출 시각(본인 행에만 - 상대는 공개 전 못 읽음)
-- ├ M6      RLS 100% + security definer 함수 2(이번 주 회차 열기 · 제출 = 공개 전환)
-- └ M7      해제 실행(execute_dissolution)이 새 표의 개시자 행도 지운다 - 바뀐 줄 하나. 탈퇴 · 커플 삭제는 FK on delete cascade.
--
-- 공개 전 차단(기획서 2절 8 · 6절 4 · 디자인 L03):
--   - 상대의 답 행은 회차가 'revealed'일 때만 읽힌다(RLS). 앱 화면에서 가리는 것이 아니다.
--   - "상대가 답했는지"도 새지 않는다: 제출 시각(submitted_at)은 답 행에만 있고 그 행은 공개 전 본인만 읽는다.
--     회차 표에는 사람별 완료 칸이 없다. 공개 전환은 함수(fn_interview_submit)가 판단한다. 집계 함수 · 뷰는 만들지 않는다.
--   - 재촉 0: 알림 · 마감 · 리마인드 칸이 없다(R157-8 a).
--
-- 되돌리기(주석 - 실행하지 않음):
--   drop function if exists public.fn_interview_submit(uuid);
--   drop function if exists public.fn_interview_current_round();
--   drop function if exists public.interview_pick_questions(uuid, date);
--   drop function if exists public.interview_fnv1a32(text);
--   drop table if exists public.interview_answers; drop table if exists public.interview_rounds; drop table if exists public.interview_questions;
--   drop function if exists public.tg_interview_answers_guard(); drop type if exists public.interview_status;
--   execute_dissolution 은 030 본문으로 다시 create or replace(아래 7. 에서 더한 한 줄 빼기).
--   data_entries.chk_entry_payload 는 006 정의(photo · memo · drawing 세 줄)로 다시 바꾸기 - setlog 행이 있으면 먼저 지워야 한다.

-- ─────────────────────────────────────────────
-- 1. (M1 동반) data_entries - 셋로그 행 모양
-- ─────────────────────────────────────────────
-- 셋로그 = 사진 한 장(storage_path) + 한 문장(text_content, 60자 - 디자인 N01 · 계약 offline_setlog 제안 60자) · 데이트 · 구간에 붙지 않음(MASTER 17-7 "피드 경로와 분리").
-- 사진 · 메모 · 그림 세 줄은 006 그대로다.
alter table public.data_entries drop constraint chk_entry_payload;
alter table public.data_entries add constraint chk_entry_payload check (
  (entry_type = 'photo'   and storage_path is not null) or
  (entry_type = 'memo'    and text_content is not null) or
  (entry_type = 'drawing' and drawing_path is not null) or
  (entry_type = 'setlog'  and storage_path is not null and text_content is not null
                          and char_length(btrim(text_content)) between 1 and 60
                          and date_id is null and date_stop_id is null)
);

-- ─────────────────────────────────────────────
-- 2. (M3) interview_questions - 고정 풀(쓰기 0 · 로그인 사용자 읽기만)
-- ─────────────────────────────────────────────
create table public.interview_questions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[TOR][0-9]{2}$'),
  category    text not null check (category in ('taste', 'observation', 'relation')),
  text        text not null check (char_length(text) between 1 and 40),
  -- 계절 태그(풀 ※) - 그 계절에만 나간다. 계절 = 회차 시작일(KST)의 달: 봄 3~5 · 여름 6~8 · 가을 9~11 · 겨울 12~2
  season      text check (season in ('spring', 'summer', 'autumn', 'winter')),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint chk_interview_question_code_category check (
    (category = 'taste' and code like 'T%') or (category = 'observation' and code like 'O%') or (category = 'relation' and code like 'R%')
  )
);

comment on table public.interview_questions is
  '2.0-B 우리 사이 고정 질문 풀(R157-9 승인 60). 쓰기는 마이그레이션만. Q4(AI)는 여기 두지 않고 회차의 generated_question에 둔다.';

-- 승인 풀 60 원문 그대로(문장 바꿈 0 - 시험 `__tests__/db/interviewRls20b.test.ts`가 문서 · 상수 `src/constants/interviewQuestionPool.ts`와 대조)
insert into public.interview_questions (code, category, text, season) values
  ('T01', 'taste', '요즘 가장 자주 먹고 싶은 음식은 뭐예요?', null),
  ('T02', 'taste', '하루 중 가장 좋아하는 시간대는 언제예요?', null),
  ('T03', 'taste', '가장 좋아하는 계절은 언제예요?', null),
  ('T04', 'taste', '요즘 자주 듣는 노래 한 곡을 고르면요?', null),
  ('T05', 'taste', '쉬는 날 아침에 제일 먼저 하고 싶은 건 뭐예요?', null),
  ('T06', 'taste', '비 오는 날 하고 싶은 일은 뭐예요?', null),
  ('T07', 'taste', '카페에서 거의 늘 시키는 메뉴는 뭐예요?', null),
  ('T08', 'taste', '지금 당장 떠난다면 가고 싶은 곳은 어디예요?', null),
  ('T09', 'taste', '요즘 가장 갖고 싶은 물건은 뭐예요?', null),
  ('T10', 'taste', '기분이 처질 때 먼저 찾는 건 뭐예요?', null),
  ('T11', 'taste', '다시 보고 싶은 영화나 드라마 하나를 고르면요?', null),
  ('T12', 'taste', '좋아하는 간식 하나만 고르면요?', null),
  ('T13', 'taste', '하루가 통째로 비면 무엇을 하고 싶어요?', null),
  ('T14', 'taste', '요즘 가장 마음에 드는 옷은 어떤 거예요?', null),
  ('T15', 'taste', '산과 바다 중에 지금 더 끌리는 곳은 어디예요?', null),
  ('T16', 'taste', '받고 기분 좋았던 작은 선물은 뭐예요?', null),
  ('T17', 'taste', '요즘 빠져 있는 것 하나를 꼽으면요?', null),
  ('T18', 'taste', '가장 좋아하는 우리 동네 가게는 어디예요?', null),
  ('T19', 'taste', '겨울에 꼭 먹고 싶은 음식은 뭐예요?', 'winter'),
  ('T20', 'taste', '여름밤에 하고 싶은 일은 뭐예요?', 'summer'),
  ('O01', 'observation', '요즘 가장 신경 쓰고 있는 일은 뭐예요?', null),
  ('O02', 'observation', '이번 주에 가장 웃겼던 순간은 언제예요?', null),
  ('O03', 'observation', '요즘 새로 생긴 습관이 있어요?', null),
  ('O04', 'observation', '이번 달에 가장 뿌듯했던 일은 뭐예요?', null),
  ('O05', 'observation', '요즘 자기 전에 주로 하는 건 뭐예요?', null),
  ('O06', 'observation', '이번 주에 가장 맛있게 먹은 건 뭐예요?', null),
  ('O07', 'observation', '요즘 가장 기다려지는 일은 뭐예요?', null),
  ('O08', 'observation', '최근에 새로 배운 것이 있어요?', null),
  ('O09', 'observation', '요즘 가장 자주 하는 말버릇은 뭐예요?', null),
  ('O10', 'observation', '이번 주의 나를 날씨로 말하면 어떤 날씨예요?', null),
  ('O11', 'observation', '요즘 휴대폰에서 가장 많이 여는 앱은 뭐예요?', null),
  ('O12', 'observation', '이번 달에 꼭 해 보고 싶은 일 하나는 뭐예요?', null),
  ('O13', 'observation', '요즘 나를 가장 편하게 해 주는 건 뭐예요?', null),
  ('O14', 'observation', '이번 주에 가장 오래 생각한 것은 뭐예요?', null),
  ('O15', 'observation', '요즘 아침에 일어나면 제일 먼저 하는 건 뭐예요?', null),
  ('O16', 'observation', '최근에 누군가에게 고마웠던 일이 있어요?', null),
  ('O17', 'observation', '요즘 가장 자주 가는 장소는 어디예요?', null),
  ('O18', 'observation', '이번 주에 들은 말 중 가장 기억에 남는 말은 뭐예요?', null),
  ('O19', 'observation', '요즘 미뤄 두고 있는 일 하나는 뭐예요?', null),
  ('O20', 'observation', '오늘 하루를 한 단어로 말하면요?', null),
  ('R01', 'relation', '우리가 처음 만난 날, 가장 먼저 눈에 들어온 건 뭐였어요?', null),
  ('R02', 'relation', '우리 데이트 중 가장 다시 가고 싶은 곳은 어디예요?', null),
  ('R03', 'relation', '우리가 같이 가장 많이 웃었던 날은 언제예요?', null),
  ('R04', 'relation', '둘이 같이 해 보고 싶은 일 하나는 뭐예요?', null),
  ('R05', 'relation', '상대에게 들었던 말 중 가장 기억에 남는 말은 뭐예요?', null),
  ('R06', 'relation', '우리 둘만 아는 말이나 별명이 있다면요?', null),
  ('R07', 'relation', '우리 사이를 노래 제목으로 고르면요?', null),
  ('R08', 'relation', '함께 먹은 것 중 가장 맛있었던 건 뭐예요?', null),
  ('R09', 'relation', '우리의 첫 데이트에서 가장 기억나는 장면은요?', null),
  ('R10', 'relation', '상대가 나를 가장 잘 알아준다고 느낀 순간은 언제예요?', null),
  ('R11', 'relation', '우리가 함께 찍은 사진 중 가장 좋아하는 사진은요?', null),
  ('R12', 'relation', '다음 기념일에 하고 싶은 건 뭐예요?', null),
  ('R13', 'relation', '상대와 있을 때 내가 가장 나다워지는 순간은 언제예요?', null),
  ('R14', 'relation', '우리가 자주 하는 일 중 가장 좋아하는 건 뭐예요?', null),
  ('R15', 'relation', '상대에게 배운 것이 있다면 뭐예요?', null),
  ('R16', 'relation', '우리 둘이 닮았다고 느끼는 점은 뭐예요?', null),
  ('R17', 'relation', '함께 걸었던 길 중 가장 좋았던 길은 어디예요?', null),
  ('R18', 'relation', '상대가 해 준 일 중 아직 고맙게 기억나는 일은요?', null),
  ('R19', 'relation', '1년 뒤 우리가 함께 하고 있을 것 같은 일은 뭐예요?', null),
  ('R20', 'relation', '상대를 생각하면 떠오르는 색깔은 뭐예요?', null);

-- ─────────────────────────────────────────────
-- 3. (M4) interview_rounds - 주 1회(월요일 시작 · KST). 직접 쓰기 0 - 함수로만
-- ─────────────────────────────────────────────
create type public.interview_status as enum ('open', 'revealed');

create table public.interview_rounds (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,
  period_start        date not null,               -- KST 월요일
  period_end          date not null,               -- period_start + 6(일요일)
  question_ids        uuid[] not null,             -- 고정 풀 3개(유형 순서 taste · observation · relation = q1 · q2 · q3)
  generated_question  jsonb,                       -- Q4: {text, basis, sourceRef}. 없으면 null - 3문항(MASTER 17-6 "데이터 부족 시")
  status              public.interview_status not null default 'open',
  opened_at           timestamptz not null default now(),
  revealed_at         timestamptz,
  unique (couple_id, period_start),
  constraint chk_interview_round_monday check (extract(isodow from period_start) = 1),
  constraint chk_interview_round_week   check (period_end = period_start + 6),
  constraint chk_interview_round_three  check (array_length(question_ids, 1) = 3),
  constraint chk_interview_round_reveal check ((status = 'revealed') = (revealed_at is not null)),
  constraint chk_interview_round_q4     check (generated_question is null or jsonb_typeof(generated_question) = 'object')
);

create index idx_interview_rounds_timeline on public.interview_rounds (couple_id, period_start desc);

comment on table public.interview_rounds is
  '2.0-B 우리 사이 회차. 사람별 완료 칸을 두지 않는다(상대 진행 여부가 새지 않게 - 디자인 L03). 공개 전환은 fn_interview_submit 만.';

-- ─────────────────────────────────────────────
-- 4. (M5) interview_answers - 내 답 + 상대 답 짐작(각 150자)
-- ─────────────────────────────────────────────
create table public.interview_answers (
  id                        uuid primary key default gen_random_uuid(),
  round_id                  uuid not null references public.interview_rounds(id) on delete cascade,
  couple_id                 uuid not null references public.couples(id) on delete cascade,     -- RLS용(회차의 커플과 같아야 함 - 트리거)
  user_id                   uuid not null references public.profiles(id) on delete cascade,    -- 탈퇴(프로필 삭제) 때 함께 지워짐(M7)
  question_ref              text not null check (question_ref in ('q1', 'q2', 'q3', 'q4')),
  own_answer                text check (own_answer is null or char_length(btrim(own_answer)) between 1 and 150),
  predicted_partner_answer  text check (predicted_partner_answer is null or char_length(btrim(predicted_partner_answer)) between 1 and 150),
  answered_at               timestamptz not null default now(),
  -- 제출 시각 - 앱이 직접 쓰지 못한다(열 권한 0 · 함수만). 이 행은 공개 전 본인만 읽으므로 상대에게 진행 여부가 새지 않는다
  submitted_at              timestamptz,
  unique (round_id, user_id, question_ref),
  constraint chk_interview_answer_some check (own_answer is not null or predicted_partner_answer is not null),
  -- 150자는 원문 그대로의 글자 수(앞뒤 공백 포함)로도 막는다 - 지면은 자르지 않는다(R29-3)
  constraint chk_interview_answer_len  check (char_length(coalesce(own_answer, '')) <= 150 and char_length(coalesce(predicted_partner_answer, '')) <= 150)
);

create index idx_interview_answers_round on public.interview_answers (round_id, user_id);

comment on column public.interview_answers.predicted_partner_answer is
  '"상대는 뭐라고 답했을까" 짐작(MASTER 17-6). 지면 · 공개 화면은 그 사람의 답 아래 상대가 짐작한 그 사람의 답을 짝지어 싣는다(렌더러가 짝을 바꿈).';

-- 쓰기 지킴이: 회차의 커플과 같은 커플 · 공개 전 회차만 · q4는 Q4가 있는 회차만 · 고칠 수 있는 칸은 답 두 칸뿐.
create or replace function public.tg_interview_answers_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.interview_rounds%rowtype;
begin
  select * into r from public.interview_rounds where id = new.round_id;
  if not found then
    raise exception 'interview round not found' using errcode = '23503';
  end if;
  if r.couple_id <> new.couple_id then
    raise exception 'interview answer couple mismatch' using errcode = '42501';
  end if;
  if r.status <> 'open' then
    raise exception 'interview round already revealed' using errcode = '42501';   -- 공개 뒤 수정 0
  end if;
  if new.question_ref = 'q4' and r.generated_question is null then
    raise exception 'interview round has no q4' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.round_id <> old.round_id or new.couple_id <> old.couple_id or new.user_id <> old.user_id or new.question_ref <> old.question_ref then
      raise exception 'interview answer keys are fixed' using errcode = '42501';
    end if;
    new.answered_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.tg_interview_answers_guard() from public, anon, authenticated;

create trigger tg_interview_answers_guard
  before insert or update on public.interview_answers
  for each row execute function public.tg_interview_answers_guard();

-- ─────────────────────────────────────────────
-- 5. (M6) RLS - 세 표 모두
-- ─────────────────────────────────────────────
alter table public.interview_questions enable row level security;
alter table public.interview_rounds    enable row level security;
alter table public.interview_answers   enable row level security;

-- 질문 풀: 로그인 사용자 읽기만(쓰기 0)
create policy interview_questions_select on public.interview_questions
  for select to authenticated using (true);

-- 회차: 그 커플 두 사람만 읽기(직접 쓰기 0 - 정책 · 권한 없음)
create policy interview_rounds_select on public.interview_rounds
  for select to authenticated using (public.is_couple_member(couple_id));

-- 답: 내 행은 읽기 · 쓰기(공개 전만 - 트리거) / 상대 행은 회차가 revealed일 때만 읽기 / 다른 커플 0
create policy interview_answers_select on public.interview_answers
  for select to authenticated using (
    public.is_couple_member(couple_id)
    and (
      user_id = auth.uid()
      or exists (select 1 from public.interview_rounds r where r.id = interview_answers.round_id and r.status = 'revealed')
    )
  );
create policy interview_answers_insert on public.interview_answers
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.is_couple_member(couple_id)
    and exists (select 1 from public.interview_rounds r
                 where r.id = interview_answers.round_id and r.couple_id = interview_answers.couple_id and r.status = 'open')
  );
create policy interview_answers_update on public.interview_answers
  for update to authenticated
  using (
    user_id = auth.uid()
    and public.is_couple_member(couple_id)
    and exists (select 1 from public.interview_rounds r where r.id = interview_answers.round_id and r.status = 'open')
  )
  with check (user_id = auth.uid() and public.is_couple_member(couple_id));
-- 지우기 정책 0(앱이 답 행을 지우지 않는다 - 해제 · 탈퇴 경로만)

revoke all on public.interview_questions from anon, authenticated;
revoke all on public.interview_rounds    from anon, authenticated;
revoke all on public.interview_answers   from anon, authenticated;
grant select on public.interview_questions to authenticated;
grant select on public.interview_rounds    to authenticated;
grant select on public.interview_answers   to authenticated;
-- 열 단위 쓰기 권한 - 제출 시각(submitted_at) · 답한 시각은 앱이 쓰지 못한다
grant insert (round_id, couple_id, user_id, question_ref, own_answer, predicted_partner_answer) on public.interview_answers to authenticated;
grant update (own_answer, predicted_partner_answer) on public.interview_answers to authenticated;

-- ─────────────────────────────────────────────
-- 6. (M6) 함수 - 질문 고르기(내부) · 이번 주 회차 열기 · 제출(공개 전환)
-- ─────────────────────────────────────────────

-- FNV-1a 32비트(UTF-8 바이트) - 엔진 `src/engine/roughGuess.ts` `fnv1a32`와 같은 값(시험이 대조)
create or replace function public.interview_fnv1a32(p text)
returns bigint
language plpgsql
immutable
set search_path = public
as $$
declare
  h bigint := 2166136261;
  b bytea := convert_to(p, 'UTF8');
  i integer;
begin
  for i in 0 .. length(b) - 1 loop
    h := h # get_byte(b, i);
    h := (h * 16777619) % 4294967296;
  end loop;
  return h;
end;
$$;

-- 질문 고르기(R157-9) - 엔진 `src/engine/interviewRounds.ts` `pickInterviewQuestions`와 같은 규칙(시험이 여러 입력으로 대조):
--   유형마다(taste · observation · relation) 1개. 후보 = 활성 · (계절 태그 없음 또는 그 회차 계절).
--   같은 커플이 26주(182일) 안에 쓴 질문은 뺀다 → 남은 것을 code 순으로 놓고 fnv1a32(couple_id || '|' || 시작일 || '|' || 유형) % 개수.
--   남은 것이 없으면(고갈) 후보 중 가장 오래전에 쓴 질문(동점이면 code 앞) - "풀이 모자라면 가장 오래전에 나간 질문부터".
create or replace function public.interview_pick_questions(p_couple_id uuid, p_start date)
returns uuid[]
language plpgsql
stable
set search_path = public
as $$
declare
  v_month  integer := extract(month from p_start);
  v_season text := case when v_month in (3, 4, 5) then 'spring' when v_month in (6, 7, 8) then 'summer'
                        when v_month in (9, 10, 11) then 'autumn' else 'winter' end;
  v_cat    text;
  v_ids    uuid[] := '{}';
  v_avail  uuid[];
  v_pick   uuid;
begin
  foreach v_cat in array array['taste', 'observation', 'relation'] loop
    select array_agg(q.id order by q.code) into v_avail
      from public.interview_questions q
     where q.active and q.category = v_cat and (q.season is null or q.season = v_season)
       and not exists (
         select 1 from public.interview_rounds r
          where r.couple_id = p_couple_id
            and r.period_start < p_start and r.period_start > p_start - 182
            and q.id = any (r.question_ids)
       );
    if v_avail is not null and array_length(v_avail, 1) > 0 then
      v_pick := v_avail[1 + (public.interview_fnv1a32(p_couple_id::text || '|' || to_char(p_start, 'YYYY-MM-DD') || '|' || v_cat) % array_length(v_avail, 1))::integer];
    else
      select q.id into v_pick
        from public.interview_questions q
        left join lateral (
          select max(r.period_start) as last_used
            from public.interview_rounds r
           where r.couple_id = p_couple_id and r.period_start < p_start and q.id = any (r.question_ids)
        ) u on true
       where q.active and q.category = v_cat and (q.season is null or q.season = v_season)
       order by u.last_used asc nulls first, q.code asc
       limit 1;
    end if;
    if v_pick is null then
      raise exception 'interview question pool is empty for %', v_cat using errcode = 'P0002';
    end if;
    v_ids := v_ids || v_pick;
  end loop;
  return v_ids;
end;
$$;

revoke all on function public.interview_fnv1a32(text) from public, anon, authenticated;
revoke all on function public.interview_pick_questions(uuid, date) from public, anon, authenticated;

-- 이번 주 회차 열기(앱이 우리 사이 화면을 열 때) - cron · 함수 배포 없이. 이번 주(KST 월요일 시작) 회차가 없으면 만들고 id를 돌려준다.
-- 활성 커플(두 사람 모두 있음)만. 해제 유예 중(dissolving)이면 새 회차를 만들지 않는다.
create or replace function public.fn_interview_current_round()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_couple uuid;
  v_today  date := (now() at time zone 'Asia/Seoul')::date;
  v_start  date := v_today - (extract(isodow from v_today)::integer - 1);
  v_id     uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select c.id into v_couple
    from public.couples c
   where c.status = 'active' and c.user_a_id is not null and c.user_b_id is not null
     and (c.user_a_id = v_uid or c.user_b_id = v_uid)
   order by c.created_at desc
   limit 1;
  if v_couple is null then
    raise exception 'no active couple' using errcode = '42501';
  end if;
  select id into v_id from public.interview_rounds where couple_id = v_couple and period_start = v_start;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.interview_rounds (couple_id, period_start, period_end, question_ids)
  values (v_couple, v_start, v_start + 6, public.interview_pick_questions(v_couple, v_start))
  on conflict (couple_id, period_start) do nothing
  returning id into v_id;
  if v_id is null then   -- 두 사람이 같은 순간에 열었다 - 먼저 만든 행
    select id into v_id from public.interview_rounds where couple_id = v_couple and period_start = v_start;
  end if;
  return v_id;
end;
$$;

-- 제출(공개 전환) - 내 답 행에 제출 시각을 남기고, 두 사람 모두 제출했으면 회차를 revealed로 바꾼다.
-- 돌려주는 값은 회차 상태뿐('open' | 'revealed'). 일부 문항만 답하고 제출해도 된다(지면은 둘 다 답한 문항만 - MASTER 17-6 "완료된 문항만 게재").
-- 회차 행을 잠근다(for update) - 두 사람이 같은 순간에 제출해도 둘 중 나중 쪽이 앞사람의 제출을 보고 공개한다.
create or replace function public.fn_interview_submit(p_round_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  r       public.interview_rounds%rowtype;
  c       public.couples%rowtype;
  v_mine  integer;
  v_done  integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into r from public.interview_rounds where id = p_round_id for update;
  if not found then
    raise exception 'interview round not found' using errcode = '42501';
  end if;
  select * into c from public.couples where id = r.couple_id;
  if c.status <> 'active' or not (c.user_a_id = v_uid or c.user_b_id = v_uid) then
    raise exception 'not a member of this couple' using errcode = '42501';
  end if;
  if r.status = 'revealed' then
    return 'revealed';
  end if;
  select count(*) into v_mine from public.interview_answers
   where round_id = r.id and user_id = v_uid and own_answer is not null;
  if v_mine = 0 then
    raise exception 'nothing to submit' using errcode = '23514';
  end if;
  update public.interview_answers set submitted_at = coalesce(submitted_at, now())
   where round_id = r.id and user_id = v_uid;
  select count(distinct user_id) into v_done from public.interview_answers
   where round_id = r.id and submitted_at is not null and user_id in (c.user_a_id, c.user_b_id);
  if v_done = 2 then
    update public.interview_rounds set status = 'revealed', revealed_at = now() where id = r.id;
    return 'revealed';
  end if;
  return 'open';
end;
$$;

revoke all on function public.fn_interview_current_round() from public, anon;
revoke all on function public.fn_interview_submit(uuid)    from public, anon;
grant execute on function public.fn_interview_current_round() to authenticated;
grant execute on function public.fn_interview_submit(uuid)    to authenticated;

-- ─────────────────────────────────────────────
-- 7. (M7) 해제 실행 - 개시자의 인터뷰 답 행도 지운다(바뀐 줄 = "interview_answers" 한 줄. 나머지는 030 본문 그대로)
--    회차(interview_rounds)는 커플 행과 함께(양쪽 이탈 → couples 삭제 → cascade). 탈퇴는 프로필 삭제 → interview_answers.user_id cascade.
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

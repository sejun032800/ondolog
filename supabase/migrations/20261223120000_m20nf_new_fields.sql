-- 2.0-NF 새 필드 ① (위임 `phase-7/m20-nf-dispatch-new-fields.md` ① · ROADMAP R197-6 · R197-7 · R199-5 · R199-7 · R201-4 · R187-9 · R165-7 · R167-4).
-- 앞선 마이그레이션 파일은 고치지 않는다(R45-2). 새 표 셋 모두 RLS · realtime publication에 넣지 않음. 지금 앱 · 게스트 웹이 부르는 함수의 이름 · 인자 · 돌려주는 꼴은 그대로.
--
-- ┌ 1  guest_statements   - 승인된 진술 문장 30개(고정 · 쓰기 0). 원본 `guest-statement-pool-approved.md`
-- ├ 2  guest_invites      - 초대의 꼴(form: question 옛 꼴 = 기본값 · statement 새 꼴) · 고른 문장 셋 · B에 넣을 사람 · 굳힌 문장 셋
-- ├ 3  guest_replies      - 새 꼴의 답: 한 행 = 지인 한 명(닉네임 · 관계 · filtered)
-- │    guest_reply_parts  - 한 행 = 승인 하나(문장 A · B · C의 칸 + 글, 응원). 표를 나눈 까닭: 승인과 정리의 단위가 행이라, 옛 표에 칸 · 승인을 넷씩 늘리는 것보다
-- │                         "승인 안 된 것만 지우기"가 행 지우기 하나로 끝나고 옛 답 행은 그대로 둘 수 있다
-- ├ 4  fn_guest_receive(본문만) · 새 함수 fn_guest_create_statement_invite · fn_guest_change_statements · fn_guest_approve_part
-- ├ 5  guest_purge_unpublished(본문만) - 옛 글 + 새 꼴의 승인 안 된 묶음 · 묶음이 하나도 없는 사람 행. 돌려주는 숫자 세 칸 그대로
-- ├ 6  profiles           - side_label(편 이름 8자) · roman_name(로마자 이름 20자) · 본인만 고침
-- ├ 7  data_entries       - 셋로그 place_name 20자(새 칸 0 - 006의 칸) · 셋로그 행은 쓴 사람만 고침(제한 정책)
-- └ 8  sponsor_slots      - 한 달 여러 자리(slot_no 1 ~ 10 · 있던 줄은 1) · 칸 여섯. 넣는 줄 0
--
-- 해제 · 탈퇴 · 보존: 정의를 바꾸지 않는다. execute_dissolution이 guest_invites를 지우면 새 두 표는 cascade로 함께 지워지고(굳힌 문장은 초대 행 안), 셋로그 장소는 기록 행과 함께,
--   편 이름 · 로마자 이름은 프로필 행과 함께(탈퇴) 지워진다. apply_retention_policy는 사진 해상도만 다룬다. 파괴 함수 호출 0.
--
-- 되돌리기(주석 - 실행하지 않음. 새 꼴의 초대 · 2번 이상의 협찬 줄이 있으면 먼저 지워야 한다):
--   drop function if exists public.fn_guest_approve_part(uuid, boolean); drop function if exists public.fn_guest_change_statements(uuid, text, text, text, text);
--   drop function if exists public.fn_guest_create_statement_invite(text, text, text, text);
--   fn_guest_receive 는 20261201120000 본문 · guest_purge_unpublished 는 20261202120000 본문으로 다시 create or replace;
--   drop function if exists public.guest_receive_statement(uuid, jsonb, date, jsonb); drop function if exists public.guest_invite_statements(uuid); drop function if exists public.guest_statements_valid(text, text, text, text);
--   drop table if exists public.guest_reply_parts; drop table if exists public.guest_replies; delete from public.guest_invites where form = 'statement';
--   alter table public.guest_invites drop constraint chk_guest_invite_form, drop column form, drop column statement_a, drop column statement_b, drop column statement_b_who, drop column statement_c,
--     drop column statement_a_text, drop column statement_b_text, drop column statement_c_text;
--   alter table public.guest_invites add constraint chk_guest_invite_some_question check (cardinality(question_codes) > 0 or custom_question is not null);
--   drop function if exists public.guest_statement_text(text, text); drop table if exists public.guest_statements;
--   alter table public.profiles drop column side_label, drop column roman_name; drop policy entries_update_setlog_own on public.data_entries;
--   data_entries.chk_entry_payload 는 20261130120100 정의로 다시;
--   alter table public.sponsor_slots drop constraint sponsor_slots_month_slot_key, drop column slot_no, drop column name_en, drop column category, drop column area, drop column benefit, drop column logo_path, drop column word_en;
--   alter table public.sponsor_slots add constraint sponsor_slots_period_month_key unique (period_month);

-- ─────────────────────────────────────────────
-- 1. 진술 문장 풀 - 고정 30(쓰기 0 · 로그인 사용자 읽기만). 글자는 승인본 그대로(시험이 문서와 대조)
-- ─────────────────────────────────────────────
create table public.guest_statements (
  code  text primary key check (code ~ '^[ABC][0-9]{2}$'),
  part  text not null check (part in ('A', 'B', 'C')),
  text  text not null check (char_length(text) between 1 and 60),
  constraint chk_guest_statement_part check (left(code, 1) = part),
  constraint chk_guest_statement_name check ((part = 'B') = (position('{이름}' in text) > 0))
);

comment on table public.guest_statements is
  '2.0-NF 특별 게스트 진술 문장 풀(R197-6 승인 30). A 두 사람 · B 한 사람({이름}) · C 앞으로. 쓰기는 마이그레이션만.';

insert into public.guest_statements (code, part, text) values
  ('A01', 'A', '두 사람은 처음 봤을 때부터 잘 어울렸다.'),
  ('A02', 'A', '두 사람은 웃는 포인트가 같다.'),
  ('A03', 'A', '두 사람은 말투가 점점 닮아 간다.'),
  ('A04', 'A', '두 사람은 함께 있으면 말이 많아진다.'),
  ('A05', 'A', '두 사람은 메뉴를 고르는 데 오래 걸린다.'),
  ('A06', 'A', '두 사람은 사진에서 표정이 똑같다.'),
  ('A07', 'A', '두 사람은 서로의 농담에 가장 크게 웃는다.'),
  ('A08', 'A', '두 사람은 멀리서도 한눈에 알아볼 수 있다.'),
  ('A09', 'A', '두 사람은 계획 없이 만나도 잘 논다.'),
  ('A10', 'A', '두 사람은 둘만 아는 말이 많다.'),
  ('B01', 'B', '먼저 연락하는 쪽은 늘 {이름}이다.'),
  ('B02', 'B', '여행 계획을 세우는 쪽은 {이름}이다.'),
  ('B03', 'B', '맛집을 더 많이 아는 쪽은 {이름}이다.'),
  ('B04', 'B', '길을 더 잘 찾는 쪽은 {이름}이다.'),
  ('B05', 'B', '사진을 더 많이 찍는 쪽은 {이름}이다.'),
  ('B06', 'B', '먼저 웃음이 터지는 쪽은 {이름}이다.'),
  ('B07', 'B', '깜짝 선물을 더 좋아하는 쪽은 {이름}이다.'),
  ('B08', 'B', '상대 자랑을 더 자주 하는 쪽은 {이름}이다.'),
  ('B09', 'B', '노래를 더 자주 흥얼거리는 쪽은 {이름}이다.'),
  ('B10', 'B', '장난을 먼저 거는 쪽은 {이름}이다.'),
  ('C01', 'C', '10년 뒤에도 두 사람은 지금처럼 장난치며 지낼 것이다.'),
  ('C02', 'C', '10년 뒤 두 사람은 메뉴를 지금보다 빨리 고를 것이다.'),
  ('C03', 'C', '10년 뒤 두 사람의 별명은 지금과 다를 것이다.'),
  ('C04', 'C', '10년 뒤 두 사람이 함께 듣는 노래는 지금과 같을 것이다.'),
  ('C05', 'C', '두 사람의 다음 여행지는 바다일 것이다.'),
  ('C06', 'C', '두 사람은 언젠가 같은 취미를 갖게 될 것이다.'),
  ('C07', 'C', '두 사람은 언젠가 같은 운동을 시작할 것이다.'),
  ('C08', 'C', '두 사람은 언젠가 아주 먼 나라에 가 볼 것이다.'),
  ('C09', 'C', '1년 뒤 두 사람의 단골 가게는 더 늘어 있을 것이다.'),
  ('C10', 'C', '1년 뒤 두 사람의 사진은 지금의 두 배가 되어 있을 것이다.');

alter table public.guest_statements enable row level security;
create policy guest_statements_select on public.guest_statements
  for select to authenticated using (true);
revoke all on public.guest_statements from public, anon, authenticated;
grant select on public.guest_statements to authenticated;

-- 보여 줄 문장 - 이름을 넣고 "이다/다"를 맞춘다(받침 없는 한글 이름만 "다": 지호다 · 세준이다. 한글이 아닌 글자로 끝나면 "이다").
create or replace function public.guest_statement_text(p_code text, p_name text)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select replace(
           replace(s.text, '{이름}이다',
             '{이름}' || case when n.c between 44032 and 55203 and (n.c - 44032) % 28 = 0 then '다' else '이다' end),
           '{이름}', btrim(p_name))
    from public.guest_statements s
    cross join lateral (select ascii(right(btrim(p_name), 1)) as c) n
   where s.code = p_code
$$;

-- ─────────────────────────────────────────────
-- 2. 초대의 꼴 - 옛 초대는 기본값(question)으로 남고 값이 바뀌지 않는다
-- ─────────────────────────────────────────────
alter table public.guest_invites
  add column form             text not null default 'question' check (form in ('question', 'statement')),
  add column statement_a      text check (statement_a ~ '^A(0[1-9]|10)$'),   -- 풀이 고정 30이라 번호로 막는다(외래키 0 - 새 초대를 만드는 함수는 풀 표도 확인)
  add column statement_b      text check (statement_b ~ '^B(0[1-9]|10)$'),
  add column statement_b_who  text check (statement_b_who in ('a', 'b')),   -- couples.user_a_id = a · user_b_id = b
  add column statement_c      text check (statement_c ~ '^C(0[1-9]|10)$'),
  -- 첫 답이 들어올 때 굳힌 문장(이름 · 조사까지). 그 뒤 이름을 바꿔도 지인이 답한 문장은 그대로다
  add column statement_a_text text,
  add column statement_b_text text,
  add column statement_c_text text;

alter table public.guest_invites drop constraint chk_guest_invite_some_question;
alter table public.guest_invites add constraint chk_guest_invite_form check (
  (form = 'question' and (cardinality(question_codes) > 0 or custom_question is not null)
     and num_nonnulls(statement_a, statement_b, statement_b_who, statement_c, statement_a_text, statement_b_text, statement_c_text) = 0)
  or
  (form = 'statement' and cardinality(question_codes) = 0 and custom_question is null
     and num_nonnulls(statement_a, statement_b, statement_b_who, statement_c) = 4
     and num_nonnulls(statement_a_text, statement_b_text, statement_c_text) in (0, 3))
);

-- ─────────────────────────────────────────────
-- 3. 새 꼴의 답 - 직접 쓰기 0(함수만). 이메일 · 전화 · 계정 · IP 칸 0
-- ─────────────────────────────────────────────
create table public.guest_replies (
  id            uuid primary key default gen_random_uuid(),
  invite_id     uuid not null references public.guest_invites(id) on delete cascade,
  couple_id     uuid not null references public.couples(id) on delete cascade,   -- RLS용(초대의 커플과 같음 - 받기 함수만 넣는다)
  nickname      text not null check (char_length(btrim(nickname)) between 1 and 20 and char_length(nickname) <= 20),
  relation      text check (char_length(btrim(relation)) between 1 and 12 and char_length(relation) <= 12),   -- 고르기 또는 직접 쓰기(선택)
  filtered      boolean not null default false,   -- 닉네임 · 관계 · 글 · 응원 가운데 하나라도 금칙어 - 목록에 안 보임 · 10개에는 셈(R165-7)
  responded_at  timestamptz not null default now()
);
create index idx_guest_replies_invite on public.guest_replies (invite_id, responded_at, id);

create table public.guest_reply_parts (
  id             uuid primary key default gen_random_uuid(),
  reply_id       uuid not null references public.guest_replies(id) on delete cascade,
  couple_id      uuid not null references public.couples(id) on delete cascade,   -- RLS용
  part           text not null check (part in ('A', 'B', 'C', 'cheer')),
  position       smallint check (position between 0 and 6),   -- 0 = O 그렇다 · 6 = X 아니다
  body           text check (char_length(btrim(body)) >= 1),  -- 원문 그대로 - 자르지 않는다(R29-3)
  approved_by_a  boolean not null default false,
  approved_by_b  boolean not null default false,
  unique (reply_id, part),
  constraint chk_guest_reply_part check (
    (part <> 'cheer' and position is not null and (body is null or char_length(body) <= 100)) or
    (part = 'cheer' and position is null and body is not null and char_length(body) <= 40)
  )
);

comment on table public.guest_replies is
  '2.0-NF 특별 게스트 새 꼴의 답(한 행 = 한 사람). 넣기는 fn_guest_receive(anon) 만. 지인이 남긴 것은 LLM에 보내지 않는다(R199-11).';
comment on table public.guest_reply_parts is
  '2.0-NF 승인 단위(R197-7 · R199-5): 문장 A · B · C마다 칸 + 글, 응원 하나. 승인은 fn_guest_approve_part(내 칸만). 두 사람 모두 승인한 것만 지면.';

alter table public.guest_replies     enable row level security;
alter table public.guest_reply_parts enable row level security;
create policy guest_replies_select on public.guest_replies
  for select to authenticated using (public.is_couple_member(couple_id) and filtered = false);
create policy guest_reply_parts_select on public.guest_reply_parts
  for select to authenticated using (
    public.is_couple_member(couple_id)
    and exists (select 1 from public.guest_replies r where r.id = reply_id and r.filtered = false)
  );
-- 쓰기 정책 0 - 함수만
revoke all on public.guest_replies     from public, anon, authenticated;
revoke all on public.guest_reply_parts from public, anon, authenticated;
grant select on public.guest_replies     to authenticated;
grant select on public.guest_reply_parts to authenticated;

-- ─────────────────────────────────────────────
-- 4. 함수
-- ─────────────────────────────────────────────

-- 고른 문장 셋이 풀에 있고 갈래(A · B · C)가 맞는가 (안에서만 부른다)
create or replace function public.guest_statements_valid(p_a text, p_b text, p_b_who text, p_c text)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(p_b_who in ('a', 'b'), false)
     and exists (select 1 from public.guest_statements where code = p_a and part = 'A')
     and exists (select 1 from public.guest_statements where code = p_b and part = 'B')
     and exists (select 1 from public.guest_statements where code = p_c and part = 'C')
$$;

-- 그 초대가 지금 보여 줄 문장 셋 - 굳혔으면 굳힌 것, 아니면 지금 이름으로. (안에서만 부른다)
create or replace function public.guest_invite_statements(p_invite_id uuid)
returns text[]
language sql
stable
set search_path = public, pg_temp
as $$
  select array[
           coalesce(i.statement_a_text, public.guest_statement_text(i.statement_a, '')),
           coalesce(i.statement_b_text, public.guest_statement_text(i.statement_b, p.display_name)),
           coalesce(i.statement_c_text, public.guest_statement_text(i.statement_c, ''))]
    from public.guest_invites i
    join public.couples c on c.id = i.couple_id
    left join public.profiles p on p.id = case i.statement_b_who when 'a' then c.user_a_id else c.user_b_id end
   where i.id = p_invite_id and i.form = 'statement'
$$;

-- 새 꼴의 보기 · 넣기 - fn_guest_receive가 초대 행을 잠그고 열림 · 10개를 확인한 뒤에만 부른다(직접 실행 권한 0).
--   보기: {state: open, form: statement, names, milestoneLabel, issueMonth, questions: [], statements: [{part, text}], key, remaining, closesOn}
--         questions를 빈 배열로 함께 준다 - 배포된 게스트 웹이 새 꼴의 링크를 열어도 오류가 나지 않게.
--   넣기: {nickname, relation?, key, statements: {A: {position, text?}, B: …, C: …}, cheer?}. 칸은 셋 다 필수.
--   key = 보여 준 문장 셋의 지문. 보는 사이에 문장이나 이름이 바뀌었으면 넣지 않고 {state: changed, …새 보기}를 준다(다른 문장에 답이 붙지 않게).
create or replace function public.guest_receive_statement(p_invite_id uuid, p_names jsonb, p_close date, p_submission jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_inv    public.guest_invites%rowtype;
  v_texts  text[] := public.guest_invite_statements(p_invite_id);
  v_key    text := md5(array_to_string(v_texts, chr(10)));
  v_view   jsonb;
  v_count  integer;
  v_nick   text;
  v_rel    text;
  v_cheer  text;
  v_part   text;
  v_one    jsonb;
  v_pos    integer[] := '{}';
  v_body   text[] := '{}';
  v_text   text;
  v_id     uuid;
begin
  select * into v_inv from public.guest_invites where id = p_invite_id;
  select count(*) into v_count from public.guest_replies where invite_id = p_invite_id;
  v_view := jsonb_build_object(
    'state', 'open', 'form', 'statement', 'names', p_names,
    'milestoneLabel', case when v_inv.milestone_type = 'years' then (v_inv.milestone_days / 365)::text || '주년' else v_inv.milestone_days::text || '일' end,
    'issueMonth', extract(month from v_inv.milestone_date)::integer,
    'questions', '[]'::jsonb,
    'statements', jsonb_build_array(
      jsonb_build_object('part', 'A', 'text', v_texts[1]), jsonb_build_object('part', 'B', 'text', v_texts[2]), jsonb_build_object('part', 'C', 'text', v_texts[3])),
    'key', v_key, 'remaining', v_inv.max_responses - v_count, 'closesOn', p_close);
  if p_submission is null then
    return v_view;
  end if;

  -- 모양: 글자 칸은 글자나 null만 · 모르는 칸(옛 꼴의 answers 포함) 0
  if jsonb_typeof(p_submission) <> 'object' then
    raise exception 'guest submission shape' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_submission) k where k not in ('nickname', 'relation', 'key', 'statements', 'cheer'))
     or coalesce(jsonb_typeof(p_submission->'nickname'), '') <> 'string'
     or coalesce(jsonb_typeof(p_submission->'key'), '') <> 'string'
     or coalesce(jsonb_typeof(p_submission->'relation'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_submission->'cheer'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_submission->'statements'), '') <> 'object' then
    raise exception 'guest submission shape' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_submission->'statements') k where k not in ('A', 'B', 'C')) then
    raise exception 'guest submission shape' using errcode = '22023';
  end if;
  foreach v_part in array array['A', 'B', 'C'] loop
    v_one := p_submission->'statements'->v_part;
    if coalesce(jsonb_typeof(v_one), '') <> 'object' then
      raise exception 'guest submission position' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(v_one->'position'), '') <> 'number' or coalesce(jsonb_typeof(v_one->'text'), 'null') not in ('string', 'null') then
      raise exception 'guest submission position' using errcode = '22023';
    end if;
    if (v_one->>'position')::numeric not in (0, 1, 2, 3, 4, 5, 6) then
      raise exception 'guest submission position' using errcode = '22023';
    end if;
    v_text := v_one->>'text';
    if btrim(coalesce(v_text, '')) = '' then v_text := null; end if;   -- 공백만 = 쓰지 않음
    if char_length(v_text) > 100 then
      raise exception 'guest submission invalid' using errcode = '22023';
    end if;
    v_pos := v_pos || (v_one->>'position')::numeric::integer;
    v_body := v_body || v_text;
  end loop;
  v_nick := p_submission->>'nickname';
  v_rel := p_submission->>'relation';
  v_cheer := p_submission->>'cheer';
  if btrim(coalesce(v_rel, '')) = '' then v_rel := null; end if;
  if btrim(coalesce(v_cheer, '')) = '' then v_cheer := null; end if;
  if char_length(btrim(v_nick)) not between 1 and 20 or char_length(v_nick) > 20 or char_length(v_rel) > 12 or char_length(v_cheer) > 40 then
    raise exception 'guest submission invalid' using errcode = '22023';
  end if;

  if p_submission->>'key' <> v_key then
    return v_view || jsonb_build_object('state', 'changed');
  end if;

  insert into public.guest_replies (invite_id, couple_id, nickname, relation, filtered)
  values (v_inv.id, v_inv.couple_id, v_nick, v_rel,
          public.guest_text_filtered(v_nick) or public.guest_text_filtered(v_rel) or public.guest_text_filtered(v_cheer)
          or public.guest_text_filtered(v_body[1]) or public.guest_text_filtered(v_body[2]) or public.guest_text_filtered(v_body[3]))
  returning id into v_id;
  insert into public.guest_reply_parts (reply_id, couple_id, part, position, body)
  values (v_id, v_inv.couple_id, 'A', v_pos[1], v_body[1]), (v_id, v_inv.couple_id, 'B', v_pos[2], v_body[2]), (v_id, v_inv.couple_id, 'C', v_pos[3], v_body[3]);
  if v_cheer is not null then
    insert into public.guest_reply_parts (reply_id, couple_id, part, body) values (v_id, v_inv.couple_id, 'cheer', v_cheer);
  end if;
  -- 첫 답(금칙어 글 포함)에서 문장을 굳힌다
  update public.guest_invites
     set statement_a_text = v_texts[1], statement_b_text = v_texts[2], statement_c_text = v_texts[3]
   where id = v_inv.id and statement_a_text is null;
  return jsonb_build_object('state', 'sent', 'names', p_names, 'issueMonth', extract(month from v_inv.milestone_date)::integer);
end;
$$;

-- 20261201120000 본문 + 세 곳(새 꼴이면 위 함수로 · 옛 초대에 새 꼴의 칸 거부 · 10개 셈에 새 표). 권한(anon만)은 그대로 이어진다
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
  select (select count(*) from public.guest_responses where invite_id = v_inv.id)
       + (select count(*) from public.guest_replies where invite_id = v_inv.id) into v_count;
  if v_count >= v_inv.max_responses then
    return jsonb_build_object('state', 'full');
  end if;

  select jsonb_build_array(
           (select p.display_name from public.profiles p where p.id = v_c.user_a_id),
           (select p.display_name from public.profiles p where p.id = v_c.user_b_id))
    into v_names;
  if v_inv.form = 'statement' then
    return public.guest_receive_statement(v_inv.id, v_names, v_close, p_submission);
  end if;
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
  if p_submission ?| array['key', 'statements', 'relation', 'cheer'] then   -- 옛 초대에는 옛 꼴로만
    raise exception 'guest submission form' using errcode = '22023';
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

-- 새 꼴의 링크 만들기 - fn_guest_create_invite와 같은 조건(이번 달 기념일 · 열린 링크가 있으면 그 행 그대로). 지금 화면에서는 부르지 않는다.
-- p_b_who = B 문장에 이름을 넣을 사람('a' = couples.user_a_id · 'b' = user_b_id)
create or replace function public.fn_guest_create_statement_invite(p_a text, p_b text, p_b_who text, p_c text)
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
  v_m      record;
  v_inv    public.guest_invites%rowtype;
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
  select * into v_m from public.guest_milestone_in_month(v_c.relationship_start_date, date_trunc('month', v_now at time zone 'Asia/Seoul')::date);
  if not found then
    raise exception 'no milestone this month' using errcode = '23514';
  end if;
  if not public.guest_statements_valid(p_a, p_b, p_b_who, p_c) then
    raise exception 'guest invite statements invalid' using errcode = '22023';
  end if;
  select * into v_inv from public.guest_invites
   where couple_id = v_c.id and revoked_at is null and expires_at > v_now
   order by created_at desc limit 1;
  if not found then
    insert into public.guest_invites (couple_id, token, milestone_type, milestone_date, milestone_days, form, statement_a, statement_b, statement_b_who, statement_c, expires_at, created_by, created_at)
    values (v_c.id, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_m.milestone_type, v_m.milestone_date, v_m.day_count,
            'statement', p_a, p_b, p_b_who, p_c, public.guest_expires_at(v_now), v_uid, v_now)
    returning * into v_inv;
  end if;
  return jsonb_build_object('id', v_inv.id, 'token', v_inv.token, 'form', v_inv.form, 'expiresAt', v_inv.expires_at, 'milestoneDate', v_inv.milestone_date,
    'milestoneLabel', case when v_inv.milestone_type = 'years' then (v_inv.milestone_days / 365)::text || '주년' else v_inv.milestone_days::text || '일' end);
end;
$$;

-- 문장 바꾸기 - 첫 답이 오기 전까지 두 사람 누구나. 받기 함수와 같은 초대 행을 잠그므로 한쪽이 끝난 뒤에 확인한다. 첫 답 뒤 · 닫힌 링크 = 23514
create or replace function public.fn_guest_change_statements(p_invite_id uuid, p_a text, p_b text, p_b_who text, p_c text)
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
  if not found or not exists (select 1 from public.couples c
                               where c.id = v_inv.couple_id and c.status = 'active' and (c.user_a_id = v_uid or c.user_b_id = v_uid)) then
    raise exception 'guest invite not found' using errcode = '42501';
  end if;
  if v_inv.form <> 'statement' or not public.guest_statements_valid(p_a, p_b, p_b_who, p_c) then
    raise exception 'guest invite statements invalid' using errcode = '22023';
  end if;
  if v_inv.revoked_at is not null or now() >= v_inv.expires_at or v_inv.statement_a_text is not null
     or exists (select 1 from public.guest_replies r where r.invite_id = v_inv.id) then
    raise exception 'guest invite statements locked' using errcode = '23514';
  end if;
  update public.guest_invites set statement_a = p_a, statement_b = p_b, statement_b_who = p_b_who, statement_c = p_c where id = v_inv.id;
end;
$$;

-- 승인 - 문장 답 하나 · 응원 하나마다. 부른 사람의 칸만. 금칙어 글 · 다른 커플 글은 없는 것과 같다
create or replace function public.fn_guest_approve_part(p_part_id uuid, p_approve boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.couples%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select c.* into v_c
    from public.guest_reply_parts p
    join public.guest_replies r on r.id = p.reply_id and r.filtered = false
    join public.couples c on c.id = p.couple_id
   where p.id = p_part_id;
  if not found or v_c.status <> 'active' or (v_c.user_a_id is distinct from v_uid and v_c.user_b_id is distinct from v_uid) then
    raise exception 'guest reply not found' using errcode = '42501';
  end if;
  if v_c.user_a_id = v_uid then
    update public.guest_reply_parts set approved_by_a = coalesce(p_approve, false) where id = p_part_id;
  else
    update public.guest_reply_parts set approved_by_b = coalesce(p_approve, false) where id = p_part_id;
  end if;
end;
$$;

revoke all on function public.guest_statement_text(text, text)                                from public, anon, authenticated, service_role;
revoke all on function public.guest_statements_valid(text, text, text, text)                  from public, anon, authenticated, service_role;
revoke all on function public.guest_invite_statements(uuid)                                   from public, anon, authenticated, service_role;
revoke all on function public.guest_receive_statement(uuid, jsonb, date, jsonb)               from public, anon, authenticated, service_role;
revoke all on function public.fn_guest_create_statement_invite(text, text, text, text)        from public, anon, service_role;
revoke all on function public.fn_guest_change_statements(uuid, text, text, text, text)        from public, anon, service_role;
revoke all on function public.fn_guest_approve_part(uuid, boolean)                            from public, anon, service_role;
grant execute on function public.fn_guest_create_statement_invite(text, text, text, text)     to authenticated;
grant execute on function public.fn_guest_change_statements(uuid, text, text, text, text)     to authenticated;
grant execute on function public.fn_guest_approve_part(uuid, boolean)                         to authenticated;

-- ─────────────────────────────────────────────
-- 5. 발행 뒤 정리 - 옛 글은 지금 그대로 · 새 꼴은 승인 안 된 묶음만 지우고, 묶음이 모두 없어진 사람의 행(닉네임 · 관계)도 지운다.
--    세는 단위: 옛 글 = 사람 하나 · 새 꼴 = 묶음 하나(문장 답 · 응원). 부르는 쪽(fn_publish_issue · 발행 명령)과 권한(service_role만)은 그대로
-- ─────────────────────────────────────────────
create or replace function public.guest_purge_unpublished(p_issue_id uuid, p_apply boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_issue   public.issues%rowtype;
  v_ids     uuid[];
  v_purge   integer;
  v_parts   integer;
  v_keep    integer;
begin
  select * into v_issue from public.issues where id = p_issue_id;
  if not found then
    raise exception 'issue % not found', p_issue_id;
  end if;

  if p_apply and v_issue.published_at is null then
    return jsonb_build_object('invites', 0, 'purge', 0, 'keep', 0);
  end if;

  select coalesce(array_agg(i.id), '{}') into v_ids
    from public.guest_invites i
   where i.couple_id = v_issue.couple_id
     and i.milestone_date between v_issue.period_start and v_issue.period_end;

  select (select count(*) from public.guest_responses r where r.invite_id = any(v_ids) and r.approved_by_a and r.approved_by_b)
       + (select count(*) from public.guest_reply_parts p join public.guest_replies r on r.id = p.reply_id
           where r.invite_id = any(v_ids) and p.approved_by_a and p.approved_by_b)
    into v_keep;

  if p_apply then
    delete from public.guest_responses r
     where r.invite_id = any(v_ids) and not (r.approved_by_a and r.approved_by_b);
    get diagnostics v_purge = row_count;
    delete from public.guest_reply_parts p
     using public.guest_replies r
     where r.id = p.reply_id and r.invite_id = any(v_ids) and not (p.approved_by_a and p.approved_by_b);
    get diagnostics v_parts = row_count;
    delete from public.guest_replies r
     where r.invite_id = any(v_ids) and not exists (select 1 from public.guest_reply_parts p where p.reply_id = r.id);
  else
    select count(*) into v_purge
      from public.guest_responses r
     where r.invite_id = any(v_ids) and not (r.approved_by_a and r.approved_by_b);
    select count(*) into v_parts
      from public.guest_reply_parts p join public.guest_replies r on r.id = p.reply_id
     where r.invite_id = any(v_ids) and not (p.approved_by_a and p.approved_by_b);
  end if;

  return jsonb_build_object('invites', cardinality(v_ids), 'purge', v_purge + v_parts, 'keep', v_keep);
end;
$$;

-- ─────────────────────────────────────────────
-- 6. 프로필 - 둘 다 선택(null). 읽기 = profiles_select 그대로 · 고치기 = 본인 행(profiles_update) + 칸 단위 권한(027)
-- ─────────────────────────────────────────────
alter table public.profiles
  add column side_label text check (char_length(btrim(side_label)) between 1 and 8 and char_length(side_label) <= 8),
  add column roman_name text check (char_length(roman_name) <= 20 and roman_name ~ '^[A-Za-z]+([ -][A-Za-z]+)*$');

comment on column public.profiles.side_label is '2.0-NF 편 이름(예: 남자친구 · 8자 · 선택). 호를 만들 때의 값을 저장한다. 없으면 이름.';
comment on column public.profiles.roman_name is '2.0-NF 로마자 이름(영문 · 띄어쓰기 · 붙임표 · 20자 · 선택). 없으면 이름.';

grant update (side_label, roman_name) on public.profiles to authenticated;

-- ─────────────────────────────────────────────
-- 7. 각자의 하루 장소 - 006의 data_entries.place_name을 쓴다(R201-4). 사람이 적은 글만 · 선택 · 20자. 다른 종류의 기록은 그대로
-- ─────────────────────────────────────────────
alter table public.data_entries drop constraint chk_entry_payload;
alter table public.data_entries add constraint chk_entry_payload check (
  (entry_type = 'photo'   and storage_path is not null) or
  (entry_type = 'memo'    and text_content is not null) or
  (entry_type = 'drawing' and drawing_path is not null) or
  (entry_type = 'setlog'  and storage_path is not null and text_content is not null
                          and char_length(btrim(text_content)) between 1 and 60
                          and date_id is null and date_stop_id is null
                          and (place_name is null or char_length(place_name) <= 20))
);

-- entries_update(012)는 데이트 사진의 위치 보정 때문에 커플 전체에 열려 있다. 셋로그 행(장소 · 문장)만 쓴 사람으로 좁힌다(제한 정책 = 있던 정책에 더해지는 조건)
create policy entries_update_setlog_own on public.data_entries
  as restrictive for update to authenticated
  using (entry_type <> 'setlog' or author_id = auth.uid())
  with check (entry_type <> 'setlog' or author_id = auth.uid());

-- ─────────────────────────────────────────────
-- 8. 협찬 - 한 달 여러 자리. 앱 권한 0 그대로(새 칸도 표 권한을 따름). 글자 상한은 넉넉한 막음 값이고, 지면에 맞는지는 그릴 때 잰다
-- ─────────────────────────────────────────────
alter table public.sponsor_slots
  add column slot_no   smallint not null default 1 check (slot_no between 1 and 10),   -- 있던 줄 = 1
  add column name_en   text check (char_length(btrim(name_en)) between 1 and 40),
  add column category  text check (char_length(btrim(category)) between 1 and 20),     -- 업종
  add column area      text check (char_length(btrim(area)) between 1 and 20),         -- 지역
  add column benefit   text check (char_length(btrim(benefit)) between 1 and 80),      -- 혜택
  add column logo_path text check (logo_path ~ '^sponsor/[0-9]{4}-[0-9]{2}/[A-Za-z0-9._-]{1,80}$'),
  add column word_en   text check (word_en ~ '^[A-Za-z]{1,7}$');                       -- 큰 영문 낱말

alter table public.sponsor_slots drop constraint sponsor_slots_period_month_key;
alter table public.sponsor_slots add constraint sponsor_slots_month_slot_key unique (period_month, slot_no);

comment on table public.sponsor_slots is
  '협찬 칸(2.0-C · 2.0-NF). 한 달에 자리 1 ~ 10 · 모든 커플 같은 내용 · 맞춤 광고 0. 앱 역할 권한 0 - 운영 스크립트 · 호 생성(service_role)만.';

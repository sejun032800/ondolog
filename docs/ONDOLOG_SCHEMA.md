# ONDOLOG 데이터베이스 물리 스키마

> Supabase (PostgreSQL 15+) 기준 전체 DDL
> Part 8 논리 초안을 대체하는 확정 스키마
> 모든 테이블에 RLS 필수 적용

---

## 0. 설계 판단 요약

초안 대비 바뀐 핵심 결정 7가지와 그 이유.

### 0-1. `dates` / `date_stops` 신설 — 클러스터링 결과의 영속화

**문제**: 데이트 아카이브 코너가 "하루 = 한 기사" 구조인데, 초안에는 데이트를 나타내는 엔티티가 없었다. 매 발행마다 EXIF를 다시 클러스터링해야 하고, 유저가 수정한 장소명이 어디에 붙는지도 불분명했다.

**결정**: 클러스터링 결과를 `dates`(하루 단위)와 `date_stops`(장소 단위)로 영속화한다. `data_entries`는 `date_stop_id`를 참조한다.

**이점**: 재클러스터링 비용 제거, 유저 보정값의 귀속 지점 명확화, "그때 그 시절" 재소환 시 `last_featured_at`으로 6개월 규칙 판정 가능.

### 0-2. `personality_assessments` / `personality_profiles` 분리

**문제**: 재검사 1회 + 애니어그램 오버라이드 무제한 + 원본 추론값 보존이라는 세 요구를 한 테이블로 담으면 어느 값이 "현재"인지 모호해진다.

**결정**:
- `personality_assessments` — 불변 로그. 5문항 제출마다 1행 (계정당 최대 2행: 최초 + 재검사)
- `personality_profiles` — 현재 상태 1:1. 활성 assessment를 참조하고, 오버라이드를 별도 컬럼에 보관

**이점**: 추론 정확도 분석(원본 vs 오버라이드)이 단순 조인으로 가능하고, 재검사 1회 제한은 assessment 행 수로 강제된다.

### 0-3. `stat_snapshots` 신설 — 연애리그 시계열

**문제**: 월간판의 핵심이 "왜 스탯이 변했나"인데, 스탯을 저장할 곳 자체가 없었다. 매번 재계산하면 과거 시점 값을 복원할 수 없다.

**결정**: 주기(weekly/monthly)별로 6각 스탯 + OVR + 기여도(`inputs`) + 증감(`delta`)을 스냅샷으로 적재한다.

**이점**: 월간판의 "능력치 배분표"와 "변동 해설"이 조회만으로 생성되고, 재현성이 보장된다.

### 0-4. 매거진 콘텐츠는 **스냅샷**으로 저장 (참조 아님)

**문제**: "탈퇴자 파생 데이터는 삭제하되 발행된 매거진은 보존"이라는 정책은, 코너가 원본을 *참조*만 하면 성립하지 않는다. 원본이 사라지면 코너가 깨진다.

**결정**: `corners.content`(jsonb)에 렌더링에 필요한 모든 값을 **복사해서** 저장한다. `source_*_ids`는 감사·표시용 참고 배열일 뿐 FK가 아니다.

**이점**: 발행된 매거진은 PDF와 함께 **동결된 산출물**이 되어, 원본 삭제와 무관하게 보존된다. 정책과 구조가 일치한다.

### 0-5. 얼굴 데이터 — 사진은 저장, 임베딩은 금지

**구분이 필요한 지점**: "대표사진 등록"과 "얼굴 특징 벡터 저장"은 다른 얘기다.

| 대상 | 처리 |
|---|---|
| 대표 사진 원본 (개인 1장 / 커플 1장) | Storage 저장 **허용** — 일반 사진과 동일 |
| 얼굴 임베딩 / 특징점 벡터 | **DB·Storage 어디에도 저장 금지.** 기기 보안 저장소에만 |

파트너 기기에서도 커플 사진으로 인식해야 하므로 사진 자체는 동기화되어야 한다. 임베딩은 각 기기가 로컬에서 재계산한다. 스키마에 임베딩 컬럼을 **의도적으로 두지 않았다.**

### 0-6. RLS는 `SECURITY DEFINER` 헬퍼로 통일

**문제**: `couples` 테이블에 RLS를 걸고 자식 테이블 정책에서 `couples`를 서브쿼리하면 재귀 평가가 발생한다.

**결정**: `is_couple_member(uuid)`를 `SECURITY DEFINER STABLE`로 정의해 RLS를 우회 조회하고, 모든 자식 테이블은 이 함수만 호출한다.

**부수 이점**: 자식 테이블에 `couple_id`를 비정규화해 두면 정책이 인덱스 한 번으로 끝난다.

### 0-7. 채점 룩업은 코드, 표시 라벨은 DB

| 대상 | 위치 | 이유 |
|---|---|---|
| 호나이×하모닉 9칸, 애착 2×2, 빅5 가중치 | `src/constants/` (코드) | **결정론 계약** — DB가 바뀌면 과거 결과가 재현되지 않는다 |
| 36종 라벨·카피 텍스트 | `love_type_labels` 테이블 | 문구는 앱 배포 없이 고쳐야 한다 |

코드(3자)는 코드가 산출하고, DB는 그 코드로 표시 문자열만 조회한다.

---

### 0-8. Phase 2 확장 코너는 별도 섹션으로 분리

우리 사이 인터뷰·특별 게스트는 **MVP 범위 밖**이라 §9-B에 모아두었다. 마이그레이션은 **착수 시점의 다음 번호**를 쓴다(번호를 미리 예약하지 않는다 — §13).

두 코너의 스키마가 기존 테이블에 얹히지 않고 독립된 이유:

| 코너 | 이유 |
|---|---|
| 인터뷰 | `predicted_partner_answer`(상대 답 예측)라는 컬럼이 일반 Q&A에 없다 |
| 특별 게스트 | **인증되지 않은 외부인이 INSERT**한다. RLS로 처리 불가, Edge Function 필요 |

반면 **오프라인 셋로그는 새 테이블이 필요 없다.** `data_entries.entry_type`에 `'setlog'` 값을 추가하는 것으로 끝난다.

---

## 1. 확장 및 공통

```sql
-- ─────────────────────────────────────────────
-- Extensions
-- ─────────────────────────────────────────────
create extension if not exists "pgcrypto";      -- gen_random_uuid()
create extension if not exists "pg_trgm";       -- 텍스트 검색 (해시태그/장소명)
create extension if not exists "btree_gist";    -- 배제 제약(커플 중복 방지)

-- ─────────────────────────────────────────────
-- updated_at 자동 갱신 트리거 함수
-- ─────────────────────────────────────────────
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
```

---

## 2. ENUM 타입

```sql
create type gender_type        as enum ('male', 'female', 'other');

-- 애착 4유형: 안정 / 불안 / 회피 / 혼란
create type attachment_type    as enum ('secure', 'anxious', 'avoidant', 'fearful');

create type subscription_tier  as enum ('free', 'paid');

create type couple_status      as enum ('pending', 'active', 'dissolving', 'dissolved');

create type entry_type         as enum ('photo', 'memo', 'drawing', 'setlog');
-- 'setlog' — 오프라인 셋로그 (MASTER Part 17-7).
-- 데이트 아카이브와 달리 date_id가 항상 null이며, 매거진 제작 탭에서만 입력된다.
-- date_id 유무로 추론하지 않고 명시적 타입으로 구분한다.

-- 무료 티어 3개월 초과분은 'low'로 다운그레이드
create type resolution_tier    as enum ('original', 'low');

create type issue_type         as enum ('daily', 'weekly', 'monthly');

create type corner_status      as enum ('pending', 'generating', 'ready', 'published', 'skipped', 'failed');

-- 12종 코너
create type corner_type as enum (
  'date_archive',      -- 1. 데이트 아카이브       (월간, MVP)
  'love_dna',          -- 2. 우리의 연애 DNA        (월간, MVP)
  'league_weekly',     -- 3. 연애리그 - 주간판       (주간, MVP)
  'league_monthly',    -- 3. 연애리그 - 월간판       (월간, MVP)
  'sweet_words',       -- 4. 다정한 말들            (일간/MVP는 월간)
  'offline_setlog',    -- 5. 오프라인 셋로그         (주간)
  'couple_interview',  -- 6. 우리 사이 인터뷰        (주간)
  'this_month',        -- 7. 이달의 우리            (월간, MVP)
  'special_guest',     -- 8. 특별 게스트(무물)       (월간)
  'over_shoulder',     -- 9. 어깨너머 열람실         (월간)
  'appendix',          -- 10. 잡지 부록             (월간)
  'sponsored',         -- 11. 협찬면                (월간)
  'rough_guess'        -- 12. 얼렁뚱땅 어림짐작      (월간)
);

create type stat_period_type   as enum ('weekly', 'monthly');

create type dissolution_reason as enum ('unlink', 'withdrawal');

-- 5문항 응답: 전 문항 3지선다
create type quiz_choice        as enum ('A', 'B', 'C');

-- Phase 2 확장 코너용
create type interview_status   as enum ('open', 'partial', 'complete', 'expired');
create type milestone_type     as enum ('hundred_days', 'anniversary', 'birthday');
```

---

## 3. 사용자 (profiles)

`auth.users`를 확장하는 공개 프로필. Supabase Auth가 카카오·구글·애플을 처리한다.

```sql
create table public.profiles (
  id                        uuid primary key references auth.users(id) on delete cascade,

  -- 온보딩 화면 2
  display_name              text        not null check (char_length(display_name) between 1 and 20),
  gender                    gender_type not null,
  birth_date                date        not null,          -- 나이 확인용. 사귄 일수와 무관

  -- 온보딩 화면 3
  mbti                      char(4)     check (mbti ~ '^[EI][NS][TF][JP]$'),

  -- 세이브포인트 (가입 이후 구간만. 0=가입직후 … 3=온보딩완료)
  onboarding_step           smallint    not null default 0 check (onboarding_step between 0 and 3),

  -- 사진 앱 연동 (스토리 만료 분기에도 사용)
  photo_sync_enabled        boolean     not null default false,
  photo_scan_completed_at   timestamptz,
  photo_scan_cursor         timestamptz,                   -- 증분 스캔 기준점

  -- 생체정보 별도 동의 (개인정보보호법 민감정보)
  -- ※ 얼굴 임베딩은 어떤 컬럼에도 저장하지 않는다. 기기 보안저장소 전용.
  biometric_consent_at      timestamptz,
  biometric_consent_revoked_at timestamptz,

  -- 얼굴 인식 기준 '개인 대표사진' 1장 (사진 원본만. 벡터 아님)
  reference_photo_path      text,

  -- 약관 (화면 6 개정판, 017 마이그레이션 — MASTER.md "화면 6 약관 동의 명세")
  -- terms_agreed_at/privacy_agreed_at은 원래 default now()였으나 제거했다.
  -- 기본값이 있으면 동의 없이도 레코드가 생성돼 "동의 없이 profiles 레코드가
  -- 생성되지 않는다"(화면 6 6-6 완료기준)를 강제할 수 없기 때문.
  terms_agreed_at           timestamptz not null,
  privacy_agreed_at         timestamptz not null,
  ai_usage_agreed_at        timestamptz,                   -- 채팅 AI 활용 고지 동의
  marketing_agreed_at       timestamptz,                   -- 선택 동의. null=미동의, 철회 시 null로 복귀

  -- 탈퇴 (7일 유예 → 하드 삭제)
  deleted_at                timestamptz,
  purge_scheduled_at        timestamptz,

  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  constraint chk_biometric_revoke_order
    check (biometric_consent_revoked_at is null
           or biometric_consent_at is not null),
  constraint chk_purge_after_delete
    check (purge_scheduled_at is null or deleted_at is not null)
);

create index idx_profiles_purge
  on public.profiles (purge_scheduled_at)
  where deleted_at is not null;

create trigger tg_profiles_updated
  before update on public.profiles
  for each row execute function public.tg_set_updated_at();

comment on column public.profiles.reference_photo_path is
  '얼굴 인식 기준 사진 원본 경로. 얼굴 특징 벡터는 절대 서버에 저장하지 않는다 (온디바이스 전용).';
comment on column public.profiles.onboarding_step is
  '가입 이후 진행도 세이브포인트. 비로그인 구간(화면 2~5)은 서버에 저장하지 않는다.';
```

---

## 4. 성격 프로필

### 4-1. `personality_assessments` — 불변 제출 로그

```sql
create table public.personality_assessments (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,

  seq               smallint not null check (seq in (1, 2)),  -- 1=최초, 2=재검사(계정당 1회)

  -- 입력 원본
  mbti              char(4) not null check (mbti ~ '^[EI][NS][TF][JP]$'),
  mbti_self_reported boolean not null default true,           -- false = 간이 4문항으로 산출
  q1                quiz_choice not null,   -- 호나이 삼분법
  q2                quiz_choice not null,   -- 하모닉 삼분법
  q3                quiz_choice not null,   -- 신경성 / 애착 불안
  q4                quiz_choice not null,   -- 스턴버그 우세 성분
  q5                quiz_choice not null,   -- 애착 회피

  -- 산출 결과 (결정론적 순수 함수 출력의 스냅샷)
  enneagram_core    smallint not null check (enneagram_core between 1 and 9),
  big_o             smallint not null check (big_o between 0 and 100),
  big_c             smallint not null check (big_c between 0 and 100),
  big_e             smallint not null check (big_e between 0 and 100),
  big_a             smallint not null check (big_a between 0 and 100),
  big_n             smallint not null check (big_n between 0 and 100),
  stern_intimacy    smallint not null check (stern_intimacy   between 0 and 100),
  stern_passion     smallint not null check (stern_passion    between 0 and 100),
  stern_commitment  smallint not null check (stern_commitment between 0 and 100),
  attach_anxiety    smallint not null check (attach_anxiety   between 0 and 100),
  attach_avoidance  smallint not null check (attach_avoidance between 0 and 100),
  attachment        attachment_type not null,

  engine_version    text not null,   -- 채점 로직 버전. 로직 변경 시 과거 결과 재현 근거

  created_at        timestamptz not null default now(),

  unique (user_id, seq)
);

comment on table public.personality_assessments is
  '5문항 제출 로그(불변). 계정당 최대 2행 = 최초 1 + 재검사 1. 재검사 제한은 이 행 수로 강제한다.';
comment on column public.personality_assessments.engine_version is
  '동일 입력·동일 버전 → 반드시 동일 출력. 결정론 계약의 감사 근거.';
```

### 4-2. `personality_profiles` — 현재 상태 (1:1)

```sql
create table public.personality_profiles (
  user_id             uuid primary key references public.profiles(id) on delete cascade,
  active_assessment_id uuid not null references public.personality_assessments(id),

  -- 추론값 (assessment 사본. 조회 편의를 위한 의도적 비정규화)
  enneagram_inferred  smallint not null check (enneagram_inferred between 1 and 9),

  -- "결과와 달라요" 수동 선택 (무제한 변경 가능)
  enneagram_override  smallint check (enneagram_override between 1 and 9),
  override_updated_at timestamptz,
  override_count      integer not null default 0,

  -- 실효 코어 = COALESCE(override, inferred)
  enneagram_effective smallint generated always as
    (coalesce(enneagram_override, enneagram_inferred)) stored,

  attachment          attachment_type not null,

  -- 3자 코드 (예: 'MSF'). 코어 변경 시 애플리케이션이 재계산해 갱신
  --   (ROADMAP R40-4: 실효 코어 + 애착으로 다시 계산 — 오버라이드와 같은 UPDATE에서. `65-`까지는 재계산하지 않았다)
  love_type_code      char(3) not null,

  retest_used         boolean not null default false,

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index idx_personality_love_type on public.personality_profiles (love_type_code);

create trigger tg_personality_profiles_updated
  before update on public.personality_profiles
  for each row execute function public.tg_set_updated_at();

comment on column public.personality_profiles.enneagram_effective is
  '표시·산출에 쓰이는 실효 코어. 오버라이드가 있으면 그것을, 없으면 추론값을 따른다.';
```

### 4-3. `love_type_labels` — 36종 표시 마스터 (참조 데이터)

```sql
create table public.love_type_labels (
  code            char(3) primary key,           -- KLE, MSF …
  enneagram_core  smallint not null check (enneagram_core between 1 and 9),
  attachment      attachment_type not null,
  core_en         text not null,                 -- KEEL, MUSE …
  suffix_en       text not null,                 -- EMBER / FLARE / FROST / TIDE
  label_en        text not null,                 -- KEELEMBER …
  label_ko        text not null,                 -- 온돌 같은 원칙주의자
  copy_ko         text not null,                 -- 늘 같은 온도로 곁에 있는 사람
  description_ko  text,                          -- 상세 결과 화면용 장문
  updated_at      timestamptz not null default now(),

  unique (enneagram_core, attachment)
);

create trigger tg_love_type_labels_updated
  before update on public.love_type_labels
  for each row execute function public.tg_set_updated_at();

comment on table public.love_type_labels is
  '표시 전용 참조 데이터. 채점 룩업(호나이×하모닉 등)은 코드(src/constants)에 있으며 DB에 두지 않는다.';
```

---

## 5. 커플

```sql
create table public.couples (
  id                        uuid primary key default gen_random_uuid(),

  user_a_id                 uuid not null references public.profiles(id) on delete restrict,
  user_b_id                 uuid      references public.profiles(id) on delete restrict,

  invite_code               text not null unique
                              check (invite_code ~ '^[A-Z0-9]{6,10}$'),
  invite_expires_at         timestamptz,

  nickname                  text check (char_length(nickname) between 1 and 20),

  -- 사귄 날짜: 먼저 입력한 값이 확정. 상대는 확인만.
  relationship_start_date   date,
  start_date_set_by         uuid references public.profiles(id),
  start_date_confirmed_by   uuid references public.profiles(id),

  -- 커플 대표사진 (원본만. 임베딩 저장 금지)
  reference_photo_path      text,

  subscription_tier         subscription_tier not null default 'free',
  status                    couple_status     not null default 'pending',

  connected_at              timestamptz,
  dissolved_at              timestamptz,

  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  constraint chk_not_self          check (user_b_id is null or user_a_id <> user_b_id),
  constraint chk_active_needs_pair check (status <> 'active' or user_b_id is not null),
  constraint chk_start_date_owner  check (relationship_start_date is null or start_date_set_by is not null)
);

-- 한 사람이 동시에 두 개의 활성 커플에 속할 수 없다
create unique index uq_couple_active_user_a
  on public.couples (user_a_id)
  where status in ('pending', 'active', 'dissolving');
create unique index uq_couple_active_user_b
  on public.couples (user_b_id)
  where user_b_id is not null and status in ('pending', 'active', 'dissolving');

create index idx_couples_invite
  on public.couples (invite_code)
  where status = 'pending';

create trigger tg_couples_updated
  before update on public.couples
  for each row execute function public.tg_set_updated_at();

comment on column public.couples.relationship_start_date is
  '양측이 다른 날짜를 입력하면 먼저 입력한 값(start_date_set_by)이 확정되고, 상대는 확인만 한다.';
```

### 5-1. `couple_dissolutions` — 7일 유예

```sql
create table public.couple_dissolutions (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,
  initiated_by        uuid not null references public.profiles(id),
  reason              dissolution_reason not null,

  requested_at        timestamptz not null default now(),
  purge_scheduled_at  timestamptz not null,          -- requested_at + 7일
  cancelled_at        timestamptz,
  executed_at         timestamptz,

  partner_notified_at timestamptz,

  constraint chk_grace_period check (purge_scheduled_at > requested_at)
);

create index idx_dissolution_pending
  on public.couple_dissolutions (purge_scheduled_at)
  where cancelled_at is null and executed_at is null;

comment on table public.couple_dissolutions is
  '연결 해제/탈퇴 7일 유예. 실행 시 개시자 파생 데이터만 파기하고 상대 데이터와 발행 매거진은 보존한다.';
```

### 5-2. `subscriptions` — 결제 이력

```sql
create table public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,
  tier                subscription_tier not null,
  platform            text not null check (platform in ('ios', 'android', 'web')),
  external_txn_id     text,
  started_at          timestamptz not null default now(),
  current_period_end  timestamptz,
  cancelled_at        timestamptz,
  created_at          timestamptz not null default now()
);

create index idx_subscriptions_couple on public.subscriptions (couple_id, started_at desc);
create unique index uq_subscription_txn on public.subscriptions (platform, external_txn_id)
  where external_txn_id is not null;
```

---

## 6. 아카이브 (피드 탭)

### 6-1. `dates` — 데이트 단위 클러스터

"하루 = 한 기사" 구조의 최상위 엔티티. EXIF 시공간 클러스터링 결과를 영속화한다.

```sql
create table public.dates (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,

  date_on             date not null,                    -- 데이트가 있었던 날
  region              text,                             -- '연남동' 등 대표 지역
  title               text,                             -- AI 생성 제목
  narrative           text,                             -- AI 생성 코스 서사

  photo_count         integer not null default 0,
  duration_minutes    integer,                          -- 첫~마지막 EXIF 시각 폭
  has_user_note       boolean not null default false,   -- 유저 글/그림 존재 여부
  is_new_region       boolean not null default false,   -- 첫 방문 지역 여부

  source              text not null default 'auto' check (source in ('auto', 'manual')),
  user_confirmed      boolean not null default false,

  -- "그때 그 시절" 재소환 규칙: 재등장 최소 6개월 간격
  last_featured_at    timestamptz,
  feature_count       integer not null default 0,

  deleted_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  unique (couple_id, date_on)
);

create index idx_dates_couple_date
  on public.dates (couple_id, date_on desc)
  where deleted_at is null;

-- 재소환 후보 조회용: 아직 실린 적 없거나 6개월 지난 것
create index idx_dates_feature_pool
  on public.dates (couple_id, last_featured_at nulls first)
  where deleted_at is null;

create trigger tg_dates_updated
  before update on public.dates
  for each row execute function public.tg_set_updated_at();

comment on table public.dates is
  '데이트 아카이브 코너의 기사 단위. 선별 로직은 photo_count / has_user_note / is_new_region / duration_minutes를 우선순위로 사용한다.';
```

### 6-2. `date_stops` — 타임라인 블록 (장소 단위)

```sql
create table public.date_stops (
  id                uuid primary key default gen_random_uuid(),
  date_id           uuid not null references public.dates(id) on delete cascade,
  couple_id         uuid not null references public.couples(id) on delete cascade,  -- RLS용 비정규화

  seq               smallint not null,                  -- 타임라인 순서 (0부터)
  arrived_at        timestamptz not null,               -- EXIF 기반 도착 시각

  place_name        text,
  place_provider_id text,                               -- 카카오맵 place id
  lat               numeric(10, 7),
  lng               numeric(10, 7),
  location_verified boolean not null default false,     -- 유저가 직접 수정했는지

  caption           text,                               -- AI 캡션 (유저 기록 없는 구간만)

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  unique (date_id, seq),
  constraint chk_latlng_pair check ((lat is null) = (lng is null))
);

create index idx_date_stops_date on public.date_stops (date_id, seq);
create index idx_date_stops_geo  on public.date_stops (couple_id, lat, lng)
  where lat is not null;

create trigger tg_date_stops_updated
  before update on public.date_stops
  for each row execute function public.tg_set_updated_at();
```

### 6-3. `data_entries` — 업로드 원본

```sql
create table public.data_entries (
  id                uuid primary key default gen_random_uuid(),
  couple_id         uuid not null references public.couples(id) on delete cascade,
  author_id         uuid not null references public.profiles(id) on delete restrict,

  date_id           uuid references public.dates(id)      on delete set null,
  date_stop_id      uuid references public.date_stops(id) on delete set null,

  entry_type        entry_type not null,

  -- 미디어
  storage_path      text,
  thumb_path        text,
  byte_size         bigint,
  width             integer,
  height            integer,

  -- 텍스트/드로잉
  text_content      text,
  drawing_path      text,

  -- EXIF (보관 정책의 기준일은 uploaded_at이 아니라 captured_at)
  captured_at       timestamptz,
  lat               numeric(10, 7),
  lng               numeric(10, 7),
  place_name        text,
  location_verified boolean not null default false,

  hashtags          text[] not null default '{}',
  ai_tags           jsonb  not null default '{}'::jsonb,

  -- 무료 티어 3개월 정책
  resolution_tier   resolution_tier not null default 'original',
  access_locked     boolean not null default false,
  downgraded_at     timestamptz,

  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint chk_entry_payload check (
    (entry_type = 'photo'   and storage_path is not null) or
    (entry_type = 'memo'    and text_content is not null) or
    (entry_type = 'drawing' and drawing_path is not null)
  ),
  constraint chk_entry_latlng check ((lat is null) = (lng is null)),
  constraint chk_downgrade_state check (
    (resolution_tier = 'original' and downgraded_at is null) or
    (resolution_tier = 'low'      and downgraded_at is not null)
  )
);

-- 피드 타임라인 (가장 빈번한 조회)
create index idx_entries_feed
  on public.data_entries (couple_id, captured_at desc nulls last)
  where deleted_at is null;

create index idx_entries_date_stop on public.data_entries (date_stop_id)
  where deleted_at is null;

-- 보관 정책 배치: 3개월 초과 원본 탐색
create index idx_entries_retention
  on public.data_entries (captured_at)
  where resolution_tier = 'original' and deleted_at is null;

-- 탈퇴자 파생 데이터 판정
create index idx_entries_author on public.data_entries (author_id)
  where deleted_at is null;

create index idx_entries_hashtags on public.data_entries using gin (hashtags);
create index idx_entries_ai_tags  on public.data_entries using gin (ai_tags);

create trigger tg_data_entries_updated
  before update on public.data_entries
  for each row execute function public.tg_set_updated_at();

comment on column public.data_entries.captured_at is
  '무료 티어 3개월 보관 정책의 기준일. 업로드일이 아니라 촬영일이다.';
comment on column public.data_entries.access_locked is
  '무료 티어에서 3개월 초과 시 true. 목록에는 보이되 열람은 차단. 삭제하지 않고 잠글 뿐이다.';
```

---

## 7. 채팅 탭

### 7-1. `messages`

채팅은 유저에게는 프라이빗 SNS이자, 기획 관점에서는 연애 온도·다정한 말들·매치 리포트의 **원재료 파이프**다.

```sql
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id)  on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete restrict,

  body            text,
  media_path      text,

  sent_at         timestamptz not null default now(),
  read_at         timestamptz,

  -- AI 태깅 (배치 처리). 다정한 말들 선별 + 연애 온도 산출 입력
  warmth_score    numeric(4, 3) check (warmth_score between 0 and 1),
  sentiment       jsonb,
  analyzed_at     timestamptz,

  -- 클라이언트 생성 ID: 오프라인 큐잉 후 재전송 시 중복 방지
  client_msg_id   uuid,

  deleted_at      timestamptz,

  constraint chk_message_payload check (body is not null or media_path is not null)
);

create index idx_messages_thread
  on public.messages (couple_id, sent_at desc)
  where deleted_at is null;

-- 다정한 말들 선별용
create index idx_messages_warmth
  on public.messages (couple_id, warmth_score desc, sent_at desc)
  where deleted_at is null and warmth_score is not null;

-- 미분석 메시지 배치 처리용
create index idx_messages_unanalyzed
  on public.messages (sent_at)
  where analyzed_at is null and deleted_at is null;

create index idx_messages_sender on public.messages (sender_id)
  where deleted_at is null;

create unique index uq_messages_client_id
  on public.messages (couple_id, client_msg_id)
  where client_msg_id is not null;

comment on column public.messages.client_msg_id is
  '오프라인 큐잉 → 네트워크 복구 시 재전송에서 중복 삽입을 막는 멱등 키.';
comment on column public.messages.warmth_score is
  '다정함 점수. 다정한 말들 코너의 선별 기준이자 연애 DNA 채팅 변동분의 입력.';
```

> **규모 참고**: 메시지는 증가 속도가 가장 빠른 테이블이다. MVP에서는 단일 테이블로 충분하나, 커플당 수십만 건 규모가 되면 `sent_at` 기준 range 파티셔닝을 검토한다.

### 7-2. `stories`

24시간 후 동작이 **사진 앱 연동 여부에 따라 갈린다**.

```sql
create table public.stories (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id)  on delete cascade,
  author_id           uuid not null references public.profiles(id) on delete restrict,

  media_path          text not null,
  caption             text,

  created_at          timestamptz not null default now(),
  expires_at          timestamptz not null,               -- created_at + 24h

  -- 만료 처리 결과
  resolved_at         timestamptz,
  archived_entry_id   uuid references public.data_entries(id) on delete set null,
  resolution          text check (resolution in ('archived', 'discarded')),

  constraint chk_story_expiry     check (expires_at > created_at),
  constraint chk_story_resolution check (
    (resolved_at is null and resolution is null) or
    (resolved_at is not null and resolution is not null)
  )
);

create index idx_stories_active
  on public.stories (couple_id, created_at desc)
  where resolved_at is null;

-- 만료 배치용
create index idx_stories_expiring
  on public.stories (expires_at)
  where resolved_at is null;

comment on column public.stories.resolution is
  'archived = 사진앱 미연동 → 아카이브로 편입 / discarded = 연동됨 → 소멸(원본이 사진앱에 있고 피드가 자동 인식하므로 중복 방지).';
```

---

## 8. 연애 온도 · 연애리그 · 연애 DNA

### 8-1. `daily_temperature` — 메인 탭 지표

```sql
create table public.daily_temperature (
  couple_id     uuid not null references public.couples(id) on delete cascade,
  date_on       date not null,

  temperature   numeric(4, 1) not null default 36.5
                  check (temperature between 0 and 100),
  factors       jsonb not null default '{}'::jsonb,   -- 대화량/응답속도/활동빈도 등 산출 근거

  computed_at   timestamptz not null default now(),

  primary key (couple_id, date_on)
);

create index idx_temperature_recent on public.daily_temperature (couple_id, date_on desc);

comment on table public.daily_temperature is
  '일 단위 배치(자정 Edge Function)로만 갱신된다. 앱은 읽기 전용 — 실시간 계산 금지.';
comment on column public.daily_temperature.temperature is
  '미연결 커플은 36.5 고정. 데이터 없는 평온한 기본 체온이라는 의미.';
comment on column public.daily_temperature.factors is
  '산출 근거 + 계수 버전. baselineTemperature / activityDelta / 활동 원재료 / coeffVersion을 함께 기록한다. 이 테이블에는 engine_version 컬럼이 없으므로 버전을 factors 안에 넣는다(stat_snapshots와 방식이 다름). 버전 기록 없는 산출은 허용하지 않는다 — 발행물에 실린 값은 재현 가능해야 한다. 계산 규격은 MASTER Part 10-7.';
```

### 8-2. `stat_snapshots` — 연애리그 6각 스탯 시계열

```sql
create table public.stat_snapshots (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id)  on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,

  period_type     stat_period_type not null,
  period_start    date not null,
  period_end      date not null,

  -- 6각 스탯 (0~100)
  pus             smallint not null check (pus between 0 and 100),  -- 연애 추진력
  emp             smallint not null check (emp between 0 and 100),  -- 감정 공감력
  att             smallint not null check (att between 0 and 100),  -- 질투·집착력
  def             smallint not null check (def between 0 and 100),  -- 멘탈 회복력
  tac             smallint not null check (tac between 0 and 100),  -- 밀당 지능
  rea             smallint not null check (rea between 0 and 100),  -- 현실 타협력

  -- OVR (120점 만점, 규준집단 백분위 매핑 = 상대평가 유지)
  ovr             smallint not null check (ovr between 0 and 120),
  ovr_percentile  numeric(5, 2) check (ovr_percentile between 0 and 100),
  position_code   text,                                  -- 연애 포지션 (표시용 라벨. OVR 계산에 미관여 — MASTER Part 10-8-2. 네이밍 확정까지 null)

  -- 월간판 "능력치 배분표"용: 각 스탯의 입력별 기여도
  inputs          jsonb not null default '{}'::jsonb,
  -- 전기 대비 증감 (주간판 ▲▼ 표시 / 월간판 변동 해설 근거)
  delta           jsonb not null default '{}'::jsonb,

  -- engine_version = 엔진 코드 버전. 규준집단 버전은 inputs.normVersion에 별도 기록한다.
  -- 엔진 코드가 그대로인 채 규준집단만 자사 데이터로 교체되는 상황이 예정돼 있어 독립적으로 변한다.
  -- 규준 산출 규격은 MASTER Part 10-8-1·10-8-3.
  engine_version  text not null,
  computed_at     timestamptz not null default now(),

  unique (user_id, period_type, period_start),
  constraint chk_stat_period check (period_end >= period_start)
);

create index idx_stats_timeline
  on public.stat_snapshots (couple_id, period_type, period_start desc);

comment on table public.stat_snapshots is
  '연애리그 스탯 시계열. 월간판의 "왜 스탯이 변했나" 해설은 이 테이블의 delta/inputs만으로 생성된다.';
comment on column public.stat_snapshots.ovr_percentile is
  '연애리그는 규준집단 상대평가를 유지한다(게임적 재미). 연애 DNA만 절대평가.';
```

### 8-3. `match_reports` — 주간 매치 리포트 11항목

```sql
create table public.match_reports (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id) on delete cascade,

  period_start    date not null,
  period_end      date not null,

  -- 11개 항목 (점유율/유효슈팅/패스성공률/파울/옐로카드/스코어/교체/극장골/VAR/어시스트/오프사이드)
  metrics         jsonb not null,
  -- 실측 채팅 데이터로 계산된 항목과 성격 추정 항목의 구분
  measured_keys   text[] not null default '{}',

  engine_version  text not null,
  computed_at     timestamptz not null default now(),

  unique (couple_id, period_start),
  constraint chk_match_period check (period_end >= period_start)
);

create index idx_match_reports_timeline
  on public.match_reports (couple_id, period_start desc);

comment on column public.match_reports.measured_keys is
  '실제 채팅 로그로 산출된 항목 키 목록(점유율·티키타카·어시스트 등). 나머지는 성격 벡터 추정치.';
```

### 8-4. `dna_scores` — 연애 DNA 일치율 이력

```sql
create table public.dna_scores (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id) on delete cascade,

  period_month    date not null,                          -- 해당 월 1일

  -- 성격 기반 고정 기저 + 채팅 변동분
  base_score      numeric(5, 2) not null check (base_score  between 50 and 100),
  chat_delta      numeric(5, 2) not null default 0,
  total_score     numeric(5, 2) not null check (total_score between 50 and 100),

  breakdown       jsonb not null default '{}'::jsonb,     -- 빅5/스턴버그/애착 축별 기여
  chat_factors    jsonb not null default '{}'::jsonb,     -- 다정 발화 비율, 왕복 자연스러움 등

  engine_version  text not null,
  computed_at     timestamptz not null default now(),

  unique (couple_id, period_month)
);

create index idx_dna_scores_timeline on public.dna_scores (couple_id, period_month desc);

comment on table public.dna_scores is
  '절대평가. 규준집단 백분위를 사용하지 않는다 — 다른 커플과 비교하는 순간 관계가 경쟁이 되기 때문.';
comment on column public.dna_scores.chat_factors is
  '양이 아닌 질 중심. 단순 메시지 수는 가중치를 낮게 두어 도배로 점수를 올리지 못하게 한다.';
comment on column public.dna_scores.breakdown is
  '축별 기여 + 계수 버전. coeffVersion 키에 base_score/chat_delta 계수 세트의 버전을 함께 기록한다(engine_version은 코드 버전 — 엔진이 그대로인 채 계수만 바뀌는 상황이 예정돼 있어 독립). 계수는 app_config에서 읽고 호출부가 주입한다. 월간 발행물이므로 버전 기록 없는 산출은 허용하지 않는다. 산출 규격은 MASTER Part 17-2.';
```

---

## 9. 매거진

### 9-1. `issues` — 발행물

```sql
create table public.issues (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,

  issue_type          issue_type not null,
  issue_number        integer not null check (issue_number > 0),

  title               text,
  cover_path          text,                               -- 자동 생성 표지

  period_start        date not null,
  period_end          date not null,

  -- 이중 렌더링 프로필
  pdf_digital_path    text,                               -- 약 150DPI, 앱 열람용
  pdf_print_path      text,                               -- 300DPI+, 앱 접근 불가
  page_count          smallint,

  is_trial            boolean not null default false,     -- 첫 호 무료 체험
  published_at        timestamptz,

  -- 압축 시뮬레이션 추적 (MVP: 1일 = 1주차)
  publish_mode        text not null default 'production'
                        check (publish_mode in ('compressed', 'production')),

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  unique (couple_id, issue_type, issue_number),
  constraint chk_issue_period check (period_end >= period_start)
);

create index idx_issues_shelf
  on public.issues (couple_id, published_at desc nulls last)
  where published_at is not null;

create trigger tg_issues_updated
  before update on public.issues
  for each row execute function public.tg_set_updated_at();

comment on column public.issues.pdf_print_path is
  '인쇄용 300DPI+ PDF. RLS/Storage 정책으로 클라이언트 접근을 차단한다. 실물 구독의 가치를 보호하기 위한 조치.';
comment on column public.issues.publish_mode is
  'compressed = MVP 검증 모드(하루를 한 주차로 취급). 발행 트리거 config와 연동된다.';
```

### 9-2. `corners` — 코너 (내용 스냅샷 보관)

```sql
create table public.corners (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,
  issue_id            uuid references public.issues(id) on delete set null,

  corner_type         corner_type not null,
  seq                 smallint,                           -- 지면 순서

  period_start        date not null,
  period_end          date not null,

  -- ★ 렌더링에 필요한 모든 값을 복사해 담는다 (참조 아님).
  --   원본이 삭제되어도 발행 매거진이 깨지지 않게 하기 위한 핵심 설계.
  content             jsonb not null default '{}'::jsonb,

  -- 감사·표시용 참고 배열 (FK 아님. 원본 삭제 시 dangling 허용)
  source_entry_ids    uuid[] not null default '{}',
  source_message_ids  uuid[] not null default '{}',
  source_date_ids     uuid[] not null default '{}',

  status              corner_status not null default 'pending',
  skip_reason         text,                               -- 예: 다정한 발화 없음 → 스킵
  generation_attempts smallint not null default 0,
  last_error          text,

  engine_version      text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint chk_corner_period check (period_end >= period_start),
  constraint chk_corner_ready  check (status <> 'ready' or content <> '{}'::jsonb)
);

create index idx_corners_issue on public.corners (issue_id, seq);
create index idx_corners_lookup
  on public.corners (couple_id, corner_type, period_start desc);
create index idx_corners_pipeline
  on public.corners (status, created_at)
  where status in ('pending', 'generating', 'failed');

create trigger tg_corners_updated
  before update on public.corners
  for each row execute function public.tg_set_updated_at();

comment on column public.corners.content is
  '원본 스냅샷. "탈퇴자 파생 데이터는 삭제하되 발행 매거진은 보존"이라는 정책은 이 스냅샷 구조 위에서만 성립한다.';
comment on column public.corners.skip_reason is
  '데이터가 없으면 억지로 만들지 않는다. 다정한 말들은 스킵, 이달의 우리는 분량 축소.';
```

### 9-3. `app_config` — 전역 설정

```sql
create table public.app_config (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_at  timestamptz not null default now()
);

create trigger tg_app_config_updated
  before update on public.app_config
  for each row execute function public.tg_set_updated_at();

-- 초기값
insert into public.app_config (key, value, description) values
  ('publish',
   '{"mode":"compressed","compressionRatio":1,"dailyTrigger":"daily","weeklyTrigger":"daily","monthlyTrigger":"every_5_issues"}'::jsonb,
   'MVP 압축 시뮬레이션. 정식 전환 시 mode=production, weeklyTrigger=weekly, monthlyTrigger=monthly'),
  ('pdf_profiles',
   '{"digital":{"dpi":150,"scale":1.5},"print":{"dpi":300,"scale":3,"bleedMm":3}}'::jsonb,
   '이중 렌더링 프로필'),
  ('retention',
   '{"freeTierMonths":3,"lowResMaxEdgePx":1280,"lowResQuality":70}'::jsonb,
   '무료 티어 보관 정책 — 삭제가 아니라 저해상도 전환 + 열람 잠금'),
  ('map_provider', '"kakao"'::jsonb, '난항 시 google로 교체'),
  ('llm_provider', '{"provider":"tbd","model":"tbd"}'::jsonb, '선정 예정');
```

---

## 9-B. Phase 2 확장 코너

> MASTER Part 17-6(우리 사이 인터뷰), 17-8(특별 게스트) 대응.
> MVP 범위 밖이므로 착수 시점의 다음 번호로 적용한다(§13).

### 9-B-1. `interview_questions` — 고정 질문 풀

```sql
create table public.interview_questions (
  id          uuid primary key default gen_random_uuid(),
  category    text not null check (category in ('taste', 'observation', 'relation')),
  text        text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create index idx_interview_questions_active
  on public.interview_questions (category)
  where active;
```

참조 데이터. Q4(AI 생성)는 여기 저장하지 않는다.

### 9-B-2. `interview_rounds` — 주차별 회차

```sql
create table public.interview_rounds (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,

  period_start        date not null,
  period_end          date not null,

  question_ids        uuid[] not null,        -- 고정 풀 3개 참조
  generated_question  jsonb,                  -- Q4: {text, basis, source_ref}. nullable

  status              interview_status not null default 'open',
  opened_at           timestamptz not null default now(),
  completed_at        timestamptz,

  unique (couple_id, period_start),
  constraint chk_interview_period check (period_end >= period_start),
  constraint chk_question_count   check (array_length(question_ids, 1) = 3)
);

create index idx_interview_rounds_timeline
  on public.interview_rounds (couple_id, period_start desc);

comment on column public.interview_rounds.generated_question is
  'Q4(AI 맞춤 생성). 커플·주차마다 다르므로 질문 뱅크가 아니라 회차에 직접 저장한다.
   그 주 데이터가 부족하면 null — 3문항으로 발행된다.';
```

### 9-B-3. `interview_answers` — 응답

```sql
create table public.interview_answers (
  id                        uuid primary key default gen_random_uuid(),
  round_id                  uuid not null references public.interview_rounds(id) on delete cascade,
  couple_id                 uuid not null references public.couples(id) on delete cascade,  -- RLS용
  user_id                   uuid not null references public.profiles(id) on delete cascade,

  question_ref              text not null,    -- 'q1'|'q2'|'q3'|'q4'

  own_answer                text not null,
  predicted_partner_answer  text not null,

  answered_at               timestamptz not null default now(),

  unique (round_id, user_id, question_ref)
);

create index idx_interview_answers_round on public.interview_answers (round_id, user_id);

comment on column public.interview_answers.predicted_partner_answer is
  '"상대는 뭐라고 답했을까" 예측. 이 컬럼이 이 코너의 핵심이며 일반 Q&A와 구조가 다른 지점이다.';
```

> **공개 조건**: 양쪽이 모든 문항을 완료해야 서로의 답을 볼 수 있다. 먼저 본 쪽이 답을 맞춰갈 수 있기 때문. 애플리케이션 레벨에서 `status = 'complete'` 판정 후 노출한다.

### 9-B-4. `guest_invites` — 특별 게스트 링크

> 2026-12-23: 새 꼴(진술 문장)의 칸과 답 표는 §9-J.

```sql
create table public.guest_invites (
  id               uuid primary key default gen_random_uuid(),
  couple_id        uuid not null references public.couples(id) on delete cascade,

  token            text not null unique
                     check (token ~ '^[A-Za-z0-9_-]{16,64}$'),

  milestone_type   milestone_type not null,
  milestone_date   date not null,

  question_ids     uuid[] not null,          -- 고정 2개
  custom_question  text,                     -- 커플 작성 1개

  expires_at       timestamptz not null,
  max_responses    smallint not null default 10 check (max_responses between 1 and 50),
  revoked_at       timestamptz,

  created_by       uuid not null references public.profiles(id),
  created_at       timestamptz not null default now(),

  constraint chk_guest_expiry check (expires_at > created_at)
);

create index idx_guest_invites_token
  on public.guest_invites (token)
  where revoked_at is null;

create index idx_guest_invites_couple
  on public.guest_invites (couple_id, created_at desc);

comment on column public.guest_invites.revoked_at is
  '커플이 언제든 즉시 무효화할 수 있다. 링크가 의도치 않은 곳으로 퍼졌을 때 유일한 대응 수단.';
```

### 9-B-5. `guest_responses` — 외부인 답변

```sql
create table public.guest_responses (
  id             uuid primary key default gen_random_uuid(),
  invite_id      uuid not null references public.guest_invites(id) on delete cascade,
  couple_id      uuid not null references public.couples(id) on delete cascade,  -- RLS용

  question_ref   text not null,             -- 'q1'|'q2'|'custom'

  nickname       text not null check (char_length(nickname) between 1 and 20),
  answer_text    text not null check (char_length(answer_text) between 1 and 500),

  ai_filtered    boolean not null default false,   -- 1차 필터 제외 여부

  approved_by_a  boolean not null default false,
  approved_by_b  boolean not null default false,

  responded_at   timestamptz not null default now()
);

create index idx_guest_responses_invite on public.guest_responses (invite_id);

create index idx_guest_responses_publishable
  on public.guest_responses (couple_id)
  where approved_by_a and approved_by_b and not ai_filtered;

comment on table public.guest_responses is
  '앱에서는 전체 목록을 볼 수 있고, 지면에는 양쪽이 모두 승인한 답변만 실린다.
   기본값 미승인 — 아무것도 안 하면 게재되지 않는다.';
comment on column public.guest_responses.approved_by_a is
  '양쪽 동의를 요구하는 이유: 한 사람은 괜찮은데 다른 사람은 불편한 답변이 있을 수 있다.
   한쪽만 승인하면 상대의 불편을 대신 판단하는 셈이 된다.';
```

### 9-B-6. RLS

```sql
alter table public.interview_questions enable row level security;
alter table public.interview_rounds    enable row level security;
alter table public.interview_answers   enable row level security;
alter table public.guest_invites       enable row level security;
alter table public.guest_responses     enable row level security;

-- 질문 풀: 전체 읽기
create policy interview_questions_select on public.interview_questions
  for select to authenticated using (active);

create policy interview_rounds_select on public.interview_rounds
  for select to authenticated using (public.is_couple_member(couple_id));

create policy interview_answers_all on public.interview_answers
  for all to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id) and user_id = auth.uid());

create policy guest_invites_all on public.guest_invites
  for all to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id) and created_by = auth.uid());

create policy guest_responses_select on public.guest_responses
  for select to authenticated using (public.is_couple_member(couple_id));

create policy guest_responses_update on public.guest_responses
  for update to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));
```

> ⚠️ **`guest_responses`의 INSERT는 인증되지 않은 외부인이 수행한다.** 클라이언트 RLS로 처리할 수 없으므로 **Edge Function이 `service_role`로 삽입**한다. 그 함수가 토큰 유효성·만료·응답 수 상한을 검증한다.

### 9-B-7. 미해결 — 외부인 응답 웹 페이지

특별 게스트는 **앱 밖에 웹 페이지가 필요하다.** 링크를 받은 사람이 앱 설치 없이 답변하는 화면이다. Supabase Edge Function 서빙 또는 별도 호스팅이 필요하며, Phase 2 확장 시점에 결정한다.

---

## 9-C. 앱 UI 테마 (마이그레이션 021)

> **정의 확정, 미적용.** 근거는 MASTER Part 9-7(결정 7·8·9·11)이며, 이 절이
> `db-architect`의 유일한 근거다. 앞 절들의 `create table`은 적용된 001~020을
> 나타내므로 **고치지 않고, 021은 `alter`로 얹는다.**

### 9-C-1. 테마 식별자

```
'basic' · 'hip' · 'neon' · 'lovely' · 'night' · 'ondol'
```

| 키 | 표시명 |
|---|---|
| `basic` | 기본 |
| `hip` | 힙 |
| `neon` | 네온핑크 |
| `lovely` | 러블리 |
| `night` | 야간 |
| `ondol` | 온돌 |

**근거: 발행물 조판기가 이미 이 키로 산출물을 낸다** — `ONDOLOG_Corners_{hip,lovely,neon,night,ondol}_digital.pdf`,
기본은 접미사 없음. 디자인 세션의 `build_themes.py` 키와 다르면 그쪽을 따르고 이 절을 고친다.

**ENUM이 아니라 `text` + `check`로 둔다.** 테마 추가가 `alter type ... add value`보다 가볍고,
`add value`는 트랜잭션 안에서 쓸 수 없는 제약이 있다.

### 9-C-2. 컬럼

```sql
-- 다음 호에 적용될 테마. 구독 만료 시 'basic'으로 되돌린다(MASTER 9-7-3).
alter table public.couples
  add column magazine_theme text not null default 'basic'
    check (magazine_theme in ('basic','hip','neon','lovely','night','ondol'));

-- 발행 시점 고정값. 불변(아래 트리거).
alter table public.issues
  add column theme text not null default 'basic'
    check (theme in ('basic','hip','neon','lovely','night','ondol'));

-- 대표 사진 평균색. 기기에서 계산, 사진 없는 날은 null.
alter table public.dates
  add column sky_color text
    check (sky_color is null or sky_color ~ '^#[0-9A-Fa-f]{6}$');
```

**기존 발행 행은 `'basic'`으로 채워진다** — `default`가 그 값이다. 테마 기능 이전의 발행물이므로
사실과 맞는다.

**`sky_color`는 절대 규칙 1과 무관하다.** 얼굴 특징이 아니라 평균색이며 기기에서 계산한다.
**원본 사진이나 특징 데이터를 함께 보내지 않는다.**

> ⚠️ **디자인 문서의 `date_records`는 이 저장소에 없다.** 데이트 테이블은 `public.dates`(006)다.
> 디자인 산출물에 `date_records.sky_color`로 적힌 것은 **`dates.sky_color`**를 뜻한다.

### 9-C-3. `issues.theme` 불변 트리거

```sql
create or replace function public.fn_issues_theme_immutable()
returns trigger language plpgsql as $$
begin
  if old.published_at is not null and new.theme is distinct from old.theme then
    raise exception 'issues.theme은 발행 후 바꿀 수 없다 (issue %)', old.id;
  end if;
  return new;
end;
$$;

create trigger tg_issues_theme_immutable
  before update on public.issues
  for each row execute function public.fn_issues_theme_immutable();
```

**문서 규칙으로만 두지 않는다.** 발행이 되돌릴 수 없다는 것이 제품의 핵심 감각이고(결정 2),
`issues.theme`는 과거 호의 재현성을 지키는 값이다. 규칙이 코드에만 있으면 운영자의 수동
UPDATE 하나로 깨진다.

**발행 전(`published_at is null`)에는 바뀔 수 있다.** ~~제작 현황에서 테마를 고르는 것이 그 구간이다.~~
**(r52 정정, D4)** 유저가 고른 테마는 **`couples.magazine_theme` 한 곳에만** 저장한다. 제작 현황의
선택도 그 컬럼에 쓴다. 초안의 `issues.theme`는 의미가 없고, 발행 순간 §9-C-7 트리거가 채운다.
두 곳에 저장하면 발행 트리거가 초안 값을 덮어써 유저가 고른 값과 결과가 갈린다.

### 9-C-4. `issues_public` 뷰 재생성

```sql
create or replace view public.issues_public
with (security_invoker = true) as
select
  id, couple_id, issue_type, issue_number, title, cover_path,
  period_start, period_end,
  pdf_digital_path,
  page_count, is_trial, published_at, created_at,
  theme
from public.issues;
```

**뷰가 명시 컬럼 목록이라 `theme`를 추가해도 자동으로 노출되지 않는다.** 속표지가 발행물 팔레트를
쓰고, 제작 현황 하단 "러블리에서 변경됨" 행이 이력을 보여주려면 앱이 알아야 한다.

**새 컬럼은 목록 끝에 둔다.** `create or replace view`는 기존 컬럼의 순서·이름을 바꿀 수 없다.
`pdf_print_path`는 여전히 제외한다.

### 9-C-5. `pdf_profiles` 정리

```sql
update public.app_config
set value = '{"digital":{"dpi":150},"print":{"dpi":300,"bleedMm":3}}'::jsonb
where key = 'pdf_profiles';
```

**`scale`만 제거한다. 색공간 키는 넣지 않는다.**

`scale`을 없애는 이유는 **Chromium이 텍스트를 벡터로 출력해 결과물이 바뀌지 않기 때문**이다
(MASTER 9-7-1, 결정 11). 같은 이유로 **색공간 키도 지금 넣지 않는다** — Chromium의 PDF 출력은
RGB이며 CMYK를 낼 수 없다. `"colorSpace":"CMYK"`를 적어도 렌더러가 무시하면 **`scale`과 똑같은
함정**, 즉 조정했다고 믿는 사람이 생기는 키가 된다. 색공간은 **실물 인쇄 파트너와 변환 단계가
정해질 때** 그 단계가 실제로 소비하는 형태로 추가한다.

`dpi`는 유지한다. 다만 **파이프라인이 사진 리샘플링 기준으로 실제로 소비하는지 Phase 8에서
확인한다.** 소비하지 않으면 같은 이유로 제거 대상이다.

### 9-C-6. 트리거 실증 방법 (확정)

**임시 테이블에 같은 함수를 걸어 실증한다.** 원격 `issues`가 0행이라 실제 테이블로는 작용 대상이
없고, 픽스처를 만들려면 `auth.users → profiles → couples → issues` 연쇄 삽입이 필요하다.

```sql
create temp table t_issues (like public.issues including defaults);
create trigger tg_t before update on t_issues
  for each row execute function public.fn_issues_theme_immutable();

insert into t_issues (id, couple_id, issue_type, issue_number, period_start, period_end, published_at)
values (gen_random_uuid(), gen_random_uuid(), 'monthly', 1, current_date, current_date, now()),
       (gen_random_uuid(), gen_random_uuid(), 'monthly', 2, current_date, current_date, null);

update t_issues set theme = 'lovely' where issue_number = 2;  -- 통과해야 한다
update t_issues set theme = 'lovely' where issue_number = 1;  -- 예외여야 한다
```

**원격 `auth.users`를 건드리지 않고, 실행 도구의 트랜잭션 의미론에도 기대지 않는다.** 롤백 방식은
SQL 실행기가 문장마다 자동 커밋하면 픽스처가 원격에 남는다. 임시 테이블은 세션이 끝나면 사라진다.

**함수 로직 실증 + 실제 바인딩 존재 확인 = 완결이다.** 바인딩(`BEFORE UPDATE`, 활성)은 이미
확인됐으므로, 남은 것은 함수가 실제로 막는지이며 이 방법이 그것을 본다. 외래키는 `like`가
복제하지 않으므로 연쇄 삽입이 필요 없다.

**이 SQL을 저장소에 남긴다** — 재현 가능해야 한다.

### 9-C-7. 미적용 — 발행 시 테마 복사 (Phase 7 발행 묶음)

> **전체 DDL은 §9-D-4가 원본이다 (r52).** 아래는 결정의 근거로 남긴다.

**`published_at`이 null에서 값으로 바뀌는 UPDATE에서 `theme`를 `couples.magazine_theme`로 채운다.
DB 트리거로 둔다.**

```sql
-- 발행 전이는 한 문장 안에서 원자적으로
if old.published_at is null and new.published_at is not null then
  new.theme := (select magazine_theme from public.couples where id = new.couple_id);
end if;
```

**앱 코드가 아니라 트리거인 이유** — 불변 트리거와 같다. 누가 발행하든 스냅샷이 보장돼야 하고,
발행 경로가 둘 이상이 되면 한쪽이 복사를 빠뜨린다. 불변 트리거는 `old.published_at is not null`만
검사하므로 발행 전이 행에서는 통과하고, 이 트리거가 값을 채운다.

**구독 만료 판단은 여기 없다.** 만료 시 `magazine_theme`가 이미 `'basic'`으로 되돌려져 있으므로
(MASTER 9-7-3) 발행 시점에는 그 값을 복사하기만 한다.

**적용 시점: Phase 7 발행 파이프라인과 같은 마이그레이션.** 지금은 발행 코드가 없어 트리거가
작용할 경로가 없다. `corners.skip_reason` CHECK 제약과 한 묶음으로 둔다.

### 9-C-8. 미적용 — 테마 잠금의 DB 강제 (Phase 9)

**`couples_update` RLS가 열려 있어 무료 유저가 API로 `magazine_theme`를 직접 `'lovely'`로 바꿀 수
있다.** 앱 화면의 잠금은 우회된다. **알려진 구멍이다.**

**지금 막지 않는다.** 결제(Phase 9)가 없어 "구독자"라는 개념이 DB에 없고, 지금 강제하면 테마 선택
화면의 개발·검증이 막힌다.

**Phase 9 완료 기준에 넣는다.** `magazine_theme` 컬럼에 대한 직접 UPDATE를 회수하고, 구독 자격을
확인하는 `security definer` 함수로만 쓰게 한다. **Phase 9 완료 전에는 공개 배포하지 않는다** — 이
구멍이 열린 채 출시되면 유료 기능이 무료가 된다.

---

## 9-D. 발행 경로 (마이그레이션 022, 2026-10-11 원격 적용 — MASTER §17-0-10)

**한 마이그레이션으로 묶는다.** 번호는 예약하지 않으며 만들 때의 다음 번호를 쓴다. `db-architect`가
이 절만 근거로 작성하고, 적용은 사람이 확인한 뒤에 한다.

**적용 전 확인 (기록이 아니라 관문).** 아래 CHECK를 걸기 전에 위반 행이 0인지 본다.

```sql
select count(*) from public.corners
 where skip_reason is not null
   and skip_reason not in ('insufficient_input','generation_failed','schema_invalid','forbidden_content');
-- 0 이어야 한다
select count(*) from public.corners where generation_attempts not between 0 and 3;
-- 0 이어야 한다
```

### 9-D-1. `issues` — 번호는 발행할 때, 초안은 기간당 하나

```sql
alter table public.issues alter column issue_number drop not null;

alter table public.issues add constraint chk_issue_number_published
  check (published_at is null or issue_number is not null);

alter table public.issues add constraint uq_issues_period
  unique (couple_id, issue_type, period_start);
```

**초안에는 번호가 없다.** 확인하지 않은 초안이 서재 번호에 구멍을 만들지 않게 한다. 기존
`unique (couple_id, issue_type, issue_number)`는 null을 여럿 허용하므로 그대로 둔다.
**`uq_issues_period`가 P0의 멱등성을 보장한다** — 스케줄이 두 번 돌아도 같은 기간 초안은 하나다.

### 9-D-2. 배치 추적 · 사용량

```sql
create table public.corner_batches (
  id                 uuid primary key default gen_random_uuid(),
  provider_batch_id  text not null unique,
  status             text not null default 'in_progress'
                       check (status in ('in_progress', 'ended')),
  request_count      integer not null check (request_count > 0),
  submitted_at       timestamptz not null default now(),
  ended_at           timestamptz
);

alter table public.corner_batches enable row level security;   -- 정책 없음 = service_role 전용

alter table public.corners
  add column batch_id  uuid references public.corner_batches(id) on delete set null,
  add column llm_usage jsonb;

create index idx_corners_batch on public.corners (batch_id) where batch_id is not null;

comment on column public.corners.llm_usage is
  '마지막 요청의 사용량(입력·출력·캐시 읽기·캐시 쓰기 토큰). 캐시 적중 실측과 usage_over 경보의 근거.';
```

**배치 요청의 `custom_id`는 `corners.id`다.** 결과는 요청 순서를 보장하지 않으므로 이 값으로만
짝짓는다. 제출에 실패한 배치는 행을 만들지 않는다(`provider_batch_id`가 없으므로).

### 9-D-3. `corners` — 실패 사유 CHECK, 요청 상한

```sql
alter table public.corners add constraint chk_corner_skip_reason
  check (skip_reason is null or skip_reason in
    ('insufficient_input', 'generation_failed', 'schema_invalid', 'forbidden_content'));

alter table public.corners add constraint chk_corner_attempts
  check (generation_attempts between 0 and 3);

comment on column public.corners.skip_reason is
  '실패 사유 4값(MASTER 17-0-5). insufficient_input이면 status=skipped, 나머지는 failed.';
comment on column public.corners.generation_attempts is
  '이 코너에 보낸 LLM 요청 수(누적, 라운드 포함). 상한 3은 제출 단계의 조건부 UPDATE와 이 CHECK가 강제한다.';
```

**제출 단계의 조건부 갱신** (예산의 단일 지점, MASTER §17-0-10-C):

```sql
update public.corners
   set generation_attempts = generation_attempts + 1, status = 'generating'
 where id = any($1) and generation_attempts < 3
returning id;
-- 돌려받은 id만 배치에 넣는다
```

### 9-D-4. 발행 시 테마 복사 트리거 (§9-C-7의 전체 DDL)

```sql
create or replace function public.fn_issues_theme_on_publish()
returns trigger language plpgsql as $$
begin
  if old.published_at is null and new.published_at is not null then
    new.theme := (select magazine_theme from public.couples where id = new.couple_id);
  end if;
  return new;
end;
$$;

create trigger tg_issues_theme_on_publish
  before update on public.issues
  for each row execute function public.fn_issues_theme_on_publish();
```

**불변 트리거와 충돌하지 않는다.** `tg_issues_theme_immutable`은 `old.published_at is not null`만
막는다. 발행 전이 행에서 `old.published_at`은 null이므로 통과하고, 이 트리거가 값을 채운다. 같은
시점의 BEFORE 트리거는 이름 순으로 돌고(`immutable` → `on_publish`), 순서가 바뀌어도 결과는 같다.

**실증은 §9-C-6과 같은 방식(임시 테이블)으로 한다.** 초안 행의 `published_at`을 채우면 `theme`가
그 커플의 `magazine_theme`가 되는지, 발행된 행의 `theme`를 바꾸면 예외인지 둘 다 본다.

### 9-D-5. 운영 경보

```sql
create table public.ops_alerts (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('couple_membership', 'usage_over', 'dissolution_failed')),
  couple_id    uuid references public.couples(id) on delete cascade,
  issue_id     uuid references public.issues(id)  on delete cascade,
  detail       jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);

create index idx_ops_alerts_open on public.ops_alerts (issue_id) where resolved_at is null;

alter table public.ops_alerts enable row level security;   -- 정책 없음 = service_role 전용

comment on column public.ops_alerts.detail is
  'ID만 담는다. 채팅 원문·이름·사진 경로를 넣지 않는다.';
```

(030) kind에 `dissolution_failed`를 더했다. 제약 이름은 `ops_alerts_kind_check`(drop constraint 뒤 같은 이름으로 다시 추가). 해제 실패의 detail 키는 `dissolution_id`, `sqlstate`, `constraint`, `message`(앞 120자) 네 개이며 `issue_id`는 null이다.

### 9-D-6. 발행 확정 함수

```sql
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
end;
$$;

revoke all on function public.fn_publish_issue(uuid) from public, anon, authenticated;
```

**`now()`는 트랜잭션 시작 시각이라 한 호 안의 모든 쓰기가 같은 시각을 갖는다.** `last_featured_at`과
`published_at`이 같아진다(MASTER §17-0-10-E).

**클라이언트가 직접 부르지 못한다.** 미디어 복제(Storage 작업)가 먼저 끝나야 하므로 발행 Edge
Function만 service_role로 부른다.

**`security invoker`가 맞다 (r53 확정).** 근거는 MASTER §17-0-10-E. definer로 바꾸지 않는다.

### 9-D-7. 초안 진행 상황 RPC

```sql
create or replace function public.fn_issue_progress()
returns table (
  issue_id     uuid,
  issue_type   issue_type,
  period_start date,
  period_end   date,
  corner_type  corner_type,
  status       corner_status,
  skip_reason  text
)
language sql
security definer
stable
set search_path = public
as $$
  select i.id, i.issue_type, i.period_start, i.period_end,
         c.corner_type, c.status, c.skip_reason
    from public.issues i
    join public.corners c on c.issue_id = i.id
   where i.published_at is null
     and public.is_couple_member(i.couple_id);
$$;

revoke all on function public.fn_issue_progress() from public, anon;
grant execute on function public.fn_issue_progress() to authenticated;
```

**`content`를 돌려주지 않는다.** `corners_select`(published만)는 그대로 둔다.

### 9-D-8. `magazine` 버킷 — 클라이언트 쓰기 없음

**`magazine` 버킷은 동결 산출물이다(MASTER 8-3).** 클라이언트에는 SELECT(커플 구성원)만 두고
INSERT·UPDATE·DELETE 정책을 두지 않는다. 쓰기는 발행 Edge Function(service_role)만 한다.
**015에 `magazine`의 구성원 INSERT 정책이 있으면 이 마이그레이션에서 지운다** — 있으면 유저가 발행물
경로에 파일을 올리거나 덮어쓸 수 있다. db-architect가 015를 읽어 확인한다.

### 9-D-9. 실증 방식 (r53 확정 → ROADMAP r13 개정)

> **ROADMAP r13 결정 R13-7로 개정됐다.** 원격 프로젝트 `ondolog`는 **개발용**이다. 시험 계정·시험 데이터를
> 쓸 수 있고, 이름에 `test`를 넣는다. 운영 프로젝트는 출시 준비(M4)에 새로 만든다. 아래 표의 A·B는 적용 직후에 이미
> 끝났다(`47b-`). **"전체(C)"와 미룬 테마 트리거 실증은 로컬 `supabase start` 대신 원격 개발 프로젝트에서
> 실제 발행으로 확인한다**(ROADMAP M2-e). 표는 이력으로 남긴다.

~~**원격에는 픽스처를 쓰지 않는다.** 원격 실제 행은 **읽기만** 한다.~~ (r13 폐기 — 개발 프로젝트에 한해)

| 대상 | 시점 | 방식 | 증명하는 것 |
|---|---|---|---|
| 테마 복사 트리거 | 적용 직후 | **진짜 `public.fn_issues_theme_on_publish`**를 `like public.issues` 임시 테이블에 건다(§9-C-6과 같음). `couple_id`는 **원격 `couples` 실제 행의 id를 읽어서** 쓴다. 초안 행의 `theme`를 그 커플의 `magazine_theme`와 **다른 값**으로 먼저 넣고 `published_at`을 채운다 → 커플 값으로 바뀌어야 한다. 이어 발행된 행의 `theme` 변경 → 예외 | 실제 함수가 실제 커플 값을 복사함 |
| 위 — 원격 `couples`가 0행일 때 | `48-` | C로 미룬다. **임시 `couples`를 만들어 함수 사본을 거는 방식은 쓰지 않는다** — 사본을 시험하는 것은 실제 함수의 증명이 아니다 | — |
| `fn_publish_issue` 논리 | 적용 직후 | A: 임시 테이블 + `pg_temp` 사본. **사본은 원격에 적용된 정의(`pg_get_functiondef`)에서 기계적 치환으로만 만든다** (r54 정정 — 022 파일보다 실제로 걸린 함수에 가깝다). 치환은 둘: ① `public.`→`pg_temp.` ② `SET search_path`의 `public`→`pg_temp`. **②가 안전장치다** — 사본은 쓰기를 하므로, 접두사 없는 이름이 하나라도 있으면 실제 `public` 테이블에 쓴다. 치환 명령을 스크립트에 남기고, 손으로 고친 사본은 금지 | 분기·번호·`is_trial`·`feature_count` 논리. **실제 함수의 증명은 아니다** |
| 권한·설정 | 적용 직후 | B: `has_function_privilege`(anon·authenticated 불가, service_role 가능), `pg_proc.prosecdef = false`, `proconfig`의 `search_path`, `magazine` 버킷 정책이 SELECT 하나만 남았는지 | 022가 의도대로 걸렸음 |
| 전체 | **`48-` 완료 기준** | C: **로컬 `supabase start`**(r56 확정 — 브랜치는 쓰지 않는다)에 전체 픽스처. 이번에 미룬 테마 트리거 실증(원격 `couples` 0행)도 여기서 한다. FK·RLS·동시 발행 잠금(같은 커플 두 호 동시 발행 → 번호 1·2) 포함 | 실제 함수의 증명 |

**발행 Edge Function을 유저에게 여는 것은 C 통과 뒤다.** (r13: C = ROADMAP M2-e. 동시 발행 잠금 확인 포함)

> **C 통과 (2026-10-22, `54-`).** 원격 개발 프로젝트에서 실제 `fn_publish_issue`·테마 복사 트리거로 확인했다 — 정상 발행(번호 1·`is_trial`·`theme` 복사·코너 published·`last_featured_at`/`feature_count`), 예외 5종(전후 행 동일), 같은 커플 두 호 동시 발행 → 번호 1·2, 발행된 호의 `theme` 변경 예외. 출력 원문은 `scripts/ops/out/m2e-*.txt`(추적 안 함).

**A의 확인 행 (r54).** "치환 뒤 남은 `public.` 수"는 치환으로 만들었으니 항상 0이라 아무것도 증명하지
않는다. 대신 둘을 본다: 사본 본문에 **5개 테이블(`issues`·`couples`·`ops_alerts`·`corners`·`dates`)이
모두 `pg_temp.`로** 나오는가, 사본의 `proconfig`가 **`search_path=pg_temp`**인가. 둘 중 하나라도
아니면 사본을 실행하지 않고 멈춘다.

### 9-D-10. 타입 재생성 기준 (r54)

022 적용 뒤 `src/types/database.ts`를 다시 만든다. **diff는 추가만 허용하며, 예외는 한 컬럼이다** —
**`issues.issue_number`의 `Row`·`Insert`·`Update` 세 곳**(r55 정정). NOT NULL을 지우면 생성 타입은
Row에서 `number | null`, Insert에서 필수 → 선택 + null 허용, Update에서 null 추가로 셋이 함께 바뀐다.
§9-D-1에서 의도한 한 가지 변경의 세 표면이다. r54는 Row만 적어 반드시 멈추는 규칙이었다.
이 밖에 기존 타입이 하나라도 바뀌면 멈추고 보고한다.

**예외 — CLI가 적는 메타데이터 (2026-10-24, ROADMAP R31-3).** `__InternalSupabase` 아래의 값(예: `PostgrestVersion`)은 원격 PostgREST 버전을 적은 것이지
우리 스키마가 아니다. 이 값만 바뀐 것은 "추가만" 판정에서 뺀다 — 바뀐 값을 완료 보고에 적기만 한다. 그 밖의 바뀐 타입은 여전히 멈춘다.
이 기준은 023 이후의 모든 재생성에 적용한다(마이그레이션 번호마다 "추가될 것"을 지시서에 적는다).

**생성 명령은 기존 `database.ts`를 만들 때 쓴 명령을 그대로 쓴다.** 찾지 못하면 재생성하지 않고
보고한다 — 플래그가 다르면 diff 전체가 달라져 위 판정을 할 수 없다. 이 변경 때문에 기존 코드에서 tsc 오류가 나면
**고치지 않고 위치를 보고한다** — 고치는 것은 `48-`의 범위다.



## 9-E. 본인 기록 삭제 (마이그레이션 023, 2026-10-24 원격 개발 적용 — MASTER 9-4 r68)

```sql
public.fn_delete_own_entry(p_entry_id uuid) returns boolean
  language plpgsql  security definer  set search_path = public
  -- 실행 권한: public·anon 회수, authenticated만
```

| 항목 | 규칙 |
|---|---|
| 확인 순서 | 로그인(아니면 `28000`) → 항목 존재, `for update`로 잠금(없으면 `P0002`) → `is_couple_member(couple_id)`(아니면 `42501`, "not a member of the couple") → `author_id = auth.uid()`(아니면 `42501`, "not uploaded by the caller") |
| 동작 | `data_entries.deleted_at = now()` — **소프트 삭제.** 저장소 원본 파일은 지우지 않는다(보관 정책 §11). DELETE 정책은 없다 |
| 멱등 | 이미 지운 항목은 아무것도 바꾸지 않고 `false`. 지웠으면 `true` |
| 종류 | `entry_type`으로 제한하지 않는다 — 본인 것이면 사진·메모·(출시 후) 그림·셋로그 모두 |
| 파생 칸 | 항목이 붙은 `dates` 행을 남은 항목으로 다시 계산한다. `photo_count` = 남은 사진 수 · `has_user_note` = 남은 **메모**가 있는가(그림은 E14와 함께 다시 본다) · `duration_minutes` = 그 날짜(KST)에 촬영 시각이 있는 사진이 둘 이상이면 첫·마지막 사이의 분, 아니면 null. 앱의 `deriveDateFields`와 같은 기준(실증에서 불일치 0건). 데이트 행은 지우지 않는다 |
| RLS | 바꾸지 않는다. SELECT 정책(`deleted_at is null`)이 지운 항목을 숨긴다 |
| 생성·발행 | 입력 조립은 `deleted_at`이 찬 항목을 넣지 않고, 발행 직전 원본 재확인은 그 항목을 없는 원본으로 본다(MASTER 17-0-10-D, ROADMAP R30-1) |

**알려진 차이 (M4-4에서 맞춘다).** 이 함수는 definer라 열람 잠금 항목도 세지만, 앱 계산은 사용자 권한이라 잠긴 항목을 세지 못한다. 지금은 잠금이 없어
결과가 같다. M4-4(무료 티어 잠금)의 완료 기준에 "두 계산의 잠금 처리 일치"를 넣는다.

**다음에 손댈 때 — 테이블 이름에 `public.` 접두사.** `search_path`를 고정했으므로 지금도 안전하지만, 022 `fn_publish_issue`처럼 본문의 테이블 이름에 스키마를 붙이는 것이 관례다. 이 함수를 다시 고치는 마이그레이션에서 함께 맞춘다(이것만을 위한 마이그레이션은 만들지 않는다).

**실증 (2026-10-24, 원격 개발).** 본인 삭제 성공·파생 칸 갱신·양쪽 조회에서 사라짐 / 상대 항목 거부 / 다른 커플 항목 거부 / 두 번째 호출 무변화 /
비로그인 거부(실행 권한 단계) / 없는 ID `P0002` / 메모 삭제 → `has_user_note` false / 사진 0장 → 데이트 행 유지. 권한: anon false · authenticated true · `prosecdef` true · `search_path` 고정 · DELETE 정책 0.

---

## 9-F. 커플 연결 (마이그레이션 026 — ROADMAP R40-2·3, `66-`)

**발견(`65-` 원격 실증).** 앱의 초대 코드 입력이 `couples`를 직접 UPDATE했다. Postgres는 UPDATE의 WHERE·RETURNING에 SELECT 정책을 적용하므로,
아직 구성원이 아닌 B에게 대기 행이 보이지 않아 **오류 없이 0행 갱신** — 사용자 권한으로는 연결이 한 번도 성립하지 않았다(기존 시험 커플은 `service_role`로 만들었다).
SELECT 정책을 넓혀 대기 행을 보이게 하면 모든 초대 코드가 노출되므로 그렇게 고치지 않는다.

**함께 찾은 구멍(PM 검토).** §10의 `couples_update`·`couples_insert`는 구성원이 **연결 칸을 마음대로** 쓸 수 있게 열려 있다 — `user_a`가 `user_b_id`에 아무 사용자를 넣고
`status = 'active'`로 바꾸거나, 처음부터 그렇게 INSERT할 수 있다(동의 없는 강제 연결). `subscription_tier`도 INSERT에서 정할 수 있다.

```sql
public.fn_connect_couple(p_invite_code text) returns uuid   -- 026 (66- 1부)
  language plpgsql  security definer  set search_path = ''
  -- 실행 권한: public·anon·service_role 회수, authenticated만 (§10-0 클라이언트 RPC)
```

| 항목 | 규칙 |
|---|---|
| 확인 순서 | 로그인(아니면 `28000`) → 코드 정규화(대문자·공백 제거) → `status = 'pending'`·`user_b_id is null`·만료 전(`invite_expires_at is null or invite_expires_at > now()` — **null은 만료 없음**, R41-2)인 행을 **`for update`로 잠금** → 없거나 만료·이미 사용 = **같은 오류 하나**(`P0002`, "invalid invite code" — 어느 경우인지 구분해 주지 않는다) → 자기 코드면 `22023`("own invite code") → 부르는 사람·초대한 사람 각각 **`active`·`dissolving` 커플에 속하면** `23505`("already in a couple") |
| 직렬화 | 두 사람의 `profiles` 행을 id 순서로 `for update` 잠근 뒤 위를 확인한다 — 같은 사람이 두 코드를 동시에 쓰는 경합을 막는다 |
| 동작 | 그 행에 `user_b_id = auth.uid()`, `status = 'active'`, `connected_at = now()`. **부르는 사람이 `user_a`인 다른 `pending` 행은 지운다**(아직 데이터가 붙지 않은 빈 초대 — 남기면 열/열 교차 이중 소속이 된다). 초대한 사람의 다른 `pending` 행은 고유 인덱스상 없다 |
| 반환 | 커플 id |
| 멱등 | 이미 이 사람이 `user_b`인 같은 코드의 `active` 행이면 그 id를 그대로 돌려준다(응답만 끊긴 재시도) |
| 테이블 이름 | 본문에 `public.` 접두사(9-E의 관례) |

**직접 쓰기 회수(같은 026).**

| 대상 | 바꾸는 것 |
|---|---|
| `couples` UPDATE | 테이블 단위 UPDATE를 회수하고 **앱이 실제로 쓰는 다섯 칸만 칸 단위로 부여** — `relationship_start_date`·`start_date_set_by`·`start_date_confirmed_by`·`nickname`·`reference_photo_path`(R41-2, `66-` 조사). **`user_a_id`·`user_b_id`·`status`·`connected_at`·`dissolved_at`·`invite_code`·`subscription_tier`는 클라이언트가 UPDATE하지 못한다.** `magazine_theme` 잠금은 M4-5 그대로(§9-C-8, 알려진 구멍) |
| `couples_update` 정책 | `(user_b_id is null and status = 'pending')` 가지를 지운다 — 연결은 함수만 한다 |
| `couples_insert` 정책 | `with check`에 `user_b_id is null and status = 'pending' and subscription_tier = 'free'`를 더한다(초대 발급만 허용) |

**실증(2부, 사용자 세션 — R40-5).** A 발급 → B 함수 호출 → `active`·`connected_at`·B의 다른 대기 행 삭제 / 자기 코드 `22023` / 없는 코드·만료·사용된 코드 같은 `P0002` / 이미 커플 `23505` / 재호출 같은 id / A가 직접 `user_b_id`·`status` UPDATE 거부 / `user_b_id`를 채운 INSERT 거부. 권한: anon false · authenticated true · service_role false · `prosecdef` true · `search_path` 고정. 보안 점검은 원문 JSON(R34-4).

---

## 9-G. 연결 해제 · 탈퇴 · 재검사 · 칸 단위 쓰기 (마이그레이션 027 — ROADMAP R42-6 · R43-1~6, `68-`)

**발견(PM 검토, R42-6).** ① `couple_dissolutions`의 INSERT·UPDATE가 클라이언트에 열려 있어 `purge_scheduled_at`(7일 유예)과 `executed_at`을 클라이언트가 정한다.
② `profiles_update`는 자기 행의 **모든 칸**을 연다(`deleted_at`·`purge_scheduled_at`·동의 시각·`birth_date`·`onboarding_step`). ③ 026 뒤 클라이언트는 `couples.status`를 못 써서 `dissolving`을 세울 길이 없다.
④ 재검사가 INSERT와 UPDATE 두 번으로 나뉘어 사이에서 끊기면 영구히 막힌다(`67-`).

**함수 (모두 `security definer` · `set search_path = ''` · 본문 `public.` 접두사 · 실행 권한 `authenticated`만, §10-0 클라이언트 RPC)** — 이름은 db-architect

| 함수 | 규칙 |
|---|---|
| 해제 요청 | 로그인 → 내 `active` 커플 잠금(없으면 `P0002`) → 이미 진행 중인 해제가 있으면 `23505` → `couple_dissolutions` INSERT(`initiated_by` = 나, **`purge_scheduled_at = now() + interval '7 days'` — 서버가 정한다**) → `couples.status = 'dissolving'`. 해제 id 반환 |
| 해제 취소 | 개시자만(`42501`) · `executed_at is null`·`cancelled_at is null`인 것만 → `cancelled_at = now()`, `couples.status = 'active'`. 멱등 |
| 탈퇴 요청 | 로그인 → `profiles.deleted_at = now()`, `purge_scheduled_at = now() + 7 days`. **커플이 `active`면 같은 트랜잭션에서 해제 요청**(사유 = 기존 enum의 탈퇴 값). 이미 요청됐으면 그대로 반환(멱등) |
| 탈퇴 취소 | 유예 중이면 `deleted_at`·`purge_scheduled_at`을 null로, 탈퇴로 생긴 해제가 있으면 함께 취소 |
| (027 확정) | **탈퇴로 생긴 해제(사유 `withdrawal`)는 해제 취소 함수로 되돌릴 수 없다**(`22023`) — 탈퇴 취소로만. 탈퇴와 해제는 한 묶음이다(R44-4) |
| 재검사 완료 | 한 트랜잭션: `retest_used = false`인지 잠그고 확인(아니면 `23505`, "retest already used") → assessment `seq = 2` INSERT → `personality_profiles`의 `active_assessment_id`·추론값·애착·`love_type_code` 갱신, 오버라이드 null, `retest_used = true` → **`profiles.mbti`도 새 검사 값으로**. 결과 값(채점)은 클라이언트가 계산해 넘긴다(결정론 엔진, 절대 규칙 2). **이미 `seq = 2` 행이 있고 `retest_used = false`면 그 행으로 마저 끝낸다**(`67-` 이전 방식으로 끊긴 상태 복구) |

**직접 쓰기 회수**

| 대상 | 바꾸는 것 |
|---|---|
| `couple_dissolutions` | INSERT·UPDATE 정책 삭제, 테이블 권한 회수. SELECT는 그대로(상대도 진행 중 해제를 본다) |
| `profiles` UPDATE | 테이블 단위 회수 → **앱이 쓰는 칸만** 칸 단위 부여(`display_name`·`gender`·`marketing_agreed_at`·`onboarding_step` 등 — 앱 코드에서 찾아 목록을 주석에). **`deleted_at`·`purge_scheduled_at`·`terms/privacy/ai_usage_agreed_at`·`birth_date`는 부여하지 않는다** |
| `profiles.onboarding_step` | 칸은 열어 두되 **BEFORE UPDATE 트리거가 감소를 거부**(`22023`) — R38-3의 "되돌리지 않음"을 서버가 강제 |
| `profiles` INSERT | `with check`에 `deleted_at is null and purge_scheduled_at is null` 추가 |
| `personality_profiles` UPDATE | 칸 단위 — 오버라이드 경로가 쓰는 칸만(`enneagram_override`·`override_updated_at`·`override_count`·`love_type_code`). **`retest_used`·`active_assessment_id`·추론값·애착은 재검사 함수만** |
| `personality_profiles` INSERT | `with check`에 `retest_used = false` 추가 |
| `personality_assessments` INSERT (**028**, R44-3) | `with check`에 `seq = 1` 추가 — 재검사 행(`seq = 2`)은 재검사 함수만 만든다. 027에서 열려 있던 구멍(앱이 `seq 2`를 직접 넣으면 복구 경로가 그 값으로 끝남) |

**027 원격 적용·실증 (2026-10-26, `68-`)** — 22건 중 21 통과. ⑱ 재검사 복구는 원격 `love_type_labels` 0행으로 `P0002` → 028(R44-3).

**실증(2부, 사용자 세션 — R42-4).** 해제 요청 → `dissolving` · 유예 7일(서버 시각 기준 ±1분) / 클라이언트가 `purge_scheduled_at`을 넣는 INSERT·UPDATE 거부 / 상대가 진행 중 해제를 봄 / 상대가 취소 시도 `42501` / 개시자 취소 → `active` / 탈퇴 요청 → 프로필 두 칸 + 커플 해제 / 탈퇴 취소 → 원상 / `deleted_at`·동의 시각·`birth_date` 직접 UPDATE 거부 / `onboarding_step` 감소 `22023`·증가 허용 / 재검사 함수: 정상 · 두 번째 `23505` · 끊긴 상태 복구 · `profiles.mbti` 갱신 / `retest_used` 직접 UPDATE 거부 / 마케팅 동의 켜기·끄기(칸 단위로 허용). 권한·보안 점검 원문 JSON(R34-4).

---

## 9-H. 마이그레이션 파일 불변 (ROADMAP R45-2, 2026-10-27)

**발견(`69-`).** 016(라벨 데이터)·020(`description_ko` 갱신)은 원격에 적용된 **뒤에** 파일이 고쳐져, 고친 내용이 원격에 들어가지 않았다(`db push`는 이미 적용된 번호를 다시 돌리지 않는다). 원격 `love_type_labels`가 0행이었고(028로 채움), `description_ko`가 36행 모두 null이다.

| 규칙 | 내용 |
|---|---|
| 불변 | **원격(개발 포함)에 적용된 마이그레이션 파일은 고치지 않는다.** 바꿀 것이 생기면 새 번호로 낸다 |
| 데이터 | 원격에 있어야 하는 데이터(라벨 등)는 **시드가 아니라 마이그레이션**에 둔다 — `db push`는 시드를 올리지 않는다 |
| 확인 | 마이그레이션을 다루는 지시서의 사전 점검에 "적용된 파일의 diff 0"(`git diff <적용 커밋>.. -- supabase/migrations/<번호>_*`)을 넣는다 |
| 전수 확인 | `70-`에서 001~028 전부 — 원격 적용 시각보다 나중에 바뀐 파일을 git 기록으로 찾고, 그 파일만 원격 실제 상태와 비교(읽기 전용). 어긋남은 029에서 한 번에 |
| 번호(r56, R56-7·R57-5) | **030 뒤로는 시각 형식 `YYYYMMDDHHMMSS_이름.sql`**(UTC). 001~030은 그대로. 원격 최신 버전보다 작은 번호 0 · `--include-all` 0. `031_…`은 하네스 정렬에서 `20261103142031_…` 앞에 놓여 보존 시험을 빠져나간다 |
| 변경 경로(r56, R56-8) | 원격 스키마는 **저장소 마이그레이션 → 사람의 `db push`로만** 바뀐다. 다른 연결의 `apply_migration`·쓰기 SQL 0 |

---

## 9-I. 앱 밖 테이블 — `demo_responses` (원격 버전 `20261103142031`, ROADMAP R56-5·6·9)

**무엇.** 웹 체험판(온보딩 연애 유형 검사의 웹판) 익명 응답 로그. 진행 단계(event 7종)마다 한 행. **앱 코드는 이 테이블을 읽거나 쓰지 않는다.**

**경위.** 11/03 14:20:31 UTC, 다른 대화의 Supabase 연결로 원격 개발 프로젝트에 직접 만들어졌다(`apply_migration` 이름 `demo_responses_web_trial`). 저장소에는 `71c-`에서 같은 버전 번호·md5가 같은 본문으로 편입한다(원격 쓰기 없음).

| 항목 | 내용 |
|---|---|
| 모으는 것 | 나이대 · 성별 · MBTI와 입력 경로 · 간이 4문항 답 · 5문항 답 · 결과 유형 · 빅5 · 스턴버그 · 애착 · 코어 변경 · 기기 · 엔진 버전 · 시각 |
| 모으지 않는 것 | 이름 · 정확한 생년월일. 만 14세 미만은 웹 코드가 아무것도 보내지 않는다 |
| 권한 | RLS 켬. anon·authenticated 모든 권한 회수 뒤 **anon에 insert만**. 정책 `for insert to anon with check (true)` 하나 — 공개 키로 읽기·수정·삭제 불가 |
| 값 범위 | 모든 열에 check |
| 보안 점검 | `with check (true)` 경고는 의도된 것 — 기준선에 포함 |
| **보존(절대)** | 행을 지우거나 바꾸지 않는다. 이후 마이그레이션에서 이 테이블을 부르는 문장 0(PM 명시 허가 제외, 더하기만). 원격 `db reset`·`migration repair`·초기화 금지. PGlite 보존 시험이 지킨다(판정: 편입 전 최대 id까지 행 수·해시 동일, 전체는 같거나 늘어남 — R57-2). 사본은 Proteur가 수작업으로 백업(저장소 밖, R57-4) |
| 남은 것 | 스팸 insert 거르기(분석 때) · 수집 고지 문구 확인(지금, 사람) · 운영 분리(M4-1) 때 지우지 않음 |

---

## 9-J. 새 필드 (마이그레이션 `20261223120000_m20nf_new_fields.sql`, 2026-12-23 원격 개발 적용 — ROADMAP R212-1)

### 9-J-1. 새 표 (모두 RLS)
| 표 | 칸 | 권한 |
|---|---|---|
| `guest_statements` | `code` PK(A01~C10) · `part`(A·B·C) · `text`(60자). 고정 30문장, B만 `{이름}` 포함 | 로그인 사용자 읽기. 쓰기는 마이그레이션만 |
| `guest_replies` | `id` · `invite_id` · `couple_id`(둘 다 cascade) · `nickname`(20자) · `relation`(선택 12자) · `filtered` · `responded_at`. 한 행 = 지인 한 명 | 커플만 읽기(`filtered = false`). 직접 쓰기 0 |
| `guest_reply_parts` | `id` · `reply_id` · `couple_id`(둘 다 cascade) · `part`(A·B·C·cheer) · `position`(0 = O ~ 6 = X) · `body`(문장 100자, 응원 40자) · `approved_by_a` · `approved_by_b`. `(reply_id, part)` 유일. 한 행 = 승인 하나 | 커플만 읽기(답이 `filtered = false`일 때). 직접 쓰기 0 |

### 9-J-2. 있던 표의 새 칸
| 표 | 칸 |
|---|---|
| `guest_invites` | `form`(question 기본 · statement) · `statement_a` · `statement_b` · `statement_b_who`(a = `user_a_id`, b = `user_b_id`) · `statement_c` · `statement_a_text` · `statement_b_text` · `statement_c_text`(첫 답 때 굳힌 문장). CHECK `chk_guest_invite_form`이 `chk_guest_invite_some_question`을 대신함 |
| `profiles` | `side_label`(선택 8자) · `roman_name`(선택 20자, 영문 · 띄어쓰기 · 붙임표). 본인만 수정 |
| `data_entries` | 새 칸 없음. 셋로그가 있던 `place_name`을 씀(선택 20자, `chk_entry_payload`) |
| `sponsor_slots` | `slot_no`(1~10, 기본 1) · `name_en`(40) · `category`(20) · `area`(20) · `benefit`(80) · `logo_path` · `word_en`(영문 1~7자). 달마다 한 줄 → `(period_month, slot_no)` 유일 |

### 9-J-3. 정책 변경
- `entries_update_setlog_own`(`data_entries`, UPDATE, restrictive): 셋로그 행은 쓴 사람만 고친다. 다른 기록은 `entries_update` 그대로.

### 9-J-4. 함수
| 함수 | 실행 권한 | 하는 일 |
|---|---|---|
| `fn_guest_create_statement_invite(p_a, p_b, p_b_who, p_c)` → jsonb | authenticated | 새 꼴 초대 만들기 |
| `fn_guest_change_statements(p_invite_id, p_a, p_b, p_b_who, p_c)` | authenticated | 첫 답 전까지 두 사람 누구나 문장 바꾸기 |
| `fn_guest_approve_part(p_part_id, p_approve)` | authenticated | 문장 답 · 응원 하나마다 자기 승인 칸만 바꾸기 |
| `fn_guest_receive(p_token, p_submission)` | 그대로 | 본문만 바뀜. 새 꼴의 보기 · 넣기, 문장이 바뀌었으면 `state: changed` |
| `guest_purge_unpublished(p_issue_id, p_apply)` | 그대로 | 본문만 바뀜. 새 꼴은 승인 안 된 묶음만 지움 |
| `guest_statement_text` · `guest_statements_valid` · `guest_invite_statements` · `guest_receive_statement` | 없음(내부용) | 문장 만들기 · 확인 · 넣기. 조사 규칙은 `src/utils/josa.ts`와 같음 |

---

## 10. RLS (Row Level Security)

### 10-0. 함수 실행 권한 원칙 (2026-10-24, 마이그레이션 025 — ROADMAP R33-1)

**발견.** Postgres는 새 함수에 `EXECUTE`를 `PUBLIC`에 주고, Supabase 기본 권한은 `anon`·`authenticated`에도 준다. 그래서 `/rest/v1/rpc/…`로
**공개 anon 키만 있으면** security definer 배치 함수(`expire_stories`·`apply_retention_policy`·`execute_dissolution` 등)를 누구나 부를 수 있었다(보안 점검: definer 함수 8개 anon, 10개 authenticated).

| 분류 | 실행 권한 |
|---|---|
| **배치 전용**(pg_cron이 부르는 것) | `public`·`anon`·`authenticated`·**`service_role`** 모두 회수(025). pg_cron은 작업 소유자(`postgres`) 권한으로 돈다. Edge Function이 REST로 부르게 되면 그 지시서에서 `service_role`에 명시 부여 |
| **트리거 전용**(`tg_set_updated_at` 등) | 모두 회수 — 트리거는 `EXECUTE`를 검사하지 않는다 |
| **RLS 헬퍼**(`is_couple_member`·`is_entry_visible`·`partner_id`·`current_couple_id`) | `authenticated`만(`service_role`도 회수 — RLS를 건너뛰므로 부를 일이 없다) |
| **클라이언트 RPC**(`fn_issue_progress`·`fn_delete_own_entry`·`fn_connect_couple`(026, §9-F)·해제/탈퇴/재검사 함수(027, §9-G)) | `authenticated`만 |
| **발행·생성 경로**(`fn_publish_issue` 등) | `service_role`만(기존 그대로) |
| **anon이 불러야 하는 함수** | 없는 것이 기본값. 필요하면 마이그레이션에 이유를 적고 하나씩 부여 |

**앞으로의 함수.** 025에서 `alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated`를 걸어(마이그레이션 실행 역할이 `postgres` — `supabase_admin` 소유 기본 권한은 바꿀 수 없어 그대로), 새 함수는
**권한 없이 태어나고 마이그레이션이 명시적으로 준다**(022·023이 이미 그렇게 썼다). 함수에는 `set search_path`를 반드시 둔다.

### 10-1. 헬퍼 함수

`couples`에도 RLS가 걸리므로, 자식 테이블 정책에서 `couples`를 직접 서브쿼리하면 재귀 평가가 발생한다. `SECURITY DEFINER`로 이를 우회한다.

```sql
-- 현재 사용자가 해당 커플의 구성원인가
create or replace function public.is_couple_member(p_couple_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.couples c
    where c.id = p_couple_id
      and c.status <> 'dissolved'
      and (c.user_a_id = auth.uid() or c.user_b_id = auth.uid())
  );
$$;

-- 현재 사용자의 활성 커플 id
create or replace function public.current_couple_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select c.id
  from public.couples c
  where c.status in ('pending', 'active', 'dissolving')
    and (c.user_a_id = auth.uid() or c.user_b_id = auth.uid())
  limit 1;
$$;

-- 상대방 id (프로필 상호 열람용)
create or replace function public.partner_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select case when c.user_a_id = auth.uid() then c.user_b_id else c.user_a_id end
  from public.couples c
  where c.status in ('active', 'dissolving')
    and (c.user_a_id = auth.uid() or c.user_b_id = auth.uid())
  limit 1;
$$;

-- 무료 티어 잠금 여부 (열람 차단 판정)
create or replace function public.is_entry_visible(
  p_couple_id uuid, p_access_locked boolean
) returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select (not p_access_locked)
      or exists (
        select 1 from public.couples c
        where c.id = p_couple_id and c.subscription_tier = 'paid'
      );
$$;

revoke execute on function public.is_couple_member(uuid)   from public;
revoke execute on function public.current_couple_id()      from public;
revoke execute on function public.partner_id()             from public;
revoke execute on function public.is_entry_visible(uuid, boolean) from public;
grant  execute on function public.is_couple_member(uuid)   to authenticated;
grant  execute on function public.current_couple_id()      to authenticated;
grant  execute on function public.partner_id()             to authenticated;
grant  execute on function public.is_entry_visible(uuid, boolean) to authenticated;
```

### 10-2. 전 테이블 RLS 활성화

```sql
alter table public.profiles                 enable row level security;
alter table public.personality_assessments  enable row level security;
alter table public.personality_profiles     enable row level security;
alter table public.love_type_labels         enable row level security;
alter table public.couples                  enable row level security;
alter table public.couple_dissolutions      enable row level security;
alter table public.subscriptions            enable row level security;
alter table public.dates                    enable row level security;
alter table public.date_stops               enable row level security;
alter table public.data_entries             enable row level security;
alter table public.messages                 enable row level security;
alter table public.stories                  enable row level security;
alter table public.daily_temperature        enable row level security;
alter table public.stat_snapshots           enable row level security;
alter table public.match_reports            enable row level security;
alter table public.dna_scores               enable row level security;
alter table public.issues                   enable row level security;
alter table public.corners                  enable row level security;
alter table public.app_config               enable row level security;
```

### 10-3. 프로필 · 성격

```sql
-- 본인 + 파트너만 조회
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or id = public.partner_id());

create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- 삭제는 애플리케이션(7일 유예 배치)만. 직접 DELETE 금지 → 정책 미생성

create policy assessments_select on public.personality_assessments
  for select to authenticated
  using (user_id = auth.uid() or user_id = public.partner_id());

create policy assessments_insert on public.personality_assessments
  for insert to authenticated
  with check (user_id = auth.uid());
-- UPDATE/DELETE 정책 없음 = 불변 로그

create policy pprofiles_select on public.personality_profiles
  for select to authenticated
  using (user_id = auth.uid() or user_id = public.partner_id());

create policy pprofiles_write on public.personality_profiles
  for insert to authenticated with check (user_id = auth.uid());

create policy pprofiles_update on public.personality_profiles
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 36종 라벨: 전체 공개 읽기 (비로그인 결과 카드에서도 사용)
create policy labels_select on public.love_type_labels
  for select to anon, authenticated using (true);
```

### 10-4. 커플

```sql
create policy couples_select on public.couples
  for select to authenticated
  using (user_a_id = auth.uid() or user_b_id = auth.uid());

create policy couples_insert on public.couples
  for insert to authenticated
  with check (user_a_id = auth.uid());

-- 초대 코드 입력을 통한 참여: 빈 슬롯에 본인을 넣는 경우만 허용
create policy couples_update on public.couples
  for update to authenticated
  using (
    user_a_id = auth.uid()
    or user_b_id = auth.uid()
    or (user_b_id is null and status = 'pending')
  )
  with check (user_a_id = auth.uid() or user_b_id = auth.uid());

create policy dissolutions_select on public.couple_dissolutions
  for select to authenticated using (public.is_couple_member(couple_id));

create policy dissolutions_insert on public.couple_dissolutions
  for insert to authenticated
  with check (public.is_couple_member(couple_id) and initiated_by = auth.uid());

-- 유예 기간 내 취소
create policy dissolutions_update on public.couple_dissolutions
  for update to authenticated
  using (initiated_by = auth.uid() and executed_at is null)
  with check (initiated_by = auth.uid());

create policy subscriptions_select on public.subscriptions
  for select to authenticated using (public.is_couple_member(couple_id));
-- 쓰기는 서비스 역할(결제 웹훅)만
```

### 10-5. 커플 공유 데이터 — 공통 패턴

```sql
-- dates
create policy dates_all on public.dates
  for all to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

-- date_stops
create policy date_stops_all on public.date_stops
  for all to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

-- data_entries: 조회 시 무료 티어 잠금까지 반영
create policy entries_select on public.data_entries
  for select to authenticated
  using (
    public.is_couple_member(couple_id)
    and deleted_at is null
    and public.is_entry_visible(couple_id, access_locked)
  );

create policy entries_insert on public.data_entries
  for insert to authenticated
  with check (public.is_couple_member(couple_id) and author_id = auth.uid());

-- 본인이 올린 것만 수정. 단 위치 보정은 상대도 가능해야 하므로 커플 전체 허용
-- 2026-12-23: 셋로그 행은 쓴 사람만 고친다(restrictive 정책 entries_update_setlog_own, §9-J-3)
create policy entries_update on public.data_entries
  for update to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

-- messages
create policy messages_select on public.messages
  for select to authenticated
  using (public.is_couple_member(couple_id) and deleted_at is null);

create policy messages_insert on public.messages
  for insert to authenticated
  with check (public.is_couple_member(couple_id) and sender_id = auth.uid());

-- 읽음 표시는 수신자가, 삭제는 발신자가
create policy messages_update on public.messages
  for update to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

-- stories
create policy stories_select on public.stories
  for select to authenticated using (public.is_couple_member(couple_id));

create policy stories_insert on public.stories
  for insert to authenticated
  with check (public.is_couple_member(couple_id) and author_id = auth.uid());

create policy stories_delete on public.stories
  for delete to authenticated
  using (public.is_couple_member(couple_id) and author_id = auth.uid());
```

### 10-6. 산출 데이터 — 읽기 전용

배치·Edge Function이 `service_role`로 쓰고, 클라이언트는 읽기만 한다.

```sql
create policy temperature_select on public.daily_temperature
  for select to authenticated using (public.is_couple_member(couple_id));

create policy stats_select on public.stat_snapshots
  for select to authenticated using (public.is_couple_member(couple_id));

create policy match_reports_select on public.match_reports
  for select to authenticated using (public.is_couple_member(couple_id));

create policy dna_scores_select on public.dna_scores
  for select to authenticated using (public.is_couple_member(couple_id));

create policy corners_select on public.corners
  for select to authenticated
  using (public.is_couple_member(couple_id) and status = 'published');

-- issues: 인쇄용 PDF 경로는 뷰로 차단 (아래 10-7)
create policy issues_select on public.issues
  for select to authenticated
  using (public.is_couple_member(couple_id) and published_at is not null);

create policy app_config_select on public.app_config
  for select to authenticated using (true);
```

### 10-7. 인쇄용 PDF 차단

RLS는 행 단위라 컬럼을 숨길 수 없다. 클라이언트에는 **뷰만 노출**한다.

```sql
create view public.issues_public
with (security_invoker = true) as
select
  id, couple_id, issue_type, issue_number, title, cover_path,
  period_start, period_end,
  pdf_digital_path,          -- 인쇄용(pdf_print_path)은 의도적으로 제외
  page_count, is_trial, published_at, created_at
from public.issues;

revoke all on public.issues from anon, authenticated;
grant select on public.issues_public to authenticated;

comment on view public.issues_public is
  '클라이언트 전용 뷰. pdf_print_path(300DPI+)를 노출하지 않아 실물 구독의 가치를 보호한다.';
```

> ⚠️ **결함 (2026-10-24 발견, 마이그레이션 024에서 고침 — ROADMAP R32-1).** 위 설계는 스스로 모순이다. `security_invoker = true` 뷰는 **호출자의 권한으로** 아래 `issues`를 읽는데,
> 바로 다음 줄이 `authenticated`의 `issues` 권한을 모두 회수한다. 그래서 009 이후 지금까지 **사용자 권한으로는 발행물을 한 번도 읽을 수 없었다**(실증은 모두 service_role이었다).
> 고친 방식: **`issues`에 뷰가 내보내는 칸만 열 단위로 `grant select`** — `id, couple_id, issue_type, issue_number, title, cover_path, period_start, period_end, pdf_digital_path, page_count, is_trial, published_at, created_at, theme`(§9-C-4).
> `pdf_print_path`와 그 밖의 내부 칸은 주지 않는다. RLS(`issues_select`: 커플 구성원 + 발행됨)는 그대로 행을 거르고, 열 권한이 인쇄 경로를 막는다 — 접근 조건이 한 곳에만 있다.
> 뷰를 security definer로 바꾸는 방식은 쓰지 않는다(RLS를 건너뛰어 조건을 뷰 안에 다시 써야 하고, 보안 점검이 경고한다).
> 뷰에 칸을 더할 때는 같은 마이그레이션에서 열 권한도 더한다.

> **Storage 정책도 동일 원칙**: 인쇄용 PDF는 별도 비공개 버킷(`magazine-print`)에 두고, 클라이언트 접근 정책을 만들지 않는다. 인쇄 발주 파이프라인만 `service_role`로 접근한다.

---

## 11. 배치 작업 (Edge Function / pg_cron)

### 11-1. 스토리 만료 — 연동 여부로 분기

```sql
create or replace function public.expire_stories()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  r record;
  v_entry_id uuid;
  v_synced boolean;
begin
  for r in
    select s.* from public.stories s
    where s.resolved_at is null and s.expires_at <= now()
    limit 500
  loop
    select p.photo_sync_enabled into v_synced
    from public.profiles p where p.id = r.author_id;

    if coalesce(v_synced, false) then
      -- 사진 앱 연동됨 → 소멸 (원본이 사진앱에 있고 피드가 자동 인식)
      update public.stories
        set resolved_at = now(), resolution = 'discarded'
        where id = r.id;
    else
      -- 미연동 → 아카이브 편입
      insert into public.data_entries
        (couple_id, author_id, entry_type, storage_path, text_content, captured_at)
      values
        (r.couple_id, r.author_id, 'photo', r.media_path, r.caption, r.created_at)
      returning id into v_entry_id;

      update public.stories
        set resolved_at = now(), resolution = 'archived', archived_entry_id = v_entry_id
        where id = r.id;
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
```

### 11-2. 보관 정책 — 3개월 초과 저해상도 전환 + 잠금

```sql
create or replace function public.apply_retention_policy()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_months integer;
  v_count  integer;
begin
  select (value->>'freeTierMonths')::integer into v_months
  from public.app_config where key = 'retention';

  with target as (
    select e.id
    from public.data_entries e
    join public.couples c on c.id = e.couple_id
    where c.subscription_tier = 'free'
      and e.resolution_tier = 'original'
      and e.deleted_at is null
      and e.captured_at < (now() - make_interval(months => v_months))
    limit 1000
  )
  update public.data_entries e
     set access_locked = true          -- 삭제하지 않는다. 잠글 뿐이다.
   from target t
  where e.id = t.id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
```

> ⚠️ 위 함수는 **잠금 플래그만** 처리한다. 실제 저해상도 변환·원본 삭제는 Storage 작업이므로 Edge Function에서 수행하고, 완료 후 `resolution_tier='low'`, `downgraded_at=now()`로 갱신한다. 유료 전환 시에는 `access_locked=false`로 되돌리면 저해상도 사본이 즉시 열람 가능해진다.

```sql
-- 유료 전환 시 잠금 해제
create or replace function public.unlock_on_upgrade()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.subscription_tier = 'paid' and old.subscription_tier = 'free' then
    update public.data_entries
       set access_locked = false
     where couple_id = new.id and access_locked = true;
  end if;
  return new;
end;
$$;

create trigger tg_unlock_on_upgrade
  after update of subscription_tier on public.couples
  for each row execute function public.unlock_on_upgrade();
```

### 11-3. 7일 유예 파기 — 개시자 파생 데이터만

> **(030, ROADMAP R53-3) 정정 반영:** 013 정의는 개시자의 `biometric_consent_revoked_at`을 무조건 채워, 생체 동의를 한 적 없는 개시자에서 `chk_biometric_revoke_order` 위반(23514)으로 실패했다(2026-11-03 05:00 UTC 원격 개발에서 실제 발생). 030에서 **동의 시각이 있을 때만 철회 시각을 채우도록** 재정의했다. 배치 실행은 §11-4의 `run_due_dissolutions()`가 한 건씩 맡는다.

```sql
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
```

`execute_dissolution(uuid)`: `security definer`, `set search_path = public`, 실행 권한은 public·anon·authenticated·service_role 모두 회수(025 분류 1, 배치 전용).

### 11-4. pg_cron 스케줄

```sql
select cron.schedule('expire-stories',    '*/15 * * * *',
  $$ select public.expire_stories(); $$);

select cron.schedule('retention-policy',  '0 4 * * *',
  $$ select public.apply_retention_policy(); $$);

-- 030(R53-3): 대상 전체를 한 문장으로 부르지 않고, 래퍼가 한 건씩 실행한다.
-- 같은 작업 이름으로 다시 부르면 pg_cron이 그 작업을 갱신한다.
select cron.schedule('execute-dissolutions', '0 5 * * *',
  $$ select public.run_due_dissolutions(); $$);

create or replace function public.run_due_dissolutions()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r            record;
  v_sqlstate   text;
  v_constraint text;
begin
  for r in
    select id, couple_id from public.couple_dissolutions
     where cancelled_at is null and executed_at is null and purge_scheduled_at <= now()
     order by purge_scheduled_at, id
  loop
    begin
      perform public.execute_dissolution(r.id);
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_sqlstate := sqlstate;
      begin
        insert into public.ops_alerts (kind, couple_id, detail)
        values ('dissolution_failed', r.couple_id,
                jsonb_build_object('dissolution_id', r.id, 'sqlstate', v_sqlstate,
                                   'constraint', v_constraint, 'message', left(sqlerrm, 120)));
      exception when others then
        raise warning 'dissolution % failed (%) and the alert row could not be written (%)', r.id, v_sqlstate, sqlstate;
      end;
    end;
  end loop;
end;
$$;

revoke execute on function public.run_due_dissolutions() from public, anon, authenticated, service_role;
```

한 건이 실패해도 그날의 다른 해제는 실행된다. 실패한 건은 그 건의 변경만 롤백되고(`executed_at`은 비어 있어 다음 실행에서 다시 시도된다), `ops_alerts`에 `dissolution_failed` 한 행이 남는다. `detail`은 해제 id·SQLSTATE·제약 이름·메시지 앞 120자만 담고 `PG_EXCEPTION_DETAIL`은 담지 않는다(check 위반의 DETAIL에는 행의 값이 들어 있다). 계속 실패하는 건은 실행할 때마다 한 행씩 더 쌓인다(중복 정리는 M4-2 운영 경보 때, R54-3).
실패 기록 점검: `scripts/db/check_cron_failures.sql`(R53-5).

> 연애 온도 산출, 스탯 계산, 코너 생성은 LLM·엔진 코드가 필요하므로 pg_cron SQL이 아니라 **Edge Function**으로 실행하고, 스케줄은 pg_cron + pg_net이 그 함수를 부른다.
>
> **PDF 렌더링은 Edge Function에서 돌릴 수 없다 (ROADMAP r13 R13-5 정정).** Edge Function 안에서는 Chromium을 띄울 수 없다.
> 렌더링은 M2·M3에서 운영자 PC(Python Playwright), M4부터 자체 컨테이너 워커에서 실행한다. 커플의 원문·사진이 제3자로 가므로
> 원격 브라우저 서비스는 쓰지 않는다.

---

## 12. Storage 버킷

| 버킷 | 공개 | 용도 | 접근 |
|---|---|---|---|
| `avatars` | 비공개 | 프로필·대표사진 | 커플 구성원 |
| `entries` | 비공개 | 피드 사진·드로잉 | 커플 구성원 (잠금 반영) |
| `messages` | 비공개 | 채팅 미디어 | 커플 구성원 |
| `stories` | 비공개 | 스토리 미디어 | 커플 구성원 |
| `magazine` | 비공개 | 표지 + **디지털 PDF** | 커플 구성원 |
| `magazine-print` | 비공개 | **인쇄용 PDF** | **service_role 전용 — 클라이언트 정책 없음** |

```sql
-- 예시: entries 버킷 (경로 규칙 = {couple_id}/{entry_id}.{ext})
create policy entries_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'entries'
    and public.is_couple_member(((storage.foldername(name))[1])::uuid)
  );

create policy entries_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'entries'
    and public.is_couple_member(((storage.foldername(name))[1])::uuid)
  );

-- magazine-print: 정책을 만들지 않는다 = 클라이언트 접근 불가
```

---

## 13. 마이그레이션 순서

의존성 순서대로 파일을 나눈다.

```
supabase/migrations/
├── 001_extensions_and_helpers.sql   -- 확장, tg_set_updated_at
├── 002_enums.sql                    -- 전체 ENUM
├── 003_profiles.sql                 -- profiles
├── 004_personality.sql              -- assessments, profiles, love_type_labels
├── 005_couples.sql                  -- couples, dissolutions, subscriptions
├── 006_archive.sql                  -- dates, date_stops, data_entries
├── 007_chat.sql                     -- messages, stories
├── 008_metrics.sql                  -- daily_temperature, stat_snapshots,
│                                    --   match_reports, dna_scores
├── 009_magazine.sql                 -- issues, corners, issues_public 뷰
├── 010_app_config.sql               -- app_config + 초기값
├── 011_rls_helpers.sql              -- is_couple_member 등
├── 012_rls_policies.sql             -- 전 테이블 정책
├── 013_batch_functions.sql          -- expire_stories 등
├── 014_cron.sql                     -- pg_cron 스케줄
├── 015_storage_policies.sql         -- 버킷 정책
├── 016_seed_love_type_labels.sql    -- 36종 라벨 시드
│
│   ── 이후는 개발 진행 중 추가된 것 ──
├── 017_profiles_marketing_consent.sql  -- marketing_agreed_at,
│                                       --   terms/privacy default now() 제거
├── 018_realtime_publication.sql        -- messages·stories를 supabase_realtime에
├── 019_avatars_storage_policies.sql    -- 대표사진 버킷 경로·정책
├── 020_seed_love_type_descriptions.sql -- 36종 description_ko 시드
│
│
├── 021_app_ui_theme.sql                -- magazine_theme · issues.theme · dates.sky_color (§9-C)
│                                       --   issues_public 뷰 재생성, pdf_profiles.scale 제거
├── 022_publish_path.sql                -- 발행 경로 (§9-D, 적용됨): issues 번호·유일성,
│                                       --   corner_batches, skip_reason CHECK, 테마 복사 트리거,
│                                       --   ops_alerts, fn_publish_issue, fn_issue_progress
│
│   ── Phase 2 확장 (미착수) ──
└── (번호 미정)_phase2_corners.sql     -- interview_*, guest_* (§9-B)
                                        --   entry_type에 'setlog' 추가
```

**016과 020의 순서 주의**: `love_type_labels`에 라벨 행이 먼저 INSERT되어 있어야 020의 `description_ko` UPDATE가 매칭된다. 016이 비어 있으면 020은 **에러 없이 0건 갱신**되어 조용히 실패한다.

**021은 Phase 11(앱 UI 전면 교체)의 선행이다.** 테마 선택을 저장할 곳이 먼저 있어야 한다.

**Phase 2 확장은 MVP 범위 밖이며, 착수 시점의 다음 번호를 쓴다.**

> **마이그레이션 번호를 미리 예약하지 않는다 (2026-09-24).** 021을 Phase 2용으로 예약해 둔 탓에
> 앱 UI 테마가 먼저 필요해졌을 때 번호를 한 번 밀어야 했고, 다음 마이그레이션이 생기면 또 밀린다.
> **파일명 순으로 적용되므로 먼저 쓰일 것이 먼저 번호를 갖는 것이 유일하게 안전한 규칙이다.**
> 계획 중인 마이그레이션은 이름만 적고 번호는 파일을 만드는 시점에 정한다.

---

## 14. 검증 쿼리 (Part 13 완료 기준 대응)

```sql
-- [13-8-1] RLS 미적용 테이블 탐지 → 결과가 0행이어야 한다
select c.relname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- [13-7-4] 보관 정책이 촬영일 기준인지 (업로드일 기준이면 위반)
select count(*) as violations
from public.data_entries e
join public.couples c on c.id = e.couple_id
where c.subscription_tier = 'free'
  and e.access_locked = true
  and e.captured_at >= now() - interval '3 months';

-- [13-5-5] 클라이언트에 인쇄용 PDF가 노출되지 않는지
select count(*) as leaked
from information_schema.columns
where table_schema = 'public'
  and table_name  = 'issues_public'
  and column_name = 'pdf_print_path';   -- 0이어야 한다

-- [13-6-1] 재검사 1회 제한 위반 탐지
select user_id, count(*)
from public.personality_assessments
group by user_id having count(*) > 2;

-- [13-6-4] 파기 후 상대 데이터 잔존 확인 (보존되어야 정상)
select author_id, count(*)
from public.data_entries
where couple_id = :couple_id
group by author_id;

-- [0-5] 얼굴 임베딩 컬럼이 존재하지 않는지 → 0행이어야 한다
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and (column_name ilike '%embedding%'
    or column_name ilike '%face_vector%'
    or column_name ilike '%descriptor%');
```

---

## 15. 초안 대비 변경 요약

| 초안 | 확정 | 사유 |
|---|---|---|
| `users` | `profiles` (auth.users 확장) | Supabase Auth 표준 |
| `personality_profiles` 단일 | `assessments` + `profiles` 분리 | 재검사 1회 제한 + 원본 보존 |
| — | `dates`, `date_stops` 신설 | 클러스터링 영속화, "하루=한 기사" |
| — | `stat_snapshots` 신설 | 연애리그 변동 해설의 근거 |
| — | `match_reports` 신설 | 주간 기록의 월간 집계 |
| — | `dna_scores` 신설 | 채팅 변동성 반영 이력 |
| `messages` 단일 | `messages` + `stories` 분리 | 만료·분기 로직이 다름 |
| `corners.source_entry_ids` 참조 | `content` 스냅샷 | 원본 삭제와 매거진 보존의 양립 |
| `issues` 직접 노출 | `issues_public` 뷰 | 인쇄용 PDF 차단 |
| — | `app_config` 신설 | 발행 주기·프로필·프로바이더 config화 |
| — | `love_type_labels` 신설 | 36종 라벨. 채점 룩업은 코드에 유지 |
| 3개월 초과 삭제 | `access_locked` + 저해상도 | 지우지 않고 잠근다 |
| — | `couple_dissolutions` 신설 | 7일 유예 + 파생 데이터만 파기 |

---

## 16. 남은 결정

- [ ] `stat_snapshots.position_code` — 연애 포지션(애니어그램×빅5) 네이밍 체계 미확정
- [ ] `corners.content` 스키마 — 미착수 3종(어깨너머·부록·협찬)의 jsonb 구조. 나머지 9종은 CORNER_CONTENT.md 참조
- [ ] `guest_responses` INSERT용 Edge Function — 토큰 검증·만료·응답 수 상한 처리 (§9-B-6)
- [ ] 외부인 응답 웹 페이지 호스팅 방식 (§9-B-7)
- [ ] `messages` 파티셔닝 임계치 — 커플당 메시지 수가 어느 규모에서 필요한지
- [ ] 저해상도 변환 실제 파라미터 — 현재 `app_config`에 1280px/quality 70으로 임시 설정
- [ ] `engine_version` 관리 정책 — 로직 변경 시 과거 결과 재계산 여부

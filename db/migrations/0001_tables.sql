-- ① 테이블과 제약 (DESIGN 3장)
-- 공고 2.7.3항의 테이블·열 이름은 그대로 두고, 더한 테이블·열은 README.md에 적음 〔2.7.2항〕〔2.7.3항〕
-- 모든 시각 열은 timestamptz. 이메일은 qz_ 테이블에 두지 않음 (R-55)

-- 3.1 qz_profiles — 공고 그대로 + created_at
create table public.qz_profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()
);

-- 3.2 qz_contests — 공고 그대로 + created_at
create table public.qz_contests (
  id         uuid primary key default gen_random_uuid(),
  setter_id  uuid not null references public.qz_profiles (user_id),
  title      text not null check (char_length(btrim(title)) between 1 and 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  -- R-13: 대회 길이 6분 이상 24시간 이하 〔2.2절 3번〕
  constraint qz_contests_length_check
    check (ends_at - starts_at between interval '6 minutes' and interval '24 hours')
);
create index qz_contests_setter_id_idx on public.qz_contests (setter_id);

-- 3.3 qz_contest_sources — 추가 테이블: 대회마다 자료 1개, 대회 주인만 읽음
create table public.qz_contest_sources (
  contest_id  uuid primary key references public.qz_contests (id) on delete cascade,
  source_text text not null check (char_length(source_text) <= 20000),
  updated_at  timestamptz not null default now()
);

-- 3.4 qz_questions — 공고 그대로 + criterion, evidence, evidence_source, origin, created_at, approved_at
create table public.qz_questions (
  id              uuid primary key default gen_random_uuid(),
  contest_id      uuid not null references public.qz_contests (id) on delete cascade,
  body            text not null,
  -- 선택지 4개, 섞기 전 순서
  choices         text[] not null check (array_ndims(choices) = 1 and cardinality(choices) = 4),
  -- 정답 번호 1~4, 섞기 전 번호
  correct_choice  smallint not null check (correct_choice between 1 and 4),
  -- 모든 문항은 초안으로 시작 (R-21)
  approved        boolean not null default false,
  criterion       text not null default '',
  evidence        text not null default '',
  evidence_source text not null default '',
  origin          text not null default 'manual' check (origin in ('manual', 'ai')),
  created_at      timestamptz not null default now(),
  approved_at     timestamptz,
  constraint qz_questions_approved_at_check check (approved = (approved_at is not null))
);
create index qz_questions_contest_id_idx on public.qz_questions (contest_id);

-- 3.5 qz_attempts — 공고 그대로 + is_late, leave_count
create table public.qz_attempts (
  id           uuid primary key default gen_random_uuid(),
  -- 응시가 있는 대회는 지울 수 없음
  contest_id   uuid not null references public.qz_contests (id) on delete restrict,
  player_id    uuid not null references public.qz_profiles (user_id),
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  score        smallint check (score between 0 and 20),
  is_late      boolean,
  leave_count  integer not null default 0 check (leave_count >= 0),
  -- 한 대회에 한 번만 응시 (R-32)
  constraint qz_attempts_contest_player_key unique (contest_id, player_id),
  -- 제출 전에는 세 열이 모두 비고, 제출 뒤에는 모두 채워짐
  constraint qz_attempts_submit_check check (
    (submitted_at is null and score is null and is_late is null)
    or (submitted_at is not null and score is not null and is_late is not null)
  )
);
create index qz_attempts_player_id_idx on public.qz_attempts (player_id);

-- 3.6 qz_attempt_items — 추가 테이블: 응시자마다 섞은 문항·선택지 순서 (R-33, R-39)
create table public.qz_attempt_items (
  attempt_id   uuid not null references public.qz_attempts (id) on delete cascade,
  question_id  uuid not null references public.qz_questions (id),
  position     smallint not null check (position between 1 and 20),
  -- 1~4를 한 번씩 담은 배열 = 보이는 선택지 순서(섞기 전 번호의 나열)
  choice_order smallint[] not null check (
    array_ndims(choice_order) = 1 and cardinality(choice_order) = 4
    and choice_order @> array[1, 2, 3, 4]::smallint[]
  ),
  primary key (attempt_id, question_id),
  constraint qz_attempt_items_position_key unique (attempt_id, position)
);
create index qz_attempt_items_question_id_idx on public.qz_attempt_items (question_id);

-- 3.7 qz_responses — 공고 그대로 + updated_at. 맞음 여부 열은 두지 않음 (R-63)
create table public.qz_responses (
  attempt_id  uuid not null references public.qz_attempts (id) on delete cascade,
  question_id uuid not null references public.qz_questions (id),
  -- 고른 선택지 번호 1~4, 섞기 전 번호
  choice      smallint not null check (choice between 1 and 4),
  updated_at  timestamptz not null default now(),
  primary key (attempt_id, question_id),
  -- 그 응시에 나온 문항에만 답할 수 있음 (H-10)
  constraint qz_responses_item_fkey foreign key (attempt_id, question_id)
    references public.qz_attempt_items (attempt_id, question_id) on delete cascade
);
create index qz_responses_question_id_idx on public.qz_responses (question_id);

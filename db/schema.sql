-- db/schema.sql — 배포 DB의 앱 정의(공고 2.7.2항 「마감 판의 DB 정의는 db/schema.sql로」, R-95, PLAN 4장)
-- 내보낸 시각: DB now() 2026-12-14 03:22:27 UTC = 2026-12-14 12:22 KST (다시 내보냄, 파일 작성 2026-12-14 03:25:46 UTC / 2026-12-14 12:25:46 KST)
-- 저장소: git log -1 --oneline = 3302fc0 docs(report): 제출용 보고서 PDF, 마지막 마이그레이션 0014_contest_question_insert_locks.sql
-- 만든 방법: Supabase MCP execute_sql로 시스템 카탈로그(pg_catalog, information_schema)를 select만 해 읽음. DB에 적용해 보지 않음
--   1~9절마다 DB가 이 파일과 같은 모양으로 만든 글의 md5를 받아 이 파일의 바이트와 같음을 확인함. qz_norm_text는 정의를 16진수(바이트)로 받아 넣음
--   (처음 판 c276c8a는 qz_norm_text 정규식 끝의 글자 3개와 ]가 빠져 배포 DB와 달랐음. report/evidence-log.md E-16)
-- 대상: public 스키마의 qz_ 테이블 8개(공고 2.7.3항 5개 + 더한 qz_contest_sources·qz_attempt_items·qz_ai_locks)와 qz_ 함수
-- 차례: 1 테이블 → 2 제약 → 3 색인 → 4 함수 → 5 함수 주인 → 6 트리거 → 7 RLS → 8 정책 → 9 권한
-- 마이그레이션 원본: db/migrations/0001~0014. 마감 전에 DB를 더 바꾸면 /schema-export로 다시 만듦

-- ==== 1. 테이블 (8개) ====

create table public.qz_ai_locks (
  contest_id uuid not null,
  locked_until timestamp with time zone not null
);

create table public.qz_attempt_items (
  attempt_id uuid not null,
  question_id uuid not null,
  "position" smallint not null,
  choice_order smallint[] not null
);

create table public.qz_attempts (
  id uuid default gen_random_uuid() not null,
  contest_id uuid not null,
  player_id uuid not null,
  started_at timestamp with time zone default now() not null,
  submitted_at timestamp with time zone,
  score smallint,
  is_late boolean,
  leave_count integer default 0 not null
);

create table public.qz_contest_sources (
  contest_id uuid not null,
  source_text text not null,
  updated_at timestamp with time zone default now() not null
);

create table public.qz_contests (
  id uuid default gen_random_uuid() not null,
  setter_id uuid not null,
  title text not null,
  starts_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null
);

create table public.qz_profiles (
  user_id uuid not null,
  display_name text not null,
  role text not null,
  created_at timestamp with time zone default now() not null
);

create table public.qz_questions (
  id uuid default gen_random_uuid() not null,
  contest_id uuid not null,
  body text not null,
  choices text[] not null,
  correct_choice smallint not null,
  approved boolean default false not null,
  criterion text default ''::text not null,
  evidence text default ''::text not null,
  evidence_source text default ''::text not null,
  origin text default 'manual'::text not null,
  created_at timestamp with time zone default now() not null,
  approved_at timestamp with time zone
);

create table public.qz_responses (
  attempt_id uuid not null,
  question_id uuid not null,
  choice smallint not null,
  updated_at timestamp with time zone default now() not null
);

-- ==== 2. 제약 (37개: 기본 키 → unique → check → 외래 키, 테이블 이름 순) ====

alter table public.qz_ai_locks add constraint qz_ai_locks_pkey PRIMARY KEY (contest_id);
alter table public.qz_ai_locks add constraint qz_ai_locks_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE CASCADE;
alter table public.qz_attempt_items add constraint qz_attempt_items_pkey PRIMARY KEY (attempt_id, question_id);
alter table public.qz_attempt_items add constraint qz_attempt_items_position_key UNIQUE (attempt_id, "position");
alter table public.qz_attempt_items add constraint qz_attempt_items_choice_order_check CHECK (((array_ndims(choice_order) = 1) AND (cardinality(choice_order) = 4) AND (choice_order @> ARRAY[(1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint])));
alter table public.qz_attempt_items add constraint qz_attempt_items_position_check CHECK ((("position" >= 1) AND ("position" <= 20)));
alter table public.qz_attempt_items add constraint qz_attempt_items_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES qz_attempts(id) ON DELETE CASCADE;
alter table public.qz_attempt_items add constraint qz_attempt_items_question_id_fkey FOREIGN KEY (question_id) REFERENCES qz_questions(id);
alter table public.qz_attempts add constraint qz_attempts_pkey PRIMARY KEY (id);
alter table public.qz_attempts add constraint qz_attempts_contest_player_key UNIQUE (contest_id, player_id);
alter table public.qz_attempts add constraint qz_attempts_leave_count_check CHECK ((leave_count >= 0));
alter table public.qz_attempts add constraint qz_attempts_score_check CHECK (((score >= 0) AND (score <= 20)));
alter table public.qz_attempts add constraint qz_attempts_submit_check CHECK ((((submitted_at IS NULL) AND (score IS NULL) AND (is_late IS NULL)) OR ((submitted_at IS NOT NULL) AND (score IS NOT NULL) AND (is_late IS NOT NULL))));
alter table public.qz_attempts add constraint qz_attempts_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE RESTRICT;
alter table public.qz_attempts add constraint qz_attempts_player_id_fkey FOREIGN KEY (player_id) REFERENCES qz_profiles(user_id);
alter table public.qz_contest_sources add constraint qz_contest_sources_pkey PRIMARY KEY (contest_id);
alter table public.qz_contest_sources add constraint qz_contest_sources_source_text_check CHECK ((char_length(source_text) <= 20000));
alter table public.qz_contest_sources add constraint qz_contest_sources_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE CASCADE;
alter table public.qz_contests add constraint qz_contests_pkey PRIMARY KEY (id);
alter table public.qz_contests add constraint qz_contests_length_check CHECK ((((ends_at - starts_at) >= '00:06:00'::interval) AND ((ends_at - starts_at) <= '24:00:00'::interval)));
alter table public.qz_contests add constraint qz_contests_title_check CHECK (((qz_norm_text(title) <> ''::text) AND (char_length(btrim(title)) <= 100)));
alter table public.qz_contests add constraint qz_contests_setter_id_fkey FOREIGN KEY (setter_id) REFERENCES qz_profiles(user_id);
alter table public.qz_profiles add constraint qz_profiles_pkey PRIMARY KEY (user_id);
alter table public.qz_profiles add constraint qz_profiles_display_name_check CHECK (((qz_norm_text(display_name) <> ''::text) AND (char_length(btrim(display_name)) <= 30)));
alter table public.qz_profiles add constraint qz_profiles_role_check CHECK ((role = ANY (ARRAY['setter'::text, 'player'::text])));
alter table public.qz_profiles add constraint qz_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.qz_questions add constraint qz_questions_pkey PRIMARY KEY (id);
alter table public.qz_questions add constraint qz_questions_approved_at_check CHECK ((approved = (approved_at IS NOT NULL)));
alter table public.qz_questions add constraint qz_questions_choices_check CHECK (((array_ndims(choices) = 1) AND (cardinality(choices) = 4)));
alter table public.qz_questions add constraint qz_questions_correct_choice_check CHECK (((correct_choice >= 1) AND (correct_choice <= 4)));
alter table public.qz_questions add constraint qz_questions_origin_check CHECK ((origin = ANY (ARRAY['manual'::text, 'ai'::text])));
alter table public.qz_questions add constraint qz_questions_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE CASCADE;
alter table public.qz_responses add constraint qz_responses_pkey PRIMARY KEY (attempt_id, question_id);
alter table public.qz_responses add constraint qz_responses_choice_check CHECK (((choice >= 1) AND (choice <= 4)));
alter table public.qz_responses add constraint qz_responses_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES qz_attempts(id) ON DELETE CASCADE;
alter table public.qz_responses add constraint qz_responses_item_fkey FOREIGN KEY (attempt_id, question_id) REFERENCES qz_attempt_items(attempt_id, question_id) ON DELETE CASCADE;
alter table public.qz_responses add constraint qz_responses_question_id_fkey FOREIGN KEY (question_id) REFERENCES qz_questions(id);

-- ==== 3. 제약이 아닌 색인 (5개) ====

CREATE INDEX qz_attempt_items_question_id_idx ON public.qz_attempt_items USING btree (question_id);
CREATE INDEX qz_attempts_player_id_idx ON public.qz_attempts USING btree (player_id);
CREATE INDEX qz_contests_setter_id_idx ON public.qz_contests USING btree (setter_id);
CREATE INDEX qz_questions_contest_id_idx ON public.qz_questions USING btree (contest_id);
CREATE INDEX qz_responses_question_id_idx ON public.qz_responses USING btree (question_id);

-- ==== 4. 함수 (34개, 이름 순. pg_get_functiondef 그대로) ====

CREATE OR REPLACE FUNCTION public.qz_add_question(p_contest_id uuid, p_body text, p_choices text[], p_correct_choice integer, p_criterion text, p_evidence text, p_evidence_source text, p_origin text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_origin text := coalesce(p_origin, 'manual');
  v_id uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회에는 문항을 넣을 수 없습니다';
  end if;
  if public.qz_norm_text(p_body) = '' then
    raise exception '막힘: 문항 본문을 넣어 주세요';
  end if;
  if p_choices is null or array_ndims(p_choices) is distinct from 1 or cardinality(p_choices) <> 4
     or array_position(p_choices, null) is not null then
    raise exception '막힘: 선택지는 4개여야 합니다';
  end if;
  if p_correct_choice is null or p_correct_choice not between 1 and 4 then
    raise exception '막힘: 정답은 1~4 가운데 하나여야 합니다';
  end if;
  if v_origin not in ('manual', 'ai') then
    raise exception '막힘: 문항 출처 구분이 올바르지 않습니다';
  end if;
  insert into public.qz_questions
    (contest_id, body, choices, correct_choice, criterion, evidence, evidence_source, origin)
  values
    (p_contest_id, p_body, p_choices, p_correct_choice::smallint,
     coalesce(p_criterion, ''), coalesce(p_evidence, ''), coalesce(p_evidence_source, ''), v_origin)
  returning id into v_id;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_approve_question(p_question_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_q public.qz_questions;
  v_count integer;
  v_source text;
  v_norm_source text;
  v_norm_evidence text;
  v_choices text[];
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  -- 1. 대회 주인, 시작 전
  select * into v_c from public.qz_contests where id = v_q.contest_id;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 승인할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 승인할 수 없습니다';
  end if;
  -- 2. 대회 행을 잠근 뒤 개수를 셈: 동시 승인으로 20개를 넘지 않게 함 (H-16). 잠금: 대회 → 문항
  select * into v_c from public.qz_contests where id = v_q.contest_id for update;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 승인할 수 없습니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  if v_q.approved then
    raise exception '막힘: 이미 승인한 문항입니다';
  end if;
  select count(*) into v_count from public.qz_questions where contest_id = v_q.contest_id and approved;
  if v_count >= 20 then
    raise exception '막힘: 승인 문항은 20개까지입니다';
  end if;
  -- 본문이 비어 있으면 승인하지 않음 (이 파일 전에 저장된 줄바꿈뿐인 본문도 막음)
  if public.qz_norm_text(v_q.body) = '' then
    raise exception '막힘: 문항 본문을 넣어 주세요';
  end if;
  -- 3. 최상급 표현이 본문이나 선택지에 있으면 판단 기준이 있어야 함 (R-25a)
  --    폭 없는 글자를 뗀 글로 찾고(「가」+U+200B+「장」도 걸림), 판단 기준은 줄바꿈·탭·폭 없는 글자까지 뗀 뒤 비었는지 봄 (E-04)
  if public.qz_norm_text(v_q.body || ' ' || array_to_string(v_q.choices, ' ')) ~ '(가장|최초|최고|제일|최대|최소)'
     and public.qz_norm_text(v_q.criterion) = '' then
    raise exception '막힘: 최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 판단 기준을 넣어야 합니다';
  end if;
  -- 4. 근거 문장이 자료에 그대로 있어야 함 (R-25b, DQ-11)
  select source_text into v_source from public.qz_contest_sources where contest_id = v_q.contest_id;
  v_norm_source := public.qz_norm_text(v_source);
  v_norm_evidence := public.qz_norm_text(v_q.evidence);
  if v_norm_source = '' then
    raise exception '막힘: 대회의 자료를 먼저 저장해야 합니다';
  end if;
  if not (v_norm_evidence ~ '[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]' or v_norm_evidence ~ '[[:alpha:]]') then
    raise exception '막힘: 근거 문장에 글자나 숫자가 있어야 합니다';
  end if;
  if strpos(v_norm_source, v_norm_evidence) = 0 then
    raise exception '막힘: 근거 문장이 자료에 그대로 있어야 합니다';
  end if;
  -- 5. 근거의 출처 (R-25c)
  if public.qz_norm_text(v_q.evidence_source) = '' then
    raise exception '막힘: 근거의 출처를 넣어야 합니다';
  end if;
  -- 6. 선택지 4개가 비어 있지 않고 서로 달라야 함 (R-25d)
  select array_agg(lower(public.qz_norm_text(x))) into v_choices
    from unnest(v_q.choices) as x;
  if array_position(v_choices, '') is not null then
    raise exception '막힘: 빈 선택지가 있습니다';
  end if;
  if (select count(distinct x) from unnest(v_choices) as x) <> 4 then
    raise exception '막힘: 선택지 4개가 서로 달라야 합니다';
  end if;
  update public.qz_questions set approved = true, approved_at = now() where id = p_question_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_before_user_created(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if coalesce(event -> 'user' -> 'app_metadata' ->> 'provider', '') = 'github' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', '깃허브로만 가입할 수 있습니다'));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_begin_ai_draft(p_contest_id uuid, p_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_n integer;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 자료는 바꿀 수 없습니다';
  end if;
  if public.qz_norm_text(coalesce(p_text, '')) = '' then
    raise exception '막힘: 자료가 비어 있어 AI 초안을 만들 수 없습니다. 자료를 넣어 주세요';
  end if;
  -- 대회마다 하나만: 표시가 없거나 시간이 지난 경우에만 새로 둠. 동시에 들어오면 뒤 요청은 앞 요청이 끝날 때까지 기다렸다가 0행이 됨
  insert into public.qz_ai_locks (contest_id, locked_until)
  values (p_contest_id, now() + interval '65 seconds')
  on conflict (contest_id) do update
    set locked_until = excluded.locked_until
    where public.qz_ai_locks.locked_until <= now();
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception '막힘: 이 대회에서 AI 초안을 만드는 중입니다. 끝난 뒤 다시 누르세요';
  end if;
  -- 자료 저장(주인·시작 전·20,000자 검사와 근거가 없어진 승인 문항 되돌리기). 막히면 위의 표시도 함께 되돌아감
  return public.qz_save_source(p_contest_id, p_text);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_choose_role(p_role text, p_display_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_display_name, ''));
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  if exists (select 1 from public.qz_profiles where user_id = v_uid) then
    raise exception '막힘: 역할과 이름은 이미 정해졌습니다';
  end if;
  if p_role is null or p_role not in ('setter', 'player') then
    raise exception '막힘: 역할은 출제자(setter)나 응시자(player)여야 합니다';
  end if;
  if public.qz_norm_text(v_name) = '' or char_length(v_name) > 30 then
    raise exception '막힘: 이름은 1~30자여야 합니다';
  end if;
  insert into public.qz_profiles (user_id, display_name, role) values (v_uid, v_name, p_role);
exception
  when unique_violation then
    raise exception '막힘: 역할과 이름은 이미 정해졌습니다';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_create_contest(p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select role into v_role from public.qz_profiles where user_id = v_uid;
  if v_role is distinct from 'setter' then
    raise exception '막힘: 출제자만 대회를 열 수 있습니다';
  end if;
  if public.qz_norm_text(v_title) = '' or char_length(v_title) > 100 then
    raise exception '막힘: 대회 이름은 1~100자여야 합니다';
  end if;
  if p_starts_at is null or p_ends_at is null then
    raise exception '막힘: 시작·종료 시각을 넣어 주세요';
  end if;
  if p_starts_at < date_trunc('minute', now()) then
    raise exception '막힘: 시작 시각은 지금(분 단위) 이후여야 합니다';
  end if;
  if p_ends_at - p_starts_at not between interval '6 minutes' and interval '24 hours' then
    raise exception '막힘: 대회 길이는 6분 이상 24시간 이하여야 합니다';
  end if;
  insert into public.qz_contests (setter_id, title, starts_at, ends_at)
  values (v_uid, v_title, p_starts_at, p_ends_at)
  returning id into v_id;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_delete_contest(p_contest_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회는 지울 수 없습니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회는 지울 수 없습니다';
  end if;
  delete from public.qz_contests where id = p_contest_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_delete_question(p_question_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_q public.qz_questions;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  select * into v_c from public.qz_contests where id = v_q.contest_id;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 지울 수 없습니다';
  end if;
  -- 잠금: 대회 → 문항
  select * into v_c from public.qz_contests where id = v_q.contest_id for update;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 지울 수 없습니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  if v_q.approved then
    raise exception '막힘: 승인한 문항은 승인을 취소한 뒤 지울 수 있습니다';
  end if;
  delete from public.qz_questions where id = p_question_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_end_ai_draft(p_contest_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  if not exists (select 1 from public.qz_contests where id = p_contest_id and setter_id = v_uid) then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  delete from public.qz_ai_locks where contest_id = p_contest_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_get_attempt_list(p_contest_id uuid)
 RETURNS TABLE(display_name text, started_at timestamp with time zone, submitted_at timestamp with time zone, status text, score smallint, elapsed bigint, leave_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select c.setter_id into v_owner from public.qz_contests c where c.id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_owner is distinct from v_uid then
    raise exception '막힘: 대회 주인만 볼 수 있습니다';
  end if;
  return query
    select p.display_name,
           a.started_at,
           a.submitted_at,
           case when a.submitted_at is not null and a.is_late then 'late'
                when a.submitted_at is not null then 'submitted'
                when now() - a.started_at > interval '5 minutes' then 'overdue'
                else 'in_progress' end,
           a.score,
           floor(extract(epoch from (a.submitted_at - a.started_at)))::bigint,
           a.leave_count
      from public.qz_attempts a
      join public.qz_profiles p on p.user_id = a.player_id
     where a.contest_id = p_contest_id
     order by a.started_at;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_get_attempt_questions(p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  select * into v_c from public.qz_contests where id = v_a.contest_id;
  return jsonb_build_object(
    'attempt_id', v_a.id,
    'contest_id', v_a.contest_id,
    'contest_title', v_c.title,
    'started_at', v_a.started_at,
    'deadline', v_a.started_at + interval '5 minutes',
    'submitted_at', v_a.submitted_at,
    'is_late', v_a.is_late,
    'leave_count', v_a.leave_count,
    'server_now', now(),
    'questions', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'question_id', q.id,
                 'position', i.position,
                 'body', q.body,
                 -- no = 섞기 전 번호(서버로 보낼 값), text = 선택지 글. 배열 순서가 화면 순서
                 'choices', (select jsonb_agg(jsonb_build_object('no', o.no, 'text', q.choices[o.no]) order by o.ord)
                               from unnest(i.choice_order) with ordinality as o (no, ord)),
                 'my_choice', r.choice)
               order by i.position)
        from public.qz_attempt_items i
        join public.qz_questions q on q.id = i.question_id
        left join public.qz_responses r on r.attempt_id = i.attempt_id and r.question_id = i.question_id
       where i.attempt_id = v_a.id), '[]'::jsonb)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_get_contest(p_contest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_count integer;
  v_owner boolean := false;
  v_attempt jsonb;
begin
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    return null;
  end if;
  select count(*) into v_count from public.qz_questions q where q.contest_id = p_contest_id and q.approved;
  if v_uid is not null then
    v_owner := (v_c.setter_id = v_uid);
    select jsonb_build_object(
             'id', a.id,
             'started_at', a.started_at,
             'submitted_at', a.submitted_at,
             'is_late', a.is_late)
      into v_attempt
      from public.qz_attempts a
     where a.contest_id = p_contest_id and a.player_id = v_uid;
  end if;
  return jsonb_build_object(
    'id', v_c.id,
    'title', v_c.title,
    'starts_at', v_c.starts_at,
    'ends_at', v_c.ends_at,
    'status', case when now() < v_c.starts_at then 'upcoming'
                   when now() < v_c.ends_at then 'ongoing'
                   else 'ended' end,
    'server_now', now(),
    'reveal_at', v_c.ends_at + interval '5 minutes',
    -- 응시를 시작할 수 있는 대회인가(진행 중이고 승인 문항 5~20개) 〔2.2절 3번〕
    'startable', (v_c.starts_at <= now() and now() < v_c.ends_at and v_count between 5 and 20),
    'is_owner', v_owner,
    -- 승인 문항 수는 대회 주인에게만
    'approved_count', case when v_owner then v_count end,
    'my_attempt', v_attempt
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_get_leaderboard(p_contest_id uuid)
 RETURNS TABLE(rank bigint, display_name text, score integer, elapsed bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select t.rnk, t.display_name, t.score, t.elapsed
    from (
      select rank() over (order by a.score desc,
                                   floor(extract(epoch from (a.submitted_at - a.started_at))) asc) as rnk,
             p.display_name,
             a.score::integer as score,
             floor(extract(epoch from (a.submitted_at - a.started_at)))::bigint as elapsed
        from public.qz_attempts a
        join public.qz_profiles p on p.user_id = a.player_id
       where a.contest_id = p_contest_id
         and a.submitted_at is not null
         and a.is_late = false
    ) t
   order by t.rnk, t.elapsed, t.display_name;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_get_my_answers(p_contest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_c public.qz_contests;
  v_reveal boolean;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid;
  if not found then
    raise exception '막힘: 이 대회에 응시한 기록이 없습니다';
  end if;
  if v_a.submitted_at is null then
    raise exception '막힘: 제출한 뒤에 볼 수 있습니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  v_reveal := now() >= v_c.ends_at + interval '5 minutes';
  return jsonb_build_object(
    'contest_id', p_contest_id,
    'score', v_a.score,
    'is_late', v_a.is_late,
    'started_at', v_a.started_at,
    'submitted_at', v_a.submitted_at,
    'elapsed', floor(extract(epoch from (v_a.submitted_at - v_a.started_at)))::bigint,
    'revealed', v_reveal,
    'reveal_at', v_c.ends_at + interval '5 minutes',
    'answers', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'question_id', q.id,
                 'position', i.position,
                 'body', q.body,
                 'choices', (select jsonb_agg(jsonb_build_object('no', o.no, 'text', q.choices[o.no]) order by o.ord)
                               from unnest(i.choice_order) with ordinality as o (no, ord)),
                 'my_choice', r.choice)
               -- 공개 전에는 correct_choice 키 자체를 넣지 않음
               || case when v_reveal then jsonb_build_object('correct_choice', q.correct_choice) else '{}'::jsonb end
               order by i.position)
        from public.qz_attempt_items i
        join public.qz_questions q on q.id = i.question_id
        left join public.qz_responses r on r.attempt_id = i.attempt_id and r.question_id = i.question_id
       where i.attempt_id = v_a.id), '[]'::jsonb)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_is_contest_owner(p_contest_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.qz_contests c
    where c.id = p_contest_id
      and c.setter_id = auth.uid()
  );
$function$
;

CREATE OR REPLACE FUNCTION public.qz_list_contests()
 RETURNS TABLE(id uuid, title text, starts_at timestamp with time zone, ends_at timestamp with time zone, status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.title, c.starts_at, c.ends_at,
         case when now() < c.starts_at then 'upcoming'
              when now() < c.ends_at then 'ongoing'
              else 'ended' end
  from public.qz_contests c
  order by c.starts_at desc, c.created_at desc;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_norm_text(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select btrim(regexp_replace(
           regexp_replace(coalesce(p, ''), '[​‌‍⁠﻿]', '', 'g'),
           '[\s   -     　]+', ' ', 'g'));
$function$
;

CREATE OR REPLACE FUNCTION public.qz_record_leave(p_attempt_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_count integer;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  update public.qz_attempts set leave_count = leave_count + 1
   where id = p_attempt_id
   returning leave_count into v_count;
  return v_count;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_choice integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  -- 제출과 겹치지 않게 응시 행을 잠근 뒤 다시 읽음
  select * into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  if p_choice is null or p_choice not between 1 and 4 then
    raise exception '막힘: 선택지 번호는 1~4여야 합니다';
  end if;
  if not exists (select 1 from public.qz_attempt_items
                  where attempt_id = p_attempt_id and question_id = p_question_id) then
    raise exception '막힘: 이 응시의 문항이 아닙니다';
  end if;
  insert into public.qz_responses (attempt_id, question_id, choice, updated_at)
  values (p_attempt_id, p_question_id, p_choice::smallint, now())
  on conflict (attempt_id, question_id) do update set choice = excluded.choice, updated_at = excluded.updated_at;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_save_source(p_contest_id uuid, p_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_text text := coalesce(p_text, '');
  v_norm text;
  v_reverted integer;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 자료는 바꿀 수 없습니다';
  end if;
  -- 승인과 겹치지 않게 대회 행을 잠금
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 자료는 바꿀 수 없습니다';
  end if;
  if char_length(v_text) > 20000 then
    raise exception '막힘: 자료는 20,000자 이하여야 합니다';
  end if;
  insert into public.qz_contest_sources (contest_id, source_text, updated_at)
  values (p_contest_id, v_text, now())
  on conflict (contest_id) do update set source_text = excluded.source_text, updated_at = excluded.updated_at;

  -- 정규화: 폭 없는 글자 제거, 줄바꿈·탭·줄바꿈 없는 공백 등을 공백 1개로, 앞뒤 공백 제거 (D-Q6, qz_norm_text)
  v_norm := public.qz_norm_text(v_text);
  update public.qz_questions q
     set approved = false, approved_at = null
   where q.contest_id = p_contest_id
     and q.approved
     and (v_norm = ''
          or public.qz_norm_text(q.evidence) = ''
          or strpos(v_norm, public.qz_norm_text(q.evidence)) = 0);
  get diagnostics v_reverted = row_count;
  return jsonb_build_object('reverted', v_reverted);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_start_attempt(p_contest_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_c public.qz_contests;
  v_count integer;
  v_id uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select role into v_role from public.qz_profiles where user_id = v_uid;
  -- 출제자는 어느 대회에도 응시할 수 없음 (R-07, D-Q2, H-17)
  if v_role is distinct from 'player' then
    raise exception '막힘: 응시자만 응시할 수 있습니다';
  end if;
  -- 승인·승인 취소(대회 행 for update)와 겹치지 않게 함
  select * into v_c from public.qz_contests where id = p_contest_id for share;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if not (v_c.starts_at <= now() and now() < v_c.ends_at) then
    raise exception '막힘: 진행 중인 대회가 아닙니다';
  end if;
  select count(*) into v_count from public.qz_questions where contest_id = p_contest_id and approved;
  if v_count not between 5 and 20 then
    raise exception '막힘: 승인 문항이 5~20개인 대회만 응시할 수 있습니다';
  end if;
  if exists (select 1 from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid) then
    raise exception '막힘: 이미 응시한 대회입니다';
  end if;
  begin
    insert into public.qz_attempts (contest_id, player_id, started_at)
    values (p_contest_id, v_uid, now())
    returning id into v_id;
  exception
    -- 같은 요청을 동시에 보낸 경우 UNIQUE가 막음 (H-07)
    when unique_violation then
      raise exception '막힘: 이미 응시한 대회입니다';
  end;
  -- 문항 순서와 문항마다 선택지 순서를 섞음 (R-39). 선택지 순서는 문항마다 따로 섞도록 q.id를 참조함
  insert into public.qz_attempt_items (attempt_id, question_id, position, choice_order)
  select v_id,
         q.id,
         row_number() over (order by random())::smallint,
         (select array_agg(x order by random())
            from unnest(array[1, 2, 3, 4]::smallint[]) as x
           where q.id is not null)
    from public.qz_questions q
   where q.contest_id = p_contest_id and q.approved;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_submit_attempt(p_attempt_id uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_item jsonb;
  v_qid uuid;
  v_choice integer;
  v_late boolean;
  v_score integer;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  -- 동시에 두 번 제출해도 1번만 처리됨 (H-11)
  select * into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  if p_answers is not null and jsonb_typeof(p_answers) <> 'array' then
    raise exception '막힘: 답 목록 형식이 올바르지 않습니다';
  end if;
  for v_item in select value from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception '막힘: 답 목록 형식이 올바르지 않습니다';
    end if;
    begin
      v_qid := (v_item ->> 'question_id')::uuid;
      v_choice := (v_item ->> 'choice')::integer;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception '막힘: 답 목록 형식이 올바르지 않습니다';
    end;
    if v_choice is null then
      continue;  -- 미응답 (R-44)
    end if;
    if v_qid is null or not exists (select 1 from public.qz_attempt_items
                                     where attempt_id = p_attempt_id and question_id = v_qid) then
      raise exception '막힘: 이 응시의 문항이 아닙니다';
    end if;
    if v_choice not between 1 and 4 then
      raise exception '막힘: 선택지 번호는 1~4여야 합니다';
    end if;
    insert into public.qz_responses (attempt_id, question_id, choice, updated_at)
    values (p_attempt_id, v_qid, v_choice::smallint, now())
    on conflict (attempt_id, question_id) do update set choice = excluded.choice, updated_at = excluded.updated_at;
  end loop;

  v_late := now() - v_a.started_at > interval '5 minutes';
  if v_late then
    v_score := 0;
  else
    select count(*) into v_score
      from public.qz_responses r
      join public.qz_questions q on q.id = r.question_id
     where r.attempt_id = p_attempt_id and r.choice = q.correct_choice;
  end if;
  update public.qz_attempts
     set submitted_at = now(), is_late = v_late, score = v_score::smallint
   where id = p_attempt_id;
  return jsonb_build_object('submitted_at', now(), 'is_late', v_late, 'score', v_score);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_attempt_items_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_a public.qz_attempts;
begin
  if tg_op = 'UPDATE' then
    raise exception '막힘: 응시 문항 순서는 바꿀 수 없습니다';
  end if;
  if tg_op = 'DELETE' then
    select * into v_a from public.qz_attempts where id = old.attempt_id;
    if found and v_a.submitted_at is not null then
      raise exception '막힘: 이미 제출한 응시입니다';
    end if;
    return old;
  end if;
  select * into v_a from public.qz_attempts where id = new.attempt_id;
  if not found or v_a.submitted_at is not null then
    raise exception '막힘: 제출 전 응시에만 문항을 넣을 수 있습니다';
  end if;
  if not exists (select 1 from public.qz_questions q
                  where q.id = new.question_id and q.contest_id = v_a.contest_id and q.approved) then
    raise exception '막힘: 그 대회의 승인 문항이 아닙니다';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_attempts_insert_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_c public.qz_contests;
begin
  if new.submitted_at is not null or new.score is not null or new.is_late is not null then
    raise exception '막힘: 제출된 응시를 바로 만들 수 없습니다';
  end if;
  if new.leave_count <> 0 then
    raise exception '막힘: 새 응시의 이탈 횟수는 0이어야 합니다';
  end if;
  if new.started_at is distinct from now() then
    raise exception '막힘: 응시 시작 시각은 지금이어야 합니다';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = new.player_id and role = 'player') then
    raise exception '막힘: 응시자만 응시할 수 있습니다';
  end if;
  select * into v_c from public.qz_contests where id = new.contest_id;
  if not found or not (v_c.starts_at <= now() and now() < v_c.ends_at) then
    raise exception '막힘: 진행 중인 대회가 아닙니다';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_attempts_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_late boolean;
  v_score integer;
begin
  if tg_op = 'DELETE' then
    if old.submitted_at is not null then
      raise exception '막힘: 제출한 응시는 지울 수 없습니다';
    end if;
    return old;
  end if;
  if new.contest_id is distinct from old.contest_id
     or new.player_id is distinct from old.player_id
     or new.started_at is distinct from old.started_at then
    raise exception '막힘: 응시의 시작 정보는 바꿀 수 없습니다';
  end if;
  if old.submitted_at is not null then
    if new is distinct from old then
      raise exception '막힘: 제출한 응시는 바꿀 수 없습니다';
    end if;
    return new;
  end if;
  if new.leave_count < old.leave_count then
    raise exception '막힘: 이탈 횟수는 줄일 수 없습니다';
  end if;
  if new.submitted_at is not null then
    if new.submitted_at is distinct from now() then
      raise exception '막힘: 제출 시각은 DB의 현재 시각이어야 합니다';
    end if;
    v_late := now() - new.started_at > interval '5 minutes';
    if new.is_late is distinct from v_late then
      raise exception '막힘: 지각 여부가 제출 시각과 맞지 않습니다';
    end if;
    if v_late then
      v_score := 0;
    else
      select count(*) into v_score
        from public.qz_responses r
        join public.qz_questions q on q.id = r.question_id
       where r.attempt_id = new.id and r.choice = q.correct_choice;
    end if;
    if new.score is distinct from v_score then
      raise exception '막힘: 점수가 저장된 답과 맞지 않습니다';
    end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_contest_child_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_contest_id uuid;
  v_starts_at timestamptz;
begin
  if tg_op = 'UPDATE' and new.contest_id is distinct from old.contest_id then
    raise exception '막힘: 다른 대회로 옮길 수 없습니다';
  end if;
  if tg_op = 'DELETE' then
    v_contest_id := old.contest_id;
  else
    v_contest_id := new.contest_id;
  end if;
  select starts_at into v_starts_at from public.qz_contests where id = v_contest_id;
  -- 대회가 이미 지워지는 중(대회 삭제의 CASCADE)이면 v_starts_at이 비어 있음. 대회 삭제는 위 트리거가 시작 전에만 허용함
  if v_starts_at is not null and now() >= v_starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항·자료는 바꿀 수 없습니다';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_contests_insert_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.qz_profiles where user_id = new.setter_id and role = 'setter') then
    raise exception '막힘: 출제자만 대회를 열 수 있습니다';
  end if;
  if new.starts_at < date_trunc('minute', now()) then
    raise exception '막힘: 시작 시각은 지금(분 단위) 이후여야 합니다';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_contests_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- 기존 시작 시각으로 판단: 시작한 대회를 「시작 전」으로 되돌리는 수정도 막음
  if now() >= old.starts_at then
    raise exception '막힘: 이미 시작한 대회는 바꿀 수 없습니다';
  end if;
  if tg_op = 'UPDATE' and new.setter_id is distinct from old.setter_id then
    raise exception '막힘: 대회 주인은 바꿀 수 없습니다';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_profiles_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from auth.users u where u.id = old.user_id) then
      raise exception '막힘: 프로필은 지울 수 없습니다';
    end if;
    return old;
  end if;
  if new.user_id is distinct from old.user_id
     or new.role is distinct from old.role
     or new.display_name is distinct from old.display_name then
    raise exception '막힘: 역할과 이름은 바꿀 수 없습니다';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_questions_insert_draft()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.approved or new.approved_at is not null then
    raise exception '막힘: 문항은 초안으로만 넣을 수 있습니다. 승인은 승인 단추로 합니다';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_trg_responses_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_attempt_id uuid;
  v_submitted_at timestamptz;
begin
  if tg_op = 'UPDATE'
     and (new.attempt_id is distinct from old.attempt_id or new.question_id is distinct from old.question_id) then
    raise exception '막힘: 답의 응시·문항은 바꿀 수 없습니다';
  end if;
  if tg_op = 'DELETE' then
    v_attempt_id := old.attempt_id;
  else
    v_attempt_id := new.attempt_id;
  end if;
  select submitted_at into v_submitted_at from public.qz_attempts where id = v_attempt_id;
  if v_submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_unapprove_question(p_question_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_q public.qz_questions;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  select * into v_c from public.qz_contests where id = v_q.contest_id;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 바꿀 수 없습니다';
  end if;
  -- 잠금: 대회 → 문항
  select * into v_c from public.qz_contests where id = v_q.contest_id for update;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 바꿀 수 없습니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  if not v_q.approved then
    raise exception '막힘: 승인한 문항이 아닙니다';
  end if;
  update public.qz_questions set approved = false, approved_at = null where id = p_question_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_update_contest(p_contest_id uuid, p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_title text := btrim(coalesce(p_title, ''));
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  -- 기존 시작 시각으로 검사함 (H-34)
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회는 바꿀 수 없습니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회는 바꿀 수 없습니다';
  end if;
  if public.qz_norm_text(v_title) = '' or char_length(v_title) > 100 then
    raise exception '막힘: 대회 이름은 1~100자여야 합니다';
  end if;
  if p_starts_at is null or p_ends_at is null then
    raise exception '막힘: 시작·종료 시각을 넣어 주세요';
  end if;
  if p_starts_at < date_trunc('minute', now()) then
    raise exception '막힘: 시작 시각은 지금(분 단위) 이후여야 합니다';
  end if;
  if p_ends_at - p_starts_at not between interval '6 minutes' and interval '24 hours' then
    raise exception '막힘: 대회 길이는 6분 이상 24시간 이하여야 합니다';
  end if;
  update public.qz_contests
     set title = v_title, starts_at = p_starts_at, ends_at = p_ends_at
   where id = p_contest_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.qz_update_question(p_question_id uuid, p_body text, p_choices text[], p_correct_choice integer, p_criterion text, p_evidence text, p_evidence_source text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_q public.qz_questions;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  select * into v_c from public.qz_contests where id = v_q.contest_id;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 바꿀 수 없습니다';
  end if;
  -- 잠금: 대회 → 문항
  select * into v_c from public.qz_contests where id = v_q.contest_id for update;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회의 문항은 바꿀 수 없습니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  if v_q.approved then
    raise exception '막힘: 승인한 문항은 승인을 취소한 뒤 고칠 수 있습니다';
  end if;
  if public.qz_norm_text(p_body) = '' then
    raise exception '막힘: 문항 본문을 넣어 주세요';
  end if;
  if p_choices is null or array_ndims(p_choices) is distinct from 1 or cardinality(p_choices) <> 4
     or array_position(p_choices, null) is not null then
    raise exception '막힘: 선택지는 4개여야 합니다';
  end if;
  if p_correct_choice is null or p_correct_choice not between 1 and 4 then
    raise exception '막힘: 정답은 1~4 가운데 하나여야 합니다';
  end if;
  update public.qz_questions
     set body = p_body, choices = p_choices, correct_choice = p_correct_choice::smallint,
         criterion = coalesce(p_criterion, ''), evidence = coalesce(p_evidence, ''),
         evidence_source = coalesce(p_evidence_source, '')
   where id = p_question_id;
end;
$function$
;

-- ==== 5. 함수 주인 (34개) ====

alter function public.qz_add_question(p_contest_id uuid, p_body text, p_choices text[], p_correct_choice integer, p_criterion text, p_evidence text, p_evidence_source text, p_origin text) owner to postgres;
alter function public.qz_approve_question(p_question_id uuid) owner to postgres;
alter function public.qz_before_user_created(event jsonb) owner to postgres;
alter function public.qz_begin_ai_draft(p_contest_id uuid, p_text text) owner to postgres;
alter function public.qz_choose_role(p_role text, p_display_name text) owner to postgres;
alter function public.qz_create_contest(p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone) owner to postgres;
alter function public.qz_delete_contest(p_contest_id uuid) owner to postgres;
alter function public.qz_delete_question(p_question_id uuid) owner to postgres;
alter function public.qz_end_ai_draft(p_contest_id uuid) owner to postgres;
alter function public.qz_get_attempt_list(p_contest_id uuid) owner to postgres;
alter function public.qz_get_attempt_questions(p_attempt_id uuid) owner to postgres;
alter function public.qz_get_contest(p_contest_id uuid) owner to postgres;
alter function public.qz_get_leaderboard(p_contest_id uuid) owner to postgres;
alter function public.qz_get_my_answers(p_contest_id uuid) owner to postgres;
alter function public.qz_is_contest_owner(p_contest_id uuid) owner to postgres;
alter function public.qz_list_contests() owner to postgres;
alter function public.qz_norm_text(p text) owner to postgres;
alter function public.qz_record_leave(p_attempt_id uuid) owner to postgres;
alter function public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_choice integer) owner to postgres;
alter function public.qz_save_source(p_contest_id uuid, p_text text) owner to postgres;
alter function public.qz_start_attempt(p_contest_id uuid) owner to postgres;
alter function public.qz_submit_attempt(p_attempt_id uuid, p_answers jsonb) owner to postgres;
alter function public.qz_trg_attempt_items_lock() owner to postgres;
alter function public.qz_trg_attempts_insert_lock() owner to postgres;
alter function public.qz_trg_attempts_lock() owner to postgres;
alter function public.qz_trg_contest_child_lock() owner to postgres;
alter function public.qz_trg_contests_insert_lock() owner to postgres;
alter function public.qz_trg_contests_lock() owner to postgres;
alter function public.qz_trg_profiles_lock() owner to postgres;
alter function public.qz_trg_questions_insert_draft() owner to postgres;
alter function public.qz_trg_responses_lock() owner to postgres;
alter function public.qz_unapprove_question(p_question_id uuid) owner to postgres;
alter function public.qz_update_contest(p_contest_id uuid, p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone) owner to postgres;
alter function public.qz_update_question(p_question_id uuid, p_body text, p_choices text[], p_correct_choice integer, p_criterion text, p_evidence text, p_evidence_source text) owner to postgres;

-- ==== 6. 트리거 (10개, 모두 tgenabled=O: 켜짐) ====

CREATE TRIGGER qz_attempt_items_lock BEFORE INSERT OR DELETE OR UPDATE ON public.qz_attempt_items FOR EACH ROW EXECUTE FUNCTION qz_trg_attempt_items_lock();  -- tgenabled=O
CREATE TRIGGER qz_attempts_insert_lock BEFORE INSERT ON public.qz_attempts FOR EACH ROW EXECUTE FUNCTION qz_trg_attempts_insert_lock();  -- tgenabled=O
CREATE TRIGGER qz_attempts_lock BEFORE DELETE OR UPDATE ON public.qz_attempts FOR EACH ROW EXECUTE FUNCTION qz_trg_attempts_lock();  -- tgenabled=O
CREATE TRIGGER qz_contest_sources_lock BEFORE INSERT OR DELETE OR UPDATE ON public.qz_contest_sources FOR EACH ROW EXECUTE FUNCTION qz_trg_contest_child_lock();  -- tgenabled=O
CREATE TRIGGER qz_contests_insert_lock BEFORE INSERT ON public.qz_contests FOR EACH ROW EXECUTE FUNCTION qz_trg_contests_insert_lock();  -- tgenabled=O
CREATE TRIGGER qz_contests_lock BEFORE DELETE OR UPDATE ON public.qz_contests FOR EACH ROW EXECUTE FUNCTION qz_trg_contests_lock();  -- tgenabled=O
CREATE TRIGGER qz_profiles_lock BEFORE DELETE OR UPDATE ON public.qz_profiles FOR EACH ROW EXECUTE FUNCTION qz_trg_profiles_lock();  -- tgenabled=O
CREATE TRIGGER qz_questions_insert_draft BEFORE INSERT ON public.qz_questions FOR EACH ROW EXECUTE FUNCTION qz_trg_questions_insert_draft();  -- tgenabled=O
CREATE TRIGGER qz_questions_lock BEFORE INSERT OR DELETE OR UPDATE ON public.qz_questions FOR EACH ROW EXECUTE FUNCTION qz_trg_contest_child_lock();  -- tgenabled=O
CREATE TRIGGER qz_responses_lock BEFORE INSERT OR DELETE OR UPDATE ON public.qz_responses FOR EACH ROW EXECUTE FUNCTION qz_trg_responses_lock();  -- tgenabled=O

-- ==== 7. RLS (8개 테이블 모두 켜짐) ====

alter table public.qz_ai_locks enable row level security;  -- relforcerowsecurity=f
alter table public.qz_attempt_items enable row level security;  -- relforcerowsecurity=f
alter table public.qz_attempts enable row level security;  -- relforcerowsecurity=f
alter table public.qz_contest_sources enable row level security;  -- relforcerowsecurity=f
alter table public.qz_contests enable row level security;  -- relforcerowsecurity=f
alter table public.qz_profiles enable row level security;  -- relforcerowsecurity=f
alter table public.qz_questions enable row level security;  -- relforcerowsecurity=f
alter table public.qz_responses enable row level security;  -- relforcerowsecurity=f

-- ==== 8. 정책 (6개, 모두 select. insert·update·delete 정책은 없음) ====

create policy qz_attempts_select_own on public.qz_attempts as permissive for select to authenticated
  using ((player_id = ( SELECT auth.uid() AS uid)));

create policy qz_contest_sources_select_owner on public.qz_contest_sources as permissive for select to authenticated
  using (qz_is_contest_owner(contest_id));

create policy qz_contests_select_all on public.qz_contests as permissive for select to anon, authenticated
  using (true);

create policy qz_profiles_select_own on public.qz_profiles as permissive for select to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));

create policy qz_questions_select_owner on public.qz_questions as permissive for select to authenticated
  using (qz_is_contest_owner(contest_id));

create policy qz_responses_select_own on public.qz_responses as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM qz_attempts a
  WHERE ((a.id = qz_responses.attempt_id) AND (a.player_id = ( SELECT auth.uid() AS uid))))));

-- ==== 9. 권한 ====

-- 9.1 테이블 권한 (anon·authenticated·PUBLIC). 여기 없는 권한(모든 테이블의 insert·update·delete, qz_attempt_items·qz_ai_locks의 select)은 회수됨
grant select on public.qz_attempts to authenticated;
grant select on public.qz_contest_sources to authenticated;
grant select on public.qz_profiles to authenticated;
grant select on public.qz_questions to authenticated;
grant select on public.qz_responses to authenticated;

-- 9.2 열 권한 (테이블 전체 권한이 없는 경우만). qz_contests.setter_id는 select를 주지 않음 (DQ-7)
grant select (created_at, ends_at, id, starts_at, title) on public.qz_contests to anon;
grant select (created_at, ends_at, id, starts_at, title) on public.qz_contests to authenticated;

-- 9.3 함수 실행 권한 (PUBLIC·anon·authenticated)
grant execute on function public.qz_add_question(p_contest_id uuid, p_body text, p_choices text[], p_correct_choice integer, p_criterion text, p_evidence text, p_evidence_source text, p_origin text) to authenticated;
grant execute on function public.qz_approve_question(p_question_id uuid) to authenticated;
grant execute on function public.qz_begin_ai_draft(p_contest_id uuid, p_text text) to authenticated;
grant execute on function public.qz_choose_role(p_role text, p_display_name text) to authenticated;
grant execute on function public.qz_create_contest(p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone) to authenticated;
grant execute on function public.qz_delete_contest(p_contest_id uuid) to authenticated;
grant execute on function public.qz_delete_question(p_question_id uuid) to authenticated;
grant execute on function public.qz_end_ai_draft(p_contest_id uuid) to authenticated;
grant execute on function public.qz_get_attempt_list(p_contest_id uuid) to authenticated;
grant execute on function public.qz_get_attempt_questions(p_attempt_id uuid) to authenticated;
grant execute on function public.qz_get_contest(p_contest_id uuid) to anon;
grant execute on function public.qz_get_contest(p_contest_id uuid) to authenticated;
grant execute on function public.qz_get_leaderboard(p_contest_id uuid) to anon;
grant execute on function public.qz_get_leaderboard(p_contest_id uuid) to authenticated;
grant execute on function public.qz_get_my_answers(p_contest_id uuid) to authenticated;
grant execute on function public.qz_is_contest_owner(p_contest_id uuid) to authenticated;
grant execute on function public.qz_list_contests() to anon;
grant execute on function public.qz_list_contests() to authenticated;
grant execute on function public.qz_record_leave(p_attempt_id uuid) to authenticated;
grant execute on function public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_choice integer) to authenticated;
grant execute on function public.qz_save_source(p_contest_id uuid, p_text text) to authenticated;
grant execute on function public.qz_start_attempt(p_contest_id uuid) to authenticated;
grant execute on function public.qz_submit_attempt(p_attempt_id uuid, p_answers jsonb) to authenticated;
grant execute on function public.qz_unapprove_question(p_question_id uuid) to authenticated;
grant execute on function public.qz_update_contest(p_contest_id uuid, p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone) to authenticated;
grant execute on function public.qz_update_question(p_question_id uuid, p_body text, p_choices text[], p_correct_choice integer, p_criterion text, p_evidence text, p_evidence_source text) to authenticated;

-- 회수됨: 아래 함수는 PUBLIC·anon·authenticated 누구도 실행할 수 없음 (트리거 함수, 가입 훅, qz_norm_text)
-- qz_before_user_created, qz_norm_text, qz_trg_attempt_items_lock, qz_trg_attempts_insert_lock, qz_trg_attempts_lock, qz_trg_contest_child_lock, qz_trg_contests_insert_lock, qz_trg_contests_lock, qz_trg_profiles_lock, qz_trg_questions_insert_draft, qz_trg_responses_lock

-- 9.4 기본 권한 (pg_default_acl, 참고용 주석. 마지막 줄 role=postgres schema=(전역) objtype=f는 0007의 전역 회수)
-- default acl: role=postgres schema=public objtype=S acl={postgres=rwU/postgres}
-- default acl: role=postgres schema=public objtype=f acl={postgres=X/postgres}
-- default acl: role=postgres schema=(전역) objtype=f acl={postgres=X/postgres}
-- (나머지 기본 권한 줄 22개는 뺌)

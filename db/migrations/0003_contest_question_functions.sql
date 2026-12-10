-- ① 대회·문항 함수 (DESIGN 4.3, 4.4)
-- 모두 security definer + search_path = '' (H-29). 실패하면 「막힘: 까닭」 〔2.4절〕
-- 검사 순서: 로그인 → 역할 → 대회 주인 → 시각(now()) → 상태 → 값 (DESIGN 4.4)

-- 대회 목록: 누구나. 상태는 DB 시각으로 계산. setter_id는 돌려주지 않음 〔2.1절〕〔2.6.1항〕
create or replace function public.qz_list_contests()
returns table (id uuid, title text, starts_at timestamptz, ends_at timestamptz, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.title, c.starts_at, c.ends_at,
         case when now() < c.starts_at then 'upcoming'
              when now() < c.ends_at then 'ongoing'
              else 'ended' end
  from public.qz_contests c
  order by c.starts_at desc, c.created_at desc;
$$;

-- 대회 한 개: 누구나. 로그인 사용자면 주인 여부와 자기 응시 상태도 〔2.1절〕
create or replace function public.qz_get_contest(p_contest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
$$;

-- 역할과 이름: 처음 1번만 (R-05, R-83) 〔2.1절 「사용자의 역할」 불릿〕
create or replace function public.qz_choose_role(p_role text, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  if char_length(v_name) not between 1 and 30 then
    raise exception '막힘: 이름은 1~30자여야 합니다';
  end if;
  insert into public.qz_profiles (user_id, display_name, role) values (v_uid, v_name, p_role);
exception
  when unique_violation then
    raise exception '막힘: 역할과 이름은 이미 정해졌습니다';
end;
$$;

-- 대회 개최: 출제자만 〔2.2절 1번·3번〕 (R-10, R-12, R-13)
create or replace function public.qz_create_contest(p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
  if char_length(v_title) not between 1 and 100 then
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
$$;

-- 대회 수정: 대회 주인, 기존 시작 시각 전 〔2.2절 1번·3번〕 (R-15, R-16, H-34)
create or replace function public.qz_update_contest(p_contest_id uuid, p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
  v_title text := btrim(coalesce(p_title, ''));
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id for update;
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
  if char_length(v_title) not between 1 and 100 then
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
$$;

-- 대회 삭제: 대회 주인, 시작 전. 자료·문항은 함께 지워짐 (R-16)
create or replace function public.qz_delete_contest(p_contest_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
  end if;
  if now() >= v_c.starts_at then
    raise exception '막힘: 이미 시작한 대회는 지울 수 없습니다';
  end if;
  delete from public.qz_contests where id = p_contest_id;
end;
$$;

-- 자료 저장: 대회 주인, 시작 전, 20,000자 이하. 근거가 없어진 승인 문항은 초안으로 (R-29) 〔2.5절 3번〕
create or replace function public.qz_save_source(p_contest_id uuid, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
  -- 승인과 겹치지 않게 대회 행을 잠금
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 할 수 있습니다';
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

  -- 정규화: 앞뒤 공백 제거, 연속 공백·줄바꿈을 공백 1개로 (D-Q6)
  v_norm := btrim(regexp_replace(v_text, '\s+', ' ', 'g'));
  update public.qz_questions q
     set approved = false, approved_at = null
   where q.contest_id = p_contest_id
     and q.approved
     and (v_norm = ''
          or btrim(regexp_replace(q.evidence, '\s+', ' ', 'g')) = ''
          or strpos(v_norm, btrim(regexp_replace(q.evidence, '\s+', ' ', 'g'))) = 0);
  get diagnostics v_reverted = row_count;
  return jsonb_build_object('reverted', v_reverted);
end;
$$;

-- 문항 추가: 대회 주인, 시작 전, 초안으로만 (R-20, R-21) 〔2.2절 1번·2번〕
create or replace function public.qz_add_question(
  p_contest_id uuid, p_body text, p_choices text[], p_correct_choice integer,
  p_criterion text, p_evidence text, p_evidence_source text, p_origin text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
  if btrim(coalesce(p_body, '')) = '' then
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
$$;

-- 초안 수정: 대회 주인, 시작 전, 초안만 (R-27a)
create or replace function public.qz_update_question(
  p_question_id uuid, p_body text, p_choices text[], p_correct_choice integer,
  p_criterion text, p_evidence text, p_evidence_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_q public.qz_questions;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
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
  if v_q.approved then
    raise exception '막힘: 승인한 문항은 승인을 취소한 뒤 고칠 수 있습니다';
  end if;
  if btrim(coalesce(p_body, '')) = '' then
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
$$;

-- 초안 삭제: 대회 주인, 시작 전, 초안만 (R-27b)
create or replace function public.qz_delete_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_q public.qz_questions;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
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
  if v_q.approved then
    raise exception '막힘: 승인한 문항은 승인을 취소한 뒤 지울 수 있습니다';
  end if;
  delete from public.qz_questions where id = p_question_id;
end;
$$;

-- 승인: 대회 주인, 시작 전, 초안, 20개 상한, 승인 조건 4가지 (DESIGN 4.4) 〔2.5절 3번〕〔2.2절 3번〕
create or replace function public.qz_approve_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_contest_id uuid;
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
  select contest_id into v_contest_id from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  -- 1. 대회 주인, 시작 전, 초안
  -- 2. 대회 행을 잠근 뒤 개수를 셈: 동시 승인으로 20개를 넘지 않게 함 (H-16)
  select * into v_c from public.qz_contests where id = v_contest_id for update;
  if v_c.setter_id is distinct from v_uid then
    raise exception '막힘: 대회 주인만 승인할 수 있습니다';
  end if;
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
  select count(*) into v_count from public.qz_questions where contest_id = v_contest_id and approved;
  if v_count >= 20 then
    raise exception '막힘: 승인 문항은 20개까지입니다';
  end if;
  -- 3. 최상급 표현이 본문이나 선택지에 있으면 판단 기준이 있어야 함 (R-25a)
  if (v_q.body || ' ' || array_to_string(v_q.choices, ' ')) ~ '(가장|최초|최고|제일|최대|최소)'
     and btrim(v_q.criterion) = '' then
    raise exception '막힘: 최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 판단 기준을 넣어야 합니다';
  end if;
  -- 4. 근거 문장이 자료에 그대로 있어야 함 (R-25b, DQ-11)
  select source_text into v_source from public.qz_contest_sources where contest_id = v_contest_id;
  v_norm_source := btrim(regexp_replace(coalesce(v_source, ''), '\s+', ' ', 'g'));
  v_norm_evidence := btrim(regexp_replace(v_q.evidence, '\s+', ' ', 'g'));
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
  if btrim(regexp_replace(v_q.evidence_source, '\s+', ' ', 'g')) = '' then
    raise exception '막힘: 근거의 출처를 넣어야 합니다';
  end if;
  -- 6. 선택지 4개가 비어 있지 않고 서로 달라야 함 (R-25d)
  select array_agg(lower(btrim(regexp_replace(x, '\s+', ' ', 'g')))) into v_choices
    from unnest(v_q.choices) as x;
  if array_position(v_choices, '') is not null then
    raise exception '막힘: 빈 선택지가 있습니다';
  end if;
  if (select count(distinct x) from unnest(v_choices) as x) <> 4 then
    raise exception '막힘: 선택지 4개가 서로 달라야 합니다';
  end if;
  update public.qz_questions set approved = true, approved_at = now() where id = p_question_id;
end;
$$;

-- 승인 취소: 대회 주인, 시작 전, 승인 문항만 (R-27a, R-27b)
create or replace function public.qz_unapprove_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_q public.qz_questions;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_q from public.qz_questions where id = p_question_id for update;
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
  if not v_q.approved then
    raise exception '막힘: 승인한 문항이 아닙니다';
  end if;
  update public.qz_questions set approved = false, approved_at = null where id = p_question_id;
end;
$$;

-- 주인과 실행 권한 (DESIGN 4.3, 4.5의 4번)
alter function public.qz_list_contests() owner to postgres;
alter function public.qz_get_contest(uuid) owner to postgres;
alter function public.qz_choose_role(text, text) owner to postgres;
alter function public.qz_create_contest(text, timestamptz, timestamptz) owner to postgres;
alter function public.qz_update_contest(uuid, text, timestamptz, timestamptz) owner to postgres;
alter function public.qz_delete_contest(uuid) owner to postgres;
alter function public.qz_save_source(uuid, text) owner to postgres;
alter function public.qz_add_question(uuid, text, text[], integer, text, text, text, text) owner to postgres;
alter function public.qz_update_question(uuid, text, text[], integer, text, text, text) owner to postgres;
alter function public.qz_delete_question(uuid) owner to postgres;
alter function public.qz_approve_question(uuid) owner to postgres;
alter function public.qz_unapprove_question(uuid) owner to postgres;

revoke all on function
  public.qz_list_contests(),
  public.qz_get_contest(uuid),
  public.qz_choose_role(text, text),
  public.qz_create_contest(text, timestamptz, timestamptz),
  public.qz_update_contest(uuid, text, timestamptz, timestamptz),
  public.qz_delete_contest(uuid),
  public.qz_save_source(uuid, text),
  public.qz_add_question(uuid, text, text[], integer, text, text, text, text),
  public.qz_update_question(uuid, text, text[], integer, text, text, text),
  public.qz_delete_question(uuid),
  public.qz_approve_question(uuid),
  public.qz_unapprove_question(uuid)
  from public, anon, authenticated;

-- 외부인도: 목록, 대회 화면
grant execute on function public.qz_list_contests(), public.qz_get_contest(uuid) to anon, authenticated;
-- 로그인 사용자만
grant execute on function
  public.qz_choose_role(text, text),
  public.qz_create_contest(text, timestamptz, timestamptz),
  public.qz_update_contest(uuid, text, timestamptz, timestamptz),
  public.qz_delete_contest(uuid),
  public.qz_save_source(uuid, text),
  public.qz_add_question(uuid, text, text[], integer, text, text, text, text),
  public.qz_update_question(uuid, text, text[], integer, text, text, text),
  public.qz_delete_question(uuid),
  public.qz_approve_question(uuid),
  public.qz_unapprove_question(uuid)
  to authenticated;

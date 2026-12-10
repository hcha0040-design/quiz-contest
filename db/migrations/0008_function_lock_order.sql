-- ① 함수의 잠금 순서 고침 (security-reviewer ① 지적 2번·3번, DESIGN 4.4)
-- 2번: qz_unapprove_question이 대회 행을 잠그지 않아, 시작 직전의 승인 취소와 시작 직후의 응시 시작이 겹치면
--      응시에 초안 문항이 들어갈 수 있었음. 승인·자료 저장처럼 대회 행을 for update로 잠금 (H-13, R-15)
-- 3번: 주인·본인 확인보다 잠금이 먼저였음. DESIGN 4.4의 순서(로그인 → 역할 → 주인 → 응시 본인 → 시각 → 잠금)대로
--      먼저 잠그지 않고 읽어 주인·본인·시각을 확인한 뒤 잠금. 잠근 뒤에는 다시 읽은 값으로 시각·상태를 다시 확인함
--      (주인 setter_id, 응시자 player_id, 문항의 contest_id는 트리거가 바꾸지 못하게 하므로 잠그기 전 값으로 확인해도 됨)
-- 잠금 순서는 모든 함수에서 대회 → 문항, 응시 하나로 같게 함(교착을 피함)
-- 같은 서명으로 바꾸므로 주인·실행 권한은 그대로임. 끝에서 한 번 더 적음

-- 대회 수정 (R-15, R-16, H-34)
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

-- 대회 삭제 (R-16)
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
$$;

-- 자료 저장 (R-29) 〔2.5절 3번〕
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

-- 초안 수정 (R-27a)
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

-- 초안 삭제 (R-27b)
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
$$;

-- 승인 (DESIGN 4.4) 〔2.5절 3번〕〔2.2절 3번〕
create or replace function public.qz_approve_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  -- 3. 최상급 표현이 본문이나 선택지에 있으면 판단 기준이 있어야 함 (R-25a)
  if (v_q.body || ' ' || array_to_string(v_q.choices, ' ')) ~ '(가장|최초|최고|제일|최대|최소)'
     and btrim(v_q.criterion) = '' then
    raise exception '막힘: 최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 판단 기준을 넣어야 합니다';
  end if;
  -- 4. 근거 문장이 자료에 그대로 있어야 함 (R-25b, DQ-11)
  select source_text into v_source from public.qz_contest_sources where contest_id = v_q.contest_id;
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

-- 승인 취소 (R-27a, R-27b). 지적 2번: 대회 행을 잠가 응시 시작(for share)과 겹치지 않게 함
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
$$;

-- 답 저장 (R-33a, R-37b). 본인 확인 → 응시 행 잠금 → 제출 여부
create or replace function public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_choice integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- 제출 (R-36~R-38, R-50, H-11). 본인 확인 → 응시 행 잠금 → 제출 여부
create or replace function public.qz_submit_attempt(p_attempt_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- 이탈 기록 (R-40, R-40a, H-12). 본인 확인 → 응시 행 잠금 → 제출 여부
create or replace function public.qz_record_leave(p_attempt_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- 주인과 실행 권한 (DESIGN 4.3, 4.5의 4번). create or replace는 그대로 두지만 한 번 더 적음
alter function public.qz_update_contest(uuid, text, timestamptz, timestamptz) owner to postgres;
alter function public.qz_delete_contest(uuid) owner to postgres;
alter function public.qz_save_source(uuid, text) owner to postgres;
alter function public.qz_update_question(uuid, text, text[], integer, text, text, text) owner to postgres;
alter function public.qz_delete_question(uuid) owner to postgres;
alter function public.qz_approve_question(uuid) owner to postgres;
alter function public.qz_unapprove_question(uuid) owner to postgres;
alter function public.qz_save_response(uuid, uuid, integer) owner to postgres;
alter function public.qz_submit_attempt(uuid, jsonb) owner to postgres;
alter function public.qz_record_leave(uuid) owner to postgres;

revoke all on function
  public.qz_update_contest(uuid, text, timestamptz, timestamptz),
  public.qz_delete_contest(uuid),
  public.qz_save_source(uuid, text),
  public.qz_update_question(uuid, text, text[], integer, text, text, text),
  public.qz_delete_question(uuid),
  public.qz_approve_question(uuid),
  public.qz_unapprove_question(uuid),
  public.qz_save_response(uuid, uuid, integer),
  public.qz_submit_attempt(uuid, jsonb),
  public.qz_record_leave(uuid)
  from public, anon, authenticated;
grant execute on function
  public.qz_update_contest(uuid, text, timestamptz, timestamptz),
  public.qz_delete_contest(uuid),
  public.qz_save_source(uuid, text),
  public.qz_update_question(uuid, text, text[], integer, text, text, text),
  public.qz_delete_question(uuid),
  public.qz_approve_question(uuid),
  public.qz_unapprove_question(uuid),
  public.qz_save_response(uuid, uuid, integer),
  public.qz_submit_attempt(uuid, jsonb),
  public.qz_record_leave(uuid)
  to authenticated;

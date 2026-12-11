-- ④ 공백 검사 공통 함수 (E-04, security-reviewer ④ 지적 1·2·3, rules-checker ④ 지적 2) 〔2.5절 3번〕
-- btrim(text)는 스페이스만 떼어, 판단 기준이 줄바꿈·탭뿐이어도 「채워짐」으로 보고 최상급 문항을 승인했음
-- (2026-12-11 배포 판 3082241에서 재현: 기준 줄바꿈·탭 → 승인, 스페이스 3개 → 막힘). DESIGN 4.4 3번 「앞뒤 공백을 뗀 뒤 비어 있지 않아야」와 다름
-- qz_norm_text: 폭 없는 글자(U+200B~200D, U+2060, U+FEFF)를 지우고, 줄바꿈·탭·줄바꿈 없는 공백(U+00A0)·전각 공백 등
-- 모든 공백 덩어리를 스페이스 1개로 바꾼 뒤 앞뒤를 뗌. 본문·선택지·판단 기준·근거·출처 검사와 자료 비교에 모두 씀
-- 저장하는 값은 바꾸지 않음(검사에만 씀). 같은 서명으로 바꾸므로 기존 함수의 주인·실행 권한은 그대로임. 끝에서 한 번 더 적음

create or replace function public.qz_norm_text(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
           regexp_replace(coalesce(p, ''), '[\u200B\u200C\u200D\u2060\uFEFF]', '', 'g'),
           '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+', ' ', 'g'));
$$;

-- 문항 넣기 (R-20, R-21). 본문 검사만 바꿈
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
$$;

-- 주인과 실행 권한 (DESIGN 4.3, 4.5). qz_norm_text는 함수 안에서만 쓰므로 아무에게도 주지 않음
alter function public.qz_norm_text(text) owner to postgres;
alter function public.qz_add_question(uuid, text, text[], integer, text, text, text, text) owner to postgres;
alter function public.qz_save_source(uuid, text) owner to postgres;
alter function public.qz_update_question(uuid, text, text[], integer, text, text, text) owner to postgres;
alter function public.qz_approve_question(uuid) owner to postgres;

revoke all on function public.qz_norm_text(text) from public, anon, authenticated;
revoke all on function
  public.qz_add_question(uuid, text, text[], integer, text, text, text, text),
  public.qz_save_source(uuid, text),
  public.qz_update_question(uuid, text, text[], integer, text, text, text),
  public.qz_approve_question(uuid)
  from public, anon, authenticated;
grant execute on function
  public.qz_add_question(uuid, text, text[], integer, text, text, text, text),
  public.qz_save_source(uuid, text),
  public.qz_update_question(uuid, text, text[], integer, text, text, text),
  public.qz_approve_question(uuid)
  to authenticated;

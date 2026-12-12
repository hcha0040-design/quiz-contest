-- ⑦ 이름 검사를 qz_norm_text로 (E-15, security-reviewer ⑦ 지적 2) 〔2.1절 「사용자의 역할」 불릿〕〔2.2절 1번〕
-- 고치기 전(0003 `0d27d47`, 0008 `ec93d55`, 0001의 CHECK): 대회 이름·표시 이름의 길이를 btrim으로 셈.
--   btrim은 스페이스만 떼므로 폭 없는 글자(U+200B)·줄바꿈·탭뿐인 이름이 1자로 통과했음(E-04와 같은 종류)
-- 고친 뒤: 비었는지는 public.qz_norm_text(0010)로 봄. 상한(대회 이름 100자, 표시 이름 30자)은 저장하는 값(btrim)의 길이로 그대로 봄
-- 저장하는 값은 그대로 btrim한 글임(보이는 글을 바꾸지 않음). 막힘 글도 그대로임
-- 같은 서명으로 바꾸므로 주인·실행 권한은 그대로임. 끝에서 주인을 한 번 더 적음

-- 역할과 이름: 처음 1번만 (R-05, R-83)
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
  if public.qz_norm_text(v_name) = '' or char_length(v_name) > 30 then
    raise exception '막힘: 이름은 1~30자여야 합니다';
  end if;
  insert into public.qz_profiles (user_id, display_name, role) values (v_uid, v_name, p_role);
exception
  when unique_violation then
    raise exception '막힘: 역할과 이름은 이미 정해졌습니다';
end;
$$;

-- 대회 개최: 출제자만 (R-10, R-12, R-13)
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
$$;

-- 대회 수정 (R-15, R-16, H-34). 0008의 잠금 순서 그대로, 이름 검사만 바꿈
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
$$;

alter function public.qz_choose_role(text, text) owner to postgres;
alter function public.qz_create_contest(text, timestamptz, timestamptz) owner to postgres;
alter function public.qz_update_contest(uuid, text, timestamptz, timestamptz) owner to postgres;

-- 이중 잠금: 테이블 CHECK도 같은 기준으로 (0001의 btrim CHECK를 바꿈). 적용 전에 어긋나는 행이 0개임을 확인함
alter table public.qz_contests
  drop constraint qz_contests_title_check,
  add constraint qz_contests_title_check
    check (public.qz_norm_text(title) <> '' and char_length(btrim(title)) <= 100);
alter table public.qz_profiles
  drop constraint qz_profiles_display_name_check,
  add constraint qz_profiles_display_name_check
    check (public.qz_norm_text(display_name) <> '' and char_length(btrim(display_name)) <= 30);

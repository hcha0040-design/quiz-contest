-- ① 이중 잠금 트리거 (DESIGN 4.1)
-- 함수의 검사와 별도로 트리거가 한 번 더 막음. 함수에 실수가 있어도 규칙이 지켜지게 함
-- 트리거 함수는 아무에게도 실행 권한을 주지 않음(트리거로 실행될 때는 EXECUTE를 검사하지 않음)

-- qz_contests: 시작 뒤 수정·삭제 금지, 주인 변경 금지 (R-15, H-13, H-34) 〔2.2절 3번〕
create or replace function public.qz_trg_contests_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
create trigger qz_contests_lock
  before update or delete on public.qz_contests
  for each row execute function public.qz_trg_contests_lock();

-- qz_contest_sources, qz_questions: 시작 뒤 추가·수정·삭제 금지 (R-15, H-13)
create or replace function public.qz_trg_contest_child_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
create trigger qz_contest_sources_lock
  before insert or update or delete on public.qz_contest_sources
  for each row execute function public.qz_trg_contest_child_lock();
create trigger qz_questions_lock
  before insert or update or delete on public.qz_questions
  for each row execute function public.qz_trg_contest_child_lock();

-- qz_responses: 제출한 응시의 답은 추가·수정 금지 (R-35, H-08)
create or replace function public.qz_trg_responses_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_submitted_at timestamptz;
begin
  if tg_op = 'UPDATE'
     and (new.attempt_id is distinct from old.attempt_id or new.question_id is distinct from old.question_id) then
    raise exception '막힘: 답의 응시·문항은 바꿀 수 없습니다';
  end if;
  select submitted_at into v_submitted_at from public.qz_attempts where id = new.attempt_id;
  if v_submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  return new;
end;
$$;
create trigger qz_responses_lock
  before insert or update on public.qz_responses
  for each row execute function public.qz_trg_responses_lock();

-- qz_attempts: 시작 정보 변경 금지, 제출 결과는 한 번만, 이탈 횟수는 줄일 수 없음 (R-66, R-40a, H-04, H-12)
create or replace function public.qz_trg_attempts_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.contest_id is distinct from old.contest_id
     or new.player_id is distinct from old.player_id
     or new.started_at is distinct from old.started_at then
    raise exception '막힘: 응시의 시작 정보는 바꿀 수 없습니다';
  end if;
  if old.submitted_at is not null
     and (new.submitted_at is distinct from old.submitted_at
          or new.score is distinct from old.score
          or new.is_late is distinct from old.is_late) then
    raise exception '막힘: 제출 결과는 바꿀 수 없습니다';
  end if;
  if new.leave_count < old.leave_count then
    raise exception '막힘: 이탈 횟수는 줄일 수 없습니다';
  end if;
  if old.submitted_at is not null and new.leave_count <> old.leave_count then
    raise exception '막힘: 제출한 뒤에는 이탈 횟수가 바뀌지 않습니다';
  end if;
  return new;
end;
$$;
create trigger qz_attempts_lock
  before update on public.qz_attempts
  for each row execute function public.qz_trg_attempts_lock();

-- qz_profiles: 역할·이름은 처음 정한 뒤 바꿀 수 없음 (R-05, R-83, H-06)
create or replace function public.qz_trg_profiles_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
     or new.role is distinct from old.role
     or new.display_name is distinct from old.display_name then
    raise exception '막힘: 역할과 이름은 바꿀 수 없습니다';
  end if;
  return new;
end;
$$;
create trigger qz_profiles_lock
  before update on public.qz_profiles
  for each row execute function public.qz_trg_profiles_lock();

-- 주인과 실행 권한: 아무에게도 주지 않음
alter function public.qz_trg_contests_lock() owner to postgres;
alter function public.qz_trg_contest_child_lock() owner to postgres;
alter function public.qz_trg_responses_lock() owner to postgres;
alter function public.qz_trg_attempts_lock() owner to postgres;
alter function public.qz_trg_profiles_lock() owner to postgres;
revoke all on function
  public.qz_trg_contests_lock(),
  public.qz_trg_contest_child_lock(),
  public.qz_trg_responses_lock(),
  public.qz_trg_attempts_lock(),
  public.qz_trg_profiles_lock()
  from public, anon, authenticated;

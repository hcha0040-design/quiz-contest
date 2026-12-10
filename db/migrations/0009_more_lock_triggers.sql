-- ① 이중 잠금 트리거 더하기 (security-reviewer ① 지적 4번, DESIGN 4.1) 〔2.1절〕〔2.2절 4번·5번〕〔2.3절 5번〕
-- 고치기 전(2804746): 관리자 역할로 아래 네 가지가 모두 허용됐음
--   (a) 프로필 삭제 (b) 제출한 응시의 답 삭제 (c) 제출한 응시 삭제 (d) 미제출 응시를 「10분 걸렸지만 지각 아님, 20점」으로 바꿈
-- 함수의 검사와 별도로 트리거가 막음. 시험용 시각 옮기기(TEST-PLAN 0.4 방법 2)는 트리거를 잠시 끄므로 그대로 됨

-- qz_profiles: 역할·이름 변경 금지(그대로) + 삭제 금지 (R-05, R-83, H-06)
-- 계정 자체를 지워 auth.users 행이 함께 지워지는 경우(CASCADE)만 허용함. 그때는 역할을 다시 고를 사용자도 없음
create or replace function public.qz_trg_profiles_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
drop trigger qz_profiles_lock on public.qz_profiles;
create trigger qz_profiles_lock
  before update or delete on public.qz_profiles
  for each row execute function public.qz_trg_profiles_lock();

-- qz_attempts (R-36~R-38, R-40a, R-66, H-04, H-05, H-12)
--   시작 정보(contest_id, player_id, started_at)는 바꿀 수 없음(그대로)
--   제출한 응시는 어떤 열도 바꿀 수 없고 지울 수 없음
--   제출할 때(submitted_at이 NULL → 값): submitted_at = now(), is_late = (now() - started_at > 5분),
--   score = 지각이면 0, 아니면 저장된 답 가운데 정답 수. DB가 계산한 값이 아니면 거부
--   leave_count는 줄일 수 없음(그대로)
create or replace function public.qz_trg_attempts_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
drop trigger qz_attempts_lock on public.qz_attempts;
create trigger qz_attempts_lock
  before update or delete on public.qz_attempts
  for each row execute function public.qz_trg_attempts_lock();

-- qz_responses: 제출한 응시의 답은 추가·수정·삭제 금지 (R-35, H-08, H-09)
-- 제출 전 응시를 지울 때의 CASCADE는 응시 행이 이미 없으므로 허용됨(제출한 응시는 위 트리거가 지우지 못하게 함)
create or replace function public.qz_trg_responses_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
drop trigger qz_responses_lock on public.qz_responses;
create trigger qz_responses_lock
  before insert or update or delete on public.qz_responses
  for each row execute function public.qz_trg_responses_lock();

-- 주인과 실행 권한: 아무에게도 주지 않음(그대로)
alter function public.qz_trg_profiles_lock() owner to postgres;
alter function public.qz_trg_attempts_lock() owner to postgres;
alter function public.qz_trg_responses_lock() owner to postgres;
revoke all on function
  public.qz_trg_profiles_lock(),
  public.qz_trg_attempts_lock(),
  public.qz_trg_responses_lock()
  from public, anon, authenticated;

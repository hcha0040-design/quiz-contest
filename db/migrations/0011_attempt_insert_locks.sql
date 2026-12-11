-- ⑤ 응시 추가와 응시 문항 목록의 이중 잠금 (security-reviewer ⑤ 지적 2, DESIGN 4.1 이중 잠금) 〔2.2절 3번·5번〕〔2.3절 5번〕
-- 고치기 전(b48906d의 0009, 배포 020ca40): qz_attempts 트리거가 수정·삭제만 막아, 관리자 역할로
--   「10분 걸렸지만 지각 아님, 20점」인 제출된 응시를 INSERT로 바로 만들 수 있었음(순위표 1위). qz_attempt_items에는 트리거가 없었음
-- anon·authenticated는 INSERT 권한이 없어 그대로 막힘(0002). 시험용 시각 옮기기(TEST-PLAN 0.4 방법 2)는 트리거를 잠시 끄므로 그대로 됨

-- qz_attempts 추가: qz_start_attempt가 넣는 모양만 허용
--   제출 전(submitted_at·score·is_late 비어 있음), 이탈 0, started_at = now(), 응시자 역할, 진행 중인 대회
create or replace function public.qz_trg_attempts_insert_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
create trigger qz_attempts_insert_lock
  before insert on public.qz_attempts
  for each row execute function public.qz_trg_attempts_insert_lock();

-- qz_attempt_items: 섞은 순서는 시작할 때 한 번 정하고 바꾸지 않음 (R-33, R-39)
--   추가: 제출 전 응시에만, 그 대회의 승인 문항만. 수정: 금지. 삭제: 제출한 응시는 금지
--   제출 전 응시를 지울 때의 CASCADE는 응시 행이 이미 없으므로 허용됨
create or replace function public.qz_trg_attempt_items_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
create trigger qz_attempt_items_lock
  before insert or update or delete on public.qz_attempt_items
  for each row execute function public.qz_trg_attempt_items_lock();

-- 주인과 실행 권한: 아무에게도 주지 않음(트리거로만 실행)
alter function public.qz_trg_attempts_insert_lock() owner to postgres;
alter function public.qz_trg_attempt_items_lock() owner to postgres;
revoke all on function public.qz_trg_attempts_insert_lock() from public, anon, authenticated;
revoke all on function public.qz_trg_attempt_items_lock() from public, anon, authenticated;

-- ⑦ 대회·문항 추가의 이중 잠금 (security-reviewer ⑦ 지적 1, E-08·0011과 같은 원칙, DESIGN 0장 6번) 〔2.2절 1번·3번〕〔2.5절 3번〕
-- 고치기 전(0005 `2804746`): qz_contests 트리거는 수정·삭제만, qz_questions 추가 트리거는 시각만 봐서,
--   관리자 역할로 approved=true 문항(승인 조건을 거치지 않은 것)이나, 주인이 응시자이거나 이미 시작한 대회를 INSERT로 바로 넣을 수 있었음
-- anon·authenticated는 INSERT 권한이 없어 그대로 막힘(0002). 시험용 시각 옮기기(TEST-PLAN 0.4 방법 2)는 UPDATE이고 트리거를 잠시 끄므로 그대로 됨

-- qz_questions 추가: 초안만 (승인은 qz_approve_question이 조건을 검사한 뒤 UPDATE로만 함). qz_add_question이 넣는 모양
create or replace function public.qz_trg_questions_insert_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.approved or new.approved_at is not null then
    raise exception '막힘: 문항은 초안으로만 넣을 수 있습니다. 승인은 승인 단추로 합니다';
  end if;
  return new;
end;
$$;
create trigger qz_questions_insert_draft
  before insert on public.qz_questions
  for each row execute function public.qz_trg_questions_insert_draft();

-- qz_contests 추가: qz_create_contest가 넣는 모양만 허용
--   주인이 출제자 역할, 시작 시각이 지금(분 단위) 이후. 분 단위인 까닭: 「지금 분」에 시작하는 대회를 열 수 있음(qz_create_contest와 같은 기준, C-03)
create or replace function public.qz_trg_contests_insert_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.qz_profiles where user_id = new.setter_id and role = 'setter') then
    raise exception '막힘: 출제자만 대회를 열 수 있습니다';
  end if;
  if new.starts_at < date_trunc('minute', now()) then
    raise exception '막힘: 시작 시각은 지금(분 단위) 이후여야 합니다';
  end if;
  return new;
end;
$$;
create trigger qz_contests_insert_lock
  before insert on public.qz_contests
  for each row execute function public.qz_trg_contests_insert_lock();

alter function public.qz_trg_questions_insert_draft() owner to postgres;
alter function public.qz_trg_contests_insert_lock() owner to postgres;
revoke all on function public.qz_trg_questions_insert_draft() from public, anon, authenticated;
revoke all on function public.qz_trg_contests_insert_lock() from public, anon, authenticated;

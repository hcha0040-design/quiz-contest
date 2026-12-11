-- ⑥ AI 초안 시작 검사와 대회마다 하나만 처리 (security-reviewer ⑥ 지적 1·2와 참고 1, 2026-12-11 사용자 결정) 〔2.5절 1번·2번〕
-- 고치기 전(814a524의 actions.ts, 배포 2ee846e)
--   - 자료가 비었는지 JS trim()으로 봐서 폭 없는 글자(U+200B)만 있는 자료도 AI를 부르고 초안을 저장함(E-10)
--   - 빈 자료로 ai-draft를 누르면 빈 자료를 먼저 저장해 승인 문항이 초안으로 돌아감
--   - 같은 대회에서 동시에 여러 번 부를 수 있었음
-- 고친 뒤
--   - qz_begin_ai_draft: 로그인·주인·시작 전 → 자료가 qz_norm_text 기준으로 비었으면 「막힘」(자료를 저장하지 않음)
--     → 같은 대회에 처리 중인 요청이 있으면 「막힘」 → 자료 저장(qz_save_source)
--   - qz_end_ai_draft: 처리가 끝나면(성공·실패 모두) 표시를 지움. 함수가 끊겨 지우지 못해도 65초 뒤에는 새 요청을 받음
--   - 시각은 DB now()만 씀

create table public.qz_ai_locks (
  contest_id   uuid primary key references public.qz_contests(id) on delete cascade,
  locked_until timestamptz not null
);
alter table public.qz_ai_locks enable row level security;
revoke all on table public.qz_ai_locks from public, anon, authenticated;

create or replace function public.qz_begin_ai_draft(p_contest_id uuid, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

create or replace function public.qz_end_ai_draft(p_contest_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

alter function public.qz_begin_ai_draft(uuid, text) owner to postgres;
alter function public.qz_end_ai_draft(uuid) owner to postgres;
revoke all on function public.qz_begin_ai_draft(uuid, text) from public, anon, authenticated;
revoke all on function public.qz_end_ai_draft(uuid) from public, anon, authenticated;
grant execute on function public.qz_begin_ai_draft(uuid, text) to authenticated;
grant execute on function public.qz_end_ai_draft(uuid) to authenticated;

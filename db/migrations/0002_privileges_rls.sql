-- ① 권한 회수와 RLS 정책 (DESIGN 4.1, 4.2, 4.5)
-- 〔1.2절 「앱은 허점이 없어야」 불릿〕〔2.4절〕〔2.7.1항〕
-- 4겹: (1) RLS 켜기 (2) 테이블 권한 회수 뒤 SELECT만 (3) SELECT 정책만 (4) 함수 실행 권한

-- (2) 기본 권한 회수: Supabase는 public 스키마의 새 객체에 anon·authenticated 권한을 기본으로 줌
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, public;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, public;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, public;

-- (2) 7개 테이블의 모든 권한 회수
revoke all on table
  public.qz_profiles, public.qz_contests, public.qz_contest_sources, public.qz_questions,
  public.qz_attempts, public.qz_attempt_items, public.qz_responses
  from anon, authenticated, public;

-- (2) 4.2 표의 「○」·「자기 행만」인 SELECT만 다시 줌. INSERT·UPDATE·DELETE는 어디에도 주지 않음
-- qz_contests: setter_id 열은 주지 않음 (DQ-7)
grant select (id, title, starts_at, ends_at, created_at) on public.qz_contests to anon, authenticated;
-- 보이는 행은 아래 RLS 정책이 정함
grant select on public.qz_profiles, public.qz_contest_sources, public.qz_questions,
  public.qz_attempts, public.qz_responses to authenticated;
-- qz_attempt_items: 아무에게도 주지 않음 (함수로만)

-- (1) 모든 qz_ 테이블에 RLS 켜기 (H-30)
alter table public.qz_profiles        enable row level security;
alter table public.qz_contests        enable row level security;
alter table public.qz_contest_sources enable row level security;
alter table public.qz_questions       enable row level security;
alter table public.qz_attempts        enable row level security;
alter table public.qz_attempt_items   enable row level security;
alter table public.qz_responses       enable row level security;

-- 대회 주인 판정 (DESIGN 4.3 qz_is_contest_owner)
-- RLS 정책은 요청한 사람의 권한으로 실행되므로 authenticated에게 실행 권한이 필요함.
-- setter_id는 authenticated가 읽을 수 없으므로 security definer로 읽고, 「호출자 자신이 주인인가」만 돌려줌
create or replace function public.qz_is_contest_owner(p_contest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.qz_contests c
    where c.id = p_contest_id
      and c.setter_id = auth.uid()
  );
$$;
alter function public.qz_is_contest_owner(uuid) owner to postgres;
revoke all on function public.qz_is_contest_owner(uuid) from public, anon, authenticated;
grant execute on function public.qz_is_contest_owner(uuid) to authenticated;

-- (3) SELECT 정책만 만듦. 쓰기 정책은 만들지 않으므로, 권한 회수가 빠져도 RLS가 직접 쓰기를 거부함
create policy qz_profiles_select_own on public.qz_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy qz_contests_select_all on public.qz_contests
  for select to anon, authenticated
  using (true);

create policy qz_contest_sources_select_owner on public.qz_contest_sources
  for select to authenticated
  using (public.qz_is_contest_owner(contest_id));

create policy qz_questions_select_owner on public.qz_questions
  for select to authenticated
  using (public.qz_is_contest_owner(contest_id));

create policy qz_attempts_select_own on public.qz_attempts
  for select to authenticated
  using (player_id = (select auth.uid()));

create policy qz_responses_select_own on public.qz_responses
  for select to authenticated
  using (exists (
    select 1 from public.qz_attempts a
    where a.id = qz_responses.attempt_id
      and a.player_id = (select auth.uid())
  ));
-- qz_attempt_items: 정책 없음 = RLS가 모든 직접 요청을 거부함

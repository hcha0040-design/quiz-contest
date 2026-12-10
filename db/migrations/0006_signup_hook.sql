-- ① 이메일 가입을 막는 훅 (DESIGN 9.3, DQ-1, H-32)
-- 「Allow new users to sign up」과 Email 공급자를 끄면 깃허브 첫 로그인·채점용 이메일 로그인까지 막히므로,
-- 둘은 켜 두고 Before User Created 훅으로 깃허브가 아닌 새 가입을 거부함
-- 연결: 대시보드 Authentication → Hooks → Before User Created → Postgres 함수 public.qz_before_user_created

create or replace function public.qz_before_user_created(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(event -> 'user' -> 'app_metadata' ->> 'provider', '') = 'github' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', '깃허브로만 가입할 수 있습니다'));
end;
$$;
alter function public.qz_before_user_created(jsonb) owner to postgres;

-- Supabase Auth만 부를 수 있게 함. 외부인·로그인 사용자는 부를 수 없음 (H-31)
revoke all on function public.qz_before_user_created(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.qz_before_user_created(jsonb) to supabase_auth_admin;

-- ① 채점용 계정 5개의 역할·이름 (DESIGN 9.2) 〔4.2절 1번〕
-- 계정은 사용자가 대시보드 「Add user → Create new user」(Auto Confirm User)로 먼저 만듦. 비밀번호는 이 파일에 없음
-- 5개가 모두 있어야 넣음. 하나라도 없으면 아무것도 넣지 않고 멈춤
do $$
declare
  v_missing text;
begin
  select string_agg(g.email, ', ') into v_missing
    from (values ('haewoong150+setter1@gmail.com'), ('haewoong150+setter2@gmail.com'),
                 ('haewoong150+player1@gmail.com'), ('haewoong150+player2@gmail.com'),
                 ('haewoong150+player3@gmail.com')) as g (email)
   where not exists (select 1 from auth.users u where lower(u.email) = g.email);
  if v_missing is not null then
    raise exception '채점용 계정이 없습니다: %', v_missing;
  end if;

  insert into public.qz_profiles (user_id, display_name, role)
  select u.id, g.display_name, g.role
    from (values ('haewoong150+setter1@gmail.com', '출제자1', 'setter'),
                 ('haewoong150+setter2@gmail.com', '출제자2', 'setter'),
                 ('haewoong150+player1@gmail.com', '응시자1', 'player'),
                 ('haewoong150+player2@gmail.com', '응시자2', 'player'),
                 ('haewoong150+player3@gmail.com', '응시자3', 'player')) as g (email, display_name, role)
    join auth.users u on lower(u.email) = g.email
  on conflict (user_id) do nothing;
end
$$;

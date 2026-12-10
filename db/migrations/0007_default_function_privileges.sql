-- ① 새 함수의 실행 권한 기본값 회수 (DESIGN 4.5 2번, H-31) 〔2.4절〕
-- 0002의 「alter default privileges … in schema public revoke all on functions …」는 스키마별로 더한 권한만 되돌림.
-- Postgres는 새 함수의 EXECUTE를 전역 기본값으로 PUBLIC에 주므로, 스키마를 지정하지 않고 전역에서도 회수함.
-- 2026-12-10 되돌리는 트랜잭션에서 새 함수가 anon_execute=t, authenticated_execute=t로 나와 찾음 (커밋 573f6da, E-01)
-- 지금 있는 qz_ 함수는 함수마다 따로 회수해 두었으므로 이 파일은 앞으로 만드는 함수에만 영향을 줌
alter default privileges for role postgres
  revoke execute on functions from public, anon, authenticated;

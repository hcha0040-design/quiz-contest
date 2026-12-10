---
name: supabase-rpc
description: 이 앱의 Supabase DB 함수(RPC)를 새로 만들거나 고칠 때 쓴다. security definer 함수의 틀(search_path 고정, 검사 순서, 「막힘」 오류), 실행 권한 회수·부여, 마이그레이션 파일과 Supabase MCP 적용 순서, 되돌리는 트랜잭션으로 거부 시험을 쓰는 법. ①의 나머지 함수, ④⑤⑥에서 함수를 고칠 때 부른다.
---

# Supabase DB 함수 만들기 (DESIGN 4.3, 4.4, 4.5)

이 앱의 쓰기와 민감한 읽기는 **DB 함수로만** 한다(`CLAUDE.md` 2장). 함수는 RLS를 건너뛰므로(`security definer`), RLS가 하던 검사를 함수 안에서 빠짐없이 한다. 첫 함수 `qz_is_contest_owner`(`db/migrations/0002_privileges_rls.sql`)를 만들어 시험한 뒤 이 틀을 정했다.

## 1. 함수 틀

```sql
create or replace function public.qz_<이름>(p_<인자> <형>, ...)
returns <형>
language plpgsql            -- 검사가 없는 읽기는 language sql stable도 됨
security definer
set search_path = ''        -- H-29: 다른 스키마의 같은 이름 객체를 끼워 넣는 공격을 막음
as $$
declare
  v_uid uuid := auth.uid();
begin
  -- 1. 로그인
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  -- 2. 역할 (브라우저가 보낸 역할을 받지 않음)
  -- 3. 대회 주인 / 4. 응시 본인 (사용자 id를 인자로 받지 않음)
  -- 5. 서버 시각: now()와 starts_at·ends_at·started_at 비교 (시각을 인자로 받지 않음)
  -- 6. 동시 요청: 세거나 바꾸기 전에 select ... for update
  ...
end;
$$;
alter function public.qz_<이름>(<인자 형들>) owner to postgres;
revoke all on function public.qz_<이름>(<인자 형들>) from public, anon, authenticated;
grant execute on function public.qz_<이름>(<인자 형들>) to authenticated;   -- 4.3 표의 「실행 권한」대로만
```

- **이름은 모두 스키마를 붙인다**: `public.qz_contests`, `auth.uid()`. `search_path = ''`이므로 붙이지 않으면 함수가 실패한다
- **인자 이름은 `p_`로 시작**한다. PostgREST는 인자 이름을 JSON 키로 쓴다(`{"p_contest_id": "..."}`)
- **오류는 `raise exception '막힘: <까닭>'`** (SQLSTATE `P0001`). 서버는 이 글을 `result`에 그대로 보인다 〔2.4절〕
- **받지 않는 값**: 사용자 id, 역할, 점수, 정오, 지각 여부, `started_at`·`submitted_at`, 이탈 횟수 숫자 (DESIGN 0.1)
- **돌려주지 않는 값**: 공개 시각(`ends_at + 5분`) 전의 `correct_choice`, 남의 사용자 id·이메일, `setter_id`
- 시각 경계(DESIGN 6.1): 응시 시작 `starts_at <= now() < ends_at`, 수정 금지 `now() >= starts_at`, 지각 `now() - started_at > interval '5 minutes'`, 공개 `now() >= ends_at + interval '5 minutes'`, 시작 하한 `starts_at >= date_trunc('minute', now())`
- 정수 인자는 `integer`로 받고 범위를 검사한 뒤 `smallint` 열에 넣는다

## 2. 실행 권한

| 대상 | 함수 |
|---|---|
| `anon`, `authenticated` | `qz_list_contests`, `qz_get_contest`, `qz_get_leaderboard` |
| `authenticated`만 | 나머지 로그인 사용자용 함수, `qz_is_contest_owner` |
| `supabase_auth_admin`만 | `qz_before_user_created` |
| 아무도 | 트리거 함수 |

- 함수를 고칠 때 **인자 형을 바꾸면 새 함수가 생긴다**(오버로드). 옛 함수를 `drop function`하고 권한을 다시 준다

## 3. 순서

1. `db/migrations/00NN_<이름>.sql`에 쓴다(한 파일 = 한 커밋 단위, PLAN 3장 ①의 커밋 단위)
2. 파일 내용 **그대로** Supabase MCP `apply_migration`(name = 파일 이름에서 `.sql`을 뺀 것)으로 적용한다. 호출마다 사용자가 승인한다
3. `execute_sql`로 정의를 조회한다: `pg_proc.prosecdef = true`, `proconfig = {search_path=""}`, 주인 `postgres`, `information_schema.routine_privileges`가 2번 표와 같은지
4. **되돌리는 시험**(아래 4장)으로 검사 하나마다 그 검사만 어기는 호출이 「막힘」인지, 허용돼야 할 호출이 되는지 본다
5. 결과를 사용자에게 표로 보이고, 커밋은 확인받은 뒤에 한다

## 4. 되돌리는 시험 (흔적 없음)

`execute_sql`에 DO 블록 하나를 보낸다. 시험 자료를 만들고 → 역할을 바꿔 함수를 부르고 → 결과를 모아 → **마지막에 `raise exception`으로 결과를 내보내며 전부 되돌린다.**

```sql
do $$
declare a uuid := gen_random_uuid(); r text := '';
begin
  insert into auth.users (id, aud, role, email) values (a, 'authenticated', 'authenticated', 'x@example.invalid');
  insert into public.qz_profiles (user_id, display_name, role) values (a, '시험A', 'setter');
  -- 검사 하나마다 블록 하나
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.qz_<이름>(...);                       -- 어기는 호출
    r := r || E'\n<시험 ID>: 허용됨(문제)';
  exception when others then r := r || E'\n<시험 ID>: ' || sqlstate || ' ' || sqlerrm; end;
  raise exception 'ROLLBACK-RESULT%', r;                -- 결과를 보이며 모두 되돌림
end $$;
```

- 외부인은 `set local role anon`과 `{"role":"anon"}`
- `now()`는 트랜잭션 안에서 고정되므로 `starts_at = now()`처럼 **정확한 경계**를 만들 수 있다(TEST-PLAN 0.4 방법 1)
- 시험 이메일은 `@example.invalid`만 쓴다. 실제 사람 이름·이메일을 쓰지 않는다 〔3.2절 4번〕
- 끝에 `auth.users`, `qz_` 테이블의 행 수가 시험 전과 같은지 조회해 흔적이 없음을 확인한다
- 이 시험은 DB 안의 확인이다. 배포 앱·publishable 키로 보낸 직접 요청 시험(TEST-PLAN 2장)을 대신하지 않는다

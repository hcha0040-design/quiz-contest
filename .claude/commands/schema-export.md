---
description: Supabase MCP로 배포 DB의 qz_ 테이블·제약·정책·함수·트리거·권한을 SQL로 내보내 db/schema.sql을 만들고, DESIGN 3장·4장과 다른 곳을 보고함. 커밋하지 않음
argument-hint: "(인자 없음)"
---

# /schema-export

마감 판의 DB 정의를 `db/schema.sql`로 만든다 〔2.7.2항 「마감 판의 DB 정의는 db/schema.sql로」〕 (PLAN 4장 12/14 15:00, DESIGN 1장, R-95). 공고가 정한 내보낼 것은 **현재 테이블, 제약, 정책**이고, 이 앱은 규칙을 함수·트리거·권한으로 지키므로(DESIGN 0장, `CLAUDE.md` 2장) 그것도 함께 내보낸다.

## 지킬 것

- **읽기만 한다.** Supabase MCP `execute_sql`로 시스템 카탈로그(`pg_catalog`, `information_schema`)를 `select`만 한다. DDL·`apply_migration`·`alter`·`grant`는 실행하지 않는다. 내보낸 SQL을 DB에 적용해 보지도 않는다
- Supabase MCP 호출은 사용자가 매번 승인한다(`CLAUDE.md` 5장). 「항상 허용」을 권하지 않는다
- **마감(2026-12-14 23:59) 뒤에는 실행하지 않는다** 〔3.2절 1번〕. 이 명령이 만드는 파일은 `main`에 커밋해야 의미가 있기 때문이다
- 파일 내용은 **MCP가 돌려준 정의 글을 그대로** 옮긴다. 손으로 고치거나 줄이지 않는다. 클로드가 더하는 것은 머리 주석, 절 제목 주석, 차례뿐이다
- 테이블·열 이름은 2.7.3항 그대로다. 다른 이름이 보이면 고치지 말고 보고한다
- 비밀 값(비밀번호, 키, 토큰)은 카탈로그에 없어야 한다. 마지막에 키 검사를 하고, 1건이라도 나오면 파일을 지우고 멈춘 뒤 사용자에게 알린다
- **커밋·푸시하지 않는다.** 끝에 커밋 메시지(PLAN 4장: `db: 마감 판 db/schema.sql`)만 제안하고 사용자의 확인을 기다린다

## 순서

1. **저장소 상태**
   - `git status --short`, `git log -1 --oneline`, `ls db/migrations`(마지막 마이그레이션 번호)
   - 앱 코드에 커밋하지 않은 변경이 있으면 표에 적는다(내보내는 것은 배포 DB이므로 저장소와 다를 수 있음)

2. **카탈로그 읽기** — `execute_sql`은 마지막 문장의 결과만 돌려주므로(`CLAUDE.md` 8장 ①) **종류마다 쿼리 하나**로, 결과를 `string_agg`로 한 글로 묶어 받는다. 대상은 `public` 스키마의 `qz\_%` 테이블과 `qz\_%` 함수다

   | # | 받을 것 | 쓰는 함수·뷰 |
   |---|---|---|
   | a | 테이블과 열(형식, 기본값, `not null`) → `create table public.qz_… (…);` | `pg_class`(`relkind = 'r'`), `pg_attribute`(`attnum > 0 and not attisdropped`), `format_type(atttypid, atttypmod)`, `pg_get_expr(adbin, adrelid)` |
   | b | 제약(기본 키, 외래 키, `unique`, `check`) → `alter table … add constraint … ;` | `pg_constraint`, `pg_get_constraintdef(oid)`. 순서: `p`, `u`, `c`, `f` |
   | c | 제약이 아닌 색인 | `pg_index`(`not indisprimary`, 제약에 딸리지 않은 것), `pg_get_indexdef(indexrelid)` |
   | d | 함수(트리거 함수, `qz_norm_text`, `qz_before_user_created` 포함) | `pg_proc` + `pg_namespace`(`nspname = 'public' and proname like 'qz\_%'`), `pg_get_functiondef(oid)`. 글이 길면 이름 순으로 여러 번 나눠 받는다 |
   | e | 함수 주인 | `pg_get_userbyid(proowner)` → `alter function … owner to …;` |
   | f | 트리거 | `pg_trigger`(`not tgisinternal`), `pg_get_triggerdef(oid)`. `tgenabled`도 받아 `O`가 아닌 것이 있으면 **멈추고** 사용자에게 알린다(TEST-PLAN 0.4 「check-triggers」) |
   | g | RLS 켜짐 | `pg_class.relrowsecurity`, `relforcerowsecurity` → `alter table … enable row level security;` |
   | h | 정책 | `pg_policies`(`schemaname`, `tablename`, `policyname`, `permissive`, `roles`, `cmd`, `qual`, `with_check`) → `create policy … ;` |
   | i | 테이블·열 권한(`anon`, `authenticated`, `public`) | `information_schema.role_table_grants`, `information_schema.column_privileges` → `grant …;` 와, 권한이 없는 쓰기는 「회수됨」 주석 |
   | j | 함수 실행 권한 | `pg_proc.proacl`을 `aclexplode`로 풀어 `grant execute on function … to …;`. `PUBLIC`(grantee 0)·`anon`·`authenticated`가 없으면 「회수됨」 주석 |
   | k | 기본 권한 | `pg_default_acl`(0007의 전역 회수가 남아 있는지) → 주석으로 |

3. **`db/schema.sql` 쓰기** — 아래 차례로 한 파일에 쓴다
   1. 머리 주석: 내보낸 시각(UTC와 KST, KST는 `TZ=KST-9 date`), `git log -1 --oneline`, 마지막 마이그레이션 번호, 만든 방법(「Supabase MCP `execute_sql`로 카탈로그를 읽어 클로드가 옮김, DB에 적용해 보지 않음」), 근거 〔2.7.2항〕
   2. 테이블(a) → 제약(b) → 색인(c) → 함수(d, e) → 트리거(f) → RLS(g) → 정책(h) → 권한(i, j, k)
   3. 각 절 앞에 `-- ==== 제약 ====` 같은 주석. 절마다 개수를 주석에 적는다

4. **검사** — 모두 도구로 실행하고 출력을 받는다
   - 개수: 파일 안 `create table` 수와 a의 행 수, `create policy` 수와 h의 행 수, `create or replace function` 수와 d의 행 수, `create trigger` 수와 f의 행 수가 같은지
   - 마이그레이션과 대조: `db/migrations/*.sql`에 나오는 `public.qz_…` 함수 이름 목록과 파일 안 함수 이름 목록이 같은지(`grep -ohE "function public\.qz_[a-z_]+" … | sort -u`로 두 목록을 만들어 `diff`)
   - 테이블 이름: 2.7.3항의 5개(`qz_profiles`, `qz_contests`, `qz_questions`, `qz_attempts`, `qz_responses`)가 그 이름 그대로 있는지, 더한 테이블(지금은 `qz_contest_sources`, `qz_attempt_items`, `qz_ai_locks`)과 더한 열이 모두 `README.md` DB 구조 절에 적혀 있는지 〔2.7.3항〕〔3.2절 5번〕. `qz_profiles.role`이 그 테이블에 있는지(4.2절 1번)
   - DESIGN과 대조: DESIGN 3장의 테이블·열·제약, 4.2 권한 표, 4.3 함수 표(실행 권한)와 다른 곳을 찾는다
   - 키 검사: `CLAUDE.md` 3장의 키 목록(커밋 전 검사와 같은 정규식)으로 `db/schema.sql`을 `grep -cE` 해 0건인지

5. **결과 표** — 아래 형식으로 보여 준다

   | # | 항목 | 실행한 것 | 결과 | 판정 |
   |---|---|---|---|---|

   - DESIGN·README와 다른 곳은 따로 표로 적는다. **문서를 고치지 않고** 사용자에게 묻는다(`CLAUDE.md` 1장 2번)
   - 마지막 줄에 제안하는 커밋 메시지와 「커밋할까요?」를 묻고 멈춘다

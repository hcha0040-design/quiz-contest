# 설계: 공정한 온라인 퀴즈 대회 웹 앱

- 상태: **초안** (설계 질문 DQ-1~DQ-14를 모두 2026-12-10에 결정해 10장에 적음. 남은 질문 없음)
- 근거: `docs/PRD.md`(커밋 `23ca7db`)와 `docs/기말 과제 공고 261204.pdf`(커밋 `074800a`, 이하 「공고」)
- 표기
  - R-번호는 PRD의 규칙, D-Q번호·E-번호는 PRD 13장의 결정을 뜻함
  - 〔2.2절 3번〕은 공고의 절·항 번호임
  - 「(DQ-번호)」가 붙은 곳은 10장의 설계 결정을 반영함
- 이 문서는 어떻게 만들지를 정함. 무엇을 만들지는 PRD를 따름. 둘이 다르면 PRD가 우선함

---

## 0. 설계 원칙: 브라우저를 믿지 않음

공정성을 해치는 조작은 대부분 브라우저가 보낸 값을 서버가 그대로 믿을 때 생김 〔1.2절 「앱은 허점이 없어야」 불릿〕〔2.4절〕. 그래서 아래 원칙을 모든 기능에 적용함.

1. **판정은 DB가 함.** 정답 판정, 점수, 지각 여부, 승인 가능 여부, 응시 가능 여부는 DB 함수가 DB에 있는 값으로 계산함
2. **시각은 DB 시계 하나만 씀.** 규칙 판정에 쓰는 「지금」은 Postgres의 `now()`임. 브라우저 시각과 Vercel 서버의 `Date.now()`는 판정에 쓰지 않고 화면 표시에만 씀
3. **사용자는 로그인 토큰으로만 알아냄.** 사용자 id와 역할은 요청 본문이 아니라 Supabase가 검증한 토큰(`auth.uid()`)과 `qz_profiles.role`로 정함
4. **쓰기는 DB 함수로만 함.** 모든 `qz_` 테이블에서 `anon`·`authenticated`의 INSERT·UPDATE·DELETE 권한을 회수하고, 검사를 마친 DB 함수(RPC)만 씀. publishable 키로 DB에 직접 보낸 쓰기 요청은 권한 단계에서 막힘
5. **읽기는 필요한 것만 내보냄.** 서버 코드가 화면에 필요한 열만 골라 보내고(강의 7장 방식), DB도 RLS와 열 권한으로 같은 범위만 허용함(강의 8장 방식) 〔2.7.1항〕
6. **이중 잠금.** 시작 뒤 변경 금지처럼 중요한 규칙은 DB 함수의 검사와 별도로 트리거와 제약으로도 막음. 함수에 실수가 있어도 트리거가 막도록 함

### 0.1 값의 출처

| 값 | 정하는 곳 | 브라우저가 보낸 값 |
|---|---|---|
| 사용자 id | Supabase Auth 토큰의 `auth.uid()` | 받지 않음 |
| 역할 | `qz_profiles.role` (처음 1회만 저장) | 처음 역할을 고를 때만 받고, 그 뒤에는 받지 않음 |
| 대회 주인 여부 | `qz_contests.setter_id = auth.uid()` | 받지 않음 |
| 「지금」 | Postgres `now()` | 받지 않음 |
| `started_at`, `submitted_at` | 해당 DB 함수 안의 `now()` | 받지 않음 |
| 지각 여부, 점수, 풀이 시간 | `qz_submit_attempt` 함수가 계산 | 받지 않음 |
| 정답 판정 | `qz_responses.choice`와 `qz_questions.correct_choice` 비교 | 받지 않음 |
| 승인 가능 여부, 승인 문항 수 | `qz_approve_question` 함수가 검사 | 받지 않음 |
| 문항 순서·선택지 순서 | `qz_start_attempt` 함수가 섞어 저장 | 받지 않음 |
| 이탈 횟수 | `qz_record_leave` 함수가 1씩 늘림 | 「벗어났다」는 신호만 받고 숫자는 받지 않음 |
| 대회 시작·종료 시각 | 출제자 입력. 서버가 한국 시각으로 읽고 DB가 범위를 검사함 | 받되 검사함 |
| 고른 선택지 | 응시자 입력. DB가 「그 응시의 문항인가」「1~4인가」를 검사함 | 받되 검사함 |
| 정답 번호(출제자) | 대회 주인 입력. DB가 1~4인지 검사함 | 받되 검사함 |

## 1. 전체 구조

```
브라우저 ──(쿠키의 로그인 세션)──▶ Next.js 서버 (Vercel)
                                    │  Server Component: 화면에 필요한 값만 읽어 그림
                                    │  Server Action:   폼 제출을 받아 DB 함수 호출
                                    │  Route Handler:   /auth/callback
                                    ▼
                              Supabase (사용자 토큰 + publishable 키)
                                    │  RLS + 열 권한 (읽기)
                                    │  SECURITY DEFINER 함수 (쓰기와 민감한 읽기)
                                    ▼
                              Postgres 테이블 qz_*  ◀── 트리거·제약 (이중 잠금)

Next.js 서버 ──(OPENROUTER_API_KEY, 서버에서만)──▶ OpenRouter (AI 초안)
```

- Next.js(App Router, TypeScript)로 만들어 Vercel에 배포함 〔2.7.1항〕(R-90)
- Supabase 연결은 `@supabase/ssr`로 서버에서 쿠키의 세션을 읽어 **그 사용자의 권한으로** DB를 부름. 그래서 서버 코드가 실수해도 RLS가 적용됨
- 서버 코드는 사용자를 `supabase.auth.getUser()`로 확인함(쿠키 내용을 검증 없이 믿는 `getSession()`은 판정에 쓰지 않음)
- 앱은 Supabase secret 키를 쓰지 않음 (DQ-5). 모든 DB 접근은 로그인한 사용자 또는 외부인(anon)의 권한으로 함
- 파일 배치(예정)
  - `app/`: 화면과 Server Action
  - `lib/supabase/`: 서버용·미들웨어용 Supabase 클라이언트
  - `lib/time.ts`: 한국 시각 입력 읽기와 표시
  - `lib/ai.ts`: OpenRouter 호출
  - `db/schema.sql`: 테이블·제약·정책·함수·트리거 (마감 판은 Supabase MCP로 내보내 만듦, R-95)
  - `tests/`: 시험 코드(공고 3.2절 1번에서 문서로 봄)

## 2. 화면 목록

- 모든 화면의 아래쪽(공통 레이아웃)에 `build-sha`와 `submitter`(「1986 차혜진」)를 둠 (PRD 10장 표, D-Q20)
- 금지된 동작의 단추는 숨김을 기본으로 하고, 서버가 막은 경우에는 `result`에 「막힘: …」을 보임 (R-70)
- 「대회 주인」은 그 대회를 만든 출제자, 「출제자」는 그 밖의 출제자를 뜻함

| 주소 | 화면 | 볼 수 있는 사람 | 들어갈 `data-testid` |
|---|---|---|---|
| `/` | 첫 화면: 대회 목록(시작 전·진행 중·끝난 대회 모두, 쪽 나누기 없음), 로그인 링크 또는 로그아웃 단추, 출제자에게는 대회 개최 링크 | 누구나(외부인 포함) | `contest-link`(대회마다), `contest-new`(출제자에게만), `logout`(로그인했을 때), `build-sha`, `submitter` |
| `/login` | 로그인: 이메일·비밀번호 칸, 깃허브 로그인 단추 (DQ-4) | 로그인하지 않은 사람(로그인했으면 `/`로 보냄) | `login-email`, `login-password`, `login-submit`, `login-github`, `result` |
| `/auth/callback` | 화면 없음. 깃허브 인증 뒤 세션을 만들고 `/onboarding` 또는 `/`로 보냄 | — | — |
| `/onboarding` | 역할(출제자/응시자)과 `display_name`을 1회 고름. 기본 이름은 깃허브 아이디 (D-Q1, D-Q17) | 로그인했고 `qz_profiles` 행이 없는 사람 | `result` (공고 목록에 이 화면의 표지는 없음) |
| `/contests/new` | 대회 개최: 이름, 시작·종료 시각(`datetime-local`), 저장 | 출제자 | `contest-title`, `contest-starts`, `contest-ends`, `contest-save`, `result` |
| `/contests/[id]` | 대회 화면 (아래 2.1) | 누구나. 보이는 부분은 사람마다 다름 | 아래 2.1 |
| `/contests/[id]/attempt` | 응시 화면 (아래 2.2) | 그 응시를 시작한 응시자 본인 | `attempt-question`, `answer-choice`, `submit-answers`, `result` |

### 2.1 대회 화면 `/contests/[id]`

순위표, 내 답안, 응시 목록은 모두 대회 화면 안에 둠. 그래서 `leaderboard-link`, `my-answers-link`, 「응시 목록」 링크는 두지 않음 (DQ-3).

| 구역 | 보는 사람 | 조건 | `data-testid` |
|---|---|---|---|
| 대회 정보: 이름, 시작·종료 시각(KST), 상태(시작 전/진행 중/끝남) | 누구나 | 항상 | — |
| 순위표 | 누구나(외부인 포함) | 항상(제출 즉시 반영, D-Q15) | `leaderboard-row`, 그 안에 `rank`, `name`, `score`, `elapsed` |
| 자료 | 대회 주인 | 시작 전에는 고칠 수 있음, 뒤에는 읽기만 | `source-text`, `source-save`, `ai-draft`, `result` |
| 문항 넣기 양식(1개) | 대회 주인 | 시작 전 | `question-body`, `question-choice-1`, `question-choice-2`, `question-choice-3`, `question-choice-4`, `question-correct`, `question-criterion`, `question-evidence`, `question-evidence-source`, `question-save` |
| 초안 카드(초안마다 1개) | 대회 주인 | 항상 보이고, 단추는 시작 전에만 | 본문을 **글자로** 보이고 같은 카드 안에 `question-approve`. 「고치기」「삭제」 단추(표지 없음) |
| 승인 카드(승인 문항마다 1개) | 대회 주인 | 항상 보이고, 단추는 시작 전에만 | 본문, 선택지, 정답. 승인 취소 단추에는 `question-unapprove`(공고 목록에 없는 다른 표지, R-27). `question-approve`는 두지 않음 |
| 대회 수정·삭제 | 대회 주인 | 시작 전 | 표지 없음 (DQ-8) |
| 응시 목록 | 대회 주인 | 항상 | 응시마다 `leave-count`. 이름, 시작·제출 시각, 상태, 점수 |
| 응시 시작 단추 | 응시자 | 진행 중이고, 승인 문항 5~20개이고, 이 대회 응시가 없을 때 | `start-attempt` |
| 이어 풀기 링크 | 응시자 | 응시를 시작했고 아직 제출하지 않았을 때 | 표지 없음(`start-attempt`를 붙이지 않음, R-34) |
| 내 답안 | 응시자 | 제출했을 때 | `my-answers`, 그 안에 `my-score`, 문항마다 `my-answer-row`, 그 안에 `my-choice`, 정답 공개 뒤에만 `correct-choice` |

- 문항 본문과 선택지는 대회 주인에게만 보이고, 외부인·출제자·응시자에게는 보이지 않음 (R-04, R-67). 응시자는 응시 화면에서만 봄
- 초안 카드와 승인 카드는 카드 1개에 문항 1개만 담음 〔2.6.10항 「초안은 본문 글과」 불릿 · 12-04 더함〕
- **새 문항 양식**은 대회 화면에 1개만 두고, 본문, 선택지 4개, 정답, 판단 기준, 근거 문장, 근거의 출처 칸(`question-body`~`question-evidence-source`)이 **처음부터 모두 보임**. 「더 보기」로 접거나 단계를 나누지 않음 〔2.6.10항〕 (DQ-9)
- 카드 안에서 입력 칸을 펼쳐 고치는 것은 **저장한 초안의 수정에만** 씀. 펼친 칸에는 `question-*` 표지를 붙이지 않고(새 문항 양식과 겹치지 않게), 펼친 동안에도 본문 글은 카드에 글자로 보임 (DQ-9)

### 2.2 응시 화면 `/contests/[id]/attempt`

- 그 응시의 문항 전체를 1개 화면에 보임. 「다음」 단추로 나누지 않음 〔2.6.6항 · 12-04 더함〕
- 문항마다 `attempt-question` 요소 1개를 두고, 그 **안에** 선택지 4개(`answer-choice`)를 둠. 순서는 `qz_attempt_items`에 저장한 섞인 순서 그대로임 (R-33, R-39)
- 선택지를 고르면 바로 서버에 저장함. 제한 시간이 지나도 제출 전이면 고를 수 있음 (R-33a, R-37b)
- 화면 위쪽에 표시하는 것
  - 남은 시간: 서버가 준 `started_at`과 서버 시각으로 계산해 시작하고, 브라우저는 표시만 줄임. 0이 되면 「제한 시간이 지났습니다. 지금 내면 지각(0점)으로 처리됩니다.」로 바뀜. 자동 제출하지 않음 (R-37a)
  - 미응답 수: 「답하지 않은 문항 n개」 (R-44)
  - 이탈 횟수: 「응시 화면을 n번 벗어났습니다. 이 횟수는 출제자에게 보입니다.」 (R-41)
- `submit-answers`는 한 번 누르면 확인 창 없이 바로 제출함. 제출 요청에는 화면의 답 전체를 담음 (R-44, R-33a)
- 제출 뒤 `result`: 제한 시간 안이면 「제출: 점수 k점」, 지각이면 「지각: 제한 시간이 지나 0점으로 처리했습니다」. 문항별 정오는 보이지 않음 (R-43, R-37, R-63). 대회 화면으로 가는 링크를 둠
- 이미 제출한 응시로 다시 들어오면 「막힘: 이미 제출했습니다」와 대회 화면 링크를 보이고 선택지를 누를 수 없게 함

### 2.3 이탈 세기 (R-40, R-40a, D-Q5, DQ-6)

- **세는 것:** 응시 화면에서 다른 탭이나 다른 창으로 옮겨 간 경우만 셈
  - 다른 탭으로 옮김: `visibilitychange`로 `document.visibilityState`가 `hidden`이 됨
  - 다른 창으로 옮김: 탭은 보이는 채로 `window`의 `blur`가 옴
- **1번으로 치기:** 위 둘 가운데 먼저 온 것에서 「벗어남」 상태로 바꾸고 `qz_record_leave`를 1번 부름. 탭이 다시 보이고(`visible`) 창이 포커스를 되찾을(`focus`) 때까지는 더 세지 않음
- **세지 않는 것:** 새로 고침과 탭 닫기
  - 브라우저는 새로 고침·탭 닫기·다른 주소로 이동할 때 `pagehide`를 `visibilitychange(hidden)`보다 먼저 보냄. 그래서 `beforeunload`나 `pagehide`가 오면 「떠나는 중」 표시를 켜고, 그 뒤의 `hidden`·`blur`는 세지 않음
  - 또 `hidden`·`blur`를 받으면 바로 보내지 않고 짧게(약 300ms) 기다린 뒤 「떠나는 중」이 아니면 보냄. 페이지가 닫히면 이 타이머는 돌지 않으므로 보내지 않음
- 제한 시간이 지난 뒤에도 제출 전이면 셈. 제출한 뒤에는 세지 않음(DB 함수도 제출 뒤 요청을 거부)
- 이탈 횟수는 서버가 돌려준 값으로 화면에 보임(R-41). 브라우저가 숫자를 정하지 않음
- 주소창이나 브라우저 밖 알림 창을 눌러 창이 포커스를 잃은 것도 이탈로 셈. 브라우저가 이것을 다른 창으로 옮긴 것과 구별해 주지 않고, 주소창 검색도 검색할 기회이기 때문임. 응시 화면의 이탈 안내 글에 「주소창을 누르는 것도 벗어난 것으로 셉니다.」를 함께 적음 (DQ-14)

## 3. DB 테이블과 열

- 공고 2.7.3항의 테이블·열 이름은 그대로 씀. 더한 테이블과 열은 `README.md`에 적음 (R-94)
- 모든 시각 열은 `timestamptz`(UTC로 저장)임
- 이메일은 `qz_` 테이블에 저장하지 않음. 이메일은 Supabase의 `auth.users`에만 있고, 이 스키마는 API로 노출되지 않음 (R-55, E-4)

### 3.1 `qz_profiles` — 공고 그대로

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `user_id` | `uuid` | PK, `auth.users(id)` 참조, 사용자 삭제 시 함께 삭제 | 공고 열 |
| `display_name` | `text` | NOT NULL, 앞뒤 공백 뗀 길이 1~30 | 공고 열 |
| `role` | `text` | NOT NULL, `setter` 또는 `player` | 공고 열. 다른 테이블로 옮기지 않음 |
| `created_at` | `timestamptz` | 기본값 `now()` | **추가**: 역할을 정한 때를 남겨 「처음 정한 뒤 바꿀 수 없음」(R-05)을 확인할 수 있게 함 |

### 3.2 `qz_contests` — 공고 그대로 + 열 1개

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `id` | `uuid` | PK, 기본값 `gen_random_uuid()` | 공고 열 |
| `setter_id` | `uuid` | NOT NULL, `qz_profiles(user_id)` 참조 | 공고 열 |
| `title` | `text` | NOT NULL, 앞뒤 공백 뗀 길이 1~100 | 공고 열 |
| `starts_at` | `timestamptz` | NOT NULL | 공고 열 |
| `ends_at` | `timestamptz` | NOT NULL, `ends_at - starts_at`이 6분 이상 24시간 이하 (CHECK) | 공고 열. R-13 |
| `created_at` | `timestamptz` | 기본값 `now()` | **추가**: 대회 목록의 정렬과 기록용 |

### 3.3 `qz_contest_sources` — **추가 테이블**

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `contest_id` | `uuid` | PK, `qz_contests(id)` 참조, 대회 삭제 시 함께 삭제 | 대회마다 자료 1개 (R-29) |
| `source_text` | `text` | NOT NULL, 길이 20,000자 이하 (CHECK, DQ-2) | 대회의 자료 (R-26) |
| `updated_at` | `timestamptz` | 기본값 `now()` | 마지막 저장 시각 |

- 추가 이유: 자료는 문항의 원천이라 대회 전에 새면 응시자가 미리 찾아볼 수 있음 〔1.2절 「앱은 검색할 기회를」 불릿〕. 누구나 읽는 `qz_contests`와 테이블을 나누어 대회 주인만 읽게 함

### 3.4 `qz_questions` — 공고 그대로 + 열 6개

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `id` | `uuid` | PK | 공고 열 |
| `contest_id` | `uuid` | NOT NULL, `qz_contests(id)` 참조, 대회 삭제 시 함께 삭제 (R-16) | 공고 열 |
| `body` | `text` | NOT NULL | 공고 열 |
| `choices` | `text[]` | NOT NULL, 원소 정확히 4개 (CHECK) | 공고 열. 섞기 전 순서 |
| `correct_choice` | `smallint` | NOT NULL, 1~4 (CHECK) | 공고 열. 섞기 전 번호 |
| `approved` | `boolean` | NOT NULL, 기본값 `false` | 공고 열. 모든 문항은 초안으로 시작 (R-21) |
| `criterion` | `text` | 기본값 `''` | **추가**: 판단 기준 (R-25a, R-26) |
| `evidence` | `text` | 기본값 `''` | **추가**: 근거 문장 (R-25b, R-26) |
| `evidence_source` | `text` | 기본값 `''` | **추가**: 근거의 출처 (R-25c, R-26) |
| `origin` | `text` | `manual` 또는 `ai` | **추가**: 손으로 넣은 것과 AI 초안을 구별해 보고서와 시험에 씀 |
| `created_at` | `timestamptz` | 기본값 `now()` | **추가**: 카드 정렬 |
| `approved_at` | `timestamptz` | NULL 허용 | **추가**: 승인한 때. 「시작 전에 승인했는가」를 확인할 수 있게 함 |

### 3.5 `qz_attempts` — 공고 그대로 + 열 2개

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `id` | `uuid` | PK | 공고 열 |
| `contest_id` | `uuid` | NOT NULL, `qz_contests(id)` 참조, **삭제 막음**(RESTRICT) | 공고 열. 응시가 있는 대회는 지울 수 없음 |
| `player_id` | `uuid` | NOT NULL, `qz_profiles(user_id)` 참조 | 공고 열 |
| `started_at` | `timestamptz` | NOT NULL, 기본값 `now()` | 공고 열. DB 시각 |
| `submitted_at` | `timestamptz` | NULL 허용 | 공고 열. NULL이면 아직 제출 전 |
| `score` | `smallint` | NULL 허용, 0~20 | 공고 열. 제출 때 DB가 계산 |
| `is_late` | `boolean` | NULL 허용 | **추가**: 지각 여부(R-37). 제출 때 DB가 계산해 저장하고, 순위표에서 뺄 때 씀 |
| `leave_count` | `integer` | NOT NULL, 기본값 0, 0 이상 | **추가**: 응시 화면을 벗어난 횟수 (R-40) |
| — | — | UNIQUE (`contest_id`, `player_id`) | 한 대회에 한 번만 응시 (R-32) |

- 풀이 시간 `elapsed`는 저장하지 않고 `floor(extract(epoch from submitted_at - started_at))`로 계산함 (R-51)

### 3.6 `qz_attempt_items` — **추가 테이블**

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `attempt_id` | `uuid` | `qz_attempts(id)` 참조 | |
| `question_id` | `uuid` | `qz_questions(id)` 참조 | |
| `position` | `smallint` | 1~20 | 이 응시자에게 보이는 문항 순서 |
| `choice_order` | `smallint[]` | 1~4를 한 번씩 담은 배열 | 이 응시자에게 보이는 선택지 순서(섞기 전 번호의 나열) |
| — | — | PK (`attempt_id`, `question_id`), UNIQUE (`attempt_id`, `position`) | |

- 추가 이유: 응시를 시작할 때 섞은 순서를 저장해 두어야 새로 고침하거나 다시 들어와도 같은 순서를 보일 수 있음 (R-33, D-Q21). 또 「그 응시에 나온 문항」의 목록이 되므로, 답 저장과 채점이 이 목록의 문항만 다룸

### 3.7 `qz_responses` — 공고 그대로 + 열 1개

| 열 | 형 | 제약 | 비고 |
|---|---|---|---|
| `attempt_id` | `uuid` | `qz_attempts(id)` 참조 | 공고 열 |
| `question_id` | `uuid` | `qz_questions(id)` 참조 | 공고 열 |
| `choice` | `smallint` | 1~4 (CHECK) | 공고 열. 섞기 전 번호 |
| `updated_at` | `timestamptz` | 기본값 `now()` | **추가**: 마지막으로 고른 때 |
| — | — | PK (`attempt_id`, `question_id`), FK (`attempt_id`, `question_id`) → `qz_attempt_items` | 그 응시에 나온 문항에만 답할 수 있음 |

- 맞음 여부 열은 두지 않음. 정답과 비교해야만 알 수 있으므로, 응시자가 자기 답안을 직접 읽어도 정오를 알 수 없음 (R-63, E-3)

### 3.8 관계

```
auth.users 1─1 qz_profiles 1─* qz_contests 1─1 qz_contest_sources
                    │                │
                    │                ├─* qz_questions ─┐
                    │                │                 │
                    └──────────────* qz_attempts 1─* qz_attempt_items ─1 qz_responses
```

## 4. 접근 제한

### 4.1 방식: 강의 7장과 8장을 함께 씀 (R-91, D-Q4)

- **7장 방식**: 화면은 Server Component가 그림. 서버는 그 사람에게 보일 열만 읽어 HTML로 보냄. 예: 외부인에게는 문항을 읽지도 않음
- **8장 방식**: 모든 `qz_` 테이블에 RLS를 켬. 권한은 3겹으로 막음
  1. **테이블·열 권한(GRANT)**: `anon`·`authenticated`의 INSERT·UPDATE·DELETE를 모두 회수함. SELECT는 필요한 테이블·열에만 줌 (4.5)
  2. **RLS 정책**: SELECT를 허용한 테이블에서 볼 수 있는 행을 정함. INSERT·UPDATE·DELETE 정책은 만들지 않음 (4.5)
  3. **DB 함수**: 쓰기와 민감한 읽기는 `SECURITY DEFINER` 함수로만 함. 함수 안에서 `auth.uid()`, 역할, 대회 주인 여부, `now()`를 직접 검사하고 `search_path`를 고정함 (4.4). `EXECUTE` 권한은 함수마다 필요한 대상에게만 줌 (4.3)
- **이중 잠금(트리거)**: 함수와 별도로 아래를 트리거로 막음
  - `qz_questions`, `qz_contest_sources`, `qz_contests`의 수정·삭제와 문항 추가: `now() >= starts_at`이면 거부 (R-15)
  - `qz_responses`의 추가·수정·삭제: 그 응시가 이미 제출됐으면 거부 (R-35, H-08, H-09)
  - `qz_attempts` (R-66, R-40a, R-36~R-38)
    - `started_at`, `player_id`, `contest_id`는 바꿀 수 없음. `leave_count`는 줄일 수 없음
    - 제출할 때(`submitted_at`이 NULL에서 값으로) `submitted_at = now()`, `is_late = (now() - started_at > 5분)`, `score` = 지각이면 0·아니면 저장된 답 가운데 정답 수여야 함. DB가 계산한 값과 다르면 거부(점수·제출 시각을 임의 값으로 채울 수 없음)
    - 제출한 응시는 어떤 열도 바꿀 수 없고 지울 수 없음
  - `qz_profiles`: `role`, `display_name`은 바꿀 수 없음. 행을 지울 수 없음(계정을 지워 `auth.users` 행이 함께 지워지는 경우만 허용) (R-05, R-83, H-06)
  - 위 트리거는 2026-12-10 `security-reviewer` ① 지적 4번을 관리자 역할로 실행해 확인한 뒤 더함(고치기 전 판 `2804746`, 마이그레이션 `0009`)
  - **추가 모양도 막음** (INSERT, E-08 원칙)
    - `qz_attempts` 추가: `qz_start_attempt`가 넣는 모양만 허용. 제출 전(`submitted_at`·`score`·`is_late` 비어 있음), `leave_count = 0`, `started_at = now()`, 주인이 응시자, 진행 중인 대회 (R-03, R-36~R-38) — 마이그레이션 `0011`(E-08)
    - `qz_attempt_items`: 수정 금지. 추가는 제출 전 응시에, 그 대회의 승인 문항만. 제출한 응시의 행은 지울 수 없음 (R-33, R-39) — `0011`(E-08)
    - `qz_questions` 추가: `approved = false`·`approved_at` 비어 있는 초안만. 승인은 승인 함수로만 함 (R-21, R-25) — `0014`(`security-reviewer` ⑦ 지적 1)
    - `qz_contests` 추가: 주인(`setter_id`)이 출제자이고 `starts_at`이 지금(분 단위) 이후일 때만 (R-10, R-12) — `0014`(⑦ 지적 1)
- 대회 주인 여부는 `qz_is_contest_owner(contest_id)` 함수(SECURITY DEFINER)로 판정함. `setter_id` 열은 `anon`·`authenticated`에게 SELECT 권한을 주지 않음 (DQ-7)

### 4.2 테이블별 권한

- ○ 허용, ✕ 불가, 「함수」는 DB 함수로만 가능함을 뜻함. 괄호 안은 조건
- 「출제자」는 대회 주인이 아닌 출제자, 「대회 주인」은 그 대회를 만든 출제자임
- 직접 요청(publishable 키로 테이블에 보내는 요청)으로는 어떤 역할도 추가·수정·삭제를 할 수 없음

| 테이블 | 동작 | 외부인 | 응시자 | 출제자 | 대회 주인 |
|---|---|---|---|---|---|
| `qz_profiles` | 읽기 | ✕ | 자기 행만 | 자기 행만 | 자기 행만 |
| | 추가 | ✕ | 함수 `qz_choose_role` (행이 없을 때 1회) | 같음 | 같음 |
| | 수정 | ✕ | ✕ | ✕ | ✕ |
| | 삭제 | ✕ | ✕ | ✕ | ✕ |
| `qz_contests` | 읽기 | ○ (`setter_id` 열 제외) | ○ (같음) | ○ (같음) | ○ (같음) |
| | 추가 | ✕ | ✕ | 함수 `qz_create_contest` | (대회를 만들면 주인이 됨) |
| | 수정 | ✕ | ✕ | ✕ | 함수 `qz_update_contest` (시작 전) |
| | 삭제 | ✕ | ✕ | ✕ | 함수 `qz_delete_contest` (시작 전, 문항·자료 함께 삭제) |
| `qz_contest_sources` | 읽기 | ✕ | ✕ | ✕ | ○ |
| | 추가·수정 | ✕ | ✕ | ✕ | 함수 `qz_save_source` (시작 전) |
| | 삭제 | ✕ | ✕ | ✕ | 대회 삭제와 함께만 |
| `qz_questions` | 읽기 | ✕ | 함수 `qz_get_attempt_questions`(자기 응시의 문항, 정답·기준·근거 제외), `qz_get_my_answers`(정답은 공개 뒤에만) | ✕ | ○ (모든 열) |
| | 추가 | ✕ | ✕ | ✕ | 함수 `qz_add_question` (시작 전, 초안으로) |
| | 수정 | ✕ | ✕ | ✕ | 함수 `qz_update_question` (시작 전, 초안만), `qz_approve_question`, `qz_unapprove_question` (시작 전) |
| | 삭제 | ✕ | ✕ | ✕ | 함수 `qz_delete_question` (시작 전, 초안만) |
| `qz_attempts` | 읽기 | ✕ | 자기 응시만 | ✕ | 함수 `qz_get_attempt_list` (자기 대회의 응시) |
| | 추가 | ✕ | 함수 `qz_start_attempt` | ✕ (D-Q2) | ✕ (D-Q2) |
| | 수정 | ✕ | 함수 `qz_submit_attempt`(1회), `qz_record_leave`(+1만) | ✕ | ✕ |
| | 삭제 | ✕ | ✕ | ✕ | ✕ |
| `qz_attempt_items` | 읽기 | ✕ | 함수 `qz_get_attempt_questions`로만 | ✕ | ✕ |
| | 추가 | ✕ | `qz_start_attempt` 안에서만 | ✕ | ✕ |
| | 수정·삭제 | ✕ | ✕ | ✕ | ✕ |
| `qz_responses` | 읽기 | ✕ | 자기 응시의 답만 (정오 정보 없음) | ✕ | ✕ (D-Q16) |
| | 추가·수정 | ✕ | 함수 `qz_save_response`, `qz_submit_attempt` (제출 전. 제한 시간 5분이 지나도 동작) | ✕ | ✕ |
| | 삭제 | ✕ | ✕ | ✕ | ✕ |
| `qz_ai_locks` (0012, 7.1) | 읽기 | ✕ | ✕ | ✕ | ✕ |
| | 추가·수정 | ✕ | ✕ | ✕ | 함수 `qz_begin_ai_draft` 안에서만 (시작 전, 대회마다 1행, `now()` + 65초) |
| | 삭제 | ✕ | ✕ | ✕ | 함수 `qz_end_ai_draft` 안에서만, 대회 삭제와 함께 |
| 순위표 (함수 `qz_get_leaderboard`) | 읽기 | ○ | ○ | ○ | ○ |
| | 추가·수정·삭제 | ✕ | ✕ | ✕ | ✕ |

- 순위표는 테이블이 아니라 함수 `qz_get_leaderboard(contest_id)`로 읽음. 외부인을 포함해 누구나 부를 수 있음 (R-57, R-58)
- 돌려주는 열은 `rank`, `display_name`, `score`, `elapsed` **4개뿐**임. 사용자 id·이메일·응시 id·시각은 돌려주지 않음 (R-55)
- 제한 시간 안에 제출한 응시만 셈: `submitted_at is not null and is_late = false`. **지각 제출과 미제출은 뺌** (R-54)
- `rank`는 `rank() over (order by score desc, elapsed asc)`, `elapsed`는 `floor(extract(epoch from submitted_at - started_at))`임 (R-51~R-53)

### 4.3 DB 함수 목록과 실행 권한

- 모든 함수는 실패하면 「막힘: 까닭」 형태의 오류를 냄. 서버는 이 글을 `result`에 그대로 보임
- 「실행 권한」은 `GRANT EXECUTE`를 받는 대상임
  - 외부인: Supabase의 `anon` 역할(로그인하지 않은 요청)
  - 로그인 사용자: `authenticated` 역할
  - 표에 없는 대상에게서는 실행 권한을 회수함(4.5의 `REVOKE`). 그래서 예를 들어 외부인이 `qz_start_attempt`를 부르면 함수 안에 들어가기 전에 권한 오류로 막힘
- 「RLS」 열: 「건너뜀」은 `SECURITY DEFINER`(함수 주인 `postgres`의 권한으로 실행되어 RLS를 적용받지 않음)이며, 4.4의 검사를 함수 안에서 직접 함

| 함수 | 실행 권한 | RLS | 검사 | 하는 일 |
|---|---|---|---|---|
| `qz_list_contests()` | 외부인, 로그인 사용자 | 건너뜀 | — | 모든 대회의 id·이름·시각·상태(DB 시각으로 계산). 개수 제한 없음. `setter_id`는 돌려주지 않음 |
| `qz_get_contest(id)` | 외부인, 로그인 사용자 | 건너뜀 | — | 대회 정보, 상태, 서버 시각. 로그인 사용자면 「호출자가 대회 주인인지」와 「호출자의 응시 상태」도. 외부인이면 이 둘은 비움 |
| `qz_get_leaderboard(contest_id)` | 외부인, 로그인 사용자 | 건너뜀 | — | `rank`, `display_name`, `score`, `elapsed`만. 지각 제출·미제출 제외 (4.2) |
| `qz_choose_role(role, display_name)` | 로그인 사용자 | 건너뜀 | `auth.uid()` 있음, 프로필 행 없음, role이 `setter`/`player`, 이름 길이 1~30 | `qz_profiles` 행 추가 |
| `qz_create_contest(title, starts_at, ends_at)` | 로그인 사용자 | 건너뜀 | 역할 `setter`, `starts_at ≥ date_trunc('minute', now())`, 길이 6분~24시간 | 대회 추가, `setter_id = auth.uid()` |
| `qz_update_contest(id, title, starts_at, ends_at)` | 로그인 사용자 | 건너뜀 | 대회 주인, `now() < 기존 starts_at`, 새 값도 위와 같은 검사 | 대회 수정 |
| `qz_delete_contest(id)` | 로그인 사용자 | 건너뜀 | 대회 주인, `now() < starts_at` | 대회 삭제(자료·문항 함께) |
| `qz_save_source(contest_id, text)` | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 20,000자 이하 | 자료 저장. 근거가 새 자료에 없어진 승인 문항을 초안으로 되돌림 (R-29) |
| `qz_add_question(contest_id, body, choices, correct, criterion, evidence, evidence_source, origin)` | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 선택지 4개, 정답 1~4 | 초안 추가 (`approved = false`) |
| `qz_update_question(id, …)` | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 초안일 것 (R-27a) | 초안 수정 |
| `qz_delete_question(id)` | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 초안일 것 (R-27b) | 초안 삭제 |
| `qz_approve_question(id)` | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 초안일 것, 승인 조건 4가지와 20개 상한 (4.4) | `approved = true`, `approved_at = now()` |
| `qz_unapprove_question(id)` | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 승인 문항일 것 | `approved = false` |
| `qz_start_attempt(contest_id)` | 로그인 사용자 | 건너뜀 | 역할 `player`, `starts_at ≤ now() < ends_at`, 승인 문항 5~20개, 이 대회 응시 없음 | 응시 추가(`started_at = now()`), 문항·선택지 순서를 섞어 `qz_attempt_items`에 저장 |
| `qz_get_attempt_questions(attempt_id)` | 로그인 사용자 | 건너뜀 | 응시 본인 | 섞인 순서의 본문·선택지(섞기 전 번호 포함)·내가 고른 답, 서버 시각, `started_at`, 이탈 횟수. 정답·기준·근거는 돌려주지 않음 |
| `qz_save_response(attempt_id, question_id, choice)` | 로그인 사용자 | 건너뜀 | 응시 본인, **제출 전**, 그 응시의 문항, 1~4. 제한 시간과 종료 시각은 검사하지 않음 | 답 저장(덮어쓰기). **5분이 지나도 제출 전이면 동작** 〔2.2절 5번 「제한 시간이 지난 뒤 응시 화면에」 불릿 · 12-04 더함〕 (R-33a, R-37b) |
| `qz_submit_attempt(attempt_id, answers)` | 로그인 사용자 | 건너뜀 | 응시 본인, 응시 행을 잠근 뒤 **제출 전**일 것, 답마다 위와 같은 검사. 제한 시간과 종료 시각은 검사하지 않음 | 답 전체 저장, `submitted_at = now()`, `is_late = now() - started_at > 5분`, `score = 지각이면 0, 아니면 맞힌 수`. **5분이 지나도 제출 전이면 동작**(지각 0점) 〔같은 불릿〕 (R-37, R-38) |
| `qz_record_leave(attempt_id)` | 로그인 사용자 | 건너뜀 | 응시 본인, 제출 전 | `leave_count + 1`, 새 값 돌려줌 |
| `qz_get_my_answers(contest_id)` | 로그인 사용자 | 건너뜀 | 응시 본인, 제출했을 것 | 점수, 문항별 본문·내가 고른 선택지. **`now() ≥ ends_at + 5분`일 때만** 정답 선택지 |
| `qz_get_attempt_list(contest_id)` | 로그인 사용자 | 건너뜀 | 대회 주인 | 응시마다 이름, 시작·제출 시각, 상태, 점수, 이탈 횟수 |
| `qz_is_contest_owner(contest_id)` | 로그인 사용자 | 건너뜀 | — | 호출자가 그 대회의 주인이면 `true`. `qz_contest_sources`·`qz_questions`의 RLS 정책 안에서 씀. RLS 정책은 요청한 사람의 권한으로 실행되므로 `authenticated`에게 실행 권한이 필요함. 돌려주는 값은 「호출자 자신이 주인인가」뿐이라 남의 정보가 새지 않음. 외부인에게는 주지 않음 |
| `qz_begin_ai_draft(contest_id, text)` (0012) | 로그인 사용자 | 건너뜀 | 대회 주인, 시작 전, 자료가 `qz_norm_text` 기준으로 비지 않음, 같은 대회에 처리 중인 요청 없음(`qz_ai_locks`) | `qz_ai_locks`에 `now()` + 65초 표시를 두고 `qz_save_source`로 자료 저장 (7.1) |
| `qz_end_ai_draft(contest_id)` (0012) | 로그인 사용자 | 건너뜀 | 대회 주인 | 그 대회의 `qz_ai_locks` 행 삭제 (7.1) |
| `qz_norm_text(text)` (0010) | 없음(`postgres`만) | 해당 없음(`SECURITY DEFINER` 아님) | — | 폭 없는 글자를 지우고 공백 덩어리를 스페이스 1개로 바꾼 뒤 앞뒤를 뗀 글. 다른 함수 안에서 비었는지 검사·근거 비교에만 씀 (E-04) |
| `qz_before_user_created(event)` | 없음(`supabase_auth_admin`만) | 해당 없음 | 공급자가 `github`인지 | 가입 훅 (9.3). 외부인·로그인 사용자는 부를 수 없음 |
| 트리거 함수(4.1의 이중 잠금) | 없음 | 해당 없음 | 각 트리거의 조건 | 트리거로만 실행됨. 트리거가 실행될 때는 `EXECUTE` 권한을 검사하지 않으므로 회수해도 동작함 |

### 4.4 RLS를 건너뛰는 함수의 규칙

`SECURITY DEFINER` 함수는 RLS를 적용받지 않으므로, RLS가 하던 일을 함수 안에서 빠짐없이 함.

- **정의할 때**
  - `security definer`와 `set search_path = ''`를 함께 적어 검색 경로를 고정함. 그래서 다른 스키마에 같은 이름의 테이블·함수를 만들어 끼워 넣는 공격이 통하지 않음 (H-29)
  - 함수 안의 모든 이름은 `public.qz_contests`, `auth.uid()`처럼 스키마를 붙여 적음
  - 함수 주인은 `postgres`로 둠
- **함수 안에서 직접 하는 검사** (해당하는 것만, 이 순서로)
  1. `auth.uid()`: NULL이면 「막힘: 로그인이 필요합니다」. 사용자 id를 인자로 받지 않음
  2. 역할: `public.qz_profiles`에서 `auth.uid()`의 `role`을 읽음. 브라우저가 보낸 역할을 받지 않음
  3. 대회 주인 여부: `public.qz_contests.setter_id = auth.uid()`
  4. 응시 본인 여부: `public.qz_attempts.player_id = auth.uid()`
  5. 서버 시각: `now()`와 `starts_at`·`ends_at`·`started_at`을 비교함. 시각을 인자로 받지 않음(대회 개최·수정의 시작·종료 시각은 예외이며, 그 값도 함수가 `now()`와 비교해 검사함)
  6. 동시 요청: 개수를 세거나 상태를 바꾸기 전에 해당 행을 `select … for update`로 잠금
- **`qz_approve_question`이 DB 안에서 하는 검사** 〔2.5절 3번〕〔2.2절 3번〕
  1. 대회 주인, `now() < starts_at`, 그 문항이 초안일 것
  2. 대회 행을 `for update`로 잠근 뒤 그 대회의 승인 문항 수가 **20개 미만**인지 셈. 20개이면 「막힘: 승인 문항은 20개까지입니다」 (R-31a)
  3. 최상급 표현: 본문과 선택지 4개를 이어 붙인 글에 「가장」「최초」「최고」「제일」「최대」「최소」 가운데 하나라도 들어 있으면 `criterion`이 앞뒤 공백을 뗀 뒤 비어 있지 않아야 함 (R-25a)
  4. 근거 문장: 대회의 자료(`qz_contest_sources.source_text`)가 비어 있지 않고, 근거 문장에 글자나 숫자가 1개 이상 있고, 정규화한 근거 문장이 정규화한 자료의 부분 문자열이어야 함 (R-25b)
  5. 근거의 출처: `evidence_source`가 앞뒤 공백을 뗀 뒤 비어 있지 않아야 함 (R-25c)
  6. 선택지: 4개 모두 비어 있지 않고, 정규화·소문자화한 뒤 서로 달라야 함 (R-25d)
  - 하나라도 어기면 승인하지 않고, 어긴 조건을 「막힘: …」에 적음. 화면의 검사는 안내일 뿐이며 이 함수의 검사가 최종 판정임

### 4.5 RLS 켜기와 직접 요청 막기

publishable 키와 자기 로그인 토큰만 있으면 누구나 Supabase의 테이블 API(`/rest/v1/qz_…`)와 함수 API(`/rest/v1/rpc/…`)에 직접 요청을 보낼 수 있음. 이것을 아래 4겹으로 막음.

1. **모든 `qz_` 테이블에 RLS를 켬**: `qz_profiles`, `qz_contests`, `qz_contest_sources`, `qz_questions`, `qz_attempts`, `qz_attempt_items`, `qz_responses`의 7개 모두 `alter table … enable row level security`
2. **테이블 권한 회수**
   - Supabase는 `public` 스키마의 새 테이블·함수에 `anon`·`authenticated` 권한을 기본으로 줌. 그래서 먼저 `alter default privileges for role postgres in schema public revoke all on tables, functions, sequences from anon, authenticated, public`으로 그 스키마에 더해진 기본 권한을 없앰
   - 그것만으로는 함수가 막히지 않음: Postgres는 새 함수의 `EXECUTE`를 **전역 기본값으로 `PUBLIC`에** 주고, 스키마를 지정한 회수는 스키마별로 더한 권한만 되돌림. 그래서 스키마를 지정하지 않고 `alter default privileges for role postgres revoke execute on functions from public, anon, authenticated`로 전역 기본값도 회수함(`0007`). 2026-12-10 새 함수가 `anon`·`authenticated`에게 실행 가능하게 만들어지는 것을 실행으로 확인하고 고침 (E-01, 고치기 전 판 `573f6da`)
   - 그다음 7개 테이블 모두 `revoke all on … from anon, authenticated, public`
   - 그 뒤 4.2 표에서 「○」나 「자기 행만」인 **SELECT만** 다시 줌
     - `qz_contests`: `anon`·`authenticated`에게 `setter_id`를 뺀 열의 SELECT
     - `qz_profiles`, `qz_attempts`, `qz_responses`, `qz_contest_sources`, `qz_questions`: `authenticated`에게 SELECT (보이는 행은 RLS 정책이 정함)
     - `qz_attempt_items`: 아무에게도 주지 않음
   - INSERT·UPDATE·DELETE는 어느 테이블에서도 `anon`·`authenticated`에게 주지 않음
3. **RLS 정책은 SELECT만**: 읽기 정책만 만들고 쓰기 정책은 만들지 않음. RLS가 켜진 테이블은 정책이 없으면 거부하므로, 2번의 회수가 실수로 빠져도 직접 쓰기는 RLS가 다시 막음
   - `qz_profiles`: `user_id = auth.uid()`
   - `qz_contests`: 모두(열은 2번이 제한)
   - `qz_contest_sources`, `qz_questions`: `public.qz_is_contest_owner(contest_id)`
   - `qz_attempts`: `player_id = auth.uid()`
   - `qz_responses`: 그 응시의 `player_id = auth.uid()`
4. **함수 실행 권한**: 모든 `qz_` 함수의 `EXECUTE`를 `public, anon, authenticated`에서 회수한 뒤, 4.3 표의 「실행 권한」 대상에게만 줌
- 결과: 테이블에 직접 보낸 추가·수정·삭제는 권한 오류로 막히고, 직접 보낸 읽기는 RLS가 허용한 행·열만 돌려받음. 쓰기는 4.3의 함수를 거쳐야만 하고, 함수는 4.4의 검사를 함
- 확인 방법 (마감 전, 결과를 보고서 증거로 남김 〔3.3절 4번〕)
  - Supabase MCP로 `pg_class.relrowsecurity`를 조회해 `qz_` 테이블 7개 모두 RLS가 켜져 있는지
  - `information_schema.role_table_grants`·`column_privileges`·`routine_privileges`를 조회해 `anon`·`authenticated`의 권한이 4.2·4.3 표와 같은지
  - `tests/`의 시험: publishable 키와 각 역할의 토큰으로 테이블에 직접 INSERT·UPDATE·DELETE를 보내 모두 거부되는지, 외부인이 로그인 사용자용 함수를 부르면 거부되는지

## 5. 규칙마다 막는 곳

- 「화면」은 단추를 숨기거나 누를 수 없게 하는 것, 「서버」는 Next.js 서버 코드, 「DB」는 권한·RLS·함수·트리거·제약임
- 화면과 서버의 검사는 편의를 위한 것이고, **최종 판정은 모두 DB**에서 함. 서버 검사는 DB 오류를 「막힘」으로 바꿔 보여 주는 일을 함

### 5.1 역할과 로그인

| 규칙 | 화면 | 서버 | DB | 방법 |
|---|---|---|---|---|
| R-01, R-02, R-03 역할 3가지 | 역할별로 다른 구역을 보임 | 세션과 `qz_profiles.role`로 화면을 고름 | `role` CHECK (`setter`/`player`) | 외부인은 세션 없음(`anon`) |
| R-04 외부인은 목록·대회 화면·순위표만 | 문항·자료·응시 구역을 그리지 않음 | 외부인에게는 그 데이터를 읽지 않음 | `anon`에게는 `qz_contests`(일부 열) SELECT와 `qz_list_contests`·`qz_get_contest`·`qz_get_leaderboard` 실행만 허용 | GRANT + RLS |
| R-05, R-06 역할 1회 결정 | `/onboarding`은 행이 없을 때만 | 행이 있으면 `/`로 보냄 | `qz_choose_role`은 행이 있으면 거부, UPDATE 권한 없음, 트리거로 `role` 변경 거부 | 채점용 계정은 SQL로 미리 행을 넣음 |
| R-07 출제자는 응시 불가 | 출제자에게 `start-attempt`를 그리지 않음 | — | `qz_start_attempt`가 role=`player`인지 검사 | D-Q2 |
| R-80 깃허브 로그인 | `login-github` | `signInWithOAuth`의 `redirectTo`를 요청 주소의 `/auth/callback`으로 | Supabase Auth 설정의 Site URL·Redirect URL을 배포 주소로 | 9.1 |
| R-81 이메일 로그인 | `login-email`, `login-password`, `login-submit` | Server Action이 `signInWithPassword` | Auth 설정에서 채점용 계정은 확인 메일 없이 사용 | 9.2 |
| R-82 로그아웃 | `logout` | `signOut` 후 `/` | — | |
| R-83 이름 1회 결정 | `/onboarding`에서만 입력 | — | `display_name` 길이 CHECK, 트리거로 변경 거부 | |

### 5.2 대회와 문항

| 규칙 | 화면 | 서버 | DB | 방법 |
|---|---|---|---|---|
| R-10 출제자만 개최 | `contest-new`는 출제자에게만 | `/contests/new`는 출제자만 | `qz_create_contest`가 role 검사 | |
| R-11 시각 표시 KST | `Asia/Seoul`로 바꿔 「KST」를 붙여 보임 | 표시용 형식 함수 | — | 6장 |
| R-12 시작 시각 ≥ 현재 분 | 브라우저 검사(`min`) 없음. 지난 시각도 서버로 보내고 막히면 `result`에 「막힘: …」(6.2) | 입력을 한국 시각으로 읽음(6장) | `qz_create_contest`·`qz_update_contest`가 `starts_at ≥ date_trunc('minute', now())` 검사 | D-Q3 |
| R-13 길이 6분~24시간 | 안내 문구. 브라우저 검사 없음, 막히면 `result`에 「막힘: …」(6.2) | — | CHECK 제약 + 함수 검사 | |
| R-14 한국 시각 입력 | — | `lib/time.ts`가 형식을 검사하고 `+09:00`으로 읽음 | `timestamptz`로 저장 | 6장 |
| R-15, R-20a 시작 뒤 변경 금지, 대회 주인만 | 시작 뒤에는 수정 단추를 그리지 않음 | — | 모든 쓰기 함수가 `qz_is_contest_owner`와 `now() < starts_at` 검사 + 트리거 | E-2 |
| R-16 시작 전 이름 수정·삭제 | 대회 주인에게 수정·삭제 | — | `qz_update_contest`, `qz_delete_contest` (문항·자료 CASCADE) | D-Q18, D-Q27 |
| R-20 자기 대회의 문항만 | 다른 사람에게 문항 양식을 그리지 않음 | — | `qz_add_question`·`qz_update_question`이 대회 주인 검사 | |
| R-21 초안으로 시작, 대회 주인이 승인 | — | — | `approved` 기본값 `false`, 추가 함수는 `approved`를 받지 않음 | |
| R-22 손으로 넣는 칸 | 문항 양식을 늘 보임(시작 전) | — | — | |
| R-23, R-23a, R-24, R-24a AI 초안 | `ai-draft`는 처리 중 누를 수 없음, 실패하면 「실패」 | 대회 주인·시작 전 확인 → 자료 저장 → OpenRouter 호출 → 초안 추가 | `qz_save_source`, `qz_add_question`이 같은 검사 | 7장 |
| R-25a 최상급 → 기준 | 승인 단추를 누르면 서버가 판정 | — | `qz_approve_question`이 본문과 선택지를 이어 붙인 글에 6낱말 가운데 하나가 있으면 `criterion`이 비어 있지 않은지 검사 | D-Q7 |
| R-25b 근거 문장이 자료에 그대로 | 〃 | — | 같은 함수가 정규화(앞뒤 공백 제거, 연속 공백·줄바꿈을 공백 1개로) 뒤 `strpos(자료, 근거) > 0`, 근거에 글자나 숫자가 1개 이상, 자료가 비어 있지 않은지 검사. 「글자나 숫자」는 `~ '[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]'` 또는 `~ '[[:alpha:]]'`로 판정 (DQ-11) | D-Q6, D-Q22, D-Q23 |
| R-25c 출처 | 〃 | — | `evidence_source`가 정규화 뒤 비어 있지 않은지 | |
| R-25d 선택지 서로 다름 | 〃 | — | 4개를 정규화하고 `lower()`한 뒤 서로 다르고 비어 있지 않은지 | D-Q8 |
| R-26 기준·근거·출처·자료 저장 | — | — | `qz_questions`의 추가 열, `qz_contest_sources` | 3장 |
| R-27 승인 단추는 초안마다 1개 | 초안 카드에만 `question-approve` | — | — | |
| R-27a 승인 문항은 직접 수정 불가 | 승인 카드에 「고치기」 없음 | — | `qz_update_question`이 초안인지 검사 | D-Q9 |
| R-27b 승인 문항은 취소 뒤 삭제 | 승인 카드에 「삭제」 없음 | — | `qz_delete_question`이 초안인지 검사. 대회 삭제의 CASCADE는 예외 | D-Q27 |
| R-28 품질은 요구사항 아님 | — | — | — | |
| R-29 자료 1개, 바뀌면 근거 재검사 | 대회 화면에 자료 칸 | — | `qz_contest_sources` PK가 `contest_id`, `qz_save_source`가 승인 문항을 다시 검사 | D-Q10 |
| R-31a 승인 20개 상한 | — | — | `qz_approve_question`이 대회 행을 `FOR UPDATE`로 잠근 뒤 개수 검사(동시 승인 방지) | D-Q11 |

### 5.3 응시

| 규칙 | 화면 | 서버 | DB | 방법 |
|---|---|---|---|---|
| R-30 시작·종료 사이에만 시작 | 진행 중일 때만 `start-attempt` | — | `qz_start_attempt`가 `starts_at ≤ now() < ends_at` 검사 | D-Q19 |
| R-31 승인 5~20개일 때만 | 조건을 못 채우면 단추를 그리지 않음 | — | `qz_start_attempt`가 그때 개수를 다시 셈 | D-Q11 |
| R-32 한 번만 응시 | 응시가 있으면 `start-attempt` 대신 「이어 풀기」 | — | UNIQUE(`contest_id`, `player_id`), DELETE 권한 없음 | |
| R-33 같은 응시를 이어 풂 | 대회 화면에서 「이어 풀기」, 응시 화면은 응시 행을 읽어 그림 | — | `qz_attempt_items`에 저장한 순서로 돌려줌 | D-Q21 |
| R-33a 고를 때마다 저장, 제출 때 전체 | 고르면 `qz_save_response` 호출, 제출 때 답 전체 | — | 두 함수 모두 제출 전인지·그 응시의 문항인지·1~4인지 검사. 5분 뒤에도 허용 | D-Q24 |
| R-34 `start-attempt`는 새 응시에만 | 「이어 풀기」에는 표지 없음 | — | — | |
| R-35 제출 뒤 수정 불가 | 제출 뒤 선택지를 누를 수 없음 | — | 함수 검사 + `qz_responses` 트리거 | |
| R-36 5분, 서버 시각 | 남은 시간은 표시만 | — | `is_late = now() - started_at > interval '5 minutes'` | 정확히 5분은 제한 안 |
| R-37, R-37a, R-37b 지각 접수, 자동 제출 없음 | 5분 뒤에도 문항·선택지·`submit-answers`가 남음 | — | 지각이면 `score = 0`, `is_late = true` | D-Q12 |
| R-38 종료 뒤에도 제한 시간 안 제출 | — | — | 제출 함수는 `ends_at`을 보지 않음 | |
| R-39 순서 섞기, 섞기 전 번호 저장 | `answer-choice`의 값은 섞기 전 번호 | — | `qz_start_attempt`가 `random()`으로 섞음, `choice`는 1~4 | |
| R-40, R-40a 이탈 기록 | 다른 탭·창으로 옮겨 간 것만 감지해 돌아오기 전까지 1번만 보냄. 새로 고침·탭 닫기는 세지 않음 (2.3, DQ-6) | — | `qz_record_leave`가 제출 전에만 +1, 트리거로 감소 거부 | D-Q5 |
| R-41 이탈 횟수 표시 | 응시 화면 위쪽 | — | 함수가 새 값을 돌려줌 | |
| R-42 응시 목록은 대회 주인만 | 대회 주인에게만 그림 | — | `qz_get_attempt_list`가 대회 주인 검사, `qz_attempts`는 응시자 본인 행만 SELECT | E-1 |
| R-43 「제출」 | 제출 뒤 `result` | 함수 결과로 글을 만듦 | — | |
| R-44 미응답 허용, 확인 창 없음 | 미응답 수 표시, 확인 창 없음 | — | 답이 없는 문항은 비교에서 틀린 것으로 셈 | D-Q13 |

### 5.4 점수, 순위표, 정답 공개

| 규칙 | 화면 | 서버 | DB | 방법 |
|---|---|---|---|---|
| R-50 점수 = 맞힌 수 | — | — | `qz_submit_attempt`가 `qz_responses`와 `correct_choice`를 비교해 셈 | 브라우저가 보낸 점수 없음 |
| R-51 풀이 시간 | `elapsed`에 숫자만 | — | `floor(extract(epoch from submitted_at - started_at))` | |
| R-52, R-53 순위 | `rank`에 숫자만 | — | `rank() over (order by score desc, elapsed asc)` (1, 1, 3) | |
| R-54 제한 시간 안 제출만 | — | — | `submitted_at is not null and is_late = false` | |
| R-55 이메일·사용자 id 없음 | 이름만 | — | 이메일은 `qz_` 테이블에 없음, `qz_get_leaderboard`는 id를 돌려주지 않음, `qz_profiles`는 자기 행만 SELECT | E-4 |
| R-56 숫자만 | `rank`·`score`·`elapsed`에 숫자만 넣고 단위는 표 머리에 | — | — | |
| R-57, R-58 외부인도 즉시 | 대회 화면 안에 순위표 | — | `qz_get_leaderboard`를 `anon`에게도 허용 | D-Q15 |
| R-60, R-61 정답 공개 시각 | 공개 전에는 그리지 않음 | — | `qz_questions`는 대회 주인만 SELECT, 응시자용 함수는 공개 전 `correct_choice`를 돌려주지 않음 | `ends_at + 5분` |
| R-62 제출 뒤 점수 | `my-score` | — | `qz_get_my_answers` | |
| R-63 공개 전 정오 숨김 | `my-answer-row`에 정오 낱말·✓ 없음 | — | 정오 열 없음, 공개 전 정답 미반환 | E-3 |
| R-64 공개 뒤 정답 | `correct-choice` | — | `now() ≥ ends_at + 5분`일 때만 반환 | |
| R-65 자기 답안만 | — | — | `qz_responses`는 자기 응시의 행만 SELECT, 함수도 본인 검사 | |
| R-66 답안·점수·역할 변경 불가 | — | — | UPDATE 권한 없음 + 트리거 | |
| R-67 문항은 주인과 응시 시작한 응시자만 | 외부인·출제자에게 문항을 그리지 않음 | 그 데이터를 읽지 않음 | `qz_questions` SELECT는 대회 주인만, 응시자는 자기 응시의 문항만 함수로 | D-Q14 |

### 5.5 금지 동작의 표시, 구조, 표지

| 규칙 | 화면 | 서버 | DB | 방법 |
|---|---|---|---|---|
| R-70 숨김·비활성·「막힘」 | 금지 단추는 숨김. 서버가 거부하면 `result`에 「막힘: 까닭」 | DB 오류를 「막힘」 글로 바꿈 | — | |
| R-71 직접 요청도 막음 | — | 모든 Server Action에서 다시 검사 | 4장 전체 | |
| R-90 Next.js·Vercel | — | — | — | |
| R-91 7장+8장 | — | 4.1 | 4.1 | |
| R-92 키는 서버에만 | — | `NEXT_PUBLIC_`이 붙지 않은 환경 변수로만 | — | 7.4 |
| R-93, R-94 `qz_` 이름, 공고 열 유지 | — | — | 3장 | 더한 것은 README에 |
| R-95 `db/schema.sql` | — | — | 마감 전에 Supabase MCP로 내보냄 | |
| PRD 10장 표지 | 2장 화면 목록 | — | — | 공고 2.6.11항 점검 코드로 화면마다 확인 |

## 6. 시각 처리

### 6.1 기준

- 규칙 판정의 「지금」은 **Postgres `now()` 하나**임 (R-36). Vercel 서버의 시계와 브라우저 시계는 판정에 쓰지 않음
- DB에는 `timestamptz`로 저장하고, 비교도 DB 안에서 함
- 경계(D-Q19)
  - 응시 시작: `starts_at ≤ now() < ends_at`
  - 수정 금지: `now() ≥ starts_at`
  - 지각: `now() - started_at > interval '5 minutes'` (정확히 5분은 제한 시간 안)
  - 정답 공개: `now() ≥ ends_at + interval '5 minutes'`
  - 시작 시각 하한: `starts_at ≥ date_trunc('minute', now())` (D-Q3)

### 6.2 한국 시각 입력 읽기 (R-14)

Vercel 서버의 시간대는 UTC이므로, 오프셋이 없는 `2026-12-15T09:00`을 `new Date()`로 읽으면 UTC 09:00(한국 18:00)이 되어 9시간 어긋남. 그래서 `lib/time.ts`의 `parseKstInput(text)`가 아래처럼 읽음.

| 입력 형식 | 예 | 읽는 법 |
|---|---|---|
| `datetime-local` 값 | `2026-12-15T09:00` | 정규식 `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$`가 맞으면 뒤에 `:00+09:00`을 붙여 ISO 문자열로 만듦 |
| 초까지 있는 값 | `2026-12-15T09:00:00` | 뒤에 `+09:00`을 붙임 |
| 오프셋이 있는 값 | `2026-12-15T09:00:00+09:00` | 적힌 오프셋을 그대로 따름 |
| 그 밖 | `12/15 9시` 등 | 「막힘: 시각 형식이 올바르지 않습니다」 |

- 만든 ISO 문자열을 그대로 DB 함수에 넘기고, DB가 `timestamptz`로 바꿈. 달력에 없는 날짜(2월 30일 등)는 DB가 거부함
- 개최 화면의 `contest-starts`·`contest-ends`는 `type="datetime-local"`로 둠. 기본값은 서버 시각(한국 시각)으로 채움(표시용)
- 시각 칸과 대회 이름 칸에는 `min`·`required` 같은 **브라우저 검사를 두지 않음**(2026-12-11 사용자 결정). 지난 시작 시각(R-12)이나 6분~24시간 밖의 길이(R-13)도 서버까지 보내고, DB 함수가 막으면 `result`에 「막힘: …」을 보임 (R-70)
  - 까닭: `min`이 있으면 지난 시각을 넣었을 때 브라우저가 요청을 보내지 않아 `result`가 뜨지 않음(④ 배포 앱 시험 C-04, 2026-12-11에 실제로 확인). 채점 프로그램이 지난 시각을 넣고 `result`의 「막힘」을 찾으면 통과하지 못함 〔2.6.6항 result 「막힘의 결과는 「막힘」으로 시작함」〕
  - 판정은 어차피 DB의 `now()`로 하므로(6.1) 브라우저 검사는 막는 수단이 아님 (CLAUDE.md 2장 7번)

### 6.3 표시

- 화면의 시각은 `Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', … })`로 바꾸고 「KST」를 붙임. 예: 「2026-12-15 09:00 KST」 (R-11)
- 응시 화면의 남은 시간은 서버가 준 `started_at`과 서버 시각의 차이로 시작하고, 브라우저는 1초마다 표시만 줄임. 브라우저 시계가 틀려도 판정에는 영향이 없음

## 7. AI 초안

### 7.1 흐름 (R-23, R-23a)

1. 대회 주인이 `source-text`에 자료를 붙여 넣고 `ai-draft`를 누름. 단추는 처리가 끝날 때까지 누를 수 없음 (R-24a)
2. Server Action이 DB 함수 `qz_begin_ai_draft`(0012)를 부름. 이 함수가 로그인·대회 주인·시작 전을 검사함
   - 자료가 `qz_norm_text` 기준으로 비었으면 「막힘」. 자료를 저장하지도 AI를 부르지도 않음
   - 같은 대회에 처리 중인 AI 요청이 있으면 「막힘」(표 `qz_ai_locks`, DB `now()` 기준 65초. 끝나면 `qz_end_ai_draft`가 지움)
   - 까닭 (2026-12-11 사용자 결정, security-reviewer ⑥ 지적 1·2와 참고 1, E-10): JS `trim()`으로 빈 자료를 봐서 폭 없는 글자만 있는 자료로 AI를 부르고 초안을 저장했고, 빈 자료로 누르면 빈 자료가 먼저 저장돼 승인 문항이 초안으로 돌아갔음. 서버에서 동시 요청을 막지 않아 키의 무료 한도를 한 사람이 다 쓸 수 있었음
3. 검사를 통과하면 같은 함수가 `qz_save_source`로 **현재 칸의 자료를 먼저 저장**함(D-Q23)
4. `lib/ai.ts`가 OpenRouter의 chat completions API(`https://openrouter.ai/api/v1/chat/completions`)를 부름
   - 모델: 처음에는 환경 변수 `OPENROUTER_MODEL_PRIMARY`(값 `nvidia/nemotron-3.5-lightning:free`)를 씀. 모델 이름은 코드에 쓰지 않음 (DQ-2)
   - 모델을 바꾼 까닭 (2026-12-11 사용자 결정): 배포 앱 시험에서 처음 기본 모델이던 `google/gemma-4-31b-it:free`가 세 번 모두 0.2초 안에 HTTP 429(요청 한도)로 실패했고, 대체 모델이던 `nvidia/nemotron-3.5-lightning:free`가 4.1초 만에 초안을 냄(`C:\quiz-evidence\runs\20261211-2136-stage6-ai-draft.txt`). 그래서 nemotron-lightning을 기본으로 올림
   - 프롬프트: 자료만 근거로 4지선다 문항 **5개**를 만들고, 문항마다 본문, 선택지 4개, 정답 번호, 판단 기준(최상급이 있을 때), **자료에서 그대로 복사한 근거 문장**을 JSON으로만 내게 함
   - `response_format`은 보내지 않음. 대체 모델이 이 값을 지원하지 않으므로(OpenRouter 모델 목록에서 확인), 두 모델 모두 같은 요청을 보내고 형식은 서버가 검사함
5. 응답 형식을 서버에서 검사함 (7.2)
6. 1번째 호출이 실패하면 환경 변수 `OPENROUTER_MODEL_FALLBACK`(값 `nvidia/nemotron-3.5-super-vl:free`)으로 **1번만** 다시 부름. 그 밖에는 다시 부르지 않음
   - 대체 모델을 고른 까닭 (2026-12-11): 후보를 같은 자료 19,655자로 1번씩 부름(`tests/ai-models.mjs`, 원문 `C:\quiz-evidence\runs\2026-12-11T12-47-27-055Z-ai-models.txt`, `…T12-48-13-175Z-ai-models.txt`)
     - `nvidia/nemotron-3.5-super-vl:free`: 1.2초, 형식 검사 통과 문항 1개 → 고름
     - `google/gemma-4-26b-a4b-it:free`: 두 번(12:47, 12:48 UTC) 모두 HTTP 429
     - `qwen/qwen3.8-27b:free`: HTTP 404. OpenRouter 모델 목록에 `:free`판이 없음
7. 검사를 통과한 문항을 `qz_add_question(…, origin = 'ai')`로 **초안**으로 저장함. 근거의 출처는 비워 두어 대회 주인이 채우게 함 (DQ-10). 승인 조건은 손으로 넣은 문항과 똑같이 적용됨
8. `result`: 「AI 초안 n개를 만들었습니다. 근거의 출처를 채운 뒤 승인하세요.」

### 7.2 형식 검사

- 응답 본문에서 `choices[0].message.content`를 꺼냄. 그 글에서 **첫 `{`부터 마지막 `}`까지**를 떼어 `JSON.parse`함(앞뒤의 설명 글과 ```` ``` ```` 울타리를 건너뜀)
  - 까닭 (2026-12-11 사용자 결정): 배포 앱 시험에서 대체 모델의 응답이 「JSON이 아님」으로 실패한 일이 있음(Vercel 로그 `[ai] 대체 모델 …: 실패(JSON이 아님) 4464ms`). 울타리만 떼던 처음 방식은 앞뒤에 설명 글이 붙으면 실패함. 떼어 읽는 범위만 넓히고 아래 문항 검사는 엄격하게 둠
- 맨 위는 `{ "questions": [ … ] }`이고 `questions`는 1~5개인 배열이어야 함
- 문항마다 확인하는 것
  - `body`: 앞뒤 공백을 뗀 뒤 비어 있지 않은 글
  - `choices`: 앞뒤 공백을 뗀 뒤 비어 있지 않은 글 4개인 배열이고, 공백을 뗀 4개가 서로 다름
  - `correct_choice`: 1~4인 정수
  - `evidence`: 앞뒤 공백을 뗀 뒤 비어 있지 않은 글(자료에 그대로 있는지는 승인할 때 DB가 봄, R-25b)
  - `criterion`: 글(없으면 빈 글로 둠)
- 위에 맞지 않는 문항은 버림. 맨 위 형식이 틀리거나 남은 문항이 0개이면 그 호출은 **실패**로 봄. 기본 모델의 형식 오류도 실패이므로 대체 모델로 1번 다시 시도함 (DQ-13)
- 검사는 `lib/ai.ts` 안의 함수로 하며, 정상 응답·틀린 응답 예시로 시험함(`tests/`)

### 7.3 실패 처리와 시간 (R-24, 강의 6장)

- 호출 1번의 실패로 보는 경우: 네트워크 오류, 시간 초과, HTTP 오류(429·5xx 포함), 응답 형식이 틀림, 쓸 수 있는 문항 0개
- 키(`OPENROUTER_API_KEY`)나 모델 환경 변수가 없으면 부르지 않고 바로 실패로 봄
- **두 번 모두 실패**하면 `result`에 「실패: AI 초안을 만들지 못했습니다(까닭). 아래 문항 넣기 칸에 손으로 문항을 넣어 주세요.」를 보이고 새 문항 양식으로 화면을 옮김
- 실패해도 3단계에서 저장한 자료는 남아 손으로 넣는 문항의 근거로 쓸 수 있음
- 서버 로그에는 모델 이름과 실패 까닭만 남기고 자료 전문과 키는 남기지 않음
- 시간 (DQ-2, 2026-12-10 고침)
  - 목표: `ai-draft`를 누른 뒤 **60초 안에** `result`에 결과(「AI 초안 n개를 만들었습니다」)나 「실패: …」가 나옴
  - 호출 1번의 시간 제한은 **25초**(`AbortController`)임
  - Server Action이 시작한 때부터 **55초**를 마감으로 둠. 2번째 호출의 시간 제한은 「25초」와 「마감까지 남은 시간 − 3초(초안 저장 몫)」 가운데 짧은 쪽임. 그 값이 5초보다 짧으면 다시 부르지 않고 실패로 봄
  - 가장 오래 걸리는 경우: 자료 저장(약 1초) + 1번째 호출 25초 + 2번째 호출 25초 + 초안 저장(약 2초) ≈ 53초로 55초 마감 안, 60초 안에 끝남
  - 대회 화면 파일(`app/contests/[id]/page.tsx`)에 `export const maxDuration = 60`을 둠. Server Action은 그 화면의 함수에서 실행됨. 60초는 Vercel 무료(Hobby) 요금제에서 Fluid compute를 켜든 끄든 쓸 수 있는 값임
  - 안전망: 그래도 함수가 끊겨 응답이 오지 않으면, 화면이 Server Action의 오류를 받아 `result`에 「실패: 응답 시간이 지났습니다. 아래 문항 넣기 칸에 손으로 문항을 넣어 주세요.」를 보임
- 출력 길이: `max_tokens`를 2,000으로 둠. 두 모델 모두 `reasoning` 매개변수를 지원하므로(OpenRouter 모델 목록에서 확인) 추론을 끄도록 요청해 25초 안에 답이 오게 함
- 구현 뒤 두 모델로 자료 2만 자·초안 5개를 실제로 불러 걸린 시간을 재고 기록함. 25초를 자주 넘기면 초안 수나 모델을 바꿀지 사용자에게 묻고, 마음대로 바꾸지 않음

### 7.4 키와 환경 변수 (R-92)

| 이름 | 값 | 둘 곳 | 브라우저에 가는가 |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 주소 | Vercel, `.env.local` | 감(공개해도 되는 값) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable 키 | Vercel, `.env.local` | 감(공개해도 되는 값 〔4.1절 3번〕) |
| `OPENROUTER_API_KEY` | 오픈라우터 키 | Vercel(Production), `.env.local` | **가지 않음**. `lib/ai.ts`에서만 읽고 그 파일에 `import 'server-only'` |
| `OPENROUTER_MODEL_PRIMARY` | `nvidia/nemotron-3.5-lightning:free` (2026-12-11 바꿈, 7.1) | 위와 같음 | 가지 않음 |
| `OPENROUTER_MODEL_FALLBACK` | `nvidia/nemotron-3.5-super-vl:free` (2026-12-11 바꿈, 7.1) | 위와 같음 | 가지 않음 |
| `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | 커밋 번호 | Vercel이 자동으로 넣음 | 감(`build-sha` 표시용). 로컬에서는 「local」 |
| Supabase secret 키, DB 비밀번호 | — | **앱에 두지 않음** (DQ-5). 채점용 계정은 대시보드에서 만들므로 앱에 필요 없음 | — |

- `.env*` 파일은 `.gitignore`로 커밋하지 않음(이미 설정함). 값 없이 이름만 적은 `.env.example`만 커밋함
- 배포 뒤 브라우저가 받는 JS 파일에서 키 문자열을 검색해 없음을 확인함(시험 계획에 넣음)

## 8. 예상되는 허점과 막는 방법

「공격」은 publishable 키와 자기 계정의 토큰으로 DB API나 Server Action에 직접 요청을 보내는 경우까지 포함함.

| # | 허점(공격) | 막는 곳 | 방법 | 규칙 |
|---|---|---|---|---|
| H-01 | 외부인·응시자가 `qz_questions`를 직접 읽어 정답을 봄 | DB | `qz_questions` SELECT는 대회 주인만. 응시자용 함수는 공개 전 정답을 돌려주지 않음 | R-61 |
| H-02 | 응시하지 않은 사람이 문항을 미리 읽고 검색함 | DB, 서버 | 문항은 대회 주인과 자기 응시의 함수로만 | R-67 |
| H-03 | 자료를 미리 읽고 검색함 | DB | 자료를 따로 테이블에 두고 대회 주인만 읽음 | 3.3 |
| H-04 | 응시자가 점수나 `submitted_at`을 직접 바꿈 | DB | UPDATE 권한 없음, 트리거, 점수는 함수가 계산 | R-66 |
| H-05 | 응시자가 브라우저 시계를 바꾸거나 시각을 보내 지각을 피함 | DB | 모든 시각은 `now()` | R-36 |
| H-06 | 응시자가 역할을 `setter`로 바꾸거나 출제자가 `player`로 바꿈 | DB | UPDATE 권한 없음, 트리거, `qz_choose_role`은 1회 | R-05, R-66 |
| H-07 | 응시를 지우거나 두 번째 응시를 만들어 다시 풂 | DB | DELETE 권한 없음, UNIQUE 제약, 동시 요청도 제약이 막음 | R-32 |
| H-08 | 제출한 뒤 답을 바꿈 | DB | 함수가 제출 전인지 검사, 트리거 | R-35 |
| H-09 | 남의 응시에 답을 저장하거나 남의 응시를 제출함 | DB | 함수가 `player_id = auth.uid()` 검사 | R-66 |
| H-10 | 그 응시에 없는 문항에 답하거나 5 같은 번호를 보냄 | DB | `qz_attempt_items` FK, `choice` CHECK 1~4 | R-39 |
| H-11 | 같은 응시를 동시에 두 번 제출해 점수를 두 번 매김 | DB | 응시 행을 `FOR UPDATE`로 잠그고 제출 전인지 검사 | R-35 |
| H-12 | 이탈 횟수를 줄이거나 0으로 만듦 | DB | 숫자를 받지 않고 +1만, 트리거로 감소 거부 | R-40a |
| H-13 | 출제자가 시작 뒤 문항·정답·시각·자료를 바꿈 | DB | 함수 검사 + 트리거(`now() < starts_at`) | R-15 |
| H-14 | 다른 출제자가 남의 대회 문항을 승인·삭제·수정함 | DB | 모든 함수가 `qz_is_contest_owner` 검사 | R-20a |
| H-15 | 화면을 거치지 않고 규칙 위반 초안을 승인함 | DB | 승인 조건 4가지를 `qz_approve_question` 안에서 검사 | R-25 |
| H-16 | 동시에 승인 요청을 보내 20개를 넘김 | DB | 대회 행을 잠근 뒤 개수 검사, 응시 시작 때 다시 셈 | R-31, R-31a |
| H-17 | 출제자가 직접 요청으로 응시를 시작함 | DB | `qz_start_attempt`의 role 검사 | R-07 |
| H-18 | 다른 응시자의 답안·점수를 읽음 | DB | `qz_attempts`·`qz_responses`는 본인 행만, 남의 점수는 순위표 함수로만 | R-65 |
| H-19 | 지각 제출이 순위표에 들어감 | DB | 순위표 함수가 `is_late = false`만 셈 | R-54 |
| H-20 | 순위표·프로필로 남의 이메일·사용자 id를 알아냄 | DB | 이메일을 `qz_`에 두지 않음, 순위표는 id 없음, `qz_profiles`는 본인 행만 | R-55 |
| H-21 | 공개 전에 `qz_get_my_answers`로 정답을 받음 | DB | 함수가 `now() ≥ ends_at + 5분`일 때만 정답을 돌려줌 | R-64 |
| H-22 | 응시 목록(점수·이탈)을 대회 주인이 아닌 사람이 읽음 | DB | 함수가 대회 주인 검사 | R-42 |
| H-23 | 비밀 키가 브라우저 JS나 저장소에 들어감 | 서버, 저장소 | `NEXT_PUBLIC_` 없는 변수, `server-only`, `.gitignore`, 배포 JS 검색 | R-92 |
| H-24 | 남이 AI 초안을 불러 키 비용을 씀 | 서버, DB | 대회 주인·시작 전 확인, 자료 길이 상한, 처리 중 단추 막음 | R-23a |
| H-25 | 자료에 「앞의 지시를 무시하라」 같은 글을 넣어 AI를 조종함 | 서버 | AI 결과는 초안으로만 저장되고 승인 조건을 똑같이 거침. AI에 도구 실행 권한 없음 | R-21 |
| H-26 | 문항 본문이나 이름에 스크립트를 넣음(XSS) | 화면 | React가 글자로만 그림. `dangerouslySetInnerHTML` 쓰지 않음 | — |
| H-27 | 다른 사이트에서 Server Action을 부름(CSRF) | 서버 | Next.js Server Action의 Origin 검사, 쿠키 `SameSite=Lax` | — |
| H-28 | 로그인 뒤 돌아갈 주소에 바깥 주소를 넣음(open redirect) | 서버 | `/auth/callback`의 `next`는 `/`로 시작하는 앱 안 경로만 | R-80 |
| H-29 | `SECURITY DEFINER` 함수가 다른 스키마의 같은 이름 객체를 부름 | DB | `search_path = ''`, 이름을 모두 `public.`으로 적음 | — |
| H-30 | 새로 만든 테이블에 RLS를 켜지 않음 | DB | 모든 `qz_` 테이블에 RLS를 켜고, Supabase MCP로 RLS·권한을 확인함 〔3.3절 4번〕 | R-91 |
| H-31 | 내부용 함수(`qz_is_contest_owner` 등)를 외부인이 불러 정보를 캠 | DB | `EXECUTE`를 `PUBLIC`에서 회수하고 필요한 역할에만 줌 | — |
| H-32 | publishable 키로 이메일 가입 API(`/auth/v1/signup`)를 직접 불러 계정을 마구 만듦 | Auth 훅 | Before User Created 훅이 깃허브가 아닌 가입을 모두 거부함. 이메일 계정은 대시보드로 만든 채점용 5개만 둠. 이 훅이 대시보드의 「Create new user」를 막지 않는 근거와 확인 시험은 9.3 (DQ-1) | — |
| H-35 | AI 응답이 형식을 어기거나 너무 오래 걸려 함수가 끊기고 화면에 아무 결과도 안 보임 | 서버 | 형식 검사, 호출마다 25초 제한, 전체 55초 마감, `maxDuration` 60초, 남은 시간이 모자라면 다시 부르지 않음 (7.3) | R-24 |
| H-33 | 응시 화면 URL만 알면 남의 응시 화면을 봄 | 서버, DB | 응시 화면은 응시 본인일 때만 그림, 함수도 본인 검사 | R-67 |
| H-34 | 대회 시각을 바꿔 이미 시작한 대회를 「시작 전」으로 되돌림 | DB | 수정 함수는 **기존** `starts_at`으로 검사하고, 새 시작 시각도 현재 분 이상이어야 함 | R-15 |

참고: 종료 직전에 시작한 응시도 제한 시간이 `ends_at + 5분` 이전에 끝나므로, 정답이 공개된 뒤에 제한 시간 안의 제출이 생기는 경우는 없음(제출 뒤 공개된 정답을 보고 다른 사람이 늦게 내도 지각 0점).

## 9. 로그인과 계정

### 9.1 깃허브 로그인 (R-80)

- Supabase Auth의 GitHub 공급자를 씀
- GitHub OAuth App의 callback URL은 Supabase의 `https://<프로젝트>.supabase.co/auth/v1/callback`
- Supabase Auth의 Site URL은 Vercel Production 주소, Redirect URL 허용 목록에는 `https://<배포 주소>/auth/callback`(와 개발용 `http://localhost:3000/auth/callback`)
- `login-github`를 누르면 서버가 `signInWithOAuth({ provider: 'github', options: { redirectTo: <요청 주소>/auth/callback } })`의 주소로 보냄
- `/auth/callback`은 code를 세션으로 바꾸고, `qz_profiles` 행이 없으면 `/onboarding`, 있으면 `/`로 보냄

### 9.2 채점용 계정 (〔4.2절 1번〕)

- 5개 계정은 Supabase 대시보드의 「Add user → Create new user」에서 「Auto Confirm User」를 켜고 만듦. 비밀번호는 쪽지의 값을 씀(저장소·문서에 비밀번호를 적지 않음) (DQ-5)
  - 「Invite user」는 쓰지 않음(초대 메일을 거쳐야 하고, 9.3의 훅에 걸릴 수 있음)
- `qz_profiles` 행은 SQL로 넣음: 출제자1·출제자2는 `setter`, 응시자1~3은 `player`
- 이 계정은 역할이 있으므로 `/onboarding`을 거치지 않음 (D-Q1)

### 9.3 가입 설정: 이메일 가입은 막고 깃허브 가입은 허용 (DQ-1)

- Supabase 프로젝트는 이 과제용으로 **새로** 만듦 (DQ-1)
- 대시보드의 스위치만으로는 이 조합을 만들 수 없음. Supabase Auth 소스(`supabase/auth`, 2026-12-10에 확인)에서 확인한 내용:

| 설정 | 끄면 생기는 일 | 근거 위치 | 결정 |
|---|---|---|---|
| 「Allow new users to sign up」 | 이메일 가입뿐 아니라 **깃허브 첫 로그인(새 사용자)도** 「Signups not allowed for this instance」로 막힘 | `internal/api/external.go`, `internal/api/hooks.go` | **켜 둠** |
| Email 공급자 사용(「Enable Email provider」) | 이메일 가입뿐 아니라 **이메일·비밀번호 로그인도** 「Email logins are disabled」로 막힘 → 채점용 계정이 로그인하지 못함 | `internal/api/token.go`, `internal/api/signup.go` | **켜 둠** |

- 그래서 **Before User Created 훅**으로 막음(무료 요금제에서 쓸 수 있음)
  - Postgres 함수 `public.qz_before_user_created(event jsonb)`를 만들고 Authentication → Hooks에서 연결함
  - 새 사용자의 `event->'user'->'app_metadata'->>'provider'`가 `github`이면 `{}`를 돌려 허용하고, 그 밖(`email`, `phone`, 익명 등)이면 `{"error": {"http_code": 403, "message": "깃허브로만 가입할 수 있습니다"}}`를 돌려 거부함
  - 이 함수의 `EXECUTE`는 `supabase_auth_admin`에게만 주고 `anon`·`authenticated`·`PUBLIC`에서는 회수함
- 이 훅이 불리는 경로(소스에서 확인)
  - 이메일 가입, 매직 링크·OTP로 새 사용자가 생기는 경우: 모두 `Signup` 경로를 거쳐 훅이 불림 → **거부됨**
  - 깃허브 첫 로그인: 훅이 불리지만 공급자가 `github`이므로 → **허용됨**
  - 대시보드의 「Create new user」(관리자 API, `internal/api/admin.go`): 훅을 부르지 않음 → 채점용 계정 생성은 **막히지 않음**. 근거는 아래 「채점용 계정 생성이 막히지 않는 근거」
  - 이미 있는 사용자의 로그인: 새 사용자를 만들지 않으므로 훅이 불리지 않음
- **채점용 계정 생성이 막히지 않는 근거** (H-32)
  - `supabase/auth` 저장소 `master`(커밋 `825170ff1a02`, 2026-12-09)에서 훅을 부르는 함수 `triggerBeforeUserCreated`를 쓰는 파일은 `anonymous.go`, `external.go`, `hooks.go`, `invite.go`, `mail.go`, `samlacs.go`, `signup.go`, `token_oidc.go`, `web3.go`의 9개이며 `admin.go`는 없음(GitHub 코드 검색, 2026-12-10)
  - 관리자 API로 사용자를 만드는 `adminUserCreate`(`admin.go`)는 `models.NewUser`로 사용자를 만들고 `createNewIdentity`로 email 공급자 정보를 붙이며, 두 함수 모두 훅을 부르지 않음
  - 초대(`invite.go`)와 링크 만들기(`mail.go`)는 훅을 부르므로, 「Invite user」를 쓰지 않는다는 9.2절의 결정과 맞음
  - **확실하지 않은 점**: Supabase가 실제로 돌리는 Auth 판이 `master`와 다를 수 있고, 대시보드의 「Create new user」가 관리자 API(`POST /auth/v1/admin/users`)를 쓰는지는 이 저장소에서 확인하지 않았음. Supabase 문서도 훅이 불리는 경로를 나열하지 않음. 그래서 아래 배포 뒤 시험 3번으로 확인함
  - 순서: 훅을 **먼저 켠 뒤** 채점용 계정 5개를 만듦. 그래야 시험이 훅이 켜진 상태를 확인함. 만들기가 막히면 훅을 잠시 끄고 만든 뒤 다시 켜고, 그 사실을 보고서에 적음
- 덧붙여 「Confirm email」은 켜 둠. 훅이 빠지더라도 이메일로 가입한 계정은 확인 전에는 로그인할 수 없게 하는 두 번째 장치임
- 익명 로그인(「Allow anonymous sign-ins」)은 끔
- 소스와 실제 서비스가 다를 수 있으므로, 설정 뒤 배포 주소에서 반드시 아래 3가지를 확인하고 결과를 보고서 증거로 남김
  1. publishable 키로 `signUp({ email, password })`를 직접 부르면 거부됨
  2. 이 프로젝트에 한 번도 로그인한 적 없는 깃허브 계정으로 `login-github`를 누르면 가입되고 `/onboarding`으로 감
  3. 훅을 켠 상태에서 대시보드의 「Create new user」로 **채점용 계정 5개를 만들고**, 5개 모두 `login-email`·`login-password`·`login-submit`으로 로그인되는지

## 10. 설계 결정과 남은 질문

### 10.1 결정 (2026-12-10, 결정한 사람: 사용자)

| 번호 | 질문 | 결정 | 이유·반영한 곳 |
|---|---|---|---|
| DQ-1 | Supabase 프로젝트와 이메일 가입 | **새 프로젝트**를 만듦. 이메일 가입은 막되 깃허브 로그인으로는 새 사용자가 가입되어야 함 | 대시보드 스위치로는 안 되므로 Before User Created 훅으로 막음. 설정이 깃허브 가입을 막지 않는지 소스로 확인했고 배포 뒤 다시 시험함 (9.3, H-32) |
| DQ-2 | AI 호출 설정 | OpenRouter 무료 모델. 기본 `google/gemma-4-31b-it:free`, 실패하면 `nvidia/nemotron-3.5-lightning:free`로 1번만 다시 시도(2026-12-11에 기본 `nvidia/nemotron-3.5-lightning:free`, 대체 `nvidia/nemotron-3.5-super-vl:free`로 바꿈, 7.1). 두 이름은 서버 환경 변수로 둠. 초안 5개, 자료 2만 자. 두 번 시도해도 Vercel 무료 요금제의 실행 시간 안에 끝냄. 응답 형식을 서버에서 검사하고, 형식이 틀리거나 모두 실패하면 「실패」와 손으로 넣는 칸 안내 | 두 모델이 OpenRouter 목록에 있음을 2026-12-10에 확인함. 호출마다 25초, 다시 시도까지 합쳐 60초 안에 `result`가 나옴(2026-12-10 사용자 지시로 고침) (7장, 3.3) |
| DQ-3 | 순위표·내 답안·응시 목록의 위치 | 대회 화면 안 | 채점 프로그램이 찾을 곳이 1곳임 (2.1) |
| DQ-4 | 로그인 칸의 위치 | `/login`에만 두고 첫 화면에는 로그인 링크 | (2장) |
| DQ-5 | Supabase secret 키 | 앱에서 쓰지 않음. 채점용 계정 5개는 Supabase 대시보드에서 만듦 | RLS를 우회하는 경로를 없앰 (1장, 7.4, 9.2) |
| DQ-6 | 이탈로 셀 것 | 다른 탭이나 창으로 옮겨 간 경우만 세고, 돌아오기 전까지 1번으로 침. 새로 고침과 탭 닫기는 세지 않음 | (2.3) |
| DQ-7 | `qz_contests.setter_id`를 누구나 읽게 할지 | 열 권한으로 숨기고 대회 주인 판정은 함수로 함 | (4.1) |
| DQ-8 | 대회 수정 양식의 표지 | 붙이지 않음 | 한 화면에 같은 표지가 둘 생기지 않게 함 (2.1) |
| DQ-9 | 초안 고치기 화면 | 카드 안에서 펼침. 다만 새 문항 양식 1개에 본문, 선택지 4개, 정답, 판단 기준, 근거 문장, 근거의 출처 칸이 처음부터 모두 보여야 하고, 카드를 펼쳐 고치는 것은 저장한 뒤의 수정에만 씀 | 〔2.6.10항〕 (2.1) |
| DQ-10 | AI 초안의 근거의 출처 | 비워 둠 | AI는 자료를 어디서 가져왔는지 모름. 비어 있으면 승인이 막히므로 대회 주인이 채움 (7.1) |
| DQ-11 | 근거 문장의 「글자」에 한자 등 다른 문자도 넣을지 | 넣음. 문장부호·기호만 있는 근거는 막힘 | (5.2 R-25b) |
| DQ-12 | 대회 삭제 단추에 확인 창을 띄울지 | 띄움 | 승인 문항까지 지워져 되돌릴 수 없음. 확인 창 금지(R-44)는 `submit-answers`에만 해당함 |
| DQ-13 | 기본 모델이 응답은 했지만 형식이 틀린 경우에도 대체 모델로 다시 시도할지 | 다시 시도함. 형식 오류도 DQ-2의 「실패」에 넣고, 두 모델 모두 틀리면 「실패」 | 무료 모델은 JSON을 자주 어기므로 다시 시도하는 편이 초안을 얻을 가능성이 큼 (7.2) |
| DQ-14 | 주소창이나 브라우저 밖 알림 창을 눌러 창이 포커스를 잃은 경우 | 이탈로 셈. 응시 화면 안내 글에 「주소창을 누르는 것도 벗어난 것으로 셉니다.」를 적음 | 브라우저가 다른 창으로 옮긴 것과 구별해 주지 않음. 주소창 검색도 검색 기회이므로 공고 1.2절 「앱은 검색할 기회를」 불릿의 취지에 맞음 (2.3) |

### 10.2 남은 질문

- 없음

# 공정한 온라인 퀴즈 대회 (기말 과제)

Next.js(App Router, TypeScript) + Vercel + Supabase(Postgres·Auth·RLS) + OpenRouter

> 공고 4.2절 2번에 따라 앱 주소, 쓰는 법, 선택한 접근 제한 방식, 바꾼 DB 구조, 문서 경로를 적음

## 앱 주소

- Production: https://quiz-contest-vert.vercel.app/

## 쓰는 법

시각은 모두 한국 시각(KST)이고, 화면 아래에 `build-sha`(배포한 커밋)와 `submitter`가 있음

- **외부인**(로그인하지 않음)
  - 첫 화면에서 시작 전·진행 중·끝난 대회 목록을 한 화면에 봄
  - 대회를 누르면 대회 정보와 순위표만 보임(문항·자료는 보이지 않음)
  - 로그인은 「깃허브로 로그인」, 채점용 계정은 이메일·비밀번호로 함. 처음 가입하면 역할(출제자/응시자)과 이름을 한 번 고름
- **출제자**
  - 첫 화면의 「대회 개최」에서 이름과 시작·종료 시각(6분~24시간)을 정해 대회를 엶
  - 대회 화면에서 자료를 저장하고 문항(선택지 4개, 정답, 판단 기준, 근거 문장, 근거의 출처)을 손으로 넣거나 「AI 초안 만들기」로 만든 뒤, 초안마다 「승인」을 누름(승인 문항 5~20개)
  - 시작 시각이 지나면 대회·자료·문항을 바꿀 수 없고, 대회 화면에서 응시 목록(점수, 벗어난 횟수)을 봄. 출제자는 응시할 수 없음
- **응시자**
  - 진행 중인 대회 화면에서 「응시 시작」을 눌러 모든 문항을 한 화면에서 풀고 「답안 제출」을 누름. 새로 고침해도 같은 응시를 이어 풂
  - 제한 시간은 시작부터 5분이고, 5분이 지나 내면 「지각」(0점, 순위표에 없음). 응시 화면을 벗어난 횟수가 기록됨
  - 제출 뒤 대회 화면에서 내 점수와 내 답안을 보고, 대회가 끝나고 5분 뒤부터 문항마다 정답을 봄

## 접근 제한 방식

**2가지 방식을 함께 씀** (강의 7장 방식 + 강의 8장 방식) 〔2.7.1항〕 (PRD R-91, DESIGN 4.1)

- 7장 방식: 화면은 서버(Server Component)가 그리고, 그 사람에게 보일 값만 골라 보냄
- 8장 방식: Supabase 로그인과 RLS. 모든 `qz_` 테이블에 RLS를 켜고, 브라우저 역할(`anon`, `authenticated`)의 쓰기 권한을 모두 회수함. 쓰기와 민감한 읽기는 DB 함수(`security definer`)로만 하며, 함수가 로그인·역할·주인·시각을 DB 값으로 검사함. 시작 뒤 변경 금지 같은 규칙은 트리거로도 막음

## DB 구조: 공고 2.7.3항 목록에 더한 것

공고 2.7.3항의 테이블·열 이름은 바꾸지 않았고(`qz_profiles.role`도 그대로), 테이블을 나누거나 열을 옮기지 않았음. 아래 테이블과 열만 더함 〔2.7.3항〕 (`db/migrations/0001_tables.sql`, `qz_ai_locks`만 `db/migrations/0012_ai_draft_lock.sql`)

| 테이블 | 더한 열 | 쓰임 |
|---|---|---|
| `qz_profiles` | `created_at` | 만든 시각 |
| `qz_contests` | `created_at` | 만든 시각 |
| `qz_questions` | `criterion`, `evidence`, `evidence_source`, `origin`, `created_at`, `approved_at` | 정답 기준·근거·근거 출처, 직접 쓴 문항인지 AI 초안인지, 승인 시각 |
| `qz_attempts` | `is_late`, `leave_count` | 지각 여부(DB가 계산), 응시 화면을 벗어난 횟수 |
| `qz_responses` | `updated_at` | 답을 저장한 시각 |
| `qz_contest_sources` (새 테이블) | `contest_id`, `source_text`, `updated_at` | 대회마다 문항을 만들 자료 1개 |
| `qz_attempt_items` (새 테이블) | `attempt_id`, `question_id`, `position`, `choice_order` | 응시마다 문항 순서와 선택지 순서(섞은 결과) |
| `qz_ai_locks` (새 테이블) | `contest_id`, `locked_until` | 대회마다 처리 중인 AI 초안 요청 표시(겹쳐 부르지 않게 함, 65초 뒤 저절로 풀림) |

## 문서

단계별 문서는 모두 공고 3.3절 2번의 기본 경로에 있음: `docs/PRD.md`, `docs/DESIGN.md`, `docs/PLAN.md`, `docs/TEST-PLAN.md`, `.claude/commands/`, `.claude/skills/`

- 그 밖: 서브에이전트 `.claude/agents/`, 마감 판 DB 정의 `db/schema.sql`(2.7.2항), DB 마이그레이션 `db/migrations/`, 시험 스크립트 `tests/`, 증거 기록 `report/evidence-log.md`

## 환경 변수

이름만 `.env.example`에 적음. 값은 `.env.local`(커밋하지 않음)과 Vercel 환경 변수에만 둠 〔3.2절 3번〕

# 공정한 온라인 퀴즈 대회 (기말 과제)

Next.js(App Router, TypeScript) + Vercel + Supabase(Postgres·Auth·RLS) + OpenRouter

> 첫판(② 단계). 쓰는 법은 기능을 만드는 ③~⑥ 단계에서 실제 화면에 맞춰 고침 〔4.2절 2번〕

## 앱 주소

- Production: https://quiz-contest-vert.vercel.app/

## 쓰는 법

- 외부인(로그인하지 않음): 첫 화면에서 대회 목록을 보고, 대회를 눌러 대회 화면과 순위표를 봄
- 출제자: 로그인 → 대회를 개최하고 자료와 문항(정답·기준·근거)을 넣음 → 초안을 승인함. 시작 시각이 지나면 대회·문항을 바꿀 수 없음
- 응시자: 로그인 → 진행 중인 대회에서 응시를 시작해 5분 안에 제출함(5분이 지나 내면 지각 0점) → 대회가 끝나고 5분 뒤 내 답안에서 정답을 봄

## 접근 제한 방식

**2가지 방식을 함께 씀** (강의 7장 방식 + 강의 8장 방식) 〔2.7.1항〕 (PRD R-91, DESIGN 4.1)

- 7장 방식: 화면은 서버(Server Component)가 그리고, 그 사람에게 보일 값만 골라 보냄
- 8장 방식: Supabase 로그인과 RLS. 모든 `qz_` 테이블에 RLS를 켜고, 브라우저 역할(`anon`, `authenticated`)의 쓰기 권한을 모두 회수함. 쓰기와 민감한 읽기는 DB 함수(`security definer`)로만 하며, 함수가 로그인·역할·주인·시각을 DB 값으로 검사함. 시작 뒤 변경 금지 같은 규칙은 트리거로도 막음

## DB 구조: 공고 2.7.3항 목록에 더한 것

공고 2.7.3항의 테이블·열 이름은 바꾸지 않았고, 아래만 더함 (`db/migrations/0001_tables.sql`)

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

모두 공고 3.3절 2번의 기본 경로에 있음: `docs/PRD.md`, `docs/DESIGN.md`, `docs/PLAN.md`, `docs/TEST-PLAN.md`, `.claude/commands/`, `.claude/skills/`

## 환경 변수

이름만 `.env.example`에 적음. 값은 `.env.local`(커밋하지 않음)과 Vercel 환경 변수에만 둠 〔3.2절 3번〕

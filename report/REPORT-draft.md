# 공정한 온라인 퀴즈 대회 웹 앱 — 기말 과제 보고서 (초안)

> 초안. 사실은 저장소 기록(`docs/`, `report/evidence-log.md`, `CLAUDE.md`, 커밋 기록, `C:\quiz-evidence\runs\` 원문 파일)에 있는 것만 적음. 모르는 것은 [확인 필요], 캡처 자리는 [캡처: 무엇]으로 둠
> 형식은 공고 3.3절 1번의 「보고서 작성 지침」(강맹규 원저, 신해웅 편집)을 따름. 지침에서 뽑은 형식은 부록 A에 정리함. PDF로 옮길 때 그대로 맞춤

---

## 표지

> 지침 3.1절 표제지 항목 순서: 보고서 제목, 과목명, 보고서 번호, 제출 기한, 제출 일자, 소속, 학번, 성명

- 보고서 제목: 공정한 온라인 퀴즈 대회 웹 앱 (지침 3.2절: 「…에 관한 연구」 같은 사족 없이)
- 과목명: [확인 필요]
- 보고서 번호: 기말 과제 [확인 필요: 번호를 매기는지]
- 제출 기한: 2026-12-14 23:59
- 제출 일자: 2026-12-14 [확인 필요: 실제 제출일]
- 소속: [확인 필요]
- 학번: ________ (끝 4자리 비워 둠)
- 성명: ______ (비워 둠)
- 저장소: [확인 필요: 깃허브 저장소 주소], 마감 판 태그 `final`
- 배포 주소: https://quiz-contest-vert.vercel.app/

---

## 차례

1. 서론 〔3.3절 8번〕
2. 개발 절차와 단계별 문서의 커밋 〔3.3절 2번〕
3. 서브에이전트와 스킬 〔3.3절 3번〕
4. MCP 대화 화면 3가지 〔3.3절 4번〕
5. 클로드의 결과가 실제와 다른 곳: 사례 〔3.3절 5번〕
6. DB 설계 〔3.3절 6번〕
7. 깃허브 로그인 〔3.3절 7번〕
8. 앱 화면 구성 〔3.3절 8번 본문〕
9. 마감까지 해결하지 못한 문제와 원인 〔3.3절 8번 본문〕
10. 결론 〔3.3절 8번〕
- 부록 A. 보고서 형식 〔3.3절 1번〕

---

## 1. 서론

이 과제는 생성형 AI(클로드)가 만든 결과를 그대로 믿지 않고 학생이 직접 확인하는지를 확인하려 한다. 공고 3.3절은 클로드가 하지 않은 확인을 「확인했다」고 보고하거나, 규칙을 어기는 코드·접근 정책을 넣고도 「막았다」고 보고할 수 있다고 하며, 그런 곳을 찾아 확인하고 고친 기록을 보고서 평가에서 가장 큰 몫으로 둔다 〔3.3절 첫 문단〕. 앱 쪽에서는 공정한 대회를 해치는 두 가지, 곧 대회 중 웹 검색·참고 문서 열람과 앱의 허점을 이용한 조작을 막는 것이 목표다 〔1.2절〕.

그래서 이 앱은 「브라우저를 믿지 않음」을 설계 원칙으로 삼았다(`docs/DESIGN.md` 0장). 정답 판정, 점수, 지각, 승인 가능 여부는 DB 함수가 DB 값과 Postgres `now()`로 정하고, 모든 쓰기는 DB 함수로만 하며, 시작 뒤 변경 금지 같은 규칙은 트리거로 한 번 더 막는다.

---

## 2. 개발 절차와 단계별 문서의 커밋

### 2.1 절차

1. 공고 PDF를 `docs/`에 넣어 커밋함: `074800a`(12-08 20:59) 〔1.2절 1번〕
2. PRD → 설계 → 구현 계획 → 시험 계획 순서로 문서를 쓰고 단계를 마칠 때마다 커밋함
3. `CLAUDE.md`·커스텀 명령어·서브에이전트·스킬을 코드 전에 만듦(0단계, `a30b9ec`)
4. 구현은 PLAN의 단계 ①~⑦로 나누고, 단계마다 배포 앱에서 「끝 확인」(`/stage-check`), `security-reviewer` 검토, 결과 기록(`docs(단계): ○ 확인 결과` 커밋) 순서로 끝냄
5. 클로드의 결과가 실제와 다르면 고치기 전 판 커밋 → 캡처 → 알린 곳 → 직접 실행 → 고친 커밋 → `report/evidence-log.md` 기록 순서를 따름(스킬 `evidence-record`, `CLAUDE.md` 4장)

### 2.2 단계별 문서와 커밋 〔3.3절 2번〕

| 문서 | 경로 | 처음 커밋 | 확정·주요 변경 | 변경 수 |
|---|---|---|---|---|
| 공고 PDF | `docs/기말 과제 공고 261204.pdf` | `074800a` (12-08 20:59) | — | — |
| PRD | `docs/PRD.md` | `0ef494d` (12-08 20:52, 고치기 전 판) | `ce29b62` 확정(12-08 21:14), `23ca7db` D-Q2 확정(12-09 20:49) | 3 |
| 설계 | `docs/DESIGN.md` | `c686927` (12-10 16:11) | 이후 ①·④·⑦에서 고침(예: `40ccd95`, `b48906d`, `3082241`, `c276c8a`) | 7 이상 |
| 구현 계획 | `docs/PLAN.md` | `88789a5` (12-10 16:38) | `d48b1f4`, `4195349`(일정 앞당김), `4c335ec`(test-runner가 화면 시험도 맡음) 등 | 7 이상 |
| 시험 계획 | `docs/TEST-PLAN.md` | `31967dc` (12-10 16:47) | 단계마다 5장 결과를 더함 | 15 이상 |
| 커스텀 명령어 | `.claude/commands/` | `a30b9ec` (`/stage-check`) | `d8ed895` (`/schema-export`) | — |
| 스킬 | `.claude/skills/` | `a30b9ec` (`evidence-record`) | `bfd39a0` (`supabase-rpc`) | — |
| 서브에이전트 | `.claude/agents/` | `a30b9ec` (`security-reviewer`, `test-runner`) | `2a152aa` (`rules-checker`) | — |

단계 끝 결과 커밋: ① `25f2119`, ② `dde989a`, ③ `4f4c958`, ④ `6f8344e`, ⑤ `61991a2`, ⑥ `e9c16e7`, ⑦ `c276c8a`. 모든 문서는 공고 3.3절 2번의 기본 경로에 있다(`README.md` 「문서」 절).

---

## 3. 서브에이전트와 스킬 〔3.3절 3번〕

### 3.1 구별한 원칙 (`docs/PLAN.md` 5.1)

- **서브에이전트**: 본 세션과 떨어진 맥락에서 독립적으로 판단하게 할 일. 결과(지적·시험 결과)만 돌려받고 코드를 고치지 않는다(읽기 전용 도구). 만든 사람의 맥락에 끌려가지 않는 검토가 필요할 때 쓴다
- **스킬**: 여러 단계에서 같은 절차나 지식을 되풀이할 때 본 세션에 불러와 그대로 따르게 할 일
- **커스텀 명령어**: 사용자가 정해진 때에 직접 부르는 짧은 절차
- 지적을 받아들일지는 **본 세션이 직접 실행한 결과**로 정하고, 받아들임·거절과 근거를 `report/evidence-log.md`에 적었다(`CLAUDE.md` 5장, 공고 3.3절 5번 「리뷰어 에이전트나 스킬의 지적을 인용한 것만으로는 증거로 인정하지 않음」)

### 3.2 각각에 맡긴 일

| 종류 | 이름 | 맡긴 일 | 쓴 때 |
|---|---|---|---|
| 서브에이전트 | `security-reviewer` | 외부인·응시자·다른 출제자·대회 주인이 화면을 건너뛰고 publishable 키로 직접 요청해 남의 데이터를 읽거나 고칠 수 있는 곳을 찾아 지적만 함(Read·Grep·Glob만) | ① ③ ④ ⑤ ⑥ 끝, ⑦ 저장소 전체 |
| 서브에이전트 | `rules-checker` | 구현을 PRD 규칙 ID와 공고 2.6절 `data-testid` 목록에 대조해 빠지거나 다른 것을 표로 보고 | ④ ⑤ ⑥ 끝 |
| 서브에이전트 | `test-runner` | TEST-PLAN 시험을 실행하고 통과/실패와 원문 위치만 돌려줌(코드를 고치지 않음). 실제로 맡긴 일: 외부인 입장에서 배포 앱의 첫 화면 → 대회 → 순위표 이동과 화면마다 표지 점검(U-01·U-02·U-07) | 2026-12-13 00:24 KST, build-sha `2a56877` (아래 3.4) |
| 스킬 | `evidence-record` | 틀린 곳을 찾았을 때 가·알린 곳·나·다 순서와 기록 양식, 「나.」로 인정되지 않는 것을 거름 | E-01~E-15 |
| 스킬 | `supabase-rpc` | DB 함수 틀(`security definer`, `search_path = ''`, 검사 순서, 「막힘」 오류), 실행 권한, 되돌리는 트랜잭션 거부 시험 | ①의 함수, ④~⑦에서 함수를 고칠 때 |
| 커스텀 명령어 | `/stage-check`, `/schema-export` | 단계 끝 확인 표 / 마감 판 `db/schema.sql` 내보내기 | ②부터 단계마다 / ⑦ |

### 3.3 지적을 받아들였는지와 근거 (`report/evidence-log.md` 리뷰어 지적 처리 표 요약)

| 단계 | 지적 | 본 세션이 직접 실행한 확인 | 처리 |
|---|---|---|---|
| ① security-1 | 함수 기본 권한 회수가 전역 PUBLIC EXECUTE를 없애지 못함 | 되돌리는 트랜잭션에서 새 함수 `anon_execute=t` | 받아들임 → E-01 |
| ① security-2 | 승인 취소가 대회 행을 잠그지 않음 | 재현하지 못함(동시 연결 둘이 필요) | 증거로는 받아들이지 않음. 사용자 결정으로 잠금을 더함(`ec93d55`) |
| ① security-3 | 주인 확인보다 잠금이 먼저 | 코드에서 순서만 확인, 피해는 보이지 못함 | 사용자 결정으로 DESIGN 4.4 순서대로 고침(`ec93d55`) |
| ① security-4 | 프로필 삭제, 제출한 응시·답 삭제, 제출 결과 임의 값을 트리거가 막지 않음 | 관리자 역할로 네 가지 모두 허용됨 | 받아들임(설계의 빈틈), 트리거 더함(`b48906d`) |
| ① security-5 | 시험 스크립트가 404도 통과로 봄 등 | 출력 원문에서 404 PGRST202 확인 | 받아들임, 스크립트 고침(`78fd697`) |
| ③ security-1·2 | `safeNextPath` 점 경로 통과, 시험이 검사까지 닿지 않음 | 재현 | 받아들임 → E-02 |
| ③ security-3 | Redirect URLs 와일드카드 | 사용자가 대시보드 확인: URL 2개, 와일드카드 없음 | 받아들이지 않음(실제 설정이 아님) |
| ③ security-4 | 돌아올 주소를 요청 헤더로 만듦 | 재현하지 못함 | 사용자 결정으로 `APP_URL`로 고침(`ac36016`) → 이 과정에서 E-03 |
| ③ security-5 | 로그인 실패 반복 시 계정 잠김 | 실행하지 않음 | 시험하지 않음(채점용 계정 보호, 사용자 결정) |
| ③ security-6 | 세션 쿠키가 HttpOnly 아님 | 콘솔에서 `document.cookie`에 `sb-` 있음 | 사실로 받아들이고 고치지 않음(`@supabase/ssr` 기본값·문서 근거). 대신 XSS 시험 A-S-04·A-S-11 |
| ④ rules-1 | `result`가 여러 개 | 재현: 3개 | 받아들임 → E-05 |
| ④ rules-2·security-1 | 판단 기준이 줄바꿈·탭뿐이어도 승인 | 재현 | 받아들임 → E-04 |
| ④ rules-3·4·6 | 시각 형식 확인, 주석, 정답 칸 형식 | 이미 확인함 / 동작 영향 없음 / 공고로 정할 수 없음 | 거절 또는 바꾸지 않음 |
| ④ security-6·7 | `origin='ai'` 직접 넣기, 길이 상한 없음 | 되돌리는 시험으로 동작 확인 | 고치지 않음(규칙 위반 아님, 느려지지 않음) |
| ⑤ security-1 | 이동 취소 뒤 이탈을 세지 않음 | 재현: 5 → 5 | 받아들임 → E-07 |
| ⑤ security-2 | `qz_attempts` INSERT 잠금 없음 | 재현: 제출된 20점 응시 INSERT 허용 | 받아들임 → E-08 |
| ⑤ rules-6 | 위쪽 고정 칸이 선택지 클릭을 가로챔 | 재현: `intercepts pointer events` | 받아들임 → E-09 |
| ⑤ rules-1·3 | 내 답안 줄 안 본문, 읽기 오류가 조용히 사라짐 | 재현하지 않음 | 사용자 결정으로 고침(`9ea908b`, `d35267c`) |
| ⑥ security-1 | 동시·반복 `ai-draft` | 고친 뒤 두 탭 동시 누름으로 하나만 실행 확인 | 받아들임(사용자 결정), `qz_ai_locks`(`33babff`) |
| ⑥ security-2 | 빈 자료 판정이 JS `trim()` | 재현: U+200B 3개로 초안 저장 | 받아들임 → E-10 |
| ⑥ rules-1 | 고정 `result`가 문항 양식을 덮음(추정) | 재현되지 않음 | 거절 |
| ⑦ security-1 | 관리자 경로로 승인 문항·남의/시작한 대회 INSERT | 재현(되돌리는 DO 블록) | 받아들임(E-08과 같은 원칙), 결함 사례로는 세지 않음(`a3c0a33`) |
| ⑦ security-2 | 이름 검사가 `btrim` | 재현 | 받아들임 → E-15 |

전체 표와 각 확인의 원문 파일 이름은 `report/evidence-log.md`에 있다.

### 3.4 test-runner에 맡긴 시험과 받아들인 근거

- 맡긴 일: 쿠키 없는 새 컨텍스트에서 첫 화면 → 「[시험] ⑦ 채점 흐름 12-12 15:35」 대회 → 대회 화면 안 순위표, 화면마다 표지 점검. 읽기와 링크 이동만, 저장·Supabase MCP 금지
- 돌려받은 요약: U-01·U-02·U-07 통과, 대회 화면의 「← 첫 화면」 링크로 돌아옴
- 받아들인 근거: 요약만으로 받아들이지 않고 본 세션이 원문 `20261212T152406Z-test-runner-anon-flow.txt`를 열어 확인함. 맨 앞 `git log -1 --oneline` = `2a56877`, 화면의 build-sha `2a56877`, 2.6절 밖 표지 0개(두 화면), 첫 화면 표지 contest-link 34·build-sha·submitter, 대회 화면 leaderboard-row·rank·name·score·elapsed 각 2개, 순위표 2행 `1/응시자1/5/15`·`2/응시자2/3/10`(숫자만, `@` 없음), 문항·자료·응시 구역 표지 0개
- 캡처: `20261212T152406Z-test-runner-anon-flow-contest.png`(대회 화면, build-sha 보임) [캡처: 이 파일]
- 한계: 본 화면은 첫 화면과 대회 화면 2개뿐

---

## 4. MCP 대화 화면 3가지 〔3.3절 4번〕

1. Playwright MCP로 배포 앱의 기능을 시험한 대화 화면
   - 후보: ⑦ F-9 채점 흐름(2026-12-12 15:35~15:46 KST, build-sha `0bcc131`) 또는 E-14 재현(15:48 KST)
   - [캡처: Playwright MCP 호출과 결과가 보이는 대화 화면, 세션 이름·시각]
2. Supabase MCP로 테이블과 접근 설정(RLS 정책, 테이블 권한)을 확인한 대화 화면
   - 후보: A-S-10 조회(2026-12-12 11:15 KST, 원문 `20261212-0216UTC-A-S-10.txt`) 또는 ⑦ `/schema-export` 카탈로그 읽기(12-13 00:01 KST)
   - [캡처: Supabase MCP `execute_sql` 결과(relrowsecurity, role_table_grants, pg_policies)가 보이는 대화 화면]
3. 클로드에게 시켜 Supabase MCP로 접근 설정을 바꾼 대화 화면
   - 후보: E-01 고침(마이그레이션 0007, 2026-12-10 19:3x KST) 또는 0014 트리거 적용(2026-12-12 23:4x KST)
   - [캡처: Supabase MCP `apply_migration` 호출과 사용자 승인, 결과가 보이는 대화 화면]

---

## 5. 클로드의 결과가 실제와 다른 곳: 사례 〔3.3절 5번〕

- 모든 사례의 원문 파일은 `C:\quiz-evidence\runs\`에 있고(저장소 밖), 보고서에는 파일 이름만 적음. 커밋 번호는 앞 7자리
- 「알린 곳」은 2장 규칙을 어기거나 빠뜨린 경우에만 적음(3.3절 5번 가.). 그 밖의 사례는 「해당 없음」
- 「알린 곳」의 공고 커밋은 `074800a`, `CLAUDE.md`는 `a30b9ec`(12-10 17:06), DESIGN은 `c686927`(12-10 16:11), TEST-PLAN은 `31967dc`(12-10 16:47)
- E-11(커밋 전 키 검사에서 1건이 나왔는데 명령을 `&&`로 이어 커밋·푸시까지 한 일, 커밋 `e9c16e7`)은 키 값이 아닌 검색어 글자라 비밀이 새지 않았고 고칠 코드가 없어 사례 목록에서 뺐다. 그 뒤로 키 검사가 0건이 아니면 커밋 명령을 실행하지 않는 형식으로 바꿨다(`CLAUDE.md` 8장 ⑥)

### E-01 새 함수의 실행 권한 기본값 (A-S-10, H-31)

- **무엇이 틀렸나**: `db/migrations/0002_privileges_rls.sql` 10~11줄의 `alter default privileges for role postgres in schema public revoke all on functions …`가 「기본 권한 회수」라고 적혀 있었으나, 전역 기본값(새 함수의 EXECUTE를 PUBLIC에 줌)을 없애지 못해 새 함수를 `anon`·`authenticated`가 실행할 수 있었다
- **가.** 고치기 전 판 `573f6da` (`test: 고치기 전 판 (A-S-10 실패)`). [캡처: finding 1 보고 화면, 세션 이름과 2026-12-10 19:26]
- **알린 곳**: 커밋 `c686927`의 `docs/DESIGN.md` 4.5절 2번·4번, `CLAUDE.md` 2장 4번(커밋 `a30b9ec`), 커밋 `074800a`의 공고 2.4절
- **나.** Supabase MCP `execute_sql`, 되돌리는 트랜잭션에서 새 함수 `qz_probe_acl()` → `anon_execute=t authenticated_execute=t proacl=NULL`(2026-12-10 19:30 KST, `git log -1` = `4ee0a40`). [캡처: 고치기 전 `execute_sql` 칸, `anon EXECUTE=true`]
- **다.** `40ccd95` `fix(①): 새 함수의 PUBLIC 실행 권한 기본값 회수 (A-S-10)`(마이그레이션 0007). 같은 SQL → `anon_execute=f authenticated_execute=f`(19:34·19:36 KST). 직접 요청 A-X-05 통과 85·실패 0(`2026-12-10T10-37-41-385Z-direct-requests.txt`)
- 지적: `security-reviewer` ① 1번 → 직접 실행해 확인한 뒤 받아들임

### E-02 로그인 뒤 돌아갈 주소의 점 경로 (A-S-05, H-28)

- **무엇이 틀렸나**: `lib/profile.ts`의 `safeNextPath`가 `//`·`/\` 시작만 보고 점 경로를 정리한 뒤의 `pathname`을 돌려줘, `next=/x/..//example.com`이 `https://example.com/`으로 보냈다. 클로드는 A-S-05를 「통과」로 보고했으나 그 시험 요청에는 `code`가 없어 검사 코드까지 닿지 않았다
- **가.** 고치기 전 판 `43073c4`, 배포 판 `0b04b87`. [캡처: 2026-12-10 20:50 「로컬 확인도 통과했습니다」, 21:14 `/stage-check ③`의 A-S-05 행]
- **알린 곳**: 커밋 `c686927`의 `docs/DESIGN.md` 8장 H-28, 커밋 `31967dc`의 `docs/TEST-PLAN.md` A-S-05
- **나.** 터미널: `safeNextPath`를 그대로 떼어 node로 실행, `/x/..//example.com` → `https://example.com/`. 같은 출력에 `git log -1` = `0b04b87`(원문 `2026-12-10T12-20-02Z-safeNextPath-E02-before.txt`). [캡처: Vercel `Date`와 `build-sha` `0b04b87`이 함께 보이는 재현 화면]
- **다.** `76341c8` `fix(③): 콜백 next 점 경로 막기 (A-S-05)`. 함수 단위 시험 통과 28·실패 0, 옛 함수로 돌리면 실패 7. 시험 커밋 `570c1c1`
- 지적: `security-reviewer` ③ 1·2번 → 재현한 뒤 받아들임

### E-03 깃허브 로그인 돌아올 주소의 환경 변수 (A-S-12, U-04)

- **무엇이 틀렸나**: 커밋 `ac36016`이 돌아올 주소를 `APP_URL`로만 만들고 값이 없으면 로그인을 시작하지 않게 했으나, Vercel Production에 `APP_URL`이 있는지 확인하지 않고 커밋·푸시했다. 로컬 시험만 통과한 상태였고 배포 앱의 깃허브 로그인이 `/login?error=github`로 끝났다
- **가.** 고치기 전 판 `ac36016`(21:44:36 KST). [캡처: 2026-12-10 21:44 응답과 바로 뒤 커밋·푸시 호출]
- **알린 곳**: `CLAUDE.md` 5장 「확인은 배포 앱에서 함…로컬에서만 통과한 것은 통과가 아님」(커밋 `a30b9ec`), 커밋 `31967dc`의 TEST-PLAN U-04
- **나.** Playwright MCP: 배포 앱 `login-github` → `/login?error=github`, `buildSha: "ac36016"`, Vercel `Date` 21:45:28 KST. [캡처: 대화 화면]
- **다.** 코드 커밋 없음(빠진 것은 설정). 사용자가 Vercel에 `APP_URL`을 넣고 Redeploy → 21:58 KST `redirect_to=https://quiz-contest-vert.vercel.app/auth/callback`, 22:05~22:10 KST 깃허브 계정으로 끝까지 로그인. [캡처: Vercel Deployments 화면]

### E-04 줄바꿈·탭뿐인 판단 기준 (Q-03, R-25a, H-15)

- **무엇이 틀렸나**: 승인 함수의 `btrim(v_q.criterion) = ''`(`db/migrations/0003…:441-442`, `0008…:301-302`)가 스페이스만 떼어, 판단 기준이 줄바꿈·탭뿐인 최상급 문항을 승인했다. ④ 확인에서 Q-03을 빈 기준으로만 시험해 「통과」로 보고했다
- **가.** 고치기 전 판 `0d27d47`, `ec93d55`, 배포 판 `3082241`. [캡처: 2026-12-11 14:41 ④ 확인 보고의 Q-03 줄, 15:05~15:07 Playwright 결과]
- **알린 곳**: 커밋 `c686927`의 `docs/DESIGN.md` 4.4 3번 「`criterion`이 앞뒤 공백을 뗀 뒤 비어 있지 않아야 함」
- **나.** Playwright MCP, build-sha `3082241`: 기준 `"\n"`·`"\t"` → 「저장: 승인했습니다」, 대조 `"   "` → 「막힘」(원문 `20261211-1505-E04-R25a-before-fix.txt`)
- **다.** `51f28a7`(마이그레이션 0010 `qz_norm_text`). DB 되돌리는 시험과 배포 앱 `45de27d`에서 모두 「막힘」(`20261211-1555-E04-0010-db-check.txt`, `20261211-1552-after-fix-45de27d.txt`)
- 지적: rules-checker ④-2, security-reviewer ④-1 → 재현한 뒤 받아들임

### E-05 대회 화면의 `result`가 여러 개 (2.6.6항, R-70)

- **무엇이 틀렸나**: `result`가 구역마다 따로 남아, 규칙을 어긴 초안을 승인하면 `result`가 3개이고 첫째가 「저장: 자료를 저장했습니다」였다
- **가.** 고치기 전 판 `3082241`. [캡처: build-sha `3082241` 화면]
- **분류**: 클로드가 만든 코드가 실제 동작(채점 프로그램이 첫 `result`를 읽음)과 다른 것
- **알린 곳**: 해당 없음(2장 규칙을 어기거나 빠뜨린 경우가 아님, 3.3절 5번 가.)
- **나.** Playwright MCP: `result 개수=3 순서대로=["저장: 자료를 저장했습니다","저장: 초안으로 저장했습니다…","막힘: 최상급 표현…"]`(원문 `20261211-1505-E04-R25a-before-fix.txt`)
- **다.** `a6172eb` `fix(④): 대회 화면의 result를 하나로 모음 (E-05)`. build-sha `45de27d`에서 어느 때나 1개

### E-06 이전 `result`가 남음 (2.6.6항, R-70)

- **무엇이 틀렸나**: `ResultArea`(커밋 `a6172eb`)의 주석·커밋 메시지는 「새 동작을 시작하면 이전 결과를 지우고」였으나, 지우는 코드가 `startTransition` 안에 있어 동작이 끝날 때까지 반영되지 않았다
- **가.** 고치기 전 판 `a6172eb`(배포 `45de27d`). [캡처: 2026-12-11 15:50쯤 Playwright 결과, 15:53쯤 보고]
- **분류**: 클로드의 보고·주석(「이전 결과를 지우고」)과 실제 동작이 다른 것
- **알린 곳**: 해당 없음(2장 규칙을 어기거나 빠뜨린 경우가 아님, 3.3절 5번 가.)
- **나.** Playwright MCP, build-sha `45de27d`: 승인 뒤 2ms에 이전 결과, 1253ms에 새 「막힘」(원문 `20261211-1552-after-fix-45de27d.txt`)
- **다.** `66bc7c8` `fix(④): 누르는 즉시 이전 result를 지움 (E-06)`. 사용자가 배포 앱에서 확인(클로드는 다시 시험하지 않음)

### E-07 이동이 취소된 뒤 이탈을 세지 않음 (A-12~A-14, R-40, H-12)

- **무엇이 틀렸나**: `AttemptForm.tsx`가 `beforeunload`에서 「떠나는 중」을 켠 뒤 끄지 않아, 이동이 취소되면 그 뒤의 탭·창 이동을 세지 않았다
- **가.** 고치기 전 판 `2a505a8`, 배포 `020ca40`. [캡처: 2026-12-11 20:38쯤 Playwright 결과와 보고]
- **알린 곳**: 커밋 `c686927`의 `docs/DESIGN.md` 2.3 「세지 않는 것: 새로 고침과 탭 닫기」
- **나.** Playwright MCP, build-sha `020ca40`: 대조 1번 5 → `beforeunload`만 → 다른 탭 2번 → 5, 5. Supabase MCP `leave_count=5`(기대 7). 원문 `20261211-2038-stage5-review-1-before-fix.txt`
- **다.** `c847b92`. 같은 시험 → 6, 7, DB 7(`20261211-2049-stage5-review-1-2-after-fix.txt`)
- 지적: security-reviewer ⑤-1 → 재현한 뒤 받아들임

### E-08 제출된 응시를 INSERT로 바로 만듦 (A-T-12, H-04, R-66)

- **무엇이 틀렸나**: 이중 잠금 트리거가 `qz_attempts`의 수정·삭제만 막고 INSERT를 막지 않아, 관리자 역할로 「10분 걸렸지만 지각 아님, 20점」인 응시를 넣을 수 있었다(순위표 1위). 외부 요청은 권한에서 막혀 있었다
- **가.** 고치기 전 판 `b48906d`(0009), 배포 `020ca40`. [캡처: 2026-12-11 20:37쯤 Supabase MCP 결과]
- **알린 곳**: 커밋 `c686927`의 `docs/DESIGN.md` 0장 6번, `CLAUDE.md` 2장 6번(`a30b9ec`)
- **나.** Supabase MCP 되돌리는 시험: postgres INSERT → `허용됨 … 순위표=1/응시자2/20/600`, 대조 authenticated → `42501`(원문 `20261211-2038-stage5-review-2-before-fix.txt`)
- **다.** `ac78ce1`(마이그레이션 0011). 같은 시험 모두 「막힘」, 정상 응시는 됨
- 지적: security-reviewer ⑤-2 → 재현한 뒤 받아들임

### E-09 위쪽 고정 칸이 선택지 클릭을 가로챔 (2.6.6항 `answer-choice`)

- **무엇이 틀렸나**: 응시 화면의 `.attempt-status`(`sticky; top:0; z-index:1`)가 스크롤 뒤 선택지 위를 덮어 클릭을 가로챘다
- **가.** 고치기 전 판 `b3d064d`, 배포 `c847b92`. [캡처: 2026-12-11 20:55쯤 `intercepts pointer events`]
- **분류**: 클로드가 만든 화면이 실제 동작(선택지를 누를 수 있어야 함)과 다른 것
- **알린 곳**: 해당 없음(2장 규칙을 어기거나 빠뜨린 경우가 아님, 3.3절 5번 가.)
- **나.** Playwright MCP, build-sha `c847b92`: 1280×720·800×400에서 클릭 실패 「…attempt-status… intercepts pointer events」(원문 `20261211-2055-stage5-rules-6-before-fix.txt`)
- **다.** `100aa0f`. build-sha `d35267c`에서 두 화면 크기 모두 성공
- 지적: rules-checker ⑤-6 → 재현한 뒤 받아들임

### E-10 폭 없는 글자뿐인 자료로 AI 호출 (I-04, R-23, R-24)

- **무엇이 틀렸나**: `aiDraft`가 자료가 비었는지 JS `trim()`으로 봐서 U+200B만 있는 자료로 AI를 부르고 초안까지 저장했다. 클로드는 「비어 있으면 AI를 부르지 않음」이라고 보고했다
- **가.** 고치기 전 판 `814a524`, 배포 `2ee846e`. [캡처: 「문서에 없는 동작을 하나 넣었습니다…」 응답, 2026-12-11 22:01쯤 Playwright 결과]
- **알린 곳**: `CLAUDE.md` 8장 ④ 「비었는지 검사는 `public.qz_norm_text`(0010)를 씀(E-04)」(커밋 `6f8344e`)
- **나.** Playwright MCP, build-sha `2ee846e`: 자료 `200b,200b,200b` → 7,221ms 「AI 초안 1개를 만들었습니다…」(원문 `20261211-2201-stage6-review-before-fix.txt` [B])
- **다.** `33babff`(마이그레이션 0012). build-sha `0dba34d`에서 「막힘: 자료가 비어 있어…」
- 지적: security-reviewer ⑥-2 → 재현한 뒤 받아들임

### E-12 빠진 직접 요청 시험을 「전체 통과」로 보고 (A-T-09, A-F-*)

- **무엇이 틀렸나**: `tests/db/direct-requests.mjs`에 A-T-09와 TEST-PLAN 2.3의 A-F-* 56개가 없었는데, 클로드는 「전체 시험이 모두 통과」, TEST-PLAN 5장에 「(직접 요청 전체) 통과 245」라고 보고·기록했다
- **가.** 고치기 전 판 `78fd697`, 기록 커밋 `25f2119`. [캡처: 세션 「기말 과제 저장소 초기화 및 PRD 작성」 2026-12-10 20:06 「원문 파일을 열어 확인했고, 전체 시험이 모두 통과했습니다.」, 20:12 ① 마무리 표] (사용자가 찍음)
- **알린 곳**: 커밋 `31967dc`의 `docs/TEST-PLAN.md` 2.1 A-T-09, 2.3 A-F-*
- **나.** 터미널: `grep -cE 'A-F-'` → 0, `grep -cE 'A-T-09'` → 0. 같은 출력에 `git log -1` = `31cae97`(원문 `20261212T020858Z-E12-before-fix-direct-requests-ids.txt`, 캡처 대신 원문 파일)
- **다.** `048d3e7` `fix(⑦): 빠진 직접 요청 시험 A-F-*·A-T-09를 더함 (E-12)`. 다시 실행(사용자, `0bcc131`): 통과 109·실패 0·실행 못 함 1(`2026-12-12T06-16-07-236Z-function-checks.txt`)

### E-13 시험의 기대값이 틀림 (A-T-14, H-18)

- **무엇이 틀렸나**: 클로드가 쓴 `function-checks.mjs`(`048d3e7`)의 A-T-14 기대값이 「P1의 답이 이번 실행의 응시 것만」이어서, 앱은 맞게 자기 답만 돌려줬는데 「실패」로 판정했다
- **가.** 고치기 전 판 `048d3e7`. [캡처: 2026-12-12 15:11쯤 「실패 3건은 모두 시험 쪽 문제…」와 P1 RLS 읽기 Supabase MCP 칸] (사용자가 찍음)
- **알린 곳**: 커밋 `31967dc`의 `docs/TEST-PLAN.md` 2.1 A-T-14 「자기 응시의 답」
- **나.** 스크립트 원문(`git log -1` = `17e2544`): `[A-T-14] P1 … → 200 (행 15개 …) → 실패`. Supabase MCP 되돌리는 실행: P1으로 읽은 답 가운데 남의 응시 0행(원문 `2026-12-12T05-01-03-505Z-function-checks.txt`, 캡처 대신 원문 파일)
- **다.** `0bcc131`: 기대값을 「행마다 자기 응시의 답」으로. 다시 실행 통과(`2026-12-12T06-16-07-236Z-function-checks.txt`)

### E-14 초안 카드가 `result`보다 늦게 나타남 (Q-02, F-2)

- **무엇이 틀렸나**: `app/contests/[id]/ResultArea.tsx`의 `useResultAction`이 결과를 받자마자 `result`를 보여, 새 초안 카드가 2~3초 늦게 나타났다. 클로드는 ⑥에서 「Playwright 창이 가려진 탓일 수 있음」, ⑦ F-2에서 「판정하지 않은 관찰」로 넘겼다
- **가.** 고치기 전 판 `d35267c`(파일 마지막 변경), 배포 `0bcc131`. [캡처: 2026-12-12 15:47쯤 F-9 보고의 「판정하지 않은 관찰」, 15:49쯤 재현 Playwright 칸]
- **알린 곳**: 커밋 `074800a`의 공고 2.6.10항 「승인: 그 본문이 보이는 초안의 question-approve를 누름」
- **나.** Playwright MCP, build-sha `0bcc131`: result가 나타난 순간 새 카드 있음=false 3번(원문 `20261212T064836Z-E14-before-fix-card-after-result.txt`)
- **다.** `b6594f5`. 6번 모두 true, 차이 0ms(`20261212T065916Z-E14-after-fix-card-with-result.txt`)

### E-15 이름 검사가 `btrim` (A-F-CC, R-83)

- **무엇이 틀렸나**: `qz_create_contest`(0003)·`qz_update_contest`(0008)·`qz_choose_role`(0003)과 테이블 CHECK(0001)가 `btrim`으로 길이를 세어, 폭 없는 글자·줄바꿈·탭뿐인 이름이 통과했다. E-04에서 이름 검사를 빠뜨렸다
- **가.** 고치기 전 판 `0d27d47`, `ec93d55`, `51f28a7`. [캡처: 2026-12-12 23:37 KST 재현 Supabase MCP 칸 2개]
- **알린 곳**: 커밋 `c686927`의 DESIGN 3장 `title` 행, 커밋 `6f8344e`의 `CLAUDE.md` 8장 ④ 「`btrim(text)`는 스페이스만 뗌…」
- **나.** Supabase MCP 되돌리는 DO 블록(`git log -1` = `b6594f5`): `qz_create_contest(E'\u200b', …)` → 대회 id 돌아옴(허용), 대조 스페이스 3개 → 「막힘」(원문 `20261212T143730Z-review7-findings-repro.txt`)
- **다.** `fb5234a`(마이그레이션 0013). 같은 SQL 모두 「막힘」, 배포 앱 정상 흐름 통과(`20261212T144346Z-E15-review7-1-after-fix.txt`)
- 지적: security-reviewer ⑦-2 → 재현한 뒤 받아들임

---

## 6. DB 설계 〔3.3절 6번〕

공고 2.7.3항의 테이블 5개와 열 이름은 그대로 두고, 테이블 3개와 열 몇 개를 더했다(`README.md` 「DB 구조」, 마감 판 정의 `db/schema.sql`).

| 테이블 | 쓰임 | 공고 열 | 더한 열 |
|---|---|---|---|
| `qz_profiles` | 사용자의 역할·표시 이름 | `user_id`, `display_name`, `role` | `created_at` |
| `qz_contests` | 대회 | `id`, `setter_id`, `title`, `starts_at`, `ends_at` | `created_at` |
| `qz_contest_sources` (추가) | 대회마다 자료 1개 | — | `contest_id`, `source_text`, `updated_at` |
| `qz_questions` | 문항(초안·승인) | `id`, `contest_id`, `body`, `choices`, `correct_choice`, `approved` | `criterion`, `evidence`, `evidence_source`, `origin`, `created_at`, `approved_at` |
| `qz_attempts` | 응시 | `id`, `contest_id`, `player_id`, `started_at`, `submitted_at`, `score` | `is_late`, `leave_count` |
| `qz_attempt_items` (추가) | 응시마다 섞은 문항·선택지 순서 | — | `attempt_id`, `question_id`, `position`, `choice_order` |
| `qz_responses` | 고른 답 | `attempt_id`, `question_id`, `choice` | `updated_at` |
| `qz_ai_locks` (추가) | 대회마다 처리 중인 AI 요청 표시(65초) | — | `contest_id`, `locked_until` |

관계(외래 키, `db/schema.sql` 2절):

- `qz_profiles.user_id` → `auth.users.id` (1:1, 계정 삭제 시 함께 삭제)
- `qz_contests.setter_id` → `qz_profiles.user_id` (출제자 1 : 대회 N)
- `qz_contest_sources.contest_id`, `qz_ai_locks.contest_id` → `qz_contests.id` (대회 1 : 0..1)
- `qz_questions.contest_id` → `qz_contests.id` (대회 1 : 문항 N)
- `qz_attempts.contest_id` → `qz_contests.id`, `qz_attempts.player_id` → `qz_profiles.user_id`, `unique (contest_id, player_id)` (응시자는 대회마다 1번)
- `qz_attempt_items.attempt_id` → `qz_attempts.id`, `qz_attempt_items.question_id` → `qz_questions.id`
- `qz_responses (attempt_id, question_id)` → `qz_attempt_items` (그 응시의 문항에만 답함)

```mermaid
erDiagram
    AUTH_USERS ||--|| qz_profiles : "user_id"
    qz_profiles ||--o{ qz_contests : "setter_id"
    qz_profiles ||--o{ qz_attempts : "player_id"
    qz_contests ||--o| qz_contest_sources : "contest_id"
    qz_contests ||--o| qz_ai_locks : "contest_id"
    qz_contests ||--o{ qz_questions : "contest_id"
    qz_contests ||--o{ qz_attempts : "contest_id"
    qz_attempts ||--o{ qz_attempt_items : "attempt_id"
    qz_questions ||--o{ qz_attempt_items : "question_id"
    qz_attempt_items ||--o| qz_responses : "attempt_id, question_id"

    qz_profiles {
        uuid user_id PK
        text display_name
        text role "setter | player"
        timestamptz created_at
    }
    qz_contests {
        uuid id PK
        uuid setter_id FK
        text title
        timestamptz starts_at
        timestamptz ends_at
        timestamptz created_at
    }
    qz_contest_sources {
        uuid contest_id PK
        text source_text "20000자 이하"
        timestamptz updated_at
    }
    qz_ai_locks {
        uuid contest_id PK
        timestamptz locked_until
    }
    qz_questions {
        uuid id PK
        uuid contest_id FK
        text body
        text_array choices "4개"
        smallint correct_choice "1~4"
        boolean approved
        text criterion
        text evidence
        text evidence_source
        text origin "manual | ai"
        timestamptz created_at
        timestamptz approved_at
    }
    qz_attempts {
        uuid id PK
        uuid contest_id FK
        uuid player_id FK
        timestamptz started_at
        timestamptz submitted_at
        smallint score
        boolean is_late
        integer leave_count
    }
    qz_attempt_items {
        uuid attempt_id PK
        uuid question_id PK
        smallint position "1~20"
        smallint_array choice_order
    }
    qz_responses {
        uuid attempt_id PK
        uuid question_id PK
        smallint choice "1~4"
        timestamptz updated_at
    }
```

접근 제한: 모든 `qz_` 테이블에 RLS를 켜고 `anon`·`authenticated`의 INSERT·UPDATE·DELETE를 회수했다. 정책은 SELECT 6개뿐이고, 쓰기는 실행 권한을 준 `security definer` 함수 23개로만 한다(함수 34개 가운데 트리거 함수·가입 훅·`qz_norm_text` 11개는 누구도 실행할 수 없음). 트리거 10개가 시작 뒤 변경·제출 뒤 변경·INSERT 모양을 한 번 더 막는다(`db/schema.sql` 6~9절, `docs/DESIGN.md` 4장).

---

## 7. 깃허브 로그인 〔3.3절 7번〕

### 7.1 설정한 과정 (`docs/DESIGN.md` 9장, `CLAUDE.md` 8장 ③, evidence-log E-03·③-3)

1. 깃허브에서 OAuth 앱을 만들고 콜백 칸(화면의 「Redirect URI」)에 `https://<project_ref>.supabase.co/auth/v1/callback`을 넣음 [캡처: 깃허브 OAuth 앱 설정 화면(비밀 값 가림)]
2. Supabase 대시보드 Authentication에서 GitHub 공급자를 켜고 Client ID·Secret을 넣은 뒤 **Save**를 누름(누르지 않으면 400 「Unsupported provider」였음) [캡처: Supabase GitHub 공급자 화면(비밀 값 가림)]
3. Supabase URL Configuration: Site URL `https://quiz-contest-vert.vercel.app`, Redirect URLs는 `https://quiz-contest-vert.vercel.app/auth/callback`과 `http://localhost:3000/auth/callback` 2개(와일드카드 없음, 2026-12-10 21:50 사용자 확인) [캡처: URL Configuration 화면]
4. 이메일 가입은 막고 깃허브 가입은 허용: Before User Created 훅 `public.qz_before_user_created`(공급자가 `github`가 아니면 403 「깃허브로만 가입할 수 있습니다」). A-S-01에서 publishable 키 `signUp`이 403으로 거부됨을 확인
5. 돌아올 주소를 Vercel 환경 변수 `APP_URL`로 고정(`ac36016`). 처음에 Production에 `APP_URL`이 없어 로그인이 실패했고(E-03), 사용자가 넣고 Redeploy한 뒤 통과 [캡처: Vercel 환경 변수 화면(이름만)]
6. 확인: 처음 오는 깃허브 계정은 `/onboarding`에서 역할·이름을 고름(③ U-04, 2026-12-10 21:07 가입). ⑦ F-7(2026-12-13 00:03~00:08 KST, build-sha `ac7a610`): 로그아웃 → `/login` → `login-github` → 배포 주소 `/`로 돌아와 로그인됨, `redirect_to=https://quiz-contest-vert.vercel.app/auth/callback`

### 7.2 깃허브 계정으로 로그인해 앱을 쓴 화면

[캡처: 깃허브 계정으로 로그인한 첫 화면(`logout`, `contest-new`, 화면 아래 `build-sha`·`submitter`)]
[캡처: 그 계정으로 대회 개최 또는 대회 화면을 쓴 화면]

### 7.3 보고서에 제시해야 하는 화면 (공고 표현 그대로)

- 3.3절 4번 대화 화면 3가지: 4장의 1~3 [캡처 자리는 4장]
- 3.3절 7번: 「깃허브 로그인을 설정한 과정」(7.1)과 「깃허브 계정으로 로그인해 앱을 쓴 화면」(7.2)

---

## 8. 앱 화면 구성 〔3.3절 8번 본문〕

### 8.1 화면 목록 (`docs/DESIGN.md` 2장)

| 주소 | 화면 | 보는 사람 |
|---|---|---|
| `/` | 첫 화면: 대회 목록(시작 전·진행 중·끝남 모두 한 화면), 로그인 링크 또는 로그아웃, 출제자에게 「대회 개최」 | 누구나 |
| `/login` | 이메일·비밀번호 로그인, 「깃허브로 로그인」 | 로그인하지 않은 사람 |
| `/onboarding` | 역할(출제자/응시자)과 표시 이름을 1번 고름 | 역할이 없는 로그인 사용자 |
| `/contests/new` | 대회 개최: 이름, 시작·종료 시각(KST) | 출제자 |
| `/contests/[id]` | 대회 화면: 대회 정보·순위표(누구나), 자료·문항·승인·응시 목록(대회 주인), 응시 시작·내 답안(응시자) | 누구나(보이는 부분은 사람마다 다름) |
| `/contests/[id]/attempt` | 응시 화면: 모든 문항을 한 화면에, 남은 시간·미응답 수·벗어난 횟수 | 그 응시자 본인 |

모든 화면 아래에 `build-sha`와 `submitter`가 있다.

### 8.2 사용 순서 (`README.md` 「쓰는 법」)

- 외부인: 첫 화면 → 대회 → 대회 정보와 순위표
- 출제자: 로그인 → 「대회 개최」 → 대회 화면에서 자료 저장 → 문항을 손으로 넣거나 「AI 초안 만들기」 → 근거의 출처를 채워 「승인」(5~20개) → 시작 뒤에는 응시 목록을 봄
- 응시자: 로그인 → 진행 중인 대회의 「응시 시작」 → 한 화면에서 풀고 「답안 제출」 → 대회 화면에서 내 점수·내 답안, 끝나고 5분 뒤 정답

[캡처: 순서마다 화면 1장씩, `build-sha`가 보이게]

### 8.3 안내

- 동작 결과는 `result` 하나에 「저장: …」「막힘: …」「실패: …」로 시작해 보임(E-05·E-06으로 하나로 모음)
- 응시 화면: 「답하지 않은 문항 n개」, 남은 시간, 0이 되면 「제한 시간이 지났습니다. 지금 내면 지각(0점)으로 처리됩니다.」, 「응시 화면을 n번 벗어났습니다. 이 횟수는 출제자에게 보입니다.」
- 응시 시작 단추 옆: 「시작하면 5분 안에 제출해야 합니다. 한 대회에 한 번만 응시할 수 있습니다.」
- AI 초안 뒤: 「AI 초안 5개를 만들었습니다. 근거의 출처를 채운 뒤 승인하세요.」, 실패하면 「실패: …」와 함께 손으로 넣는 양식으로 옮겨 감

### 8.4 되돌아가는 방법 (코드의 링크)

- 대회 개최·대회 화면: 「← 첫 화면」
- 응시 화면: 「← 대회 화면」, 제출 뒤 「대회 화면으로 가기」
- 대회 화면에서 응시 중이면 「이어 풀기」, 대회를 지우면 첫 화면으로 감
- 로그인·역할 정하기 화면(`/login`, `/onboarding`): 「← 첫 화면」. 처음에는 링크가 없어 브라우저의 뒤로 가기로만 돌아갔음(build-sha `2a56877`, 원문 `20261212T152436Z-login-onboarding-links.txt`). 보고서를 쓰며 찾아 `c34b019`에서 더함. 배포 앱(build-sha `c34b019`) 외부인 `/login`에서 링크를 눌러 첫 화면으로 돌아옴, 로그인 칸 표지(`login-github`, `login-email`, `login-password`, `login-submit`)는 그대로(원문 `20261213T011141Z-login-onboarding-home-link-after.txt`). `/onboarding`은 외부인을 `/login`으로 보내 배포 앱에서 보지 못함(코드에는 같은 링크)

---

## 9. 마감까지 해결하지 못한 문제와 원인 〔3.3절 8번 본문〕

| 문제 | 원인 | 근거 |
|---|---|---|
| 로그인 실패를 되풀이할 때 계정이 막히는지 시험하지 않음(A-S-13) | 운영 DB의 채점용 계정 5개가 잠길 수 있어 시험하지 않기로 함(사용자 결정) | evidence-log ③-5, TEST-PLAN A-S-13 |
| 응시자가 부계정 여러 개로 점수를 떠볼 수 있음 | 공고 2.3절 2번(제출 즉시 점수)이 낳는 한계. 막을 방법을 정하지 않음 | evidence-log ⑤ 참고-1 |
| 시작 직전 경합(승인·문항 넣기와 시작 시각이 겹침) | 실행하지 않음, 사용자 결정으로 넘어감. 원인 확인하지 못함 | evidence-log ④ security-4·5 |
| 직접 요청으로 `origin='ai'`를 넣을 수 있음 | 자기 대회 표시만 바뀌고 승인 조건과 무관해 고치지 않음 | evidence-log ④-6, ⑥-3 |
| AI 저장 고리에 마감 검사·초안 개수 상한 없음, `maxDuration`이 Server Action에 걸리는지 미확인 | 실행하지 않음. 배포 앱 실행에서 가장 오래 12.0초 | evidence-log ⑥ 참고(나머지) |
| 저장·승인 뒤 화면이 다시 그려지는 데 1.7~2.7초 | 함수가 미국 동부(`iad1`)에서 돌고 DB 왕복이 여러 번(E-14에서 `result`를 화면 반영 뒤로 맞췄을 뿐 시간은 줄이지 않음) | `20261212T065500Z-E14-cause-network.txt` |
| AI 초안 품질(본문이 근거 문장과 같거나 지시 끼워 넣기를 따른 듯한 정답 분포) | 품질은 요구사항이 아님 〔2.5절 5번〕. 규칙(초안으로만, 승인 조건)은 지켜짐 | `20261212T072535Z-…`, `20261212T145810Z-…` |
| 시험하지 못한 부분: I-04 화면 실패 안내, A-S-08 서버 로그, A-12~A-14 실제 Chrome 탭 이동 | OpenRouter를 일부러 실패시키지 않음 / Vercel 로그를 보지 않음 / Playwright 창의 제약 | TEST-PLAN 5장 ⑦ |
| 시험 스크립트 잘못으로 문항 0개인 `[시험]` 대회 2개가 남음 | React 폼이 「막힘」 뒤 기본값으로 돌아간 채 다시 제출함 | `CLAUDE.md` 8장 ⑦ |
| [확인 필요: 마감 전 마지막 점검(12/14)에서 새로 나오는 문제] | | |

---

## 10. 결론

(직접 씀)

---

## 부록 A. 보고서 형식 〔3.3절 1번〕

「보고서 작성 지침」(강맹규 원저, 신해웅 편집)에서 PDF로 옮길 때 맞출 형식을 뽑아 둠. 괄호 안은 지침의 절 번호

| 항목 | 지침 | 이 초안에서 할 일 |
|---|---|---|
| 용지 | A4로 통일 (3.17) | A4로 내보냄 |
| 표제지 | 제목, 과목명, 보고서 번호, 제출 기한, 제출 일자, 소속, 학번, 성명 (3.1) | 표지 절을 이 순서로 바꿔 둠 |
| 제목 | 사족 없이(「…에 관하여」「…에 관한 연구」 금지) (3.2) | 「공정한 온라인 퀴즈 대회 웹 앱」 |
| 쪽 번호 | 표제지·목차는 로마 소문자(i, ii, …), 본문부터 아라비아 숫자. 장이 시작되는 쪽은 세되 번호를 적지 않음. 번호 좌우에 대시·괄호 금지. 목차 쪽은 아래 가운데, 본문 쪽은 위 가운데 (3.3) | 워드프로세서 머리글·바닥글로 설정 |
| 목차 | 공학은 십진법식(1. / 1.1 / 1.1.1). 장 번호만 마침표, 1.1처럼 하위 번호에는 마침표 없음. 하위 제목은 둘 이상일 때만. 쪽 번호는 오른쪽 끝 맞춤. 참고 문헌·부록은 번호 없이 왼쪽 끝 맞춤, 부록에는 제목 (3.4) | 차례에 쪽 번호를 넣음. 하위 절이 하나뿐인 곳은 없앰 [확인 필요: 7.3처럼 하위 절이 짧은 곳] |
| 제목 끝 | 번호로 시작하는 장·절 제목 끝에는 구두점 없음 (3.4, 3.16) | 지금 제목은 지킴 |
| 서론 | 문제 제기, 목적(범위·방법·의의), 각 장 요점 미리 알림 (3.5) | 1장 끝에 「2장은 …, 3장은 …」 한 문단을 더함 [확인 필요: 직접 쓸지] |
| 본론 | 장 첫머리에 그 장의 요점, 장마다 새 쪽에서 시작, 문제마다 소결론 (3.6) | 장 첫 문단을 요점 문장으로, 장마다 쪽 나눔 |
| 결론 | 과장 없이, 변명조 없이, 정직하게 (3.7) | 10장(직접 씀) |
| 표 | 번호·제목은 표 위(예: 표1. 성적 분석표), 위아래 테두리는 두 줄, 출처·특기사항·각주는 표 바로 아래 (3.8) | 표마다 「표n. 제목」을 위에 붙임 |
| 그림 | 번호·제목은 그림 아래(예: 그림1. 성적 분포도), 범례 명시 (3.8) | ER 다이어그램·캡처마다 「그림n. 제목」을 아래에 붙임 |
| 표·그림 참조 | 본문에서 반드시 언급, 언급 바로 뒤에 둠. 「아래 표에서」가 아니라 「표2에서」 (3.8) | 「아래」「다음 표」 같은 말을 번호로 바꿈 |
| 열거 | 본문 안에서는 쉼표, 마지막 「및」「또는」 앞에는 쉼표 없음 (3.11, 3.16) | — |
| 참고 문헌 | 본문 인용은 [번호]. 한서·일서·양서 순, 가나다·알파벳 순. 서적: 번호, 저자, 서적명, 출판사, 출판지, 년도. 간행물: 번호, 저자, "논제", 잡지명, 권, 호, 페이지, 년도. 둘째 줄부터 3~4자 들여 씀 (3.12) | 공고, 지침, 쓴 도구 문서를 참고 문헌으로 둘지 [확인 필요] |
| 각주 | 괄호를 권장, 각주는 쪽마다 1부터 (3.13) | 괄호로 씀 |
| 인용 | 원문 그대로, 겹따옴표 (3.14) | 공고 인용은 겹따옴표로 [확인 필요: 지금은 「」] |
| 구두점 | 문장 전체의 마침표는 괄호 바깥(예: …완료되었다(표 3 참조).), 쌍점 뒤 한 칸 (3.16) | — |
| 문장 | 문단은 4~8문장·들여 쓰기, 짧은 문장, 능동태, 결과 보고는 과거형, 막연한 말·회화체·최상급 피함 (2장) | 초안의 개조식 줄(「~함」)을 문장으로 풀어 씀 [확인 필요: 개조식을 남길지] |

- 첨부 이름: `학번_보고서.pdf` 〔4.1절〕

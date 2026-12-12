# CLAUDE.md — 공정한 온라인 퀴즈 대회 웹 앱 (기말 과제)

Next.js(App Router, TypeScript) + Vercel + Supabase(Postgres·Auth·RLS) + OpenRouter. 마감 **2026-12-14(월) 23:59**.

이 파일은 매 세션 처음에 읽힘. 아래 규칙은 사용자가 따로 말하지 않는 한 늘 지킴.

## 1. 기준 문서와 우선순위

1. **공고 PDF `docs/기말 과제 공고 261204.pdf`(커밋 `074800a`)가 기준임.** MD판 `docs/기말 과제 공고 261126.md`와 다르면 **PDF가 이김**(PDF에 「12-04 더함」으로 적힌 내용 포함)
2. 그다음 `docs/PRD.md` → `docs/DESIGN.md` → `docs/PLAN.md` → `docs/TEST-PLAN.md` 순서. 아래 문서가 위 문서와 다르면 위 문서를 따르고, 다른 곳을 사용자에게 알림(마음대로 고치지 않음)
3. 규칙을 말하거나 코드·시험에 적을 때마다 **공고 절 번호**를 붙임. 예: 〔2.2절 5번〕, 〔2.6.6항〕. PRD 규칙은 R-번호, 허점은 DESIGN 8장의 H-번호
4. 공고·문서로 정할 수 없는 것은 **정하지 말고 사용자에게 물음**. 요청하지 않은 변경은 하지 않음

## 2. 브라우저 값을 믿지 않음 (DESIGN 0장) 〔1.2절 「앱은 허점이 없어야」 불릿〕〔2.4절〕

1. **판정은 DB가 함.** 정답 판정, 점수, 지각 여부, 승인 가능 여부, 응시 가능 여부는 DB 함수가 DB에 있는 값으로 계산함. 브라우저가 보낸 점수·정오·시각·횟수는 받지 않음
2. **판정에 쓰는 시각은 Postgres `now()` 하나뿐임.** 브라우저 시각과 서버의 `Date.now()`는 화면 표시와, AI 초안 호출의 시간 제한(호출 25초, 55초 마감) 계산에만 씀(DESIGN 7.3). 응시 가능·지각·수정 금지·정답 공개 같은 판정에는 쓰지 않음
3. **사용자는 토큰으로만 알아냄.** 사용자 id는 `auth.uid()`, 역할은 `qz_profiles.role`. 요청 본문의 사용자 id·역할을 쓰지 않음
4. **쓰기는 DB 함수(RPC)로만 함.** 모든 `qz_` 테이블에서 `anon`·`authenticated`의 INSERT·UPDATE·DELETE를 회수함. 함수는 `security definer` + `set search_path = ''`, 첫 줄에서 로그인·역할·주인·시각을 검사함(DESIGN 4.4)
5. **읽기는 필요한 것만.** 서버 코드가 필요한 열만 보내고, DB도 RLS·열 권한으로 같은 범위만 허용함. 정답(`correct_choice`)은 공개 시각 전에 응시자·외부인에게 어떤 경로로도 나가지 않음
6. **이중 잠금.** 시작 뒤 변경 금지 같은 규칙은 함수 검사와 별도로 트리거·제약으로도 막음
7. 화면에서 단추를 숨긴 것은 막은 것이 아님. 막았다고 하려면 **publishable 키로 직접 보낸 요청이 거부되는 것**을 보여야 함(TEST-PLAN 2장)

## 3. 비밀 키를 커밋하지 않음 〔3.2절 3번〕〔4.1절 6번〕

- secret 키(`sb_secret_…`, `service_role`), OpenRouter 키, DB 비밀번호, 계정 비밀번호를 **코드·문서·커밋·채팅에 쓰지 않음**. 커밋 기록에 한 번이라도 들어가면 지워도 감점임
- 키는 Vercel 환경 변수와 `.env.local`에만 둠. `.env*`는 커밋하지 않음(`.gitignore`). 이름만 `.env.example`에 적음
- 브라우저에 가는 값(`NEXT_PUBLIC_…`)은 Supabase URL과 publishable 키뿐임. 비밀 키를 쓰는 코드는 서버 전용 파일(`import 'server-only'`)에만 둠
- 클로드는 `.env.local`을 열거나 출력하지 않고, 비밀번호·토큰을 채팅으로 받지 않음. 시험 스크립트는 `.env.local`에서 읽고 토큰을 출력하지 않음
- 커밋 전에 `git diff --cached`에서 `sk-or-`, `sb_secret_`, `service_role`, `eyJ` 로 시작하는 긴 문자열, `password=`를 찾아봄. 나오면 커밋하지 않고 사용자에게 알림
- 대화 기록 zip, 캡처 원본 폴더도 커밋하지 않음

## 4. 틀린 곳을 찾으면: 고치기 전에 먼저 커밋 〔1.2절 2~4번〕〔3.3절 5번〕

클로드의 결과(코드, 접근 정책, 「확인했다」「막았다」는 보고)가 실제와 다른 것을 찾으면 **스킬 `evidence-record`를 불러** 아래 순서를 그대로 따름. 순서를 바꾸거나 건너뛰지 않음.

1. **멈춤** — 아무것도 고치지 않음
2. **고치기 전 판 커밋**(가.) — 사용자에게 하나씩 확인받은 뒤 `test: 고치기 전 판 (<시험 ID> 실패)`. 이미 커밋된 판이면 그 커밋 번호를 씀
3. **틀린 보고 캡처**(가.) — 사용자가 대화 화면을 캡처하고 세션 이름·시각을 적음
4. **알린 곳** — 그 규칙을 클로드에게 알린 곳. 예: 「커밋 `074800a`의 공고 2.2절 5번」
5. **직접 실행한 결과**(나.) — 고치기 전 상태임이 보여야 함: 명령·출력 원문(+ `git log -1 --oneline`), 또는 `build-sha`가 보이는 배포 앱 캡처. 요약·코드 다시 읽기·리뷰어 지적만으로는 증거가 아님
6. **고친 커밋**(다.) — `fix(<단계>): <무엇> (<시험 ID>)`, 푸시 → 배포 앱에서 같은 시험을 다시 통과
7. **기록** — `report/evidence-log.md`에 한 행

- 실제로 일어난 일만 적음. 일부러 틀리게 만들게 한 뒤 고친 사례는 만들지 않음 〔3.2절 8번〕

## 5. 커밋·확인·작업 방식

- **커밋과 푸시는 사용자가 확인한 뒤에만** 함. `--amend`, `rebase`, 강제 푸시, 태그 옮기기를 하지 않음 〔3.2절 1번 ④〕
- 한 커밋에 한 가지 일. 메시지 머리에 단계: `feat(④): …`, `fix(⑤): …`, `docs(단계): 단계 확인 결과`
- **「확인했다」는 실제로 도구를 실행한 출력이 있을 때만** 씀. 실행하지 않은 확인은 「확인하지 않음」이라고 씀 〔3.3절 첫 불릿〕
- 확인은 **배포 앱**에서 함. 먼저 화면 아래 `build-sha`가 `git rev-parse --short=7 HEAD`와 같은지 봄. 로컬에서만 통과한 것은 통과가 아님 (PLAN 2.1)
- 단계를 끝낼 때는 `/stage-check <단계>`로 점검하고, `security-reviewer` 서브에이전트에게 검토시킴. 시험은 `test-runner` 서브에이전트에게 맡길 수 있음
- **리뷰어나 `test-runner`의 지적만으로는 증거가 아니고, 직접 실행한 결과를 함께 남김** 〔3.3절 5번〕. 리뷰어 지적은 본 세션이 그 재현 요청을 직접 실행해 확인한 뒤에만 받아들이고, `test-runner`의 「통과/실패」는 그 원문 파일을 열어 확인한 뒤에만 씀. 받아들임·거절과 근거는 `report/evidence-log.md`에 적음
- Supabase MCP 도구 호출은 사용자가 매번 승인함. 운영 DB의 시각을 옮기는 SQL은 `[시험]` 대회에만, DO 블록 하나로 실행하고 바로 뒤에 트리거가 켜졌는지 확인함(TEST-PLAN 0.4)

## 6. 공고가 정한 이름과 금지 사항

- `data-testid`는 공고 2.6절 **철자 그대로**. 화면마다 공고 2.6.11항 점검 코드로 확인함
- 화면 아래 모든 화면에 `build-sha`(커밋 앞 7자리), `submitter`(「1986 차혜진」) 〔2.6.9항〕
- 앱 테이블은 `qz_`로 시작하고, 2.7.3항의 테이블·열 이름을 바꾸지 않음. 더한 테이블·열은 `README.md`에 적음 〔2.7.2~2.7.3항〕〔3.2절 5번〕
- 실제 사람의 이름·학번을 문항·계정·캡처에 쓰지 않음(제출자 본인은 `submitter`, 보고서 표지, 증거 캡처에만) 〔3.2절 4번〕
- **마감 뒤에는** `main` 커밋·배포, Supabase 테이블·제약·정책, Vercel 설정, `final` 태그를 건드리지 않음 〔3.2절 1번〕. 예외는 저장소 공개 전환과 일시정지된 DB 깨우기뿐임

## 7. 도구

| 종류 | 이름 | 쓰는 때 |
|---|---|---|
| 커스텀 명령어 | `/stage-check <단계>` (`.claude/commands/stage-check.md`) | 단계가 끝날 때 배포 앱에서 「끝 확인」 점검 |
| 커스텀 명령어 | `/schema-export` (`.claude/commands/schema-export.md`) | 마감 판 `db/schema.sql`을 만들 때(12/14 15:00, PLAN 4장). Supabase MCP로 테이블·제약·정책·함수·트리거·권한을 읽기만 해 내보내고 DESIGN 3·4장과 다른 곳을 보고함(커밋하지 않음) 〔2.7.2항〕 |
| 서브에이전트 | `security-reviewer` (`.claude/agents/security-reviewer.md`) | ① ③ ④ ⑤ ⑥ 끝, ⑦. 다른 사용자의 데이터를 읽거나 고치는 요청이 막히는지 검토(지적만 함, 읽기 도구만) |
| 서브에이전트 | `test-runner` (`.claude/agents/test-runner.md`) | TEST-PLAN의 시험을 실행하고 통과/실패와 원문 위치만 돌려줌(코드를 고치지 않음) |
| 스킬 | `evidence-record` (`.claude/skills/evidence-record/SKILL.md`) | 클로드의 결과가 실제와 다른 곳을 찾았을 때 |

- 서브에이전트는 떨어진 맥락에서 독립적으로 판단할 일, 스킬은 본 세션에서 같은 절차를 되풀이할 일에 씀 (PLAN 5.1)

## 8. 단계마다 배운 것

단계가 끝날 때(단계 끝 커밋 전에) 다음 세션이 알아야 할 것을 한 줄씩 더함.

- (0단계) Windows에서는 `.mcp.json`의 Playwright MCP를 `cmd /c npx @playwright/mcp@latest`로 실행함. Node.js를 새로 설치하면 데스크톱 앱을 완전히 껐다 켜야 `npx`를 찾음
- (0단계) 데스크톱 앱은 `.mcp.json` 서버를 묻지 않고 불러옴. Supabase MCP 인증은 `/mcp` → `supabase` 서버 항목 → 「연결」로 함. 상태는 세션 커넥터 상태(`needs_auth`/`connected`)로 확인함
- (0단계) Supabase MCP 도구는 호출마다 승인 창이 뜸(`.claude/settings.json`의 `ask` 규칙). `project_ref`로 묶여 도구에 프로젝트 고르는 칸이 없음
- (0단계) Playwright MCP는 저장소 안에 `.playwright-mcp/`를 만듦. 커밋하지 않음(`.gitignore`)
- (①) `execute_sql`은 마지막 문장의 결과만 돌려줌. 되돌리는 시험은 DO 블록 끝에서 `raise exception 'ROLLBACK-RESULT…'`로 결과를 내보냄(스킬 `supabase-rpc` 4장)
- (①) `alter default privileges … in schema public revoke … on functions`로는 새 함수의 PUBLIC EXECUTE가 없어지지 않음. 스키마 없이 전역으로 회수해야 함(E-01, 0007)
- (①) 대시보드 「Create new user」는 Before User Created 훅을 거치지 않음. PostgREST는 트리거 함수를 RPC로 내놓지 않아 404 PGRST202가 나옴(실행 권한은 카탈로그로 확인)
- (①) Git Bash에는 시간대 자료가 없어 `TZ=Asia/Seoul date`가 UTC를 찍음(「KST」 글자만 붙은 적 있음). KST는 `TZ=KST-9 date '+%F %T KST'` 또는 PowerShell `Get-Date`로 구하고 `date -u`와 9시간 차이인지 봄. 지난 일의 시각은 대화 기록(jsonl)의 타임스탬프(UTC)에 9시간을 더해 구함. 시험 원문의 시각은 UTC임
- (①) 공고 PDF는 `pdftotext -enc UTF-8`로 읽어야 한국어가 나옴
- (②) Next.js 16에서는 `middleware.ts`가 `proxy.ts`(함수 이름 `proxy`)로 바뀜. DB에서 읽는 화면은 `export const dynamic = 'force-dynamic'`을 둬야 빌드 때 굳지 않음
- (②) Vercel 환경 변수의 자물쇠(Sensitive)는 Production·Preview에서만 켜짐. 공개 값(`NEXT_PUBLIC_…`)은 풀어 두고, 진짜 비밀 키는 잠금. `build-sha`는 「Automatically expose System Environment Variables」가 켜져 있어야 커밋 번호로 나옴
- (②) Production 주소는 `https://quiz-contest-vert.vercel.app/`
- (③) Supabase 대시보드에서 GitHub 공급자를 켠 뒤 **Save**를 눌러야 켜짐(안 누르면 400 「Unsupported provider」). GitHub 쪽 앱 설정의 콜백 칸(사용자 화면에서는 「Redirect URI」)에는 `https://<project_ref>.supabase.co/auth/v1/callback`을 넣음
- (③) 새 환경 변수를 코드가 읽게 하면, 푸시 **전에** 사용자에게 Vercel Production에 그 이름이 있는지 확인받음. 넣은 뒤에는 Redeploy해야 적용됨(E-03)
- (③) 경로 검사는 글자로 하지 말고 앱 주소 기준 `new URL`로 해석해 origin을 비교함. 점 경로는 정리된 뒤 `//다른주소`가 됨(E-02). 시험은 그 함수까지 실제로 닿는지 먼저 봄(`code` 없는 콜백 요청은 닿지 않음)
- (③) 라우트를 옮긴 뒤 `tsc`가 옛 `.next/types` 때문에 실패하면 `.next`를 지우고 다시 함. Node 26은 `.ts`를 그대로 불러오므로 `tests/unit/*.mjs`가 앱 함수를 바로 시험함
- (③) 예외: Vercel의 `NEXT_PUBLIC_SUPABASE_URL`은 설정할 때 실수로 Sensitive로 잠갔음. 공개 값이고 앱 동작에 영향이 없어 그대로 둠(사용자 결정, 2026-12-10). 위 ② 규칙(공개 값은 풀어 둠)과 다른 유일한 항목
- (③) `@supabase/ssr` 세션 쿠키는 설계상 HttpOnly가 아님(JavaScript로 읽힘). 사용자가 넣은 글은 React `{글}`로만 그리고 `dangerouslySetInnerHTML` 등을 쓰지 않음(A-S-04, A-S-11)
- (④) React가 다루는 입력 칸은 `setAttribute('type','text')`를 되돌림. 글 형식 시각을 보내는 시험은 같은 `name`의 React 밖 `<input type=text>`를 더하고 원래 칸의 `name`을 뗌
- (④) Playwright MCP는 `confirm` 창을 가로채 스크립트 출력을 버림. 삭제 시험은 `window.confirm`을 바꿔 두거나 따로 실행함
- (④) Server Action을 직접 부르는 시험은 손으로 형식을 만들지 말고, 브라우저가 실제로 보낸 요청을 잡아 id만 바꿈(useActionState는 multipart, 손으로 만든 형식은 대조에서도 실패했음)
- (④) Postgres `btrim(text)`는 스페이스만 뗌. 비었는지 검사는 `public.qz_norm_text`(0010)를 씀(E-04)
- (④) `startTransition` 안에서 첫 `await` 전에 바꾼 상태는 동작이 끝날 때까지 화면에 반영되지 않음. 화면을 바로 바꿀 것은 transition 밖에서 함(E-06)
- (④) Windows의 `python`은 스토어 대리 실행 파일이라 동작하지 않음. `py -I`를 씀. SQL에 `\uXXXX`를 넣을 때는 파일에 진짜 글자가 들어가지 않았는지 `od -c`로 봄
- (⑤) Playwright 창은 다른 탭·창이 앞에 와도 페이지에 `visible`·`hasFocus=true`를 알림. 이탈 세기는 평소 Chrome에서 확인하거나, `visibilitychange`·`blur`를 페이지에 직접 보내 시험함
- (⑤) Playwright 창이 가려지면 `requestAnimationFrame`이 1초에 2번뿐이라, 스크롤이 필요한 클릭이 「stable」 기다림으로 약 2초 늦음. 지연이 보이면 오류 로그에 `intercepts pointer events`가 있는지 먼저 봄(E-09)
- (⑤) 화면 위쪽에 고정(sticky)한 칸은 채점 프로그램의 클릭을 가로챌 수 있음. 누를 것이 많은 화면에는 쓰지 않음(E-09)
- (⑤) `beforeunload`는 이동이 취소될 수 있으므로 「떠나는 중」 표시는 잠시만 둠. 정말 떠날 때는 `pagehide`(E-07)
- (⑤) 이중 잠금 트리거는 UPDATE·DELETE만이 아니라 INSERT 모양도 막아야 함(제출된 응시를 바로 넣기, E-08)
- (⑥) `import 'server-only'`가 있는 파일은 `node --conditions=react-server`로 불러야 단위 시험이 됨. fetch·시계·환경 변수를 인자로 바꿔 넣게 만들면 실패 경로를 OpenRouter 없이 시험함
- (⑥) Vercel 환경 변수는 값을 바꾼 **뒤에 만든** Production 배포에만 적용됨. 적용 여부는 Vercel 로그의 `[ai] 기본 모델 <이름>` 줄로 확인함(1번째 Redeploy가 옛 값이었음)
- (⑥) OpenRouter 무료 모델은 HTTP 429(한도)가 잦음. 후보는 `tests/ai-models.mjs`로 1번씩 불러 비교하고, 형식은 첫 `{`부터 마지막 `}`까지 떼어 읽음
- (⑥) 빈 글 판정을 서버 코드에서 다시 하지 말고 DB(`qz_norm_text`)에 맡김. JS `trim()`은 폭 없는 글자를 남김(E-10, E-04와 같은 종류)
- (⑥) Playwright MCP `browser_run_code_unsafe` 안에서는 `import`·`require`로 파일을 읽을 수 없음. 시험 자료는 코드 안에서 만듦
- (⑥) 키 검사는 건수를 출력만 하지 말고 커밋을 막아야 함: `n=$(git diff --cached | grep -cE '<키 목록>'); [ "$n" = 0 ] || { echo "키 검사 $n건, 커밋 안 함"; exit 1; }` 뒤에 `git commit`. 출력만 하고 `&&`로 이은 탓에 1건이 나와도 커밋·푸시됨(E-11)
- (⑦) 시각은 짐작하지 말고 매번 `date -u`·`TZ=KST-9 date`로 구함. 12/12 23시대를 16~17시로 잘못 알아 원문 파일 이름·기록·캡처 안내를 고침
- (⑦) 오래 기다리는 시험은 기다린 뒤 다시 로그인함(토큰이 끝남, E-13). Playwright MCP는 계정마다 격리 컨텍스트를 두고, 대회 화면에는 `logout`이 없어 로그인 상태는 첫 화면에서 봄
- (⑦) `browser_run_code_unsafe`는 실행 사이에 값을 남기지 않음(`globalThis` 포함). 감시·확인은 한 실행 안에서 하고, MutationObserver는 측정마다 끊음. 뒤에 있는 탭은 rAF가 느려지므로 `bringToFront`
- (⑦) Server Action 응답은 결과 글이 먼저, 다시 그린 화면이 뒤에 옴. `result`는 새 화면이 반영된 뒤 보이게 함(E-14)
- (⑦) React 19 form action은 제출 뒤 입력 칸을 기본값으로 되돌림. 「막힘」 뒤 다시 낼 때는 칸을 모두 다시 채움(시험 대회 2개가 기본 시각으로 열렸음)
- (⑦) 이중 잠금은 대회·문항 INSERT도 막음(0014), 이름 검사도 `qz_norm_text`로(E-15). 리뷰어 지적은 되돌리는 DO 블록으로 먼저 재현함
- (⑦) 키 검사 정규식은 문서에 적은 정규식 글자와 카탈로그의 역할 이름(secret 키의 옛 이름과 같음)에도 걸림. 걸리면 커밋하지 않고 그 줄을 다른 말로 바꾸거나 빼고, 뺄지는 사용자에게 물음

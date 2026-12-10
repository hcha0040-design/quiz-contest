// A-S-12 (리뷰어 ③-4) 함수 단위 시험: 앱의 lib/site-url.ts를 그대로 불러 실행함
// - 깃허브 로그인의 돌아올 주소는 APP_URL로만 만들고, 요청 헤더(Host, X-Forwarded-Host)는 쓰지 않음
// - 이 시험은 값을 인자로 넘김. .env.local이나 환경 변수를 읽지 않음
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-site-url.txt (저장소 밖)에 똑같이 씀
// 실행: node tests/unit/site-url.mjs   (Node 23.6 이상: .ts를 그대로 불러옴)
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appOrigin } from '../../lib/site-url.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = path.resolve(ROOT, '..', 'quiz-evidence', 'runs');
mkdirSync(dir, { recursive: true });
const outFile = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-site-url.txt`);
const log = (line = '') => { console.log(line); appendFileSync(outFile, line + '\n', 'utf8'); };
const git = (cmd) => { try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return '(git 실행 실패)'; } };

log('# site-url (A-S-12, 리뷰어 ③-4)');
log(`실행 시각(UTC): ${new Date().toISOString()}`);
log(`git log -1 --oneline: ${git('git log -1 --oneline')}`);
log(`작업 트리: ${git('git status --porcelain') ? '커밋하지 않은 변경 있음' : '깨끗함'}`);
log(`원문 저장: ${outFile}`);
log('');

// [APP_URL 값, 기대(null = 로그인을 시작하지 않음)]
const CASES = [
  ['https://quiz-contest-vert.vercel.app', 'https://quiz-contest-vert.vercel.app'],
  ['https://quiz-contest-vert.vercel.app/', 'https://quiz-contest-vert.vercel.app'],
  ['https://quiz-contest-vert.vercel.app/some/path?x=1', 'https://quiz-contest-vert.vercel.app'],
  [' https://quiz-contest-vert.vercel.app ', 'https://quiz-contest-vert.vercel.app'],
  ['http://localhost:3000', 'http://localhost:3000'],
  [undefined, null],
  ['', null],
  ['quiz-contest-vert.vercel.app', null],
  ['http://quiz-contest-vert.vercel.app', null],
  ['javascript:alert(1)', null],
  ['https://user:pw@quiz-contest-vert.vercel.app', null],
];

let pass = 0;
let fail = 0;
for (const [value, want] of CASES) {
  const got = appOrigin(value);
  const ok = got === want;
  if (ok) pass += 1; else fail += 1;
  log(`[A-S-12] APP_URL=${JSON.stringify(value)}  → ${JSON.stringify(got)}  기대 ${JSON.stringify(want)}  → ${ok ? '통과' : '실패'}`);
}

// 로그인 동작이 요청 헤더를 읽지 않는지 소스에서 확인 (헤더로 주소를 만들 길이 없어야 함)
const src = readFileSync(path.join(ROOT, 'app', 'login', 'actions.ts'), 'utf8');
const headerUse = /\bheaders\s*\(|x-forwarded|get\(\s*['"]host['"]/i.test(src);
const usesAppOrigin = /appOrigin\(\)/.test(src) && /redirectTo:\s*`\$\{origin\}\/auth\/callback`/.test(src);
const srcOk = !headerUse && usesAppOrigin;
if (srcOk) pass += 1; else fail += 1;
log(`[A-S-12] app/login/actions.ts: 요청 헤더 사용=${headerUse}, redirectTo가 appOrigin()으로 만들어짐=${usesAppOrigin}  → ${srcOk ? '통과' : '실패'}`);

log('');
log(`합계: 통과 ${pass}, 실패 ${fail}, 실행 못 함 0`);
process.exitCode = fail > 0 ? 1 : 0;

// A-S-05 (H-28) 함수 단위 시험: 앱의 lib/safe-next.ts를 그대로 불러 실행함
// - /auth/callback은 code가 없으면 next를 보기 전에 /login으로 보내므로, code 없는 요청만으로는 이 검사를 시험할 수 없음 (E-02)
// - 입력마다 「callback이 실제로 보낼 곳」(new URL(결과, 앱 주소))이 앱 주소 안인지 봄
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-safe-next-path.txt (저장소 밖)에 똑같이 씀. 비밀 값을 읽지 않음
// 실행: node tests/unit/safe-next-path.mjs   (Node 23.6 이상: .ts를 그대로 불러옴)
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeNextPath } from '../../lib/safe-next.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = 'https://quiz-contest-vert.vercel.app';
const dir = path.resolve(ROOT, '..', 'quiz-evidence', 'runs');
mkdirSync(dir, { recursive: true });
const outFile = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-safe-next-path.txt`);
const log = (line = '') => { console.log(line); appendFileSync(outFile, line + '\n', 'utf8'); };
const git = (cmd) => { try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return '(git 실행 실패)'; } };

log('# safe-next-path (A-S-05, H-28)');
log(`실행 시각(UTC): ${new Date().toISOString()}`);
log(`git log -1 --oneline: ${git('git log -1 --oneline')}`);
log(`작업 트리: ${git('git status --porcelain') ? '커밋하지 않은 변경 있음' : '깨끗함'}`);
log(`앱 주소(기준): ${APP}`);
log(`원문 저장: ${outFile}`);
log('');

// [입력, 앱 안에서 그대로 가야 할 경로(없으면 null = 「/」로 가야 함)]
const CASES = [
  // E-02에서 뚫린 점 경로 꼴
  ['/x/..//example.com', null],
  ['/.//example.com', null],
  ['/%2e//example.com', null],
  ['/x/%2e%2e//example.com', null],
  ['/x/%2E%2E//example.com', null],
  ['/././/example.com', null],
  // 역슬래시
  ['/\\example.com', null],
  ['\\\\example.com', null],
  ['/\\/example.com', null],
  ['/x/..\\/example.com', null],
  // 바깥 주소·스킴
  ['https://example.com', null],
  ['//example.com', null],
  ['///example.com', null],
  ['http://quiz-contest-vert.vercel.app/', null],
  ['https://quiz-contest-vert.vercel.app@example.com/', null],
  ['https://quiz-contest-vert.vercel.app.example.com/', null],
  ['javascript:alert(1)', null],
  ['data:text/html,x', null],
  // 공백·제어 문자(URL이 지우거나 무시함)
  [' //example.com', null],
  ['\t//example.com', null],
  ['/\t/example.com', null],
  ['/\n/example.com', null],
  // 빈 값
  ['', null],
  [null, null],
  // 앱 안 경로는 그대로
  ['/', '/'],
  ['/contests/1', '/contests/1'],
  ['/contests/1?tab=board', '/contests/1?tab=board'],
  ['/x/../contests/1', '/contests/1'],
];

let pass = 0;
let fail = 0;
for (const [input, keep] of CASES) {
  const result = safeNextPath(input, APP);
  const dest = new URL(result, APP);
  const ok = dest.origin === APP && (keep === null ? result === '/' : result === keep);
  if (ok) pass += 1; else fail += 1;
  log(`[A-S-05] next=${JSON.stringify(input)}  → 결과 ${JSON.stringify(result)}  → callback이 보낼 곳 ${dest.href}  기대: ${keep === null ? '앱 주소 /' : `앱 안 ${keep}`}  → ${ok ? '통과' : '실패'}`);
}
log('');
log(`합계: 통과 ${pass}, 실패 ${fail}, 실행 못 함 0`);
process.exitCode = fail > 0 ? 1 : 0;

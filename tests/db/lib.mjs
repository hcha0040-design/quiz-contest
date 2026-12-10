// ① DB 직접 요청 시험의 공용 코드 (TEST-PLAN 0.1, 0.2)
// - 값은 .env.local에서만 읽음. 비밀번호·토큰은 출력하지 않음 (PLAN P-Q3) 〔3.2절 3번〕
// - --anon-only: .env.local을 읽지 않고 환경 변수의 URL·publishable 키만으로 외부인 시험만 함(클로드가 실행하는 부분)
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-<이름>.txt (저장소 밖) 에 똑같이 씀
import { execSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ANON_ONLY = process.argv.includes('--anon-only');

if (!ANON_ONLY && existsSync(path.join(ROOT, '.env.local'))) {
  process.loadEnvFile(path.join(ROOT, '.env.local'));
}

export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
export const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
if (!SUPABASE_URL || !PUBLISHABLE_KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY가 필요합니다 (.env.local 또는 환경 변수)');
  process.exit(2);
}

export const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

// 채점용 계정 5개 〔4.2절 1번〕. 비밀번호는 .env.local의 이름으로만 가리킴
export const ACCOUNTS = {
  S1: { email: 'haewoong150+setter1@gmail.com', pwEnv: 'QZ_PW_SETTER1', name: '출제자1', role: 'setter' },
  S2: { email: 'haewoong150+setter2@gmail.com', pwEnv: 'QZ_PW_SETTER2', name: '출제자2', role: 'setter' },
  P1: { email: 'haewoong150+player1@gmail.com', pwEnv: 'QZ_PW_PLAYER1', name: '응시자1', role: 'player' },
  P2: { email: 'haewoong150+player2@gmail.com', pwEnv: 'QZ_PW_PLAYER2', name: '응시자2', role: 'player' },
  P3: { email: 'haewoong150+player3@gmail.com', pwEnv: 'QZ_PW_PLAYER3', name: '응시자3', role: 'player' },
};

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
let outFile = null;
const counts = { pass: 0, fail: 0, skip: 0 };

export function log(line = '') {
  console.log(line);
  if (outFile) appendFileSync(outFile, line + '\n', 'utf8');
}

// 맨 앞: 실행 시각, 커밋, 작업 트리 상태, 마지막 마이그레이션 파일 (TEST-PLAN 0.2, 고치기 전 상태 증명)
export function header(name) {
  const dir = path.resolve(ROOT, '..', 'quiz-evidence', 'runs');
  mkdirSync(dir, { recursive: true });
  outFile = path.join(dir, `${stamp}-${name}.txt`);
  const git = (cmd) => {
    try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return '(git 실행 실패)'; }
  };
  const dirty = git('git status --porcelain');
  const migrations = readdirSync(path.join(ROOT, 'db', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  log(`# ${name}`);
  log(`실행 시각(UTC): ${new Date().toISOString()}`);
  log(`git log -1 --oneline: ${git('git log -1 --oneline')}`);
  log(`작업 트리: ${dirty ? '커밋하지 않은 변경 있음' : '깨끗함'}`);
  log(`로컬 마지막 마이그레이션 파일: ${migrations.at(-1) ?? '(없음)'}`);
  log(`대상: ${SUPABASE_URL}`);
  log(`모드: ${ANON_ONLY ? '--anon-only (외부인 시험만, .env.local 읽지 않음)' : '전체'}`);
  log(`원문 저장: ${outFile}`);
  log('');
}

// 요청. 토큰이 든 헤더는 찍지 않음
export async function req(method, p, { token = null, body, headers = {} } = {}) {
  const h = { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(SUPABASE_URL + p, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* 본문이 JSON이 아님 */ }
  return { status: res.status, ok: res.ok, text, json };
}

// 한 시험에 한 줄: [ID] 누가  방법 경로 → 상태 원문  기대: … → 통과/실패
export function check(id, who, method, p, res, expectLabel, passed, { hideBody = false } = {}) {
  const body = hideBody ? '(본문은 찍지 않음: 토큰이 들어 있음)' : res.text;
  const verdict = passed ? '통과' : '실패';
  counts[passed ? 'pass' : 'fail'] += 1;
  log(`[${id}] ${who}  ${method} ${p}  → ${res.status} ${body}  기대: ${expectLabel}  → ${verdict}`);
}

export function skip(id, who, why) {
  counts.skip += 1;
  log(`[${id}] ${who}  실행 못 함: ${why}`);
}

export function footer() {
  log('');
  log(`합계: 통과 ${counts.pass}, 실패 ${counts.fail}, 실행 못 함 ${counts.skip}`);
  process.exitCode = counts.fail > 0 ? 1 : 0;
}

// 거부 판정: 권한 없음(42501)
export const is42501 = (r) => !r.ok && r.json?.code === '42501';

// 비밀번호로 로그인해 토큰을 받음. 토큰은 메모리에만 둠 (TEST-PLAN 0.1)
export async function login(alias) {
  const a = ACCOUNTS[alias];
  const pw = process.env[a.pwEnv];
  if (ANON_ONLY || !pw) return { skipped: true, why: ANON_ONLY ? '--anon-only' : `.env.local에 ${a.pwEnv}가 없음` };
  const res = await req('POST', '/auth/v1/token?grant_type=password', { body: { email: a.email, password: pw } });
  return { skipped: false, res, token: res.json?.access_token ?? null, userId: res.json?.user?.id ?? null };
}

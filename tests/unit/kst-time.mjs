// 한국 시각 읽기·표시 단위 시험 (R-14, R-11, DESIGN 6.2·6.3, PLAN ④ 「tests/에 형식별 단위 시험」)
// - 앱의 lib/time.ts를 그대로 불러 실행함. 비밀 값을 읽지 않음
// - 이 시험이 도는 컴퓨터의 시간대와 관계없이 같은 결과가 나와야 함(Vercel은 UTC). 그래서 TZ를 바꿔 한 번 더 돌림
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-kst-time.txt (저장소 밖)에 똑같이 씀
// 실행: node tests/unit/kst-time.mjs   (Node 23.6 이상: .ts를 그대로 불러옴)
import { execSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseKstInput, formatKst, toKstInputValue, BAD_TIME } from '../../lib/time.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const child = process.env.QZ_KST_CHILD === '1';
const dir = path.resolve(ROOT, '..', 'quiz-evidence', 'runs');
mkdirSync(dir, { recursive: true });
const outFile = process.env.QZ_KST_OUT || path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-kst-time.txt`);
const log = (line = '') => { console.log(line); appendFileSync(outFile, line + '\n', 'utf8'); };
const git = (cmd) => { try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return '(git 실행 실패)'; } };

if (!child) {
  log('# kst-time (R-14, R-11, DESIGN 6.2·6.3)');
  log(`실행 시각(UTC): ${new Date().toISOString()}`);
  log(`git log -1 --oneline: ${git('git log -1 --oneline')}`);
  log(`작업 트리: ${git('git status --porcelain') ? '커밋하지 않은 변경 있음' : '깨끗함'}`);
  log(`원문 저장: ${outFile}`);
}
log('');
log(`## 이 프로세스의 시간대: TZ=${process.env.TZ ?? '(정하지 않음)'}, getTimezoneOffset()=${new Date().getTimezoneOffset()}분`);

let pass = 0;
let fail = 0;
const check = (id, label, got, want) => {
  const ok = got === want;
  if (ok) pass += 1; else fail += 1;
  log(`[${id}] ${label}  → ${JSON.stringify(got)}  기대 ${JSON.stringify(want)}  → ${ok ? '통과' : '실패'}`);
};
const iso = (t) => { const r = parseKstInput(t); return r.ok ? r.iso : r.error; };
const utc = (t) => { const r = parseKstInput(t); return r.ok ? new Date(r.iso).toISOString() : r.error; };

// 1. 형식별 읽기 (DESIGN 6.2 표)
check('KST-01', 'datetime-local 값 2026-12-15T09:00', iso('2026-12-15T09:00'), '2026-12-15T09:00:00+09:00');
check('KST-02', '같은 값의 UTC (한국 09:00 = UTC 00:00)', utc('2026-12-15T09:00'), '2026-12-15T00:00:00.000Z');
check('KST-03', '초까지 있는 값 2026-12-15T09:00:30', iso('2026-12-15T09:00:30'), '2026-12-15T09:00:30+09:00');
check('KST-04', '오프셋이 있는 값 +09:00', iso('2026-12-15T09:00:00+09:00'), '2026-12-15T09:00:00+09:00');
check('KST-05', '오프셋 +00:00은 그대로 따름(UTC 09:00)', utc('2026-12-15T09:00:00+00:00'), '2026-12-15T09:00:00.000Z');
check('KST-06', '오프셋 Z도 그대로 따름', utc('2026-12-15T09:00:00Z'), '2026-12-15T09:00:00.000Z');
check('KST-07', '앞뒤 공백은 정리', iso('  2026-12-15T09:00  '), '2026-12-15T09:00:00+09:00');
check('KST-08', '자정 넘김: 한국 2026-12-15 00:30 = UTC 12-14 15:30', utc('2026-12-15T00:30'), '2026-12-14T15:30:00.000Z');
check('KST-09', '윤년 2028-02-29', iso('2028-02-29T10:00'), '2028-02-29T10:00:00+09:00');

// 2. 막는 형식 (DESIGN 6.2 「그 밖」)
for (const [label, t] of [
  ['한국어 글 「12/15 9시」', '12/15 9시'],
  ['공백으로 나눈 값 「2026-12-15 09:00」', '2026-12-15 09:00'],
  ['날짜만', '2026-12-15'],
  ['빈 값', ''],
  ['null', null],
  ['달력에 없는 날 2026-02-30', '2026-02-30T09:00'],
  ['윤년 아닌 해 2026-02-29', '2026-02-29T09:00'],
  ['13월', '2026-13-01T09:00'],
  ['24시', '2026-12-15T24:00'],
  ['60분', '2026-12-15T09:60'],
  ['초 60', '2026-12-15T09:00:60'],
  ['오프셋 +25:00', '2026-12-15T09:00:00+25:00'],
  ['오프셋 콜론 없음 +0900', '2026-12-15T09:00:00+0900'],
  ['소수 초', '2026-12-15T09:00:00.5'],
  ['SQL 글 섞음', "2026-12-15T09:00'; drop table qz_contests;--"],
]) check('KST-10', `막음: ${label}`, iso(t), BAD_TIME);

// 3. 표시 (DESIGN 6.3)
check('KST-11', 'formatKst(UTC 00:00) → 한국 09:00', formatKst('2026-12-15T00:00:00.000Z'), '2026-12-15 09:00 KST');
check('KST-12', 'formatKst(UTC 15:30) → 다음 날 00:30', formatKst('2026-12-14T15:30:00Z'), '2026-12-15 00:30 KST');
check('KST-13', '읽고 다시 보이면 입력한 한국 시각 그대로', formatKst(iso('2026-12-15T09:05')), '2026-12-15 09:05 KST');
check('KST-14', 'toKstInputValue(UTC 00:00) → datetime-local 한국 값', toKstInputValue(new Date('2026-12-15T00:00:00Z')), '2026-12-15T09:00');
check('KST-15', 'toKstInputValue → parseKstInput 왕복이 같은 순간', utc(toKstInputValue(new Date('2026-12-15T03:07:00Z'))), '2026-12-15T03:07:00.000Z');
check('KST-16', '연도 0000(datetime-local) → 막힘', iso('0000-01-01T09:00'), BAD_TIME);
check('KST-17', '연도 0000(+09:00 글) → 막힘', iso('0000-01-01T09:00:00+09:00'), BAD_TIME);
check('KST-18', '연도 0001은 형식으로는 받음(시각 판정은 DB)', parseKstInput('0001-01-01T09:00').ok, true);

log('');
log(`소계(TZ=${process.env.TZ ?? '(정하지 않음)'}): 통과 ${pass}, 실패 ${fail}`);

if (!child) {
  // 컴퓨터 시간대가 달라도 같은 결과인지 UTC와 미국 시간대로 다시 돌림
  let childFail = 0;
  for (const tz of ['UTC', 'America/Los_Angeles']) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
      env: { ...process.env, TZ: tz, QZ_KST_CHILD: '1', QZ_KST_OUT: outFile },
      encoding: 'utf8',
    });
    process.stdout.write(r.stdout);
    if (r.status !== 0) childFail += 1;
  }
  log('');
  log(`합계: 이 프로세스 통과 ${pass}·실패 ${fail}, 다른 시간대 실행 중 실패한 것 ${childFail}개(0이어야 함)`);
  process.exitCode = fail > 0 || childFail > 0 ? 1 : 0;
} else {
  process.exitCode = fail > 0 ? 1 : 0;
}

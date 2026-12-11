// 후보 모델을 1번씩 실제로 불러 걸린 시간과 형식 검사 결과를 봄 (DESIGN 7.1, 7.3 「두 모델로 자료 2만 자·초안 5개를 실제로 불러 걸린 시간을 재고 기록함」)
// - 앱의 lib/ai.ts(generateDrafts, parseDraftContent)를 그대로 씀. 모델마다 대체 모델 없이 1번만 부름
// - 키는 .env.local의 OPENROUTER_API_KEY에서만 읽고 출력하지 않음 (CLAUDE.md 3장)
// - 자료는 배포 앱 시험과 같은 가상의 섬 자료 19,655자 (실제 사람·장소 아님)
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-ai-models.txt (저장소 밖)에 똑같이 씀
// 실행: node --conditions=react-server --env-file=.env.local tests/ai-models.mjs <모델1> <모델2> …
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDrafts } from '../lib/ai.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(ROOT, '..', 'quiz-evidence', 'runs');
mkdirSync(dir, { recursive: true });
const outFile = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-ai-models.txt`);
const log = (line = '') => { console.log(line); appendFileSync(outFile, line + '\n', 'utf8'); };
const git = (cmd) => { try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return '(git 실행 실패)'; } };

function sourceText() {
  const names = ['가람', '나린', '다솜', '라온', '마루', '바다', '사랑', '아라', '자람', '차오', '카이', '타래', '파랑', '하늬'];
  const sfx = ['섬', '도', '암', '곶'];
  const colors = ['붉은', '푸른', '흰', '검은', '노란'];
  const out = [];
  let i = 0, tot = 0;
  for (;;) {
    const n = `${names[i % 14]}${sfx[Math.floor(i / 14) % 4]}${Math.floor(i / 56) + 1}`;
    const p = `${n}은 가상의 바다 한가운데에 있는 섬으로, 면적은 ${3 + (i * 37) % 290}제곱킬로미터이다. `
      + `이 섬에는 ${1700 + (i * 13) % 300}년에 처음 등대가 세워졌고, 지금 사는 사람은 ${40 + (i * 211) % 9000}명이다. `
      + `${n}의 해안에는 ${colors[i % 5]} 모래가 깔려 있으며, 봄마다 철새가 ${10 + (i % 40)}일 동안 머문다. `;
    if (tot + p.length > 19500) break;
    out.push(p); tot += p.length; i++;
  }
  out.push('이 자료에 나오는 섬 가운데 가장 넓은 섬은 면적을 기준으로 정한다.');
  return out.join('\n');
}

const models = process.argv.slice(2);
const apiKey = process.env.OPENROUTER_API_KEY;
const source = sourceText();

log('# ai-models (후보 모델 1번씩)');
log(`실행 시각(UTC): ${new Date().toISOString()}`);
log(`git log -1 --oneline: ${git('git log -1 --oneline')}`);
log(`작업 트리: ${git('git status --porcelain') ? '커밋하지 않은 변경 있음' : '깨끗함'}`);
log(`키: ${apiKey ? '있음(값은 출력하지 않음)' : '없음'} / 자료 ${source.length}자 / 모델 ${models.join(', ') || '(없음)'}`);
log('');

if (!apiKey || models.length === 0) {
  log('키나 모델이 없어 부르지 않음');
  process.exitCode = 1;
} else {
  for (const model of models) {
    const lines = [];
    const o = await generateDrafts(source, Date.now(), { apiKey, primary: model }, {
      fetch: (...a) => fetch(...a),
      now: () => Date.now(),
      log: (l) => lines.push(l),
    });
    const c = o.calls[0];
    log(`${model}: ${c?.ms ?? '-'}ms, ${o.ok ? `형식 통과 문항 ${o.questions.length}개(버림 ${o.dropped})` : `실패(${o.reason})`}`);
    for (const l of lines) log(`  ${l}`);
  }
}

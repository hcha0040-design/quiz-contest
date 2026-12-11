// AI 초안 단위 시험 (DESIGN 7.2·7.3, PLAN ⑥ 끝 확인 「실패 경로」) 〔2.5절 2번〕 (R-24)
// - 앱의 lib/ai.ts를 그대로 불러 실행함. OpenRouter를 부르지 않고 가짜 fetch를 넣음
// - 키는 가짜 글(「시험-키」)만 씀. .env.local이나 환경 변수를 읽지 않음
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-ai-draft.txt (저장소 밖)에 똑같이 씀
// 실행: node --conditions=react-server tests/unit/ai-draft.mjs
//   (lib/ai.ts의 import 'server-only'가 react-server 조건에서만 빈 모듈이 되므로 이 옵션이 필요함)
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDraftContent, generateDrafts } from '../../lib/ai.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = path.resolve(ROOT, '..', 'quiz-evidence', 'runs');
mkdirSync(dir, { recursive: true });
const outFile = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-ai-draft.txt`);
const log = (line = '') => { console.log(line); appendFileSync(outFile, line + '\n', 'utf8'); };
const git = (cmd) => { try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return '(git 실행 실패)'; } };

log('# ai-draft 단위 시험 (DESIGN 7.2·7.3)');
log(`실행 시각(UTC): ${new Date().toISOString()}`);
log(`git log -1 --oneline: ${git('git log -1 --oneline')}`);
log(`작업 트리: ${git('git status --porcelain') ? '커밋하지 않은 변경 있음' : '깨끗함'}`);
log(`원문 저장: ${outFile}`);
log('');

let pass = 0, fail = 0;
function check(id, name, cond, detail) {
  if (cond) pass++; else fail++;
  log(`${cond ? '통과' : '실패'} ${id} ${name} | ${detail}`);
}

// ---------- 1. 형식 검사 ----------
const Q = (o = {}) => ({ body: '가장 큰 섬은?', choices: ['가', '나', '다', '라'], correct_choice: 2, criterion: '면적', evidence: '그린란드는 가장 큰 섬이다.', ...o });
const J = (o) => JSON.stringify(o);
const P = (s) => parseDraftContent(s);
const show = (r) => (r.ok ? `ok 문항 ${r.questions.length}개, 버림 ${r.dropped}` : `실패(${r.reason})`);

let r;
r = P(J({ questions: [Q(), Q(), Q(), Q(), Q()] }));
check('F-01', '정상 5개', r.ok && r.questions.length === 5 && r.dropped === 0, show(r));
r = P('```json\n' + J({ questions: [Q()] }) + '\n```');
check('F-02', '``` 울타리를 뗌', r.ok && r.questions.length === 1, show(r));
r = P('다음은 문항입니다.\n```json\n' + J({ questions: [Q(), Q()] }) + '\n```\n도움이 되었길 바랍니다.');
check('F-03', 'JSON 앞뒤에 설명 글 → 첫 { 부터 마지막 } 까지 읽음', r.ok && r.questions.length === 2, show(r));
r = P('만들 수 없습니다.');
check('F-03a', '{ } 가 없음 → 실패', !r.ok, show(r));
r = P(J({ questions: [Q()] }) + ' 참고 {끝}');
check('F-03b', '뒤 설명 글에 } 가 있어 JSON이 깨짐 → 실패', !r.ok, show(r));
r = P(J([Q()]));
check('F-04', '맨 위가 배열 → 실패', !r.ok, show(r));
r = P(J({ questions: [] }));
check('F-05', 'questions 0개 → 실패', !r.ok, show(r));
r = P(J({ questions: [Q(), Q(), Q(), Q(), Q(), Q()] }));
check('F-06', 'questions 6개 → 실패', !r.ok, show(r));
r = P(J({ items: [Q()] }));
check('F-07', 'questions 키 없음 → 실패', !r.ok, show(r));
r = P(undefined);
check('F-08', 'content 없음 → 실패', !r.ok, show(r));

// 문항 일부 틀림: 틀린 문항만 버림
const bad = [
  ['본문 빈 글', Q({ body: '' })],
  ['본문 공백·줄바꿈만', Q({ body: ' \n\t ' })],
  ['본문 숫자', Q({ body: 3 })],
  ['선택지 3개', Q({ choices: ['가', '나', '다'] })],
  ['선택지 5개', Q({ choices: ['가', '나', '다', '라', '마'] })],
  ['선택지에 숫자', Q({ choices: ['가', '나', '다', 4] })],
  ['선택지 빈 글', Q({ choices: ['가', '나', '다', '  '] })],
  ['선택지 중복', Q({ choices: ['가', '나', '가', '라'] })],
  ['선택지 앞뒤 공백만 다른 중복', Q({ choices: ['가', '나', ' 가 ', '라'] })],
  ['정답 0', Q({ correct_choice: 0 })],
  ['정답 5', Q({ correct_choice: 5 })],
  ['정답 2.5', Q({ correct_choice: 2.5 })],
  ['정답 글 "2"', Q({ correct_choice: '2' })],
  ['판단 기준 숫자', Q({ criterion: 1 })],
  ['근거 배열', Q({ evidence: ['a'] })],
  ['근거 빈 글', Q({ evidence: ' \n ' })],
  ['근거 없음', Q({ evidence: undefined })],
  ['문항이 글', '문항'],
];
for (const [i, [name, q]] of bad.entries()) {
  r = P(J({ questions: [Q(), q] }));
  check(`F-B${String(i + 1).padStart(2, '0')}`, `문항 일부 틀림(${name}) → 그 문항만 버림`, r.ok && r.questions.length === 1 && r.dropped === 1, show(r));
}
r = P(J({ questions: [Q({ body: '' }), Q({ correct_choice: 9 })] }));
check('F-22', '모든 문항 틀림 → 실패(쓸 수 있는 문항 0개)', !r.ok, show(r));
r = P(J({ questions: [Q({ criterion: undefined }), Q({ criterion: null })] }));
check('F-23', '판단 기준 없음 → 빈 글로 둠', r.ok && r.questions.length === 2 && r.questions.every((q) => q.criterion === ''), show(r));

// ---------- 2. 호출과 다시 시도 ----------
const KEY = '시험-키';
const SOURCE = '시험자료-본문-이-글이-로그에-나오면-안-됨';
const okBody = (n = 5) => ({ choices: [{ message: { content: J({ questions: Array.from({ length: n }, () => Q()) }) } }] });
const badBody = { choices: [{ message: { content: '죄송합니다. 만들 수 없습니다.' } }] };
const resp = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// fake: 호출마다 할 일 목록. now는 가짜 시계(advance로 시간을 옮김) 또는 실제 시계
function makeDeps(steps, { realClock = false } = {}) {
  let t = 1_000_000;
  const calls = [];
  const logs = [];
  const deps = {
    now: () => (realClock ? Date.now() : t),
    log: (line) => logs.push(line),
    fetch: async (url, init) => {
      const step = steps[calls.length];
      calls.push({ url, init, body: JSON.parse(init.body) });
      if (!step) throw new Error('예상하지 않은 호출');
      if (step.advance) t += step.advance;
      if (step.hang) {
        return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
      }
      if (step.throw) throw new TypeError('fetch failed');
      return resp(step.status ?? 200, step.body);
    },
  };
  return { deps, calls, logs, start: () => (realClock ? Date.now() : t) };
}
const ENV = { apiKey: KEY, primary: 'primary/model', fallback: 'fallback/model' };
const outShow = (o, calls) => `${o.ok ? `ok 문항 ${o.questions.length}개` : `실패(${o.reason})`}, 호출 ${calls.length}번 [${calls.map((c) => c.body.model).join(', ')}]`;

{
  const f = makeDeps([]);
  const o = await generateDrafts(SOURCE, f.start(), { ...ENV, apiKey: undefined }, f.deps);
  check('C-01', '키 환경 변수 없음 → 부르지 않고 실패', !o.ok && f.calls.length === 0, outShow(o, f.calls));
}
{
  const f = makeDeps([]);
  const o = await generateDrafts(SOURCE, f.start(), { ...ENV, primary: '' }, f.deps);
  check('C-02', '기본 모델 환경 변수 없음 → 부르지 않고 실패', !o.ok && f.calls.length === 0, outShow(o, f.calls));
}
{
  const f = makeDeps([{ body: okBody(5) }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  const b = f.calls[0]?.body ?? {};
  const h = f.calls[0]?.init.headers ?? {};
  check('C-03', '기본 모델 성공 → 1번만 부름', o.ok && o.questions.length === 5 && f.calls.length === 1, outShow(o, f.calls));
  check('C-04', '요청 모양: 주소, max_tokens 2000, 추론 끔, response_format 없음, 자료가 user 메시지에',
    f.calls[0]?.url === 'https://openrouter.ai/api/v1/chat/completions' && b.max_tokens === 2000 && b.reasoning?.effort === 'none'
      && !('response_format' in b) && b.messages?.[1]?.content.includes(SOURCE) && h.Authorization === `Bearer ${KEY}`,
    `url=${f.calls[0]?.url} max_tokens=${b.max_tokens} reasoning=${JSON.stringify(b.reasoning)} response_format=${'response_format' in b} Authorization=${h.Authorization === `Bearer ${KEY}` ? '가짜 키와 같음' : '다름'}`);
}
{
  const f = makeDeps([{ status: 429, body: { error: 'rate' } }, { body: okBody(3) }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  check('C-05', '기본 모델 HTTP 429 → 대체 모델 1번 → 성공', o.ok && o.questions.length === 3 && f.calls.length === 2 && f.calls[1].body.model === 'fallback/model', outShow(o, f.calls));
}
{
  const f = makeDeps([{ status: 502, body: {} }, { status: 503, body: {} }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  check('C-06', '두 모델 모두 5xx → 실패, 3번째 호출 없음', !o.ok && f.calls.length === 2, outShow(o, f.calls));
}
{
  const f = makeDeps([{ body: badBody }, { body: badBody }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  check('C-07', '두 모델 모두 형식이 틀림 → 실패', !o.ok && f.calls.length === 2, outShow(o, f.calls));
}
{
  const f = makeDeps([{ body: badBody }, { body: okBody(2) }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  check('C-08', '기본 모델 형식 틀림 → 대체 모델 성공 (DQ-13)', o.ok && o.questions.length === 2 && f.calls.length === 2, outShow(o, f.calls));
}
{
  const f = makeDeps([{ throw: true }]);
  const o = await generateDrafts(SOURCE, f.start(), { ...ENV, fallback: undefined }, f.deps);
  check('C-09', '네트워크 오류, 대체 모델 환경 변수 없음 → 다시 부르지 않고 실패', !o.ok && f.calls.length === 1, outShow(o, f.calls));
}
{
  // 1번째 호출에 49초가 걸려 마감(55초)까지 3초(저장 몫)를 빼면 3초 → 5초보다 짧아 다시 부르지 않음
  const f = makeDeps([{ advance: 49_000, status: 500, body: {} }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  check('C-10', '마감까지 남은 시간이 5초보다 짧음 → 다시 부르지 않음', !o.ok && f.calls.length === 1, outShow(o, f.calls));
}
{
  // 1번째 호출에 25초가 걸린 뒤에도 27초가 남음 → 다시 부름
  const f = makeDeps([{ advance: 25_000, status: 500, body: {} }, { body: okBody(1) }]);
  const o = await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  check('C-11', '1번째가 25초 걸려도 남은 시간이 충분 → 대체 모델 부름', o.ok && f.calls.length === 2, outShow(o, f.calls));
}
{
  // 시간 초과(실제 시계): 마감을 당겨 1번째 호출의 제한이 0.4초가 되게 함. 응답이 오지 않으면 끊고 실패
  const f = makeDeps([{ hang: true }], { realClock: true });
  const startedAt = Date.now() - (55_000 - 3_000 - 400);
  const t0 = Date.now();
  const o = await generateDrafts(SOURCE, startedAt, ENV, f.deps);
  const ms = Date.now() - t0;
  check('C-12', '응답이 오지 않음 → 시간 제한에서 끊고 실패(남은 시간이 없어 다시 부르지 않음)',
    !o.ok && o.reason.includes('시간 초과') && f.calls.length === 1 && ms < 2000, `${outShow(o, f.calls)}, 걸린 시간 ${ms}ms`);
}
{
  // 모든 시험의 서버 로그 줄에 키·자료가 없는지
  const f = makeDeps([{ status: 500, body: {} }, { body: badBody }]);
  await generateDrafts(SOURCE, f.start(), ENV, f.deps);
  const all = f.logs.join('\n');
  check('C-13', '서버 로그에 키와 자료 전문이 없음', f.logs.length > 0 && !all.includes(KEY) && !all.includes(SOURCE), `로그 ${f.logs.length}줄: ${f.logs.join(' / ')}`);
}

log('');
log(`합계: 통과 ${pass}, 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;

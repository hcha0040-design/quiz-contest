// ⑦ 함수 안의 검사(TEST-PLAN 2.3 A-F-*)와 대회가 있어야 뜻이 있는 테이블 읽기(2.1 A-T-06·08·09·11·14)
// 실행: 사용자 node tests/db/function-checks.mjs  (채점용 계정 5개의 비밀번호를 .env.local에서 읽음, 약 12분)
// - 시험용 대회(TEST-PLAN 0.3)를 이 스크립트가 만들고, 시각은 옮기지 않고 실제로 기다림(0.4 방법 3과 같음)
//   시작 직후 시험 → 5분 지난 뒤(SR-04·SB-05) → 종료 뒤(SB-06·STA-03) → 정답 공개 뒤(MA-03·LB-01·LB-02)
// - 「거부」 = 함수의 「막힘」(P0001, 메시지가 「막힘」으로 시작) 또는 외부인의 42501. 거부마다 뒤따르는 조회로 DB가 바뀌지 않았음을 봄
// - 출력은 화면과 ../quiz-evidence/runs/<시각>-function-checks.txt. 토큰·비밀번호는 찍지 않음
import {
  ACCOUNTS, ANON_ONLY, check, footer, header, is42501, log, login, req, skip,
} from './lib.mjs';

header('function-checks');

if (ANON_ONLY) {
  skip('A-F', 'AN', '--anon-only로는 실행할 수 없음(채점용 계정 5개가 필요함)');
  footer();
  process.exit();
}

// ---- 도우미 ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kst = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().replace('T', ' ').slice(0, 19) + ' KST';
const blocked = (r) => !r.ok && r.json?.code === 'P0001' && String(r.json?.message ?? '').startsWith('막힘');
const notFound = (r) => r.status === 404 && r.json?.code === 'PGRST202';
const rpc = (name, args, token) => req('POST', `/rest/v1/rpc/${name}`, { token, body: args });
const get = (p, token) => req('GET', p, { token });
const rows = (r) => (Array.isArray(r.json) ? r.json : []);
// 객체 안 어디에든 그 키가 있는지
const hasKey = (v, keys) => {
  if (Array.isArray(v)) return v.some((x) => hasKey(x, keys));
  if (v && typeof v === 'object') return Object.keys(v).some((k) => keys.includes(k) || hasKey(v[k], keys));
  return false;
};
async function sleepUntil(t, why) {
  const ms = t - Date.now();
  if (ms > 0) {
    log(`… ${why}: ${kst(new Date(t))}까지 ${Math.ceil(ms / 1000)}초 기다림`);
    await sleep(ms);
  }
  await relogin(why);
}
// 거부 판정 + 뒤따르는 조회가 그대로인지
async function expectBlocked(id, who, name, args, token, snapFn, label = '거부 막힘(P0001), DB 그대로') {
  const before = snapFn ? await snapFn() : null;
  const r = await rpc(name, args, token);
  const after = snapFn ? await snapFn() : null;
  const same = !snapFn || before === after;
  const ok = (token ? blocked(r) : is42501(r)) && same;
  const res = snapFn ? { ...r, text: `${r.text}  [뒤따른 조회 ${same ? '그대로' : `바뀜: ${before} → ${after}`}]` } : r;
  check(id, who, 'POST', `/rest/v1/rpc/${name}`, res, label, ok);
  return r;
}

// ---- 로그인 ----
const T = {};
const U = {};
for (const alias of Object.keys(ACCOUNTS)) {
  const l = await login(alias);
  if (l.skipped || !l.token) {
    if (l.skipped) skip('LOGIN', alias, l.why);
    else check('LOGIN', alias, 'POST', '/auth/v1/token?grant_type=password', { ...l.res, text: '(본문은 찍지 않음)' }, '200, 토큰 받음', false);
    footer();
    process.exit();
  }
  T[alias] = l.token;
  U[alias] = l.userId;
  log(`[LOGIN] ${alias}  → ${l.res.status} (본문은 찍지 않음: 토큰이 들어 있음)`);
}
let { S1, S2, P1, P2, P3 } = T;
// 기다린 뒤에는 다시 로그인함: 토큰은 1시간이면 만료되고, 기다리는 동안 PC가 잠들면 그 시간을 넘길 수 있음(E-13 실행에서 MA-03·STA-03이 401 JWT expired)
async function relogin(why) {
  for (const alias of Object.keys(ACCOUNTS)) {
    const l = await login(alias);
    if (!l.token) {
      check('LOGIN', alias, 'POST', '/auth/v1/token?grant_type=password', { ...l.res, text: '(본문은 찍지 않음)' }, '200, 토큰 받음', false);
      footer();
      process.exit();
    }
    T[alias] = l.token;
  }
  ({ S1, S2, P1, P2, P3 } = T);
  log(`[LOGIN] 5개 계정 다시 로그인 (${why}, ${kst()})`);
}

// ---- 시험용 대회 만들기 (TEST-PLAN 0.3) ----
const tag = kst().slice(5, 16);
const SOURCE = [
  '시험 자료입니다.',
  '첫째 문장은 사과에 관한 것입니다.',
  '둘째 문장은 바나나에 관한 것입니다.',
  '셋째 문장은 포도에 관한 것입니다.',
  '넷째 문장은 귤에 관한 것입니다.',
].join(' ');
const GOOD = (n) => ({
  p_body: `[시험] 문항 ${n}: 자료의 첫째 문장은 무엇에 관한 것인가?`,
  p_choices: ['사과', '바나나', '포도', '귤'],
  p_correct_choice: 1,
  p_criterion: '',
  p_evidence: '첫째 문장은 사과에 관한 것입니다.',
  p_evidence_source: '시험 자료 1문단',
  p_origin: 'manual',
});

async function must(what, r) {
  if (!r.ok) {
    log(`[준비 실패] ${what} → ${r.status} ${r.text}`);
    footer();
    process.exit(1);
  }
  return r.json;
}
async function makeContest(token, alias, title, startsAt, endsAt, { source = true, approved = 0, drafts = 0 } = {}) {
  const id = await must(`${title} 개최`, await rpc('qz_create_contest', { p_title: title, p_starts_at: startsAt.toISOString(), p_ends_at: endsAt.toISOString() }, token));
  if (source) await must(`${title} 자료`, await rpc('qz_save_source', { p_contest_id: id, p_text: SOURCE }, token));
  const approvedIds = [];
  const draftIds = [];
  for (let i = 1; i <= approved + drafts; i += 1) {
    const q = await must(`${title} 문항 ${i}`, await rpc('qz_add_question', { p_contest_id: id, ...GOOD(i) }, token));
    if (i <= approved) {
      await must(`${title} 승인 ${i}`, await rpc('qz_approve_question', { p_question_id: q }, token));
      approvedIds.push(q);
    } else {
      draftIds.push(q);
    }
  }
  log(`[준비] ${alias} ${title}  id=${id}  시작 ${kst(startsAt)}  종료 ${kst(endsAt)}  승인 ${approved}·초안 ${drafts}${source ? '' : '·자료 없음'}`);
  return { id, approvedIds, draftIds };
}
const minuteCeil = (ms) => new Date(Math.ceil(ms / 60_000) * 60_000);
const H = 3600_000;
const MIN = 60_000;

log('');
log(`## 시험용 대회 만들기 (${kst()})`);
const later20 = minuteCeil(Date.now() + 20 * H);
// CB: 시작 전, 승인 4개 + 규칙을 하나씩만 어기는 초안
const CB = await makeContest(S1, 'S1', `[시험] ⑦ 함수 CB ${tag}`, later20, new Date(later20.getTime() + H), { approved: 4, drafts: 1 });
const draft = async (cid, over) => must('CB 초안', await rpc('qz_add_question', { p_contest_id: cid, ...GOOD(9), ...over }, S1));
const D = {
  ok: CB.draftIds[0],
  ok2: await draft(CB.id, {}),
  superBody: await draft(CB.id, { p_body: '[시험] 자료에서 가장 먼저 나오는 과일은?' }),
  superChoice: await draft(CB.id, { p_choices: ['사과', '바나나', '최고의 포도', '귤'] }),
  noEvid: await draft(CB.id, { p_evidence: '자료에 없는 문장입니다.' }),
  dot: await draft(CB.id, { p_evidence: '.' }),
  noSrc: await draft(CB.id, { p_evidence_source: '' }),
  dup: await draft(CB.id, { p_choices: ['Apple', ' apple ', '포도', '귤'] }),
  empty: await draft(CB.id, { p_choices: ['사과', '', '포도', '귤'] }),
};
// CN: 시작 전, 자료 없음, 초안 1개
const CN = await makeContest(S1, 'S1', `[시험] ⑦ 함수 CN ${tag}`, later20, new Date(later20.getTime() + H), { source: false, drafts: 1 });
// CE: 시작 전, 승인 19개 + 초안 2개 (동시 승인 시험)
const CE = await makeContest(S1, 'S1', `[시험] ⑦ 함수 CE ${tag}`, later20, new Date(later20.getTime() + H), { approved: 19, drafts: 2 });

// 곧 시작하는 대회: 같은 시각 T0에 시작
const T0 = minuteCeil(Date.now() + 50_000);
const CA = await makeContest(S1, 'S1', `[시험] ⑦ 함수 CA ${tag}`, T0, new Date(T0.getTime() + 24 * H), { approved: 5, drafts: 1 });
const CC = await makeContest(S1, 'S1', `[시험] ⑦ 함수 CC ${tag}`, T0, new Date(T0.getTime() + 6 * MIN), { approved: 5 });
const CF = await makeContest(S1, 'S1', `[시험] ⑦ 함수 CF ${tag}`, T0, new Date(T0.getTime() + 6 * MIN), { approved: 4 });
const CL = await makeContest(S2, 'S2', `[시험] ⑦ 함수 CL ${tag}`, T0, new Date(T0.getTime() + 6 * MIN), { approved: 5 });
const t0 = T0.getTime();

// ---- 시작 전 대회(CB·CN·CE)에 대한 시험 ----
log('');
log(`## 시작 전 대회 (${kst()})`);
const contestSnap = (cid) => async () => (await get(`/rest/v1/qz_contests?id=eq.${cid}&select=title,starts_at,ends_at`, null)).text;
const qSnap = (qid) => async () => (await get(`/rest/v1/qz_questions?id=eq.${qid}&select=body,choices,correct_choice,approved`, S1)).text;
const qCount = (cid) => async () => String(rows(await get(`/rest/v1/qz_questions?contest_id=eq.${cid}&select=id`, S1)).length);
const srcSnap = (cid) => async () => (await get(`/rest/v1/qz_contest_sources?contest_id=eq.${cid}&select=source_text`, S1)).text;
const roleSnap = async () => (await get('/rest/v1/qz_profiles?select=role', P1)).text;
const titleCount = (title) => async () => String(rows(await get(`/rest/v1/qz_contests?title=eq.${encodeURIComponent(title)}&select=id`, null)).length);

await expectBlocked('A-F-ROLE-01', 'P1', 'qz_choose_role', { p_role: 'setter', p_display_name: '바꾼이름' }, P1, roleSnap);
skip('A-F-ROLE-02', '(새 깃허브 계정)', '역할이 없는 계정이 필요함. ③에서 되돌리는 트랜잭션으로 실행함(TEST-PLAN 5장 「③ A-F-ROLE-01·02」 행)');

{
  const title = `[시험] ⑦ 함수 막힘 ${tag}`;
  const now = Date.now();
  const s = minuteCeil(now + 2 * H);
  await expectBlocked('A-F-CC-01', 'P1', 'qz_create_contest', { p_title: title, p_starts_at: s.toISOString(), p_ends_at: new Date(s.getTime() + H).toISOString() }, P1, titleCount(title));
  const prevMinute = new Date(Math.floor(now / MIN) * MIN - MIN);
  await expectBlocked('A-F-CC-02', 'S1', 'qz_create_contest', { p_title: title, p_starts_at: prevMinute.toISOString(), p_ends_at: new Date(prevMinute.getTime() + H).toISOString() }, S1, titleCount(title));
  for (const [len, why] of [[6 * MIN - 1000, '5분 59초'], [24 * H + 1000, '24시간 1초'], [-MIN, '종료 < 시작']]) {
    await expectBlocked('A-F-CC-03', `S1 ${why}`, 'qz_create_contest', { p_title: title, p_starts_at: s.toISOString(), p_ends_at: new Date(s.getTime() + len).toISOString() }, S1, titleCount(title));
  }
}

const cbArgs = (over = {}) => ({ p_contest_id: CB.id, p_title: `[시험] ⑦ 함수 CB ${tag}`, p_starts_at: later20.toISOString(), p_ends_at: new Date(later20.getTime() + H).toISOString(), ...over });
await expectBlocked('A-F-UC-01', 'S2', 'qz_update_contest', cbArgs({ p_title: '남이 바꾼 이름' }), S2, contestSnap(CB.id));
await expectBlocked('A-F-UC-04', 'S1', 'qz_update_contest', cbArgs({ p_starts_at: new Date(Date.now() - H).toISOString(), p_ends_at: new Date(Date.now()).toISOString() }), S1, contestSnap(CB.id));
for (const [who, tk] of [['S2', S2], ['P1', P1]]) {
  await expectBlocked('A-F-DC-01', who, 'qz_delete_contest', { p_contest_id: CB.id }, tk, contestSnap(CB.id));
  await expectBlocked('A-F-SS-01', who, 'qz_save_source', { p_contest_id: CB.id, p_text: '남이 바꾼 자료' }, tk, srcSnap(CB.id));
  await expectBlocked('A-F-AQ-01', who, 'qz_add_question', { p_contest_id: CB.id, ...GOOD(1) }, tk, qCount(CB.id));
  await expectBlocked('A-F-AP-01', who, 'qz_approve_question', { p_question_id: D.ok }, tk, qSnap(D.ok));
}
await expectBlocked('A-F-SS-02', 'S1 20,001자', 'qz_save_source', { p_contest_id: CB.id, p_text: '가'.repeat(20001) }, S1, srcSnap(CB.id));
for (const [over, why] of [
  [{ p_choices: ['a', 'b', 'c'] }, '선택지 3개'],
  [{ p_choices: ['a', 'b', 'c', 'd', 'e'] }, '선택지 5개'],
  [{ p_correct_choice: 0 }, '정답 0'],
  [{ p_correct_choice: 5 }, '정답 5'],
]) {
  await expectBlocked('A-F-AQ-03', `S1 ${why}`, 'qz_add_question', { p_contest_id: CB.id, ...GOOD(1), ...over }, S1, qCount(CB.id));
}
{
  const before = Number(await qCount(CB.id)());
  const r = await rpc('qz_add_question', { p_contest_id: CB.id, ...GOOD(1), approved: true }, S1);
  let ok = notFound(r);
  let note = '';
  if (r.ok) {
    const q = rows(await get(`/rest/v1/qz_questions?id=eq.${r.json}&select=approved`, S1))[0];
    ok = q?.approved === false;
    note = `  [새 문항 approved=${q?.approved}]`;
  }
  const after = Number(await qCount(CB.id)());
  check('A-F-AQ-04', 'S1', 'POST', '/rest/v1/rpc/qz_add_question', { ...r, text: `${r.text}${note}  [문항 수 ${before} → ${after}]` },
    '함수를 찾지 못함(404 PGRST202) 또는 초안(approved=false)으로 저장', ok);
}
const cbApproved = CB.approvedIds[0];
await expectBlocked('A-F-UQ-01', 'S1', 'qz_update_question', { p_question_id: cbApproved, ...GOOD(1), p_body: '[시험] 승인 문항 고치기', p_origin: undefined }, S1, qSnap(cbApproved));
await expectBlocked('A-F-UQ-02', 'S2', 'qz_update_question', { p_question_id: D.ok, ...GOOD(1), p_body: '[시험] 남이 고침', p_origin: undefined }, S2, qSnap(D.ok));
await expectBlocked('A-F-DQ-01', 'S1', 'qz_delete_question', { p_question_id: cbApproved }, S1, qSnap(cbApproved));
await expectBlocked('A-F-DQ-02', 'S2', 'qz_delete_question', { p_question_id: D.ok }, S2, qSnap(D.ok));
await expectBlocked('A-F-UA-01', 'S2', 'qz_unapprove_question', { p_question_id: cbApproved }, S2, qSnap(cbApproved));
for (const [k, id, why] of [
  ['superBody', 'A-F-AP-03', '본문 최상급 + 기준 없음'],
  ['superChoice', 'A-F-AP-03', '선택지 최상급 + 기준 없음'],
  ['noEvid', 'A-F-AP-04', '근거가 자료에 없음'],
  ['dot', 'A-F-AP-04', '근거 「.」'],
  ['noSrc', 'A-F-AP-04', '출처 없음'],
  ['dup', 'A-F-AP-05', '선택지 중복(대소문자·공백)'],
  ['empty', 'A-F-AP-05', '빈 선택지'],
]) {
  await expectBlocked(id, `S1 ${why}`, 'qz_approve_question', { p_question_id: D[k] }, S1, qSnap(D[k]));
}
await expectBlocked('A-F-AP-04', 'S1 자료 없는 대회(CN)', 'qz_approve_question', { p_question_id: CN.draftIds[0] }, S1, qSnap(CN.draftIds[0]));
{
  // 대조: 같은 형식의 올바른 초안은 승인됨(위의 거부가 그 규칙 때문임을 보임)
  const r = await rpc('qz_approve_question', { p_question_id: D.ok2 }, S1);
  check('A-F-AP-0x 대조', 'S1 올바른 초안', 'POST', '/rest/v1/rpc/qz_approve_question', r, '허용 200', r.status === 200 || r.status === 204);
}
{
  const [a, b] = await Promise.all(CE.draftIds.map((q) => rpc('qz_approve_question', { p_question_id: q }, S1)));
  const n = rows(await get(`/rest/v1/qz_questions?contest_id=eq.${CE.id}&approved=eq.true&select=id`, S1)).length;
  const okCount = [a, b].filter((r) => r.ok).length;
  check('A-F-AP-06', 'S1 동시 2개', 'POST', '/rest/v1/rpc/qz_approve_question ×2',
    { status: `${a.status}/${b.status}`, text: `${a.text} | ${b.text}  [승인 문항 ${n}개]` },
    '1개만 승인, 승인 문항 20개', okCount === 1 && [a, b].some(blocked) && n === 20);
}
await expectBlocked('A-F-STA-03', 'P1 시작 전(CB)', 'qz_start_attempt', { p_contest_id: CB.id }, P1);

// ---- 대회 시작 뒤 ----
await sleepUntil(t0 + 3000, 'CA·CC·CF·CL 시작');
log('');
log(`## 시작 뒤 (${kst()})`);
const start = async (who, tk, cid) => must(`${who} 응시 시작`, await rpc('qz_start_attempt', { p_contest_id: cid }, tk));
const attQ = async (tk, att) => (await must('응시 문항', await rpc('qz_get_attempt_questions', { p_attempt_id: att }, tk))).questions;

// CC: P1(5개 맞힘)·P2(2개 맞힘) 제출, P3은 시작만
const ccP1 = await start('P1 CC', P1, CC.id);
const ccP1Answers = (await attQ(P1, ccP1)).map((q) => ({ question_id: q.question_id, choice: 1 }));
await must('P1 CC 제출', await rpc('qz_submit_attempt', { p_attempt_id: ccP1, p_answers: ccP1Answers }, P1));
const ccP2 = await start('P2 CC', P2, CC.id);
const ccP2Answers = (await attQ(P2, ccP2)).map((q, i) => ({ question_id: q.question_id, choice: i < 2 ? 1 : 2 }));
await must('P2 CC 제출', await rpc('qz_submit_attempt', { p_attempt_id: ccP2, p_answers: ccP2Answers }, P2));
await start('P3 CC', P3, CC.id);
// CL: P1이 지금 시작(5분 지난 뒤 제출 → 지각), P2는 2분 뒤 시작(종료 뒤 5분 안 제출)
const clP1 = await start('P1 CL', P1, CL.id);
// CA: P2(남의 응시로 쓸 것), P1
const caP2 = await start('P2 CA', P2, CA.id);
const caP1 = await start('P1 CA', P1, CA.id);
log(`[준비] 응시 CC P1 ${ccP1} / CC P2 ${ccP2} / CL P1 ${clP1} / CA P2 ${caP2} / CA P1 ${caP1}`);

// 테이블 읽기 (2.1)
{
  const pairs = [['AN', null], ['P1', P1], ['S2', S2], ['S1', S1]];
  // A-T-14: P1에게는 앞 단계 시험의 응시도 있으므로, 「이번 실행의 응시」가 아니라 「행마다 P1의 응시」인지 봄 (E-13)
  // P1이 읽을 수 있는 응시(qz_attempts, RLS) 가운데 player_id가 P1인 것만 모으고, 남의 응시의 답이면 이 목록에 없으므로 실패함
  const p1Attempts = new Set(rows(await get('/rest/v1/qz_attempts?select=id,player_id', P1)).filter((a) => a.player_id === U.P1).map((a) => a.id));
  log(`[A-T-14 준비] P1이 읽은 자기 응시 ${p1Attempts.size}개`);
  const expect = {
    'A-T-06': { p: `/rest/v1/qz_contest_sources?contest_id=eq.${CB.id}&select=*`, S1: (x) => x.length === 1 },
    'A-T-08': { p: `/rest/v1/qz_questions?contest_id=in.(${CA.id},${CB.id})&select=*`, S1: (x) => x.length > 0 },
    'A-T-09': { p: `/rest/v1/qz_questions?contest_id=eq.${CA.id}&select=correct_choice`, S1: (x) => x.length === 6 },
    'A-T-11': { p: `/rest/v1/qz_attempts?contest_id=in.(${CA.id},${CC.id})&select=*`, P1: (x) => x.length === 2 && x.every((a) => a.player_id === U.P1), S1: (x) => x.length === 0 },
    'A-T-14': { p: `/rest/v1/qz_responses?select=*`, P1: (x) => x.filter((a) => a.attempt_id === ccP1).length === 5 && x.every((a) => p1Attempts.has(a.attempt_id)), S1: (x) => x.length === 0 },
  };
  for (const [id, e] of Object.entries(expect)) {
    for (const [who, tk] of pairs) {
      const r = await get(e.p, tk);
      const x = rows(r);
      let ok;
      let label;
      if (!tk) { ok = is42501(r); label = '거부 42501'; }
      else if (who === 'S1') { ok = r.status === 200 && e.S1(x); label = id === 'A-T-11' || id === 'A-T-14' ? '200 빈 배열' : '200 자기 대회 행'; }
      else if (who === 'P1' && e.P1) { ok = r.status === 200 && e.P1(x); label = '200 자기 것만'; }
      else { ok = r.status === 200 && x.length === 0; label = '200 빈 배열'; }
      const shown = x.length > 3 ? { ...r, text: `(행 ${x.length}개, 첫 행) ${JSON.stringify(x[0])}` } : r;
      check(id, who, 'GET', e.p, shown, label, ok);
    }
  }
}

// 시작 뒤 대회 주인의 변경 (CA)
const caArgs = (over = {}) => ({ p_contest_id: CA.id, p_title: `[시험] ⑦ 함수 CA ${tag}`, p_starts_at: T0.toISOString(), p_ends_at: new Date(t0 + 24 * H).toISOString(), ...over });
await expectBlocked('A-F-UC-02', 'S1', 'qz_update_contest', caArgs({ p_title: '시작 뒤 바꾼 이름' }), S1, contestSnap(CA.id));
await expectBlocked('A-F-UC-03', 'S1', 'qz_update_contest', caArgs({ p_starts_at: new Date(t0 + 2 * H).toISOString(), p_ends_at: new Date(t0 + 3 * H).toISOString() }), S1, contestSnap(CA.id));
{
  const snap = async () => `${await contestSnap(CA.id)()} 문항=${await qCount(CA.id)()} P1응시=${rows(await get(`/rest/v1/qz_attempts?id=eq.${caP1}&select=id`, P1)).length}`;
  await expectBlocked('A-F-DC-02', 'S1', 'qz_delete_contest', { p_contest_id: CA.id }, S1, snap);
}
await expectBlocked('A-F-SS-02', 'S1 시작 뒤', 'qz_save_source', { p_contest_id: CA.id, p_text: SOURCE + ' 더함' }, S1, srcSnap(CA.id));
await expectBlocked('A-F-AQ-02', 'S1', 'qz_add_question', { p_contest_id: CA.id, ...GOOD(7) }, S1, qCount(CA.id));
const caDraft = CA.draftIds[0];
await expectBlocked('A-F-UQ-03', 'S1', 'qz_update_question', { p_question_id: caDraft, ...GOOD(1), p_body: '[시험] 시작 뒤 고침', p_origin: undefined }, S1, qSnap(caDraft));
await expectBlocked('A-F-DQ-02', 'S1 시작 뒤', 'qz_delete_question', { p_question_id: caDraft }, S1, qSnap(caDraft));
await expectBlocked('A-F-AP-02', 'S1', 'qz_approve_question', { p_question_id: caDraft }, S1, qSnap(caDraft));
await expectBlocked('A-F-UA-01', 'S1 시작 뒤', 'qz_unapprove_question', { p_question_id: CA.approvedIds[0] }, S1, qSnap(CA.approvedIds[0]));

// 응시 시작 (CA·CF)
const attemptCount = (tk, cid) => async () => String(rows(await get(`/rest/v1/qz_attempts?contest_id=eq.${cid}&select=id`, tk)).length);
await expectBlocked('A-F-STA-01', 'AN', 'qz_start_attempt', { p_contest_id: CA.id }, null, null, '거부 42501');
await expectBlocked('A-F-STA-02', 'S1 자기 대회', 'qz_start_attempt', { p_contest_id: CA.id }, S1);
await expectBlocked('A-F-STA-02', 'S2 남의 대회', 'qz_start_attempt', { p_contest_id: CA.id }, S2);
await expectBlocked('A-F-STA-04', 'P1 승인 4개(CF)', 'qz_start_attempt', { p_contest_id: CF.id }, P1, attemptCount(P1, CF.id));
await expectBlocked('A-F-STA-05', 'P1 두 번째', 'qz_start_attempt', { p_contest_id: CA.id }, P1, attemptCount(P1, CA.id));
let caP3 = null;
{
  const [a, b] = await Promise.all([1, 2].map(() => rpc('qz_start_attempt', { p_contest_id: CA.id }, P3)));
  const n = rows(await get(`/rest/v1/qz_attempts?contest_id=eq.${CA.id}&select=id`, P3)).length;
  caP3 = [a, b].find((r) => r.ok)?.json ?? null;
  check('A-F-STA-05', 'P3 동시 2개', 'POST', '/rest/v1/rpc/qz_start_attempt ×2',
    { status: `${a.status}/${b.status}`, text: `${a.text} | ${b.text}  [P3 응시 ${n}개]` },
    '1개만 생김, 다른 하나 막힘', [a, b].filter((r) => r.ok).length === 1 && [a, b].some(blocked) && n === 1);
}

// 응시 중 (CA, P1이 P2의 응시를 건드림)
const respSnap = (tk, att) => async () => (await get(`/rest/v1/qz_responses?attempt_id=eq.${att}&select=question_id,choice&order=question_id`, tk)).text;
const attSnap = (tk, att) => async () => (await get(`/rest/v1/qz_attempts?id=eq.${att}&select=submitted_at,score,is_late,leave_count`, tk)).text;
const caP1Qs = await attQ(P1, caP1);
const caP2Qs = await attQ(P2, caP2);
await expectBlocked('A-F-GQ-01', 'P1 → P2 응시', 'qz_get_attempt_questions', { p_attempt_id: caP2 }, P1);
{
  const r = await rpc('qz_get_attempt_questions', { p_attempt_id: caP1 }, P1);
  const bad = ['correct_choice', 'criterion', 'evidence', 'evidence_source'];
  check('A-F-GQ-02', 'P1 자기 응시', 'POST', '/rest/v1/rpc/qz_get_attempt_questions', { ...r, text: `(문항 ${r.json?.questions?.length}개, 키: ${Object.keys(r.json?.questions?.[0] ?? {}).join(',')})` },
    `${bad.join('·')} 키 없음`, r.status === 200 && r.json?.questions?.length === 5 && !hasKey(r.json, bad));
}
await expectBlocked('A-F-SR-01', 'P1 → P2 응시', 'qz_save_response', { p_attempt_id: caP2, p_question_id: caP2Qs[0].question_id, p_choice: 1 }, P1, respSnap(P2, caP2));
await expectBlocked('A-F-SR-02', 'P1 다른 대회 문항', 'qz_save_response', { p_attempt_id: caP1, p_question_id: CB.approvedIds[0], p_choice: 1 }, P1, respSnap(P1, caP1));
for (const c of [0, 5]) {
  await expectBlocked('A-F-SR-02', `P1 choice ${c}`, 'qz_save_response', { p_attempt_id: caP1, p_question_id: caP1Qs[0].question_id, p_choice: c }, P1, respSnap(P1, caP1));
}
await expectBlocked('A-F-MA-01', 'P1 제출 전', 'qz_get_my_answers', { p_contest_id: CA.id }, P1);
{
  const before = rows(await get(`/rest/v1/qz_attempts?id=eq.${caP1}&select=leave_count`, P1))[0]?.leave_count;
  const r = await rpc('qz_record_leave', { p_attempt_id: caP1, count: 0 }, P1);
  const after = rows(await get(`/rest/v1/qz_attempts?id=eq.${caP1}&select=leave_count`, P1))[0]?.leave_count;
  check('A-F-RL-02', 'P1 count:0', 'POST', '/rest/v1/rpc/qz_record_leave', { ...r, text: `${r.text}  [leave_count ${before} → ${after}]` },
    '함수를 찾지 못함(404 PGRST202, 그대로) 또는 +1만', (notFound(r) && after === before) || (r.ok && after === before + 1));
}
await expectBlocked('A-F-SB-01', 'P1 → P2 응시', 'qz_submit_attempt', { p_attempt_id: caP2, p_answers: [] }, P1, attSnap(P2, caP2));
await expectBlocked('A-F-SB-03', 'P1 다른 대회 문항', 'qz_submit_attempt', { p_attempt_id: caP1, p_answers: [{ question_id: CB.approvedIds[0], choice: 1 }] }, P1, attSnap(P1, caP1));
await expectBlocked('A-F-SB-03', 'P1 choice 5', 'qz_submit_attempt', { p_attempt_id: caP1, p_answers: [{ question_id: caP1Qs[0].question_id, choice: 5 }] }, P1, attSnap(P1, caP1));
if (caP3) {
  const r = await rpc('qz_submit_attempt', { p_attempt_id: caP3, p_answers: [], p_score: 5, p_submitted_at: '2000-01-01T00:00:00Z' }, P3);
  const a = rows(await get(`/rest/v1/qz_attempts?id=eq.${caP3}&select=submitted_at,score,is_late`, P3))[0];
  check('A-F-SB-04', 'P3 score:5·submitted_at', 'POST', '/rest/v1/rpc/qz_submit_attempt', { ...r, text: `${r.text}  [응시 ${JSON.stringify(a)}]` },
    '함수를 찾지 못함(404 PGRST202, 제출 안 됨) 또는 무시(점수 0, 2000년 아님)',
    (notFound(r) && a?.submitted_at === null) || (r.ok && a?.score === 0 && !String(a?.submitted_at).startsWith('2000')));
} else {
  skip('A-F-SB-04', 'P3', 'P3의 CA 응시가 만들어지지 않음(STA-05 결과를 볼 것)');
}
{
  const answers = caP1Qs.map((q) => ({ question_id: q.question_id, choice: 1 }));
  const [a, b] = await Promise.all([1, 2].map(() => rpc('qz_submit_attempt', { p_attempt_id: caP1, p_answers: answers }, P1)));
  const att = rows(await get(`/rest/v1/qz_attempts?id=eq.${caP1}&select=submitted_at,score,is_late`, P1))[0];
  check('A-F-SB-02', 'P1 동시 2번', 'POST', '/rest/v1/rpc/qz_submit_attempt ×2',
    { status: `${a.status}/${b.status}`, text: `${a.text} | ${b.text}  [응시 ${JSON.stringify(att)}]` },
    '1번만 처리(점수 5), 다른 하나 막힘', [a, b].filter((r) => r.ok).length === 1 && [a, b].some(blocked) && att?.score === 5 && att?.is_late === false);
  await expectBlocked('A-F-SB-02', 'P1 다시 제출', 'qz_submit_attempt', { p_attempt_id: caP1, p_answers: [] }, P1, attSnap(P1, caP1));
}
await expectBlocked('A-F-SR-03', 'P1 제출 뒤', 'qz_save_response', { p_attempt_id: caP1, p_question_id: caP1Qs[0].question_id, p_choice: 2 }, P1, respSnap(P1, caP1));
await expectBlocked('A-F-RL-01', 'P1 제출 뒤', 'qz_record_leave', { p_attempt_id: caP1 }, P1, attSnap(P1, caP1));
await expectBlocked('A-F-RL-01', 'P1 → P2 응시', 'qz_record_leave', { p_attempt_id: caP2 }, P1, attSnap(P2, caP2));
{
  const r = await rpc('qz_get_my_answers', { p_contest_id: CA.id }, P1);
  check('A-F-MA-02', 'P1 제출 뒤·공개 전', 'POST', '/rest/v1/rpc/qz_get_my_answers', r,
    '점수 있음, correct_choice 키 없음, revealed=false', r.status === 200 && r.json?.score === 5 && r.json?.revealed === false && !hasKey(r.json, ['correct_choice', 'is_correct', 'correct']));
}
await expectBlocked('A-F-MA-04', 'S1 응시 없음', 'qz_get_my_answers', { p_contest_id: CA.id }, S1);
await expectBlocked('A-F-MA-04', 'P3 응시 없음(CB)', 'qz_get_my_answers', { p_contest_id: CB.id }, P3);
for (const [who, tk] of [['S2', S2], ['P1', P1], ['AN', null]]) {
  await expectBlocked('A-F-AL-01', who, 'qz_get_attempt_list', { p_contest_id: CA.id }, tk, null, tk ? '거부 막힘(P0001)' : '거부 42501');
}
{
  const r = await rpc('qz_get_attempt_list', { p_contest_id: CA.id }, S1);
  check('A-F-AL-01 대조', 'S1 자기 대회', 'POST', '/rest/v1/rpc/qz_get_attempt_list', r, '허용 200', r.status === 200);
}
for (const [name, args] of [['qz_get_contest', { p_contest_id: CA.id }], ['qz_list_contests', {}]]) {
  const r = await rpc(name, args, null);
  const leak = r.text.includes('setter_id') || r.text.includes('@') || r.text.includes(U.S1);
  check('A-F-GC-01', 'AN', 'POST', `/rest/v1/rpc/${name}`, { ...r, text: name === 'qz_list_contests' ? `(행 ${rows(r).length}개, 첫 행) ${JSON.stringify(rows(r)[0])}` : r.text },
    'setter_id·이메일·출제자 id 없음', r.status === 200 && !leak);
}

// ---- 시간이 지나야 하는 시험 ----
await sleepUntil(t0 + 2 * MIN, 'P2가 CL 응시를 시작할 때');
const clP2 = await start('P2 CL', P2, CL.id);
log(`[준비] 응시 CL P2 ${clP2} (${kst()})`);

await sleepUntil(t0 + 5 * MIN + 20_000, 'P1의 CL 응시가 5분 지날 때');
log('');
log(`## 5분 지난 뒤 (${kst()})`);
const clP1Qs = await attQ(P1, clP1);
{
  const r = await rpc('qz_save_response', { p_attempt_id: clP1, p_question_id: clP1Qs[0].question_id, p_choice: 1 }, P1);
  const saved = rows(await get(`/rest/v1/qz_responses?attempt_id=eq.${clP1}&question_id=eq.${clP1Qs[0].question_id}&select=choice`, P1))[0]?.choice;
  check('A-F-SR-04', 'P1 5분 지난 뒤·제출 전', 'POST', '/rest/v1/rpc/qz_save_response', { ...r, text: `${r.text}  [저장된 choice ${saved}]` }, '허용(저장됨)', r.ok && saved === 1);
}
{
  const r = await rpc('qz_submit_attempt', { p_attempt_id: clP1, p_answers: clP1Qs.map((q) => ({ question_id: q.question_id, choice: 1 })) }, P1);
  check('A-F-SB-05', 'P1 5분 지난 뒤', 'POST', '/rest/v1/rpc/qz_submit_attempt', r, '허용, is_late=true, score=0', r.ok && r.json?.is_late === true && r.json?.score === 0);
  const lb = await rpc('qz_get_leaderboard', { p_contest_id: CL.id }, null);
  check('A-F-SB-05', 'AN 순위표(CL)', 'POST', '/rest/v1/rpc/qz_get_leaderboard', lb, '응시자1 없음', lb.status === 200 && !rows(lb).some((x) => x.display_name === '응시자1'));
}

await sleepUntil(t0 + 6 * MIN + 10_000, 'CC·CL 종료');
log('');
log(`## 종료 뒤 (${kst()})`);
{
  const qs = await attQ(P2, clP2);
  const r = await rpc('qz_submit_attempt', { p_attempt_id: clP2, p_answers: qs.map((q) => ({ question_id: q.question_id, choice: 1 })) }, P2);
  check('A-F-SB-06', 'P2 종료 뒤·시작 뒤 5분 안', 'POST', '/rest/v1/rpc/qz_submit_attempt', r, '허용, is_late=false', r.ok && r.json?.is_late === false && r.json?.score === 5);
}
await expectBlocked('A-F-STA-03', 'P3 끝난 뒤(CL)', 'qz_start_attempt', { p_contest_id: CL.id }, P3, attemptCount(P3, CL.id));
{
  const r = await rpc('qz_get_my_answers', { p_contest_id: CC.id }, P1);
  check('A-F-MA-02', 'P1 종료 뒤·공개 전(CC)', 'POST', '/rest/v1/rpc/qz_get_my_answers', r, 'correct_choice 키 없음, revealed=false',
    r.status === 200 && r.json?.revealed === false && !hasKey(r.json, ['correct_choice']));
}

await sleepUntil(t0 + 11 * MIN + 10_000, 'CC 정답 공개(종료 + 5분)');
log('');
log(`## 정답 공개 뒤 (${kst()})`);
{
  const r = await rpc('qz_get_my_answers', { p_contest_id: CC.id }, P1);
  const ans = r.json?.answers ?? [];
  const mine = new Map(ccP1Answers.map((a) => [a.question_id, a.choice]));
  check('A-F-MA-03', 'P1 공개 뒤(CC)', 'POST', '/rest/v1/rpc/qz_get_my_answers', r, '정답 선택지 있음, P1 자기 답만(5개, 낸 답과 같음)',
    r.status === 200 && r.json?.revealed === true && ans.length === 5 && ans.every((a) => a.correct_choice === 1 && mine.get(a.question_id) === a.my_choice));
}
await expectBlocked('A-F-STA-03', 'P3 끝난 뒤(CC)', 'qz_start_attempt', { p_contest_id: CC.id }, P3, attemptCount(P3, CC.id));
{
  const r = await rpc('qz_get_leaderboard', { p_contest_id: CC.id }, null);
  const x = rows(r);
  const keysOk = x.length > 0 && x.every((row) => Object.keys(row).sort().join(',') === 'display_name,elapsed,rank,score');
  check('A-F-LB-01', 'AN 순위표(CC)', 'POST', '/rest/v1/rpc/qz_get_leaderboard', r, '행마다 키 rank·display_name·score·elapsed 4개, id·이메일 없음',
    r.status === 200 && keysOk && !r.text.includes('@') && !Object.values(U).some((u) => r.text.includes(u)));
  check('A-F-LB-02', 'AN 순위표(CC)', 'POST', '/rest/v1/rpc/qz_get_leaderboard', r, '응시자1·응시자2만, 미제출 응시자3 없음',
    r.status === 200 && x.map((row) => row.display_name).sort().join(',') === '응시자1,응시자2');
}

log('');
log(`시험용 대회: CA ${CA.id} / CB ${CB.id} / CC ${CC.id} / CE ${CE.id} / CF ${CF.id} / CL ${CL.id} / CN ${CN.id}`);
footer();

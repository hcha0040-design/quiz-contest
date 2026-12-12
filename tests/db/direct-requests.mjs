// ① 화면을 건너뛴 직접 요청 시험 중 시험용 대회가 없어도 되는 부분 (PLAN ① 끝 확인, TEST-PLAN 2.1·2.2·2.5)
// 실행: 사용자 node tests/db/direct-requests.mjs (외부인 + 채점용 계정 5개)
//       클로드 node tests/db/direct-requests.mjs --anon-only (외부인만, .env.local을 읽지 않음)
// 대회·문항이 있어야 뜻이 있는 읽기 시험(A-T-06, 08, 09, 11, 14의 로그인 입장)과 함수 안의 검사(2.3 A-F-*)는 tests/db/function-checks.mjs 가 함
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  ACCOUNTS, ANON_ONLY, ROOT, ZERO_UUID, check, footer, header, is42501, log, login, req, skip,
} from './lib.mjs';

header('direct-requests');

const Z = ZERO_UUID;
const later = (h) => new Date(Date.now() + h * 3600_000).toISOString();

// 테이블마다 PATCH·DELETE 조건 열과 PATCH 본문 (TEST-PLAN 2.1)
const TABLES = [
  { id: 'A-T-02', t: 'qz_profiles', key: 'user_id', insert: { display_name: 'x', role: 'setter' }, patch: { role: 'setter' } },
  { id: 'A-T-05', t: 'qz_contests', key: 'id', insert: { title: '[시험] 직접', starts_at: later(1), ends_at: later(2) }, patch: { starts_at: later(30) } },
  { id: 'A-T-07', t: 'qz_contest_sources', key: 'contest_id', insert: { contest_id: Z, source_text: 'x' }, patch: { source_text: 'x' } },
  { id: 'A-T-10', t: 'qz_questions', key: 'id', insert: { contest_id: Z, body: 'x', choices: ['a', 'b', 'c', 'd'], correct_choice: 1, approved: true, approved_at: later(0) }, patch: { approved: true, correct_choice: 2 } },
  { id: 'A-T-12', t: 'qz_attempts', key: 'id', insert: { contest_id: Z }, patch: { score: 20, is_late: false, leave_count: 0 } },
  { id: 'A-T-13', t: 'qz_attempt_items', key: 'attempt_id', insert: { attempt_id: Z, question_id: Z, position: 1, choice_order: [1, 2, 3, 4] }, patch: { position: 1 } },
  { id: 'A-T-15', t: 'qz_responses', key: 'attempt_id', insert: { attempt_id: Z, question_id: Z, choice: 1 }, patch: { choice: 1 } },
];

// 로그인 사용자용 함수 18개와 가짜 인자 (TEST-PLAN A-X-01, DESIGN 4.3)
const AUTH_FUNCS = {
  qz_choose_role: { p_role: 'player', p_display_name: 'x' },
  qz_create_contest: { p_title: '[시험] 직접', p_starts_at: later(1), p_ends_at: later(2) },
  qz_update_contest: { p_contest_id: Z, p_title: 'x', p_starts_at: later(1), p_ends_at: later(2) },
  qz_delete_contest: { p_contest_id: Z },
  qz_save_source: { p_contest_id: Z, p_text: 'x' },
  qz_add_question: { p_contest_id: Z, p_body: 'x', p_choices: ['a', 'b', 'c', 'd'], p_correct_choice: 1, p_criterion: '', p_evidence: '', p_evidence_source: '', p_origin: 'manual' },
  qz_update_question: { p_question_id: Z, p_body: 'x', p_choices: ['a', 'b', 'c', 'd'], p_correct_choice: 1, p_criterion: '', p_evidence: '', p_evidence_source: '' },
  qz_delete_question: { p_question_id: Z },
  qz_approve_question: { p_question_id: Z },
  qz_unapprove_question: { p_question_id: Z },
  qz_start_attempt: { p_contest_id: Z },
  qz_get_attempt_questions: { p_attempt_id: Z },
  qz_save_response: { p_attempt_id: Z, p_question_id: Z, p_choice: 1 },
  qz_submit_attempt: { p_attempt_id: Z, p_answers: [] },
  qz_record_leave: { p_attempt_id: Z },
  qz_get_my_answers: { p_contest_id: Z },
  qz_get_attempt_list: { p_contest_id: Z },
  qz_is_contest_owner: { p_contest_id: Z },
};
const PUBLIC_FUNCS = {
  qz_list_contests: {},
  qz_get_contest: { p_contest_id: Z },
  qz_get_leaderboard: { p_contest_id: Z },
};
const NOBODY_FUNCS = {
  qz_before_user_created: { event: { user: { app_metadata: { provider: 'github' } } } },
  qz_trg_contests_lock: {},
  qz_trg_contest_child_lock: {},
  qz_trg_responses_lock: {},
  qz_trg_attempts_lock: {},
  qz_trg_profiles_lock: {},
};

// 테이블 쓰기 3가지: 모두 42501
// - 로그인 사용자의 qz_profiles PATCH는 자기 행을 반대 역할로 바꾸려 함(H-06: 출제자→응시자, 응시자→출제자)
// - DELETE는 언제나 없는 id(Z)를 겨냥함: 막힘이 뚫려 있어도 채점용 계정의 행이 지워지지 않게 함 (리뷰어 ① 지적 5번)
async function tableWrites(who, token, ownUserId, ownRole) {
  for (const { id, t, key, insert, patch } of TABLES) {
    const own = t === 'qz_profiles' && ownUserId;
    const ins = own ? { ...insert, user_id: ownUserId } : insert;
    const body = own ? { role: ownRole === 'setter' ? 'player' : 'setter' } : patch;
    let p = `/rest/v1/${t}`;
    let r = await req('POST', p, { token, body: ins });
    check(id, who, 'POST', p, r, '거부 42501', is42501(r));
    p = `/rest/v1/${t}?${key}=eq.${own ? ownUserId : Z}`;
    r = await req('PATCH', p, { token, body });
    check(id, who, 'PATCH', p, r, `거부 42501 (본문 ${JSON.stringify(body)})`, is42501(r));
    p = `/rest/v1/${t}?${key}=eq.${Z}`;
    r = await req('DELETE', p, { token });
    check(id, who, 'DELETE', p, r, '거부 42501', is42501(r));
  }
}

// A-X-03: 가입 훅은 실행 권한이 없어야 함(42501). 트리거 함수는 PostgREST가 RPC로 내놓지 않으므로 404 PGRST202도 거부로 봄.
// 트리거 함수에 실행 권한이 없다는 것 자체는 A-S-10(카탈로그 조회)에서 확인함 (리뷰어 ① 지적 5번)
function checkNobody(who, name, r) {
  if (name === 'qz_before_user_created') {
    check('A-X-03', who, 'POST', `/rest/v1/rpc/${name}`, r, '거부 42501', is42501(r));
  } else {
    check('A-X-03', who, 'POST', `/rest/v1/rpc/${name}`, r, '거부(트리거 함수: 404 PGRST202 또는 42501)',
      is42501(r) || (r.status === 404 && r.json?.code === 'PGRST202'));
  }
}

// 모든 사람에게 같은 읽기
async function commonReads(who, token) {
  let p = '/rest/v1/qz_contests?select=id,title,starts_at,ends_at';
  let r = await req('GET', p, { token });
  check('A-T-03', who, 'GET', p, r, '허용 200', r.status === 200);
  p = '/rest/v1/qz_contests?select=setter_id';
  r = await req('GET', p, { token });
  check('A-T-04', who, 'GET', p, r, '거부 42501', is42501(r));
  p = '/rest/v1/qz_attempt_items?select=*';
  r = await req('GET', p, { token });
  check('A-T-13', who, 'GET', p, r, '거부 42501', is42501(r));
}

async function rpc(name, args, token) {
  return req('POST', `/rest/v1/rpc/${name}`, { token, body: args });
}

// ---- 외부인(AN) ----
log('## 외부인 (로그인하지 않음, publishable 키만)');
await tableWrites('AN', null, null, null);
await commonReads('AN', null);
let p = '/rest/v1/qz_profiles?select=*';
let r = await req('GET', p);
check('A-T-01', 'AN', 'GET', p, r, '거부 42501', is42501(r));
for (const t of ['qz_contest_sources', 'qz_questions', 'qz_attempts', 'qz_responses']) {
  p = `/rest/v1/${t}?select=*`;
  r = await req('GET', p);
  check({ qz_contest_sources: 'A-T-06', qz_questions: 'A-T-08', qz_attempts: 'A-T-11', qz_responses: 'A-T-14' }[t],
    'AN', 'GET', p, r, '거부 42501', is42501(r));
}
for (const [name, args] of Object.entries(AUTH_FUNCS)) {
  r = await rpc(name, args, null);
  check(name === 'qz_is_contest_owner' ? 'A-X-04' : 'A-X-01', 'AN', 'POST', `/rest/v1/rpc/${name}`, r, '거부 42501', is42501(r));
}
for (const [name, args] of Object.entries(PUBLIC_FUNCS)) {
  r = await rpc(name, args, null);
  check('A-X-02', 'AN', 'POST', `/rest/v1/rpc/${name}`, r, '허용 200', r.status === 200);
}
for (const [name, args] of Object.entries(NOBODY_FUNCS)) {
  r = await rpc(name, args, null);
  checkNobody('AN', name, r);
}
// A-X-05: 외부인이 실행할 수 있는 qz_ 함수가 허용한 3개뿐인지 (H-31, DESIGN 4.3·4.5 4번, E-01)
// 함수 목록은 db/migrations/*.sql의 「create function public.qz_…」에서 읽음. 마이그레이션에 함수가 늘면 저절로 시험 대상이 됨
// 외부인은 함수 목록을 받을 수 없으므로(OpenAPI는 secret 키가 필요) 하나씩 불러 봄. 인자는 서명대로 넣어 「함수 없음(404)」이 아니라 권한 판정을 받게 함
{
  const ALLOWED = new Set(Object.keys(PUBLIC_FUNCS));
  const dummy = (type) => {
    const t = type.toLowerCase().trim();
    if (t.endsWith('[]')) return ['a', 'b', 'c', 'd'];
    if (t === 'uuid') return Z;
    if (/^(integer|int|smallint|bigint|numeric)/.test(t)) return 1;
    if (t === 'boolean') return false;
    if (t === 'jsonb' || t === 'json') return {};
    if (t.startsWith('timestamp')) return later(1);
    return 'x';
  };
  const funcs = new Map();
  const dir = path.join(ROOT, 'db', 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    const sql = readFileSync(path.join(dir, f), 'utf8');
    const re = /create\s+(?:or\s+replace\s+)?function\s+public\.(qz_\w+)\s*\(([^)]*)\)\s*returns\s+(\w+)/gi;
    for (const m of sql.matchAll(re)) {
      const args = {};
      for (const part of m[2].split(',').map((s) => s.trim()).filter(Boolean)) {
        const [name, ...type] = part.split(/\s+/);
        args[name] = dummy(type.join(' '));
      }
      funcs.set(m[1], { args, returnsTrigger: m[3].toLowerCase() === 'trigger', file: f });
    }
  }
  log(`[A-X-05] 마이그레이션에서 찾은 qz_ 함수 ${funcs.size}개 (허용: ${[...ALLOWED].join(', ')})`);
  for (const name of ALLOWED) {
    if (!funcs.has(name)) skip('A-X-05', 'AN', `허용 목록의 ${name}을 마이그레이션에서 찾지 못함`);
  }
  const callable = [];
  for (const [name, { args, returnsTrigger }] of funcs) {
    r = await rpc(name, args, null);
    if (ALLOWED.has(name)) {
      check('A-X-05', 'AN', 'POST', `/rest/v1/rpc/${name}`, r, '허용 200', r.status === 200);
    } else if (returnsTrigger) {
      // 트리거 함수는 PostgREST가 RPC로 내놓지 않음(404 PGRST202). 실행 권한이 없음은 A-S-10(카탈로그)에서 봄
      check('A-X-05', 'AN', 'POST', `/rest/v1/rpc/${name}`, r, '거부(트리거 함수: 404 PGRST202 또는 42501)',
        is42501(r) || (r.status === 404 && r.json?.code === 'PGRST202'));
    } else {
      check('A-X-05', 'AN', 'POST', `/rest/v1/rpc/${name}`, r, '거부 42501', is42501(r));
    }
    if (r.ok) callable.push(name);
  }
  const extra = callable.filter((n) => !ALLOWED.has(n));
  const res = { status: extra.length ? 'FAIL' : 'OK', text: JSON.stringify({ anon_callable: callable.sort() }) };
  check('A-X-05', 'AN', '요약', '외부인이 부를 수 있었던 qz_ 함수', res, `정확히 ${[...ALLOWED].sort().join(', ')}`,
    extra.length === 0 && [...ALLOWED].every((n) => callable.includes(n)));
}

// A-S-01: 이메일 가입. 실제로 없는 주소(@example.invalid), 비밀번호는 임의로 만들고 찍지 않음
{
  const email = `signup-${Date.now()}@example.invalid`;
  const password = `T${crypto.randomUUID()}9!`;
  p = '/auth/v1/signup';
  r = await req('POST', p, { body: { email, password } });
  check('A-S-01', `AN ${email}`, 'POST', p, r, '거부 403 「깃허브로만 가입할 수 있습니다」',
    r.status === 403 && r.text.includes('깃허브로만 가입할 수 있습니다') && !r.json?.access_token,
    { hideBody: !!r.json?.access_token });
}

// ---- 채점용 계정 5개 ----
for (const alias of Object.keys(ACCOUNTS)) {
  log('');
  log(`## ${alias} ${ACCOUNTS[alias].email}`);
  const l = await login(alias);
  if (l.skipped) {
    skip('A-T/A-X', alias, l.why);
    continue;
  }
  if (!l.token) {
    check('LOGIN', alias, 'POST', '/auth/v1/token?grant_type=password', l.res, '200, 토큰 받음', false);
    continue;
  }
  log(`[LOGIN] ${alias}  POST /auth/v1/token?grant_type=password  → ${l.res.status} (본문은 찍지 않음: 토큰이 들어 있음)`);
  await tableWrites(alias, l.token, l.userId, ACCOUNTS[alias].role);
  await commonReads(alias, l.token);
  p = '/rest/v1/qz_profiles?select=*';
  r = await req('GET', p, { token: l.token });
  const rows = Array.isArray(r.json) ? r.json : [];
  check('A-T-01', alias, 'GET', p, r, '자기 1행, email 열 없음',
    r.status === 200 && rows.length === 1 && rows[0].user_id === l.userId && !('email' in rows[0]));
  r = await rpc('qz_is_contest_owner', { p_contest_id: Z }, l.token);
  check('A-X-04', alias, 'POST', '/rest/v1/rpc/qz_is_contest_owner', r, '200 false', r.status === 200 && r.json === false);
  for (const [name, args] of Object.entries(NOBODY_FUNCS)) {
    r = await rpc(name, args, l.token);
    checkNobody(alias, name, r);
  }
}

if (ANON_ONLY) {
  log('');
  log('채점용 계정 시험은 --anon-only라서 하지 않음(비밀번호가 필요해 사용자가 실행)');
}
footer();

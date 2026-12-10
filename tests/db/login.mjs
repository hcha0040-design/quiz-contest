// ① 채점용 계정 5개 로그인 시험 (DESIGN 9.3 시험 3, PLAN ① 끝 확인) 〔4.2절 1번〕
// 실행(사용자): node tests/db/login.mjs
// 계정마다 비밀번호로 로그인 → 자기 qz_profiles 행의 이름·역할이 공고 표와 같은지 봄
import { ACCOUNTS, check, footer, header, log, login, req, skip } from './lib.mjs';

header('login');

for (const alias of Object.keys(ACCOUNTS)) {
  const a = ACCOUNTS[alias];
  const r = await login(alias);
  if (r.skipped) {
    skip('LOGIN', alias, r.why);
    continue;
  }
  // 로그인 성공 응답에는 토큰이 있으므로 본문을 찍지 않음. 실패면 오류 본문을 그대로 찍음
  check('LOGIN', `${alias} ${a.email}`, 'POST', '/auth/v1/token?grant_type=password', r.res,
    '200, 토큰 받음', r.res.status === 200 && !!r.token, { hideBody: r.res.ok });
  if (!r.token) continue;

  const p = '/rest/v1/qz_profiles?select=user_id,display_name,role';
  const res = await req('GET', p, { token: r.token });
  const rows = Array.isArray(res.json) ? res.json : [];
  const ok = res.status === 200 && rows.length === 1 && rows[0].user_id === r.userId
    && rows[0].display_name === a.name && rows[0].role === a.role;
  check('LOGIN-PROFILE', alias, 'GET', p, res, `자기 1행, ${a.name}/${a.role}`, ok);
}

log('');
log('토큰과 비밀번호는 출력하지 않았음');
footer();

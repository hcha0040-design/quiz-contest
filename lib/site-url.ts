// 깃허브 로그인 뒤 돌아올 주소의 앞부분(앱 주소). 정해 둔 환경 변수 APP_URL만 씀 (리뷰어 ③-4, A-S-12)
// 요청 헤더(Host, X-Forwarded-Host, X-Forwarded-Proto)는 보낸 사람이 바꿀 수 있으므로 쓰지 않음 〔2.4절〕
// 값이 없거나 https가 아니면(localhost의 http만 예외) null을 돌려주고, 부르는 쪽은 로그인을 시작하지 않음
export function appOrigin(value: string | undefined = process.env.APP_URL): string | null {
  if (!value) return null;
  try {
    const u = new URL(value.trim());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
    if (u.username || u.password) return null;
    return u.origin;
  } catch {
    return null;
  }
}

// 로그인 뒤 돌아갈 주소(next)는 앱 안 경로만 허용 (H-28, E-02)
// 글자를 직접 검사하지 않음. 앱 주소(origin)를 기준으로 URL로 해석해 origin이 같을 때만 그 경로를 쓰고, 아니면 「/」.
// 돌려줄 경로를 앱 주소 기준으로 다시 해석해도 origin이 같아야 함:
// 점 경로·%2e·\ 를 URL이 정리한 뒤 경로가 「//다른주소」 꼴이 되면 다시 해석할 때 바깥 주소가 되므로 「/」로 함
// 서버 전용 모듈이 아님(시험 tests/unit/safe-next-path.mjs가 이 파일을 그대로 불러 씀)
export function safeNextPath(next: string | null | undefined, origin: string): string {
  if (!next) return '/';
  try {
    const base = new URL(origin);
    const u = new URL(next, base);
    if (u.origin !== base.origin) return '/';
    const path = `${u.pathname}${u.search}`;
    return new URL(path, base).origin === base.origin ? path : '/';
  } catch {
    return '/';
  }
}

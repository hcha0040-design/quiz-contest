// 브라우저에 가도 되는 값은 Supabase URL과 publishable 키뿐임 〔3.2절 3번〕 (CLAUDE.md 3장)
// secret 키는 이 앱에서 쓰지 않음 (DESIGN 1장, DQ-5)
export function supabaseUrl(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!v) throw new Error('NEXT_PUBLIC_SUPABASE_URL이 없습니다');
  return v;
}

export function supabaseKey(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!v) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY가 없습니다');
  return v;
}

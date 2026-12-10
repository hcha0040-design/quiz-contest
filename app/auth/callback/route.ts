import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getMyProfile } from '@/lib/profile';
import { safeNextPath } from '@/lib/safe-next';

// 깃허브 인증 뒤 돌아오는 곳 (DESIGN 9.1). code를 세션으로 바꾸고,
// 역할이 없으면 /onboarding, 있으면 앱 안 경로(next, 없으면 /)로 보냄. 바깥 주소로는 보내지 않음 (H-28)
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const next = safeNextPath(url.searchParams.get('next'), origin);

  if (!code) return NextResponse.redirect(new URL('/login?error=github', origin));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return NextResponse.redirect(new URL('/login?error=github', origin));

  const profile = await getMyProfile(supabase, data.user.id);
  return NextResponse.redirect(new URL(profile ? next : '/onboarding', origin));
}

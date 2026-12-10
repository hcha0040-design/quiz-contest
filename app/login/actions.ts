'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMyProfile } from '@/lib/profile';

export type LoginState = { result: string } | null;

// 채점용 이메일·비밀번호 로그인 (R-81) 〔2.6.2항〕
export async function loginWithEmail(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!email || !password || email.length > 320 || password.length > 200) {
    return { result: '실패: 이메일과 비밀번호를 넣어 주세요' };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { result: '실패: 이메일이나 비밀번호가 맞지 않습니다' };
  }
  const profile = await getMyProfile(supabase, data.user.id);
  redirect(profile ? '/' : '/onboarding');
}

// 깃허브 로그인 (R-80) (DESIGN 9.1). 돌아올 주소는 요청 주소의 /auth/callback.
// Supabase가 Redirect URL 허용 목록에 없는 주소는 받지 않음
export async function loginWithGithub(): Promise<void> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'github',
    options: { redirectTo: `${proto}://${host}/auth/callback` },
  });
  if (error || !data.url) redirect('/login?error=github');
  redirect(data.url);
}

// 로그아웃 (R-82)
export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}

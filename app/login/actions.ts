'use server';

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

// 로그아웃 (R-82)
export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}

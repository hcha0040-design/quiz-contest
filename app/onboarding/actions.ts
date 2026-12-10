'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export type OnboardingState = { result: string } | null;

// 역할과 이름을 1번만 정함. 검사(이미 정했는지, 역할 값, 이름 길이)는 DB 함수가 함 (R-05, R-83, H-06)
export async function chooseRole(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const role = String(formData.get('role') ?? '');
  const displayName = String(formData.get('display_name') ?? '');
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_choose_role', { p_role: role, p_display_name: displayName });
  if (error) {
    // DB 함수의 거부 문구(「막힘: …」)만 그대로 보이고, 그 밖의 오류는 정해 둔 문구로 보임
    return { result: error.message.startsWith('막힘:') ? error.message : '실패: 역할을 저장하지 못했습니다' };
  }
  redirect('/');
}

import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type MyProfile = { display_name: string; role: 'setter' | 'player' };

// 자기 프로필만 읽음(RLS도 자기 행만 허용). 사용자 id는 getUser()로 확인한 값만 씀 (CLAUDE.md 2장 3번)
export async function getMyProfile(supabase: SupabaseClient, userId: string): Promise<MyProfile | null> {
  const { data } = await supabase
    .from('qz_profiles')
    .select('display_name, role')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as MyProfile | null) ?? null;
}

// 로그인 뒤 돌아갈 주소는 앱 안 경로만 허용 (H-28)
export function safeNextPath(next: string | null, origin: string): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  try {
    const u = new URL(next, origin);
    return u.origin === origin ? `${u.pathname}${u.search}` : '/';
  } catch {
    return '/';
  }
}

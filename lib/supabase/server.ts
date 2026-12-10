import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { supabaseKey, supabaseUrl } from './env';

// 서버 렌더·Server Action용. 요청마다 새로 만들고, 쿠키의 세션(그 사용자의 권한)으로 DB를 부름 (DESIGN 1장)
// 사용자 판정은 supabase.auth.getUser()로만 함(getSession()은 판정에 쓰지 않음)
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Component에서는 쿠키를 쓸 수 없음. 세션 갱신은 proxy.ts가 함
        }
      },
    },
  });
}

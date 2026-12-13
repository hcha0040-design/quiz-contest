import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMyProfile } from '@/lib/profile';
import OnboardingForm from './OnboardingForm';

export const dynamic = 'force-dynamic';

// 로그인했고 역할이 없는 사람만. 역할이 있으면 / 로 보냄 (DESIGN 2장, D-Q1, D-Q17)
export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (await getMyProfile(supabase, user.id)) redirect('/');

  // 기본 이름은 깃허브 아이디
  const meta = user.user_metadata ?? {};
  const defaultName = String(meta.user_name ?? meta.preferred_username ?? '').slice(0, 30);

  return (
    <>
      <p>
        <Link href="/">← 첫 화면</Link>
      </p>
      <h1>역할과 이름 정하기</h1>
      <OnboardingForm defaultName={defaultName} />
    </>
  );
}

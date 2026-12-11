import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMyProfile } from '@/lib/profile';
import { toKstInputValue } from '@/lib/time';
import NewContestForm from './NewContestForm';

export const dynamic = 'force-dynamic';

// 대회 개최 화면: 출제자만 (R-10) 〔2.2절 1번〕. 화면에서 막는 것은 안내일 뿐이고, 실제로는 qz_create_contest가 막음
export default async function NewContestPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const profile = await getMyProfile(supabase, user.id);
  if (!profile) redirect('/onboarding');

  // 기본값은 서버 시계로 채우는 표시용 값임. 「지금 이후인가」는 DB의 now()가 판정함 (DESIGN 6.1, 6.2)
  const now = new Date();
  const defaultStarts = toKstInputValue(now);
  const defaultEnds = toKstInputValue(new Date(now.getTime() + 30 * 60 * 1000));

  return (
    <>
      <p>
        <Link href="/">← 첫 화면</Link>
      </p>
      <h1>대회 개최</h1>
      {profile.role === 'setter' ? (
        <NewContestForm defaultStarts={defaultStarts} defaultEnds={defaultEnds} />
      ) : (
        <p data-testid="result">막힘: 출제자만 대회를 열 수 있습니다</p>
      )}
    </>
  );
}

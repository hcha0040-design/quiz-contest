import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { formatKst } from '@/lib/time';
import { getMyProfile } from '@/lib/profile';
import { logout } from '@/app/login/actions';

// 목록은 요청마다 DB에서 읽음(빌드 때 굳히지 않음)
export const dynamic = 'force-dynamic';

type ContestRow = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: 'upcoming' | 'ongoing' | 'ended';
};

// 상태는 DB의 now()로 계산한 값을 그대로 보임 (CLAUDE.md 2장 2번)
const STATUS_LABEL: Record<ContestRow['status'], string> = {
  upcoming: '시작 전',
  ongoing: '진행 중',
  ended: '끝남',
};

// 첫 화면: 시작 전·진행 중·끝난 대회를 모두, 쪽 나누기·개수 제한 없이 보임 〔2.6.1항〕 (PRD 10장, DESIGN 2장)
// 외부인도 볼 수 있음. qz_list_contests는 setter_id를 돌려주지 않음 (DESIGN 4.3)
export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const profile = user ? await getMyProfile(supabase, user.id) : null;
  const { data, error } = await supabase.rpc('qz_list_contests');
  const contests = (data ?? []) as ContestRow[];

  return (
    <>
      <div className="top-bar">
        <h1>공정한 퀴즈 대회</h1>
        {user ? (
          <div className="top-bar">
            {profile ? (
              <span>
                {profile.display_name} ({profile.role === 'setter' ? '출제자' : '응시자'})
              </span>
            ) : (
              <Link href="/onboarding">역할 정하기</Link>
            )}
            <form action={logout}>
              <button type="submit" data-testid="logout">
                로그아웃
              </button>
            </form>
          </div>
        ) : (
          <Link href="/login">로그인</Link>
        )}
      </div>
      <h2>대회 목록</h2>
      {error ? (
        <p data-testid="result">실패: 대회 목록을 읽지 못했습니다</p>
      ) : contests.length === 0 ? (
        <p>아직 대회가 없습니다.</p>
      ) : (
        <table className="contest-list">
          <thead>
            <tr>
              <th>대회</th>
              <th>상태</th>
              <th>시작</th>
              <th>종료</th>
            </tr>
          </thead>
          <tbody>
            {contests.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link href={`/contests/${c.id}`} data-testid="contest-link">
                    {c.title}
                  </Link>
                </td>
                <td>{STATUS_LABEL[c.status]}</td>
                <td>{formatKst(c.starts_at)}</td>
                <td>{formatKst(c.ends_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

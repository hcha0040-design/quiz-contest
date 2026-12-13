import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

// 주소의 error 값은 정해 둔 문구로만 바꿔 보임(주소에 넣은 글을 그대로 보이지 않음)
const ERRORS: Record<string, string> = {
  github: '실패: 깃허브 로그인을 마치지 못했습니다',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect('/');
  const { error } = await searchParams;

  return (
    <>
      <p>
        <Link href="/">← 첫 화면</Link>
      </p>
      <h1>로그인</h1>
      <LoginForm initialResult={(error && ERRORS[error]) || null} />
    </>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isUuid, type ContestDetail } from '@/lib/contest';
import AttemptForm, { type AttemptQuestion } from './AttemptForm';

export const dynamic = 'force-dynamic';

type AttemptData = {
  attempt_id: string;
  contest_id: string;
  contest_title: string;
  started_at: string;
  deadline: string;
  submitted_at: string | null;
  is_late: boolean | null;
  leave_count: number;
  server_now: string;
  questions: AttemptQuestion[];
};

// 응시 화면 (DESIGN 2.2). 그 응시를 시작한 응시자 본인만
// 응시 id는 주소로 받지 않고, qz_get_contest가 auth.uid()로 찾은 내 응시를 씀. 문항은 qz_get_attempt_questions가
// 본인인지 다시 확인하고, 정답·판단 기준·근거는 돌려주지 않음 (H-01, H-33)
export default async function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const back = (
    <p>
      <Link href={`/contests/${id}`}>← 대회 화면</Link>
    </p>
  );

  const { data: cData, error: cError } = await supabase.rpc('qz_get_contest', { p_contest_id: id });
  if (cError) {
    return (
      <>
        {back}
        <p data-testid="result">실패: 대회를 읽지 못했습니다</p>
      </>
    );
  }
  if (!cData) notFound();
  const c = cData as ContestDetail;
  if (!c.my_attempt) {
    return (
      <>
        {back}
        <p data-testid="result">막힘: 이 대회에 시작한 응시가 없습니다</p>
      </>
    );
  }

  const { data, error } = await supabase.rpc('qz_get_attempt_questions', { p_attempt_id: c.my_attempt.id });
  if (error || !data) {
    return (
      <>
        {back}
        <p data-testid="result">{error?.message?.startsWith('막힘:') ? error.message : '실패: 응시를 읽지 못했습니다'}</p>
      </>
    );
  }
  const a = data as AttemptData;

  return (
    <>
      {back}
      <h1>{a.contest_title}</h1>
      <AttemptForm
        contestId={id}
        attemptId={a.attempt_id}
        questions={a.questions}
        deadline={a.deadline}
        serverNow={a.server_now}
        leaveCount={a.leave_count}
        submitted={!!a.submitted_at}
      />
    </>
  );
}

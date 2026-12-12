import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMyProfile } from '@/lib/profile';
import { formatKst, toKstInputValue } from '@/lib/time';
import { QUESTION_COLUMNS, STATUS_LABEL, isUuid, type ContestDetail, type QuestionRow } from '@/lib/contest';
import ContestOwnerForms from './ContestOwnerForms';
import SourceSection from './SourceSection';
import QuestionForm from './QuestionForm';
import DraftCard from './DraftCard';
import ApprovedCard from './ApprovedCard';
import { ResultArea } from './ResultArea';
import StartAttempt from './StartAttempt';
import MyAnswers, { type MyAnswersData } from './MyAnswers';
import Leaderboard, { type LeaderboardRow } from './Leaderboard';
import AttemptList, { type AttemptListRow } from './AttemptList';

export const dynamic = 'force-dynamic';
// AI 초안 Server Action(aiDraft)이 이 화면의 함수에서 실행됨. 55초 마감 + 여유 (DESIGN 7.3, Vercel Hobby에서 쓸 수 있는 값)
export const maxDuration = 60;

// 대회 화면 (DESIGN 2.1). 누구나 볼 수 있고, 보이는 구역은 사람마다 다름
// 주인인지·시작했는지는 DB 함수 qz_get_contest가 DB 값과 now()로 알려 준 것을 씀. 화면에서 숨기는 것은 안내이고,
// 막는 것은 DB 함수임 (CLAUDE.md 2장 7번)
export default async function ContestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('qz_get_contest', { p_contest_id: id });
  if (error) {
    return (
      <>
        <p>
          <Link href="/">← 첫 화면</Link>
        </p>
        <p data-testid="result">실패: 대회를 읽지 못했습니다</p>
      </>
    );
  }
  if (!data) notFound();
  const c = data as ContestDetail;
  const ownerBeforeStart = c.is_owner && c.status === 'upcoming';

  // 순위표: 누구나(외부인 포함) 항상 (R-57, R-58). 응시 목록: 대회 주인만 (R-42)
  const [lb, al] = await Promise.all([
    supabase.rpc('qz_get_leaderboard', { p_contest_id: c.id }),
    c.is_owner ? supabase.rpc('qz_get_attempt_list', { p_contest_id: c.id }) : Promise.resolve(null),
  ]);
  const leaderboard = (lb.data ?? []) as LeaderboardRow[];
  // 읽기에 실패하면 빈 목록으로 보이지 않고 result에 「실패」를 보임 (R-70, rules-checker ⑤ 지적 3)
  const attemptList = al && !al.error ? ((al.data ?? []) as AttemptListRow[]) : null;
  const readErrors: string[] = [];
  if (al?.error) readErrors.push('응시 목록');

  // 응시자 구역 (DESIGN 2.1). 역할은 자기 프로필(RLS: 자기 행만), 응시 상태는 qz_get_contest가 auth.uid()로 찾은 값
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const profile = user ? await getMyProfile(supabase, user.id) : null;
  const isPlayer = profile?.role === 'player';
  // 응시 시작 단추: 진행 중, 승인 문항 5~20개(startable), 이 대회 응시 없음 (R-31, R-32)
  const canStart = isPlayer && c.startable && !c.my_attempt;
  // 이어 풀기: 응시를 시작했고 아직 내지 않음. start-attempt 표지를 붙이지 않음 (R-34)
  const canResume = isPlayer && !!c.my_attempt && !c.my_attempt.submitted_at;
  // 내 답안: 제출한 응시자 본인 (R-62). 정답은 공개 시각 뒤에만 DB가 넣어 줌 (R-61, R-64)
  let myAnswers: MyAnswersData | null = null;
  if (isPlayer && c.my_attempt?.submitted_at) {
    const { data: mine, error: mineError } = await supabase.rpc('qz_get_my_answers', { p_contest_id: c.id });
    myAnswers = (mine as MyAnswersData | null) ?? null;
    if (mineError || !myAnswers) readErrors.push('내 답안');
  }

  // 대회 주인만: 자료. RLS가 주인에게만 행을 돌려줌 (DESIGN 4.2, H-03). 주인이 아니면 읽지 않음
  // 문항(정답 포함)도 대회 주인에게만. 주인이 아니면 읽지 않고, RLS도 주인이 아니면 0행을 돌려줌 (R-04, R-67, H-01)
  let sourceText = '';
  let questions: QuestionRow[] = [];
  if (c.is_owner) {
    const [src, qs] = await Promise.all([
      supabase.from('qz_contest_sources').select('source_text').eq('contest_id', c.id).maybeSingle(),
      supabase.from('qz_questions').select(QUESTION_COLUMNS).eq('contest_id', c.id).order('created_at', { ascending: true }),
    ]);
    sourceText = src.data?.source_text ?? '';
    questions = (qs.data ?? []) as QuestionRow[];
  }
  const drafts = questions.filter((q) => !q.approved);
  const approved = questions.filter((q) => q.approved);

  return (
    <>
      <p>
        <Link href="/">← 첫 화면</Link>
      </p>
      <section className="box">
        <h1>{c.title}</h1>
        <dl className="info">
          <dt>상태</dt>
          <dd>{STATUS_LABEL[c.status]}</dd>
          <dt>시작</dt>
          <dd>{formatKst(c.starts_at)}</dd>
          <dt>종료</dt>
          <dd>{formatKst(c.ends_at)}</dd>
        </dl>
      </section>

      {lb.error ? <p>순위표를 읽지 못했습니다.</p> : <Leaderboard rows={leaderboard} />}

      {/* 주인·응시자 구역의 결과는 ResultArea가 보이는 result 하나에 모음 (rules-checker ④ 지적 1) */}
      {/* renderKey: 이 화면을 그릴 때마다 새 값. 동작의 result를 다시 그린 화면이 반영된 뒤에 보이는 데 씀 (E-14) */}
      <ResultArea
        initialText={readErrors.length ? `실패: ${readErrors.join('·')}을 읽지 못했습니다` : null}
        renderKey={crypto.randomUUID()}
      >
        {canStart ? <StartAttempt contestId={c.id} /> : null}
        {canResume ? (
          <section className="box">
            <Link href={`/contests/${c.id}/attempt`}>이어 풀기</Link>
            <p>응시를 시작했고 아직 제출하지 않았습니다.</p>
          </section>
        ) : null}
        {myAnswers ? <MyAnswers data={myAnswers} /> : null}

        {ownerBeforeStart ? (
          <ContestOwnerForms
            contestId={c.id}
            title={c.title}
            startsValue={toKstInputValue(new Date(c.starts_at))}
            endsValue={toKstInputValue(new Date(c.ends_at))}
          />
        ) : null}

        {attemptList ? <AttemptList rows={attemptList} /> : null}

        {c.is_owner ? <SourceSection contestId={c.id} initialText={sourceText} editable={ownerBeforeStart} /> : null}

        {ownerBeforeStart ? <QuestionForm contestId={c.id} /> : null}

        {c.is_owner ? (
          <section className="box">
            <h2>초안 ({drafts.length}개)</h2>
            {drafts.length === 0 ? <p>초안이 없습니다.</p> : null}
            {drafts.map((q) => (
              <DraftCard key={q.id} contestId={c.id} q={q} editable={ownerBeforeStart} />
            ))}
          </section>
        ) : null}

        {c.is_owner ? (
          <section className="box">
            {/* 응시하려면 승인 문항 5~20개 (R-31, R-31a). 개수는 DB가 센 값 */}
            <h2>승인 문항 ({c.approved_count ?? approved.length}개, 응시 시작에 5~20개 필요)</h2>
            {approved.length === 0 ? <p>승인한 문항이 없습니다.</p> : null}
            {approved.map((q) => (
              <ApprovedCard key={q.id} contestId={c.id} q={q} editable={ownerBeforeStart} />
            ))}
          </section>
        ) : null}
      </ResultArea>
    </>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { formatKst, toKstInputValue } from '@/lib/time';
import { STATUS_LABEL, isUuid, type ContestDetail } from '@/lib/contest';
import ContestOwnerForms from './ContestOwnerForms';
import SourceSection from './SourceSection';

export const dynamic = 'force-dynamic';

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

  // 대회 주인만: 자료. RLS가 주인에게만 행을 돌려줌 (DESIGN 4.2, H-03). 주인이 아니면 읽지 않음
  let sourceText = '';
  if (c.is_owner) {
    const src = await supabase.from('qz_contest_sources').select('source_text').eq('contest_id', c.id).maybeSingle();
    sourceText = src.data?.source_text ?? '';
  }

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

      {ownerBeforeStart ? (
        <ContestOwnerForms
          contestId={c.id}
          title={c.title}
          startsValue={toKstInputValue(new Date(c.starts_at))}
          endsValue={toKstInputValue(new Date(c.ends_at))}
        />
      ) : null}

      {c.is_owner ? <SourceSection contestId={c.id} initialText={sourceText} editable={ownerBeforeStart} /> : null}
    </>
  );
}

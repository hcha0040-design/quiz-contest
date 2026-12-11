'use client';

import { useState, useTransition } from 'react';
import { unapproveQuestion, type ActionState } from './actions';
import type { QuestionRow } from '@/lib/contest';
import QuestionText from './QuestionText';

// 승인 카드: 카드 1개에 승인 문항 1개 (DESIGN 2.1)
// - question-approve는 두지 않음 〔2.6.5항 「승인한 문항에는 두지 말아야 함」〕
// - 승인 취소 단추에는 공고 목록에 없는 다른 표지 question-unapprove를 붙임 〔2.6.5항 「승인 취소 단추를 두면 다른 표지」〕 (R-27)
// - 단추는 시작 전에만. 시작 뒤 승인 취소는 DB 함수와 트리거가 막음 (R-15)
export default function ApprovedCard({ contestId, q, editable }: { contestId: string; q: QuestionRow; editable: boolean }) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();

  return (
    <article className="card approved">
      <p className="card-label">승인됨{q.origin === 'ai' ? ' (AI)' : ''}</p>
      <QuestionText q={q} />
      {editable ? (
        <div className="row">
          <button
            type="button"
            data-testid="question-unapprove"
            disabled={pending}
            onClick={() => startTransition(async () => setState(await unapproveQuestion(contestId, q.id)))}
          >
            승인 취소
          </button>
        </div>
      ) : null}
      {state?.result ? <p data-testid="result">{state.result}</p> : null}
    </article>
  );
}

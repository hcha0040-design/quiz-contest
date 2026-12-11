'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { approveQuestion, deleteQuestion, updateQuestion } from './actions';
import type { QuestionRow } from '@/lib/contest';
import QuestionText from './QuestionText';
import { useRunWithResult } from './ResultArea';

// 초안 카드: 카드 1개에 초안 1개 〔2.6.10항 「초안은 본문 글과 question-approve가 같은 카드 안」 · 12-04 더함〕 (DESIGN 2.1, DQ-9)
// - 본문은 글자로 보임(입력 칸 값으로만 두지 않음). 펼쳐 고치는 동안에도 본문 글은 카드에 그대로 보임
// - 펼친 수정 칸에는 question-* 표지를 붙이지 않음(새 문항 양식과 겹치지 않게)
// - 단추는 시작 전에만. 막는 것은 DB 함수임 (R-27a, R-27b)
// - 결과는 카드가 아니라 화면의 result 하나에 보임 (ResultArea)
export default function DraftCard({ contestId, q, editable }: { contestId: string; q: QuestionRow; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const run = useRunWithResult();
  const [pending, startTransition] = useTransition();

  function onEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const r = await run(() => updateQuestion(contestId, q.id, null, fd));
      if (r?.ok) setOpen(false);
    });
  }

  function onDelete() {
    if (!window.confirm('이 초안을 지울까요?')) return;
    startTransition(async () => {
      await run(() => deleteQuestion(contestId, q.id));
    });
  }

  return (
    <article className="card">
      <p className="card-label">초안{q.origin === 'ai' ? ' (AI)' : ''}</p>
      <QuestionText q={q} />
      {editable ? (
        <div className="row">
          {/* 초안마다 1개, 본문 글과 같은 카드 안 〔2.6.5항 question-approve〕〔2.6.10항〕. 승인 조건은 DB 함수가 검사함 (R-25a~d) */}
          <button
            type="button"
            data-testid="question-approve"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await run(() => approveQuestion(contestId, q.id));
              })
            }
          >
            승인
          </button>
          <button type="button" onClick={() => setOpen((v) => !v)} disabled={pending}>
            {open ? '고치기 닫기' : '고치기'}
          </button>
          <button type="button" onClick={onDelete} disabled={pending}>
            삭제
          </button>
        </div>
      ) : null}
      {editable && open ? (
        <form onSubmit={onEdit} className="wide-form edit-form">
          <label>
            본문
            <textarea name="body" rows={3} defaultValue={q.body} />
          </label>
          {[1, 2, 3, 4].map((n) => (
            <label key={n}>
              선택지 {n}
              <input type="text" name={`choice_${n}`} defaultValue={q.choices[n - 1] ?? ''} />
            </label>
          ))}
          <label>
            정답 (선택지 번호 1~4)
            <input type="text" inputMode="numeric" name="correct" defaultValue={String(q.correct_choice)} />
          </label>
          <label>
            판단 기준
            <textarea name="criterion" rows={2} defaultValue={q.criterion} />
          </label>
          <label>
            근거 문장
            <textarea name="evidence" rows={2} defaultValue={q.evidence} />
          </label>
          <label>
            근거의 출처
            <input type="text" name="evidence_source" defaultValue={q.evidence_source} />
          </label>
          <div className="row">
            <button type="submit" disabled={pending}>
              초안 고치기 저장
            </button>
          </div>
        </form>
      ) : null}
    </article>
  );
}

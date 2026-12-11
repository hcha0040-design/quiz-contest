'use client';

import { useActionState } from 'react';
import { deleteContest, updateContest, type ActionState } from './actions';

// 대회 수정·삭제 (대회 주인, 시작 전). 공고 목록에 이 단추의 표지가 없으므로 data-testid를 붙이지 않음 (DESIGN 2.1, DQ-8)
export default function ContestOwnerForms({
  contestId,
  title,
  startsValue,
  endsValue,
}: {
  contestId: string;
  title: string;
  startsValue: string;
  endsValue: string;
}) {
  const [editState, editAction, editPending] = useActionState<ActionState, FormData>(updateContest.bind(null, contestId), null);
  const [delState, delAction, delPending] = useActionState<ActionState, FormData>(deleteContest.bind(null, contestId), null);

  return (
    <section className="box">
      <h2>대회 수정·삭제 (시작 전에만)</h2>
      <form action={editAction} className="login-form">
        <label>
          대회 이름
          <input type="text" name="title" defaultValue={title} />
        </label>
        <label>
          시작 시각 (한국 시각)
          <input type="datetime-local" name="starts_at" defaultValue={startsValue} />
        </label>
        <label>
          종료 시각 (한국 시각)
          <input type="datetime-local" name="ends_at" defaultValue={endsValue} />
        </label>
        <button type="submit" disabled={editPending}>
          대회 고치기
        </button>
      </form>
      {editState?.result ? <p data-testid="result">{editState.result}</p> : null}
      <form
        action={delAction}
        onSubmit={(e) => {
          // 지우기 전에 확인 창 (PLAN ④ 「삭제는 확인 창」)
          if (!window.confirm('이 대회와 자료·문항을 모두 지웁니다. 지울까요?')) e.preventDefault();
        }}
      >
        <button type="submit" disabled={delPending}>
          대회 지우기
        </button>
      </form>
      {delState?.result ? <p data-testid="result">{delState.result}</p> : null}
    </section>
  );
}

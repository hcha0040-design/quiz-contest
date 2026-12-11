'use client';

import { useTransition, type FormEvent } from 'react';
import { deleteContest, updateContest } from './actions';
import { useRunWithResult } from './ResultArea';

// 대회 수정·삭제 (대회 주인, 시작 전). 공고 목록에 이 단추의 표지가 없으므로 data-testid를 붙이지 않음 (DESIGN 2.1, DQ-8)
// 결과는 화면의 result 하나에 보임 (ResultArea)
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
  const run = useRunWithResult();
  const [pending, startTransition] = useTransition();

  function onEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      await run(() => updateContest(contestId, null, fd));
    });
  }

  function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // 지우기 전에 확인 창 (PLAN ④ 「삭제는 확인 창」). 지워지면 서버가 첫 화면으로 보냄
    if (!window.confirm('이 대회와 자료·문항을 모두 지웁니다. 지울까요?')) return;
    startTransition(async () => {
      await run(() => deleteContest(contestId, null, new FormData()));
    });
  }

  return (
    <section className="box">
      <h2>대회 수정·삭제 (시작 전에만)</h2>
      <form onSubmit={onEdit} className="login-form">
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
        <button type="submit" disabled={pending}>
          대회 고치기
        </button>
      </form>
      <form onSubmit={onDelete}>
        <button type="submit" disabled={pending}>
          대회 지우기
        </button>
      </form>
    </section>
  );
}

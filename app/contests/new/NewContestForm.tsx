'use client';

import { useActionState } from 'react';
import { createContest, type ContestFormState } from './actions';

// 대회 개최 양식 〔2.6.3항〕. 시각 칸은 datetime-local(채점 프로그램은 2026-12-15T09:00 형식으로 넣음) 〔2.6.10항〕
export default function NewContestForm({ min, defaultStarts, defaultEnds }: { min: string; defaultStarts: string; defaultEnds: string }) {
  const [state, formAction, pending] = useActionState<ContestFormState, FormData>(createContest, null);

  return (
    <>
      <form action={formAction} className="login-form">
        <label>
          대회 이름 (1~100자)
          <input type="text" name="title" data-testid="contest-title" />
        </label>
        <label>
          시작 시각 (한국 시각)
          <input type="datetime-local" name="starts_at" data-testid="contest-starts" min={min} defaultValue={defaultStarts} />
        </label>
        <label>
          종료 시각 (한국 시각, 시작부터 6분~24시간)
          <input type="datetime-local" name="ends_at" data-testid="contest-ends" min={min} defaultValue={defaultEnds} />
        </label>
        <button type="submit" data-testid="contest-save" disabled={pending}>
          저장
        </button>
      </form>
      {state?.result ? <p data-testid="result">{state.result}</p> : null}
    </>
  );
}

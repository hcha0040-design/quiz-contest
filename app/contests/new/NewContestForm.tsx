'use client';

import { useActionState } from 'react';
import { createContest, type ContestFormState } from './actions';

// 대회 개최 양식 〔2.6.3항〕. 시각 칸은 datetime-local(채점 프로그램은 2026-12-15T09:00 형식으로 넣음) 〔2.6.10항〕
// min·required 같은 브라우저 검사를 두지 않음: 지난 시각이나 6분~24시간 밖의 길이도 서버까지 가서 DB 함수가 막고,
// result에 「막힘: …」이 보여야 함 (R-12, R-13, R-70, DESIGN 6.2. 사용자 결정 2026-12-11)
export default function NewContestForm({ defaultStarts, defaultEnds }: { defaultStarts: string; defaultEnds: string }) {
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
          <input type="datetime-local" name="starts_at" data-testid="contest-starts" defaultValue={defaultStarts} />
        </label>
        <label>
          종료 시각 (한국 시각, 시작부터 6분~24시간)
          <input type="datetime-local" name="ends_at" data-testid="contest-ends" defaultValue={defaultEnds} />
        </label>
        <button type="submit" data-testid="contest-save" disabled={pending}>
          저장
        </button>
      </form>
      {state?.result ? <p data-testid="result">{state.result}</p> : null}
    </>
  );
}

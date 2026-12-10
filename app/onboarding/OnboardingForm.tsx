'use client';

import { useActionState } from 'react';
import { chooseRole, type OnboardingState } from './actions';

export default function OnboardingForm({ defaultName }: { defaultName: string }) {
  const [state, formAction, pending] = useActionState<OnboardingState, FormData>(chooseRole, null);

  return (
    <>
      <form action={formAction} className="login-form">
        <fieldset>
          <legend>역할 (한 번 정하면 바꿀 수 없음)</legend>
          <label>
            <input type="radio" name="role" value="setter" required /> 출제자
          </label>
          <label>
            <input type="radio" name="role" value="player" /> 응시자
          </label>
        </fieldset>
        <label>
          이름 (1~30자, 순위표에 보임)
          <input type="text" name="display_name" defaultValue={defaultName} maxLength={30} required />
        </label>
        <button type="submit" disabled={pending}>
          저장
        </button>
      </form>
      {state?.result ? <p data-testid="result">{state.result}</p> : null}
    </>
  );
}

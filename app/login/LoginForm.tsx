'use client';

import { useActionState } from 'react';
import { loginWithEmail, loginWithGithub, type LoginState } from './actions';

export default function LoginForm({ initialResult }: { initialResult: string | null }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginWithEmail, null);
  const result = state?.result ?? initialResult;

  return (
    <>
      <form action={loginWithGithub}>
        <button type="submit" data-testid="login-github">
          깃허브로 로그인
        </button>
      </form>

      <h2>채점용 이메일 로그인</h2>
      <form action={formAction} className="login-form">
        <label>
          이메일
          <input type="email" name="email" autoComplete="username" required data-testid="login-email" />
        </label>
        <label>
          비밀번호
          <input type="password" name="password" autoComplete="current-password" required data-testid="login-password" />
        </label>
        <button type="submit" disabled={pending} data-testid="login-submit">
          로그인
        </button>
      </form>
      {result ? <p data-testid="result">{result}</p> : null}
    </>
  );
}

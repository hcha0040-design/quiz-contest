'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { ActionState } from './actions';

// 대회 화면의 result는 하나만 둠 〔2.6.6항 result〕 (R-70, rules-checker ④ 지적 1, 2026-12-11 사용자 결정)
// - 자료 저장, 문항 저장, 승인, 승인 취소, 초안 고치기·삭제, 대회 수정·삭제의 결과가 모두 이 한 곳에 나옴
// - 새 동작을 시작하면 이전 결과를 지우고, 결과가 오면 그 글로 바꿈. 같은 글이 연달아 나와도 새로 나타남
// - 화면 위쪽에 붙어 있어(sticky) 아래 카드에서 눌러도 보임
type Run = (action: () => Promise<ActionState>) => Promise<ActionState>;

const ResultContext = createContext<Run | null>(null);

export function ResultArea({ children }: { children: ReactNode }) {
  const [text, setText] = useState<string | null>(null);

  const run: Run = async (action) => {
    setText(null);
    const r = await action();
    setText(r?.result ?? null);
    return r;
  };

  return (
    <ResultContext.Provider value={run}>
      {text ? (
        <p data-testid="result" role="status" className="result-bar">
          {text}
        </p>
      ) : null}
      {children}
    </ResultContext.Provider>
  );
}

// 결과를 화면의 result 하나에 보이며 Server Action을 부름
export function useRunWithResult(): Run {
  const run = useContext(ResultContext);
  if (!run) throw new Error('ResultArea 안에서만 쓸 수 있습니다');
  return run;
}

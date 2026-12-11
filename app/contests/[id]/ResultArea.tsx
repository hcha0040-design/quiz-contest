'use client';

import { createContext, useContext, useState, useTransition, type ReactNode } from 'react';
import type { ActionState } from './actions';

// 대회 화면의 result는 하나만 둠 〔2.6.6항 result〕 (R-70, rules-checker ④ 지적 1, 2026-12-11 사용자 결정)
// - 자료 저장, 문항 저장, 승인, 승인 취소, 초안 고치기·삭제, 대회 수정·삭제의 결과가 모두 이 한 곳에 나옴
// - 누르는 즉시 이전 결과를 지우고, 결과가 오면 그 글로 바꿈. 같은 글이 연달아 나와도 새로 나타남
//   지우기는 startTransition 밖(누른 그때)에서 함. 안에서 지우면 동작이 끝날 때까지 화면에 반영되지 않음 (E-06)
// - 화면 위쪽에 붙어 있어(sticky) 아래 카드에서 눌러도 보임
type SetText = (text: string | null) => void;

const ResultContext = createContext<SetText | null>(null);

// initialText: 화면을 그릴 때 서버가 읽기에 실패한 경우의 「실패: …」 글. 같은 result 하나에 보임 (rules-checker ⑤ 지적 3)
export function ResultArea({ children, initialText = null }: { children: ReactNode; initialText?: string | null }) {
  const [text, setText] = useState<string | null>(initialText);

  return (
    <ResultContext.Provider value={setText}>
      {text ? (
        <p data-testid="result" role="status" className="result-bar">
          {text}
        </p>
      ) : null}
      {children}
    </ResultContext.Provider>
  );
}

// [진행 중인지, 시작하기]. 시작하기는 이전 결과를 바로 지우고 Server Action을 부른 뒤 결과를 result 하나에 보임
export function useResultAction(): [boolean, (action: () => Promise<ActionState>, after?: (r: ActionState) => void) => void] {
  const setText = useContext(ResultContext);
  const [pending, startTransition] = useTransition();
  if (!setText) throw new Error('ResultArea 안에서만 쓸 수 있습니다');

  function start(action: () => Promise<ActionState>, after?: (r: ActionState) => void) {
    setText!(null);
    startTransition(async () => {
      const r = await action();
      setText!(r?.result ?? null);
      after?.(r);
    });
  }

  return [pending, start];
}

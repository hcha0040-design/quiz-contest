'use client';

import { createContext, useContext, useEffect, useState, useTransition, type ReactNode } from 'react';
import type { ActionState } from './actions';

// 대회 화면의 result는 하나만 둠 〔2.6.6항 result〕 (R-70, rules-checker ④ 지적 1, 2026-12-11 사용자 결정)
// - 자료 저장, 문항 저장, 승인, 승인 취소, 초안 고치기·삭제, 대회 수정·삭제의 결과가 모두 이 한 곳에 나옴
// - 누르는 즉시 이전 결과를 지우고, 결과가 오면 그 글로 바꿈. 같은 글이 연달아 나와도 새로 나타남
//   지우기는 startTransition 밖(누른 그때)에서 함. 안에서 지우면 동작이 끝날 때까지 화면에 반영되지 않음 (E-06)
// - result는 그 동작으로 바뀐 화면(새 초안 카드, 승인 상태 등)이 반영된 뒤에 보임 (E-14, 2026-12-12 사용자 결정)
//   채점 프로그램은 result를 보고 바로 그 본문의 question-approve를 누름 〔2.6.10항〕. Server Action의 응답에는
//   결과 글이 먼저 오고, revalidatePath로 다시 그린 화면이 몇 초 뒤에 따라와 그 사이에는 새 카드가 없었음
//   그래서 refreshed인 결과는, 누를 때의 renderKey(서버가 화면을 그릴 때마다 새로 만드는 값)가 바뀐 뒤에 보임
//   막힘·실패처럼 화면을 다시 그리지 않는 결과는 바로 보임
// - 화면 위쪽에 붙어 있어(sticky) 아래 카드에서 눌러도 보임
type Shown = { text: string | null; waitKey: string | null };
type Ctx = { renderKey: string; set: (s: Shown) => void };

// 다시 그린 화면이 끝내 오지 않을 때(연결 끊김 등) 결과를 그래도 보이기까지 기다리는 시간
const WAIT_LIMIT_MS = 20000;

const ResultContext = createContext<Ctx | null>(null);

// initialText: 화면을 그릴 때 서버가 읽기에 실패한 경우의 「실패: …」 글. 같은 result 하나에 보임 (rules-checker ⑤ 지적 3)
// renderKey: 서버가 대회 화면을 그릴 때마다 새로 만든 값 (E-14)
export function ResultArea({ children, initialText = null, renderKey }: { children: ReactNode; initialText?: string | null; renderKey: string }) {
  const [shown, setShown] = useState<Shown>({ text: initialText, waitKey: null });
  const waiting = shown.text !== null && shown.waitKey !== null && shown.waitKey === renderKey;

  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setShown((s) => (s.waitKey === renderKey ? { text: s.text, waitKey: null } : s)), WAIT_LIMIT_MS);
    return () => clearTimeout(t);
  }, [waiting, renderKey]);

  const text = waiting ? null : shown.text;

  return (
    <ResultContext.Provider value={{ renderKey, set: setShown }}>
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
  const ctx = useContext(ResultContext);
  const [pending, startTransition] = useTransition();
  if (!ctx) throw new Error('ResultArea 안에서만 쓸 수 있습니다');
  const { renderKey, set } = ctx;

  function start(action: () => Promise<ActionState>, after?: (r: ActionState) => void) {
    // 누를 때 보고 있던 화면의 renderKey. 다시 그린 화면이 결과보다 먼저 와도 이 값과 다르므로 바로 보임
    const keyAtClick = renderKey;
    set({ text: null, waitKey: null });
    startTransition(async () => {
      const r = await action();
      set({ text: r?.result ?? null, waitKey: r?.refreshed ? keyAtClick : null });
      after?.(r);
    });
  }

  return [pending, start];
}

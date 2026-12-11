'use client';

import { useActionState, useState } from 'react';
import { saveSource, type ActionState } from './actions';

// 자료 구역 (대회 주인) 〔2.6.4항 source-text, source-save, ai-draft〕 (DESIGN 2.1)
// - 시작 전에는 고칠 수 있고, 시작 뒤에는 읽기만 (D-Q10). 시작 뒤 저장은 DB 함수도 막음 (R-15)
// - 글 칸은 상태로 들고 있어, 저장이 막혀도 넣은 글이 지워지지 않음
// - ai-draft는 자리만 둠. ⑥에서 연결함 (PLAN ④)
export default function SourceSection({ contestId, initialText, editable }: { contestId: string; initialText: string; editable: boolean }) {
  const [text, setText] = useState(initialText);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveSource.bind(null, contestId), null);

  return (
    <section className="box">
      <h2>자료</h2>
      {editable ? (
        <>
          <form action={formAction} className="wide-form">
            <label>
              대회의 자료 (붙여 넣은 글, 20,000자 이하). 승인하려면 근거 문장이 이 자료에 그대로 있어야 함
              <textarea name="source_text" data-testid="source-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <div className="row">
              <button type="submit" data-testid="source-save" disabled={pending}>
                자료 저장
              </button>
              <button type="button" data-testid="ai-draft" disabled>
                AI 초안 만들기 (준비 중)
              </button>
            </div>
          </form>
          {state?.result ? <p data-testid="result">{state.result}</p> : null}
        </>
      ) : (
        <pre className="source-view">{initialText || '(자료 없음)'}</pre>
      )}
    </section>
  );
}

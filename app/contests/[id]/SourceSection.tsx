'use client';

import { useState, type FormEvent } from 'react';
import { aiDraft, saveSource } from './actions';
import { useResultAction } from './ResultArea';

// 자료 구역 (대회 주인) 〔2.6.4항 source-text, source-save, ai-draft〕 (DESIGN 2.1)
// - 시작 전에는 고칠 수 있고, 시작 뒤에는 읽기만 (D-Q10). 시작 뒤 저장은 DB 함수도 막음 (R-15)
// - 글 칸은 상태로 들고 있어, 저장이 막혀도 넣은 글이 지워지지 않음
// - ai-draft: 현재 칸의 자료를 저장한 뒤 초안을 만듦 (R-23, D-Q23). 처리 중에는 두 단추를 모두 누를 수 없음 (R-24a)
//   실패하면 result에 「실패: …」, 새 문항 양식으로 화면을 옮김 (R-24, DESIGN 7.3)
//   함수가 끊겨 응답이 오지 않아도 「실패」로 끝나게 함 (DESIGN 7.3 안전망)
// - 결과는 화면의 result 하나에 보임 (ResultArea)
const AI_TIMEOUT = '실패: 응답 시간이 지났습니다. 아래 문항 넣기 칸에 손으로 문항을 넣어 주세요.';

export default function SourceSection({ contestId, initialText, editable }: { contestId: string; initialText: string; editable: boolean }) {
  const [text, setText] = useState(initialText);
  const [pending, start] = useResultAction();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(() => saveSource(contestId, null, fd));
  }

  function onAiDraft() {
    start(
      () => aiDraft(contestId, text).catch(() => ({ result: AI_TIMEOUT })),
      (r) => {
        if (r?.result.startsWith('실패:')) {
          document.getElementById('question-form')?.scrollIntoView({ block: 'start' });
          document.querySelector<HTMLTextAreaElement>('[data-testid="question-body"]')?.focus({ preventScroll: true });
        }
      },
    );
  }

  return (
    <section className="box">
      <h2>자료</h2>
      {editable ? (
        <form onSubmit={onSubmit} className="wide-form">
          <label>
            대회의 자료 (붙여 넣은 글, 20,000자 이하). 승인하려면 근거 문장이 이 자료에 그대로 있어야 함
            <textarea name="source_text" data-testid="source-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="row">
            <button type="submit" data-testid="source-save" disabled={pending}>
              자료 저장
            </button>
            <button type="button" data-testid="ai-draft" disabled={pending} onClick={onAiDraft}>
              {pending ? '처리 중…' : 'AI 초안 만들기'}
            </button>
          </div>
        </form>
      ) : (
        <pre className="source-view">{initialText || '(자료 없음)'}</pre>
      )}
    </section>
  );
}

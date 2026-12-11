'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { addQuestion, type ActionState } from './actions';

// 새 문항 양식 (대회 주인, 시작 전) 〔2.6.4항〕〔2.6.5항〕〔2.6.10항〕 (DESIGN 2.1, DQ-9)
// - 대회 화면에 1개만 두고, 칸 7가지(본문, 선택지 4개, 정답, 판단 기준, 근거 문장, 근거의 출처)가 처음부터 모두 보임. 접거나 나누지 않음
// - 브라우저 검사(required, min 등)를 두지 않아, 규칙에 어긋난 값도 서버까지 가서 result에 「막힘」이 보임 (R-70)
// - 저장되면 칸을 비우고, 막히면 넣은 값을 그대로 둠
export default function QuestionForm({ contestId }: { contestId: string }) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    startTransition(async () => {
      const r = await addQuestion(contestId, null, fd);
      setState(r);
      if (r?.ok) form.reset();
    });
  }

  return (
    <section className="box">
      <h2>문항 넣기 (저장하면 초안이 됨)</h2>
      <form onSubmit={onSubmit} className="wide-form">
        <label>
          본문
          <textarea name="body" data-testid="question-body" rows={3} />
        </label>
        {[1, 2, 3, 4].map((n) => (
          <label key={n}>
            선택지 {n}
            <input type="text" name={`choice_${n}`} data-testid={`question-choice-${n}`} />
          </label>
        ))}
        <label>
          정답 (선택지 번호 1~4)
          <input type="text" inputMode="numeric" name="correct" data-testid="question-correct" />
        </label>
        <label>
          판단 기준 (본문·선택지에 가장·최초·최고·제일·최대·최소가 있으면 반드시)
          <textarea name="criterion" data-testid="question-criterion" rows={2} />
        </label>
        <label>
          근거 문장 (자료에 그대로 있는 문장)
          <textarea name="evidence" data-testid="question-evidence" rows={2} />
        </label>
        <label>
          근거의 출처
          <input type="text" name="evidence_source" data-testid="question-evidence-source" />
        </label>
        <div className="row">
          <button type="submit" data-testid="question-save" disabled={pending}>
            문항 저장
          </button>
        </div>
      </form>
      {state?.result ? <p data-testid="result">{state.result}</p> : null}
    </section>
  );
}

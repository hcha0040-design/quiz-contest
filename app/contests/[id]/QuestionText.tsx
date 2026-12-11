import type { QuestionRow } from '@/lib/contest';

// 문항 내용을 글자로 보임(대회 주인 카드). 사용자가 넣은 글은 React {글}로만 그림. HTML로 넣지 않음 (H-26, A-S-04, A-S-11)
export default function QuestionText({ q }: { q: QuestionRow }) {
  return (
    <>
      <p className="q-body">{q.body}</p>
      <ol className="q-choices">
        {q.choices.map((ch, i) => (
          <li key={i}>
            {ch}
            {q.correct_choice === i + 1 ? ' ← 정답' : ''}
          </li>
        ))}
      </ol>
      <dl className="info">
        <dt>판단 기준</dt>
        <dd>{q.criterion || '(없음)'}</dd>
        <dt>근거 문장</dt>
        <dd>{q.evidence || '(없음)'}</dd>
        <dt>근거의 출처</dt>
        <dd>{q.evidence_source || '(없음)'}</dd>
      </dl>
    </>
  );
}

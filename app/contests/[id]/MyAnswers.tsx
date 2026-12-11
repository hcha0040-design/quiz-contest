import { formatKst } from '@/lib/time';

export type MyAnswersData = {
  score: number;
  is_late: boolean;
  elapsed: number;
  revealed: boolean;
  reveal_at: string;
  answers: {
    question_id: string;
    position: number;
    body: string;
    choices: { no: number; text: string }[];
    my_choice: number | null;
    correct_choice?: number; // 공개 뒤에만 DB가 넣음 (R-61)
  }[];
};

// 내 답안 〔2.6.7항〕 (DESIGN 2.1, R-62~R-65). 제출한 응시자 본인에게만, 값은 qz_get_my_answers가 준 것
// - 공개 시각(종료 + 5분) 전에는 my-answer-row 안에 정답·정오에 관한 글을 두지 않음 (R-63)
//   문항 본문은 출제자가 쓴 글이라 「정답」 같은 낱말이 들어 있을 수 있으므로 줄 밖에 둠.
//   줄 안에는 my-choice와 공개 뒤의 correct-choice만 둠 (rules-checker ⑤ 지적 1)
// - 공개 뒤에만 correct-choice (R-64). 공개 여부도 DB가 now()로 정함
export default function MyAnswers({ data }: { data: MyAnswersData }) {
  const text = (q: MyAnswersData['answers'][number], no: number | null | undefined) =>
    no ? (q.choices.find((c) => c.no === no)?.text ?? '') : '고르지 않음';
  return (
    <section className="box" data-testid="my-answers">
      <h2>내 답안</h2>
      <p>
        점수 <span data-testid="my-score">{data.score}</span>점
        {data.is_late ? ' (지각 제출이라 0점, 순위표에서 빠짐)' : ` · 풀이 시간 ${data.elapsed}초`}
      </p>
      {data.revealed ? null : <p>정답은 {formatKst(data.reveal_at)}부터 함께 보입니다.</p>}
      <ol className="my-answers">
        {data.answers.map((q) => (
          <li key={q.question_id}>
            <p className="question-body">{q.body}</p>
            <div data-testid="my-answer-row">
              <p>
                내가 고른 답: <span data-testid="my-choice">{text(q, q.my_choice)}</span>
              </p>
              {data.revealed && q.correct_choice ? (
                <p>
                  정답: <span data-testid="correct-choice">{text(q, q.correct_choice)}</span>
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

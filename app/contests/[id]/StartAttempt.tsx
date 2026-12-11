'use client';

import { startAttempt } from './actions';
import { useResultAction } from './ResultArea';

// 응시 시작 단추 〔2.6.6항 start-attempt〕 (DESIGN 2.1). 보이는 조건은 대회 화면이 DB 값으로 정하고,
// 눌렀을 때 허용할지는 DB 함수가 다시 판단함. 시작하면 응시 화면으로 감
export default function StartAttempt({ contestId }: { contestId: string }) {
  const [pending, start] = useResultAction();
  return (
    <section className="box">
      <button type="button" data-testid="start-attempt" disabled={pending} onClick={() => start(() => startAttempt(contestId))}>
        응시 시작
      </button>
      <p>시작하면 5분 안에 제출해야 합니다. 한 대회에 한 번만 응시할 수 있습니다.</p>
    </section>
  );
}

import { formatKst } from '@/lib/time';

export type AttemptListRow = {
  display_name: string;
  started_at: string;
  submitted_at: string | null;
  status: 'in_progress' | 'overdue' | 'submitted' | 'late';
  score: number | null;
  elapsed: number | null;
  leave_count: number;
};

// 상태는 DB가 now()로 정한 값 (R-42: 진행 중/제출/지각/미제출)
const STATUS: Record<AttemptListRow['status'], string> = {
  in_progress: '진행 중',
  overdue: '미제출(제한 시간 지남)',
  submitted: '제출',
  late: '지각',
};

// 응시 목록 (DESIGN 2.1, R-42). 대회 주인에게만. qz_get_attempt_list가 주인인지 다시 확인함
// 응시마다 leave-count 〔2.6.6항〕. 문항별 답안은 보이지 않음
export default function AttemptList({ rows }: { rows: AttemptListRow[] }) {
  return (
    <section className="box">
      <h2>응시 목록 ({rows.length}명)</h2>
      {rows.length === 0 ? <p>아직 응시한 사람이 없습니다.</p> : null}
      {rows.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>이름</th>
              <th>시작</th>
              <th>제출</th>
              <th>상태</th>
              <th>점수</th>
              <th>벗어난 횟수</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.display_name}</td>
                <td>{formatKst(r.started_at)}</td>
                <td>{r.submitted_at ? formatKst(r.submitted_at) : '—'}</td>
                <td>{STATUS[r.status]}</td>
                <td>{r.score ?? '—'}</td>
                <td data-testid="leave-count">{r.leave_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

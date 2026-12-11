export type LeaderboardRow = { rank: number; display_name: string; score: number; elapsed: number };

// 순위표 〔2.6.8항〕 (DESIGN 2.1, R-52~R-58). 누구나(외부인 포함) 항상 봄, 제출 즉시 반영
// 순위·점수·시간은 qz_get_leaderboard가 계산한 값(지각·미제출 제외, 같으면 같은 순위). 이메일은 받지도 않음 (R-55)
// rank, score, elapsed 칸에는 숫자만 씀 (R-56)
export default function Leaderboard({ rows }: { rows: LeaderboardRow[] }) {
  return (
    <section className="box">
      <h2>순위표</h2>
      {rows.length === 0 ? <p>아직 제한 시간 안에 제출한 응시가 없습니다.</p> : null}
      {rows.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>순위</th>
              <th>이름</th>
              <th>점수</th>
              <th>풀이 시간(초)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} data-testid="leaderboard-row">
                <td data-testid="rank">{r.rank}</td>
                <td data-testid="name">{r.display_name}</td>
                <td data-testid="score">{r.score}</td>
                <td data-testid="elapsed">{r.elapsed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

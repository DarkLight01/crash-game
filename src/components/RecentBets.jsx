export default function RecentBets({ bets }) {
  return (
    <section className="card recent-card" aria-labelledby="recent-bets-heading">
      <h2 id="recent-bets-heading">Recent Bets Multipliers</h2>
      {bets.length === 0 ? (
        <p className="recent-empty">No recent bets</p>
      ) : (
        <ul className="recent-list">
          {bets.map((bet, index) => (
            <li key={index} className="recent-item">
              <span className="recent-multiplier">{bet.multiplier.toFixed(2)}x</span>
              <span className="recent-time">{bet.time.toLocaleTimeString()}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

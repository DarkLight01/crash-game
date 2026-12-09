import { useEffect, useRef, useState } from 'react';
import MultiplierChart from './components/MultiplierChart';
import RecentBets from './components/RecentBets';
import ProvablyFairChecker from './components/ProvablyFairChecker';
import {
  MAX_RECENT_BETS,
  STARTING_BALANCE,
  TICK_MS,
  calculateCrashPoint,
  commitmentForSeed,
  emptyChartData,
  getIncrement,
  randomHex,
} from './lib/crash';

// Decorative SVG icons (24px grid, 2px stroke) — hidden from assistive tech
// wherever visible text already names the control.
function TrendingIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M6 4.5v15l13-7.5z" />
    </svg>
  );
}

function FastForwardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M4 5v14l9-7z" />
      <path d="M13 5v14l9-7z" transform="translate(-1 0)" />
    </svg>
  );
}

function CashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect width="20" height="12" x="2" y="6" rx="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  );
}

// phase replaces the old gameRunning/crashed boolean pair:
// 'idle' (before first game) -> 'running' -> 'crashed', repeatable.
export default function App() {
  const [balance, setBalance] = useState(STARTING_BALANCE);
  const [bet, setBet] = useState('');
  const [betAmount, setBetAmount] = useState(0);
  const [crashPoint, setCrashPoint] = useState(0);
  const [multiplier, setMultiplier] = useState(1.0);
  const [phase, setPhase] = useState('idle');
  const [hasCashedOut, setHasCashedOut] = useState(false);
  const [chartData, setChartData] = useState(emptyChartData);
  const [recentBets, setRecentBets] = useState([]);
  const [error, setError] = useState('');
  // Provably fair: commitment (SHA-256 of the seed) is published as soon as
  // the round starts; the seed itself is only revealed after the crash.
  const [roundSeed, setRoundSeed] = useState('');
  const [roundCommitment, setRoundCommitment] = useState('');
  // Fast-forward speeds offered after cash-out (tick rate only, see below).
  const [speed, setSpeed] = useState(1);

  // Refs let the tick read/write the live values without side effects
  // inside a state updater (which React may run twice in StrictMode).
  const multiplierRef = useRef(1.0);
  const crashPointRef = useRef(0);
  // Chart labels/data live in a mutable ref (pushed to each tick) so a long
  // round doesn't copy ever-growing arrays on every tick. Only the wrapper
  // object is replaced to trigger the chart update.
  const chartPointsRef = useRef({ labels: [], data: [] });

  const gameRunning = phase === 'running';

  useEffect(() => {
    if (!gameRunning) return undefined;

    const interval = setInterval(() => {
      const newMultiplier = multiplierRef.current + getIncrement(multiplierRef.current);
      multiplierRef.current = newMultiplier;
      setMultiplier(newMultiplier);
      chartPointsRef.current.labels.push(new Date());
      chartPointsRef.current.data.push(newMultiplier);
      setChartData((prevData) => ({
        labels: chartPointsRef.current.labels,
        datasets: [
          {
            ...prevData.datasets[0],
            data: chartPointsRef.current.data,
            // Cubic curves get expensive to redraw on very long rounds;
            // fall back to straight segments past 800 points.
            tension: chartPointsRef.current.data.length > 800 ? 0 : prevData.datasets[0].tension,
          },
        ],
      }));

      if (newMultiplier >= crashPointRef.current) {
        clearInterval(interval);
        setPhase('crashed');
        setHasCashedOut(false);
        setRecentBets((prevBets) =>
          [{ time: new Date(), multiplier: newMultiplier }, ...prevBets].slice(0, MAX_RECENT_BETS),
        );
      }
      // Speed only divides the tick interval: the multiplier still steps
      // through the exact same increments to the same crash point, it just
      // gets there sooner. (Only reachable after cash-out, so the payout
      // already credited to the balance can never be affected.)
    }, TICK_MS / speed);

    return () => clearInterval(interval);
  }, [gameRunning, speed]);

  const handleBetChange = (e) => {
    const newBet = e.target.value;
    if (newBet === '' || !isNaN(parseFloat(newBet))) {
      setBet(newBet);
      setError('');
    }
  };

  const setQuickBet = (value) => {
    setBet(String(value));
    setError('');
  };

  const startGame = () => {
    const parsedBet = parseFloat(bet);
    if (isNaN(parsedBet) || parsedBet <= 0) {
      setError('Invalid bet amount!');
      return;
    }
    if (parsedBet > balance) {
      setError('Insufficient balance!');
      return;
    }

    // Pick this game's crash point up front (same formula/seed as before)
    // instead of in a follow-up effect, so the timer can't race it.
    const seed = randomHex();
    const point = calculateCrashPoint(seed);
    crashPointRef.current = point;
    setCrashPoint(point);
    setRoundSeed(seed);
    setRoundCommitment(commitmentForSeed(seed));

    multiplierRef.current = 1.0;
    setBetAmount(parsedBet);
    setBalance((prevBalance) => prevBalance - parsedBet);
    setMultiplier(1.0);
    setHasCashedOut(false);
    setSpeed(1);
    setError('');
    const emptyData = emptyChartData();
    chartPointsRef.current = { labels: emptyData.labels, data: emptyData.datasets[0].data };
    setChartData(emptyData);
    setPhase('running');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    startGame();
  };

  const cashOut = () => {
    if (gameRunning && !hasCashedOut) {
      setBalance((prevBalance) => prevBalance + betAmount * multiplier);
      setHasCashedOut(true);
    }
  };

  const payout = betAmount * multiplier;
  const statusText = gameRunning
    ? hasCashedOut
      ? 'Cashed out'
      : 'Running'
    : phase === 'crashed'
      ? 'Crashed'
      : 'Waiting to start';
  const statusClass = `status-pill status-${phase}${gameRunning && hasCashedOut ? ' status-cashed-out' : ''}`;

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">
            <TrendingIcon />
          </span>
          <h1 className="brand-name">Crash Casino Game</h1>
        </div>
        <p className="balance-pill">
          <WalletIcon />
          <span className="balance-label">Balance:</span>
          <strong>${balance.toFixed(2)}</strong>
        </p>
      </header>

      <main className="layout">
        <section className="card controls-card" aria-labelledby="bet-heading">
          <h2 id="bet-heading">Place your bet</h2>
          <form onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="bet-amount">Bet Amount</label>
              <div className={`input-wrap${error ? ' input-invalid' : ''}`}>
                <span className="input-prefix" aria-hidden="true">
                  $
                </span>
                <input
                  id="bet-amount"
                  type="number"
                  inputMode="decimal"
                  value={bet}
                  onChange={handleBetChange}
                  placeholder="Enter your bet"
                  disabled={gameRunning}
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={error ? 'bet-error' : 'bet-hint'}
                />
              </div>
              {error ? (
                <p id="bet-error" className="field-error" role="alert">
                  {error}
                </p>
              ) : (
                <p id="bet-hint" className="field-hint">
                  Enter an amount up to your balance.
                </p>
              )}
            </div>

            <div className="quick-bets" aria-label="Quick bet amounts">
              {[10, 50, 100].map((amount) => (
                <button
                  key={amount}
                  type="button"
                  className="chip"
                  onClick={() => setQuickBet(amount)}
                  disabled={gameRunning}
                >
                  ${amount}
                </button>
              ))}
              <button
                type="button"
                className="chip"
                onClick={() => setQuickBet(balance)}
                disabled={gameRunning}
              >
                Max
              </button>
            </div>

            <button type="submit" disabled={gameRunning} className="btn btn-start">
              <PlayIcon />
              Start Game
            </button>
          </form>

          {gameRunning && (
            <button
              type="button"
              onClick={cashOut}
              disabled={hasCashedOut}
              className="btn btn-cashout"
            >
              <CashIcon />
              {hasCashedOut ? 'Cashed Out' : 'Cash Out'}
              {!hasCashedOut && <span className="btn-amount">${payout.toFixed(2)}</span>}
            </button>
          )}

          {gameRunning && hasCashedOut && (
            <div className="speed-controls">
              <p className="speed-label" id="speed-label">
                <FastForwardIcon />
                Round speed
              </p>
              <div className="speed-buttons" role="group" aria-labelledby="speed-label">
                {[1, 2, 4].map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`speed-btn${speed === option ? ' is-active' : ''}`}
                    aria-pressed={speed === option}
                    onClick={() => setSpeed(option)}
                  >
                    {option}x
                  </button>
                ))}
              </div>
              <p className="field-hint">
                Your cash-out is locked in — speed up the rest of the round.
              </p>
            </div>
          )}
        </section>

        <section className="card stage-card" aria-labelledby="multiplier-heading">
          <div className="stage-top">
            <p className={statusClass} role="status">
              <span className="status-dot" aria-hidden="true" />
              {statusText}
            </p>
          </div>

          <div className={`multiplier-display${phase === 'crashed' ? ' is-crashed' : ''}${gameRunning ? ' is-running' : ''}`}>
            <span id="multiplier-heading" className="multiplier-label">
              {gameRunning ? 'Multiplier' : 'Crash Point'}
            </span>
            <p className="multiplier-value">
              {gameRunning ? `${multiplier.toFixed(2)}x` : `${crashPoint.toFixed(2)}x`}
            </p>
          </div>

          <div className="chart-wrap">
            <MultiplierChart data={chartData} crashed={phase === 'crashed'} speed={speed} />
          </div>
        </section>

        <RecentBets bets={recentBets} />

        <ProvablyFairChecker
          commitment={roundCommitment}
          revealedSeed={phase === 'crashed' ? roundSeed : ''}
        />
      </main>
    </div>
  );
}

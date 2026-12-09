import { useEffect, useState } from 'react';
import { GAME_HASH, commitmentForSeed, verifyProvablyFair } from '../lib/crash';

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

/**
 * Provably fair checker. `commitment` is the SHA-256 of the current/last
 * round's seed, shown from the moment the round starts. `revealedSeed` is
 * the seed itself, passed only after the round has crashed — never during
 * play, so it cannot leak the crash point mid-round.
 */
export default function ProvablyFairChecker({ commitment, revealedSeed }) {
  const [blockHash, setBlockHash] = useState('');
  const [gameHash, setGameHash] = useState(GAME_HASH);
  const [expected, setExpected] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  // Pre-fill (and reset the verdict) when a new seed is revealed.
  useEffect(() => {
    if (revealedSeed) {
      setBlockHash(revealedSeed);
      setResult(null);
      setError('');
    }
  }, [revealedSeed]);

  const handleVerify = (e) => {
    e.preventDefault();
    const seed = blockHash.trim();
    const game = gameHash.trim();
    if (!seed || !game) {
      setError('Enter both a block hash and a game hash.');
      setResult(null);
      return;
    }
    setError('');

    const { hexValue, decimalValue, crashPoint } = verifyProvablyFair(seed, game);
    const computedCommitment = commitmentForSeed(seed);
    const expectedValue = expected.trim() === '' ? null : parseFloat(expected);

    setResult({
      hexValue,
      decimalValue,
      crashPoint,
      computedCommitment,
      commitmentMatches: commitment ? computedCommitment === commitment : null,
      expectedValue,
      expectedMatches:
        expectedValue !== null && !Number.isNaN(expectedValue)
          ? Math.abs(crashPoint - expectedValue) < 0.005 // crash points are shown to 2dp
          : null,
    });
  };

  const updateField = (setter) => (e) => {
    setter(e.target.value);
    setResult(null);
    setError('');
  };

  const statusText = revealedSeed
    ? 'Seed revealed — run the check below to verify this round.'
    : commitment
      ? 'Round in progress or finished — commitment is locked above, the seed stays hidden until the round crashes.'
      : 'Start a game to generate a commitment, then verify the round here after it crashes.';

  return (
    <section className="card fairness-card" aria-labelledby="fairness-heading">
      <h2 id="fairness-heading" className="fairness-title">
        <ShieldIcon />
        Provably Fair Checker
      </h2>

      <p className="fairness-status">{statusText}</p>

      {commitment && (
        <div className="fairness-block">
          <span className="fairness-label">Seed commitment (SHA-256, shown during the round)</span>
          <code className="fairness-code">{commitment}</code>
        </div>
      )}

      {revealedSeed && (
        <div className="fairness-block">
          <span className="fairness-label">Server seed — block hash (revealed after crash)</span>
          <code className="fairness-code">{revealedSeed}</code>
        </div>
      )}

      <form onSubmit={handleVerify} noValidate>
        <div className="fairness-field">
          <label htmlFor="fair-block-hash">Block Hash (server seed)</label>
          <input
            id="fair-block-hash"
            type="text"
            value={blockHash}
            onChange={updateField(setBlockHash)}
            placeholder="Revealed after the round crashes"
            autoComplete="off"
            spellCheck="false"
          />
        </div>

        <div className="fairness-field">
          <label htmlFor="fair-game-hash">Game Hash (client seed)</label>
          <input
            id="fair-game-hash"
            type="text"
            value={gameHash}
            onChange={updateField(setGameHash)}
            autoComplete="off"
            spellCheck="false"
          />
        </div>

        <div className="fairness-field">
          <label htmlFor="fair-expected">Expected Crash Point (optional)</label>
          <input
            id="fair-expected"
            type="number"
            inputMode="decimal"
            value={expected}
            onChange={updateField(setExpected)}
            placeholder="e.g. 2.34"
          />
        </div>

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn-start fairness-verify">
          Verify Round
        </button>
      </form>

      {result && (
        <div className="fairness-result" aria-live="polite">
          <div className="fairness-row">
            <span>HMAC-SHA256 first 8 chars</span>
            <code>{result.hexValue}</code>
          </div>
          <div className="fairness-row">
            <span>Decimal value</span>
            <code>{result.decimalValue}</code>
          </div>
          <div className="fairness-row">
            <span>Computed crash point</span>
            <code>{result.crashPoint.toFixed(4)}x</code>
          </div>
          <div className="fairness-row">
            <span>Commitment of entered seed</span>
            <code className="fairness-code-inline">{result.computedCommitment}</code>
          </div>

          {result.commitmentMatches !== null && (
            <p className={`fairness-verdict ${result.commitmentMatches ? 'is-pass' : 'is-fail'}`}>
              Seed commitment: {result.commitmentMatches ? 'MATCH — this is the seed committed before the round' : 'MISMATCH — entered seed does not match the commitment'}
            </p>
          )}

          {result.expectedMatches !== null && (
            <p className={`fairness-verdict ${result.expectedMatches ? 'is-pass' : 'is-fail'}`}>
              Crash point: {result.expectedMatches ? `MATCH — equals expected ${result.expectedValue.toFixed(2)}x` : `MISMATCH — expected ${result.expectedValue.toFixed(2)}x`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

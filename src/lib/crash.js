import crypto from 'crypto-js';

// Game constants (unchanged from the original implementation).
export const STARTING_BALANCE = 1000;
export const TICK_MS = 200;
export const MAX_RECENT_BETS = 5;

// Fixed hash used as the HMAC message, as in the original code.
// Exported so the provably fair checker can pre-fill it.
export const GAME_HASH = '78a9757d3be42b74a3f70239078ad9317125fe9ee630d5bdada46de963e56752';

/** Random 32-hex-char seed (same generator the original used per game). */
export function randomHex() {
  return crypto.lib.WordArray.random(16).toString(crypto.enc.Hex);
}

/**
 * Recompute a round's crash point from its seeds (the provably fair check).
 * Formula is unchanged: max(1, 2^32 / (first32bits(HMAC-SHA256) + 1) * (1 - 0.01)),
 * where the HMAC key is the block hash (server seed) and the message is the
 * game hash. Returns every intermediate value so the checker can show them.
 */
export function verifyProvablyFair(blockHash, gameHash = GAME_HASH) {
  const hmac = crypto.HmacSHA256(blockHash, crypto.enc.Hex.parse(gameHash));
  const hexValue = hmac.toString(crypto.enc.Hex).slice(0, 8);
  const decimalValue = parseInt(hexValue, 16);
  const crashPoint = Math.max(1, (Math.pow(2, 32) / (decimalValue + 1)) * (1 - 0.01));
  return { hexValue, decimalValue, crashPoint };
}

/** Crash point for a game, derived from its block hash (see above). */
export function calculateCrashPoint(blockHash, gameHash = GAME_HASH) {
  return verifyProvablyFair(blockHash, gameHash).crashPoint;
}

/**
 * Commitment published during a round: SHA-256 hex of the block hash (the
 * seed string as UTF-8 text). Revealing the seed after the round lets anyone
 * confirm it hashes to this commitment, so the seed cannot be swapped later.
 */
export function commitmentForSeed(blockHash) {
  return crypto.SHA256(blockHash).toString(crypto.enc.Hex);
}

/** How much the multiplier grows per tick at the current multiplier (unchanged tiers). */
export function getIncrement(currentMultiplier) {
  if (currentMultiplier < 2) return 0.01;
  if (currentMultiplier < 3) return 0.02;
  if (currentMultiplier < 5) return 0.03;
  if (currentMultiplier < 10) return 0.05;
  return 0.1;
}

/** Empty multiplier chart data (same dataset styling as the original). */
export function emptyChartData() {
  return {
    labels: [],
    datasets: [
      {
        label: 'Multiplier',
        data: [],
        borderColor: '#A78BFA',
        backgroundColor: 'rgba(124, 58, 237, 0.25)',
        pointBackgroundColor: '#FFFFFF',
        pointBorderColor: '#7C3AED',
        pointHoverBackgroundColor: '#FFFFFF',
        pointHoverBorderColor: '#7C3AED',
        fill: true,
        tension: 0.35,
        borderWidth: 2.5,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointBorderWidth: 2,
      },
    ],
  };
}

# Crash Casino Game

A simple crash-style multiplier game built with React + Vite (plain JavaScript, no TypeScript).

Place a bet, watch the multiplier climb, and cash out before it crashes.

Play it: https://darklight01.github.io/crash-game/

## Run

```bash
npm install
npm run dev      # start the dev server
npm run build    # production build into dist/
npm run preview  # preview the production build
```

## Structure

```
src/
  main.jsx                 entry point
  App.jsx                  game state & controls (balance, bet, cash-out)
  styles.css               all styling (classes, formerly inline styles)
  lib/crash.js             pure game logic: crash-point formula, tick increments
  components/
    MultiplierChart.jsx    Chart.js line chart + options + animated plane
    RecentBets.jsx         last-5 crashed multipliers list
    ProvablyFairChecker.jsx  commit-reveal verification UI
index.html                 Vite entry page
vite.config.js
```

## Game math

All of the math lives in [`src/lib/crash.js`](src/lib/crash.js) — pure functions, no React.

### Notation

| Symbol | Meaning |
|---|---|
| `B` | Balance before a round (starts at $1000) |
| `b` | Bet/stake, `0 < b ≤ B` (enforced at start) |
| `s` | Server seed / "block hash": 16 random bytes as 32 hex chars, generated per round |
| `g` | Game hash (fixed): `78a9757d3be42b74a3f70239078ad9317125fe9ee630d5bdada46de963e56752` |
| `m` | Current multiplier, starts at `1.00x` |
| `C` | Crash point of the round, fixed at round start |
| `H` | `HMAC-SHA256(key = s as UTF-8 text, message = bytes decoded from hex g)` |

### Crash-point derivation

1. Compute `H`, take its first 8 hex characters (the first 32 bits, big-endian).
2. Parse them as an integer: `N = int(first8Hex(H), 16)`, uniformly distributed over `[0, 2^32 − 1]` (assuming HMAC-SHA256 behaves pseudorandomly).
3. Scale and clamp:

```
C = max(1, (2^32 / (N + 1)) × (1 − 0.01))
```

The `× 0.99` factor is the house edge (see below); the `max(1, …)` clamp folds the
~1% of outcomes that would fall below 1.00x onto exactly `1.00x`.

**Worked example** (verified against the checker):

| Step | Value |
|---|---|
| Seed `s` | `efff6c04f1c11e35d0ca65abc368c91e` |
| Commitment `SHA256(s)` | `e1b6f4f1b53875127ddbeea7f2fde19bcc8bb3cf055ea157a159542e1bcdc973` |
| First 8 hex of `H` | `b1bd222c` |
| `N` | `2981962284` |
| `C = 2^32 / (N+1) × 0.99` | `1.4259x` (displayed as `1.43x`) |

### Distribution of the crash point

For a target `x > 1`, the crash reaches `x` exactly when `N + 1 ≤ 0.99 × 2^32 / x`, so

```
P(C ≥ x) = floor(0.99 × 2^32 / x) / 2^32  ≈  0.99 / x
```

| `x` | `P(C ≥ x)` |
|---|---|
| 1.5x | 66.0% |
| 2x | 49.5% |
| 3x | 33.0% |
| 5x | 19.8% |
| 10x | 9.9% |
| 100x | 0.99% |
| 1000x | 0.099% |

Consequences:

- `P(C = 1.00x) ≈ 1%` (outcomes below 1 clamped up to 1).
- Median crash point: solve `0.99 / x = 0.5` → **≈ 1.98x**.
- Mean crash point `E[C] ≈ 22.5x` — the median is far below the mean because the tail is extremely heavy: the maximum possible crash (`N = 0`) is `0.99 × 2^32 ≈ 4.25 × 10^9 x`.

### House edge

Cash out at target `x > 1` with stake 1: you win with probability `p ≈ 0.99 / x` and
are paid `x`, so expected return is `p × x = 0.99` — a **1% house edge independent of
the target** (in the idealized calculation). In the playable game the payout uses the
discrete tick multiplier at the moment of the click (increments of 0.01–0.10), so the
realised edge is slightly higher and depends on timing.

Payouts: the stake is deducted up front (`B → B − b`); cashing out at multiplier `m`
credits `b × m` (profit `b × (m − 1)`); crashing before cash-out credits `0` (loss `−b`).

### Multiplier growth and timing

The multiplier starts at `1.00x` and increases every tick (200 ms at 1x speed) by an
amount that depends on its current value:

| Current multiplier | Increment per tick |
|---|---|
| `< 2x` | `+0.01` |
| `< 3x` | `+0.02` |
| `< 5x` | `+0.03` |
| `< 10x` | `+0.05` |
| `≥ 10x` | `+0.10` |

Exact tick counts to first reach a target (simulating the stepping above; small
overshoots like 5.01x come from the discrete increments):

| Target | Ticks | Time at 1x |
|---|---|---|
| 1.5x | 50 | 10.0 s |
| 2x | 100 | 20.0 s |
| 3x | 150 | 30.0 s |
| 5x | 217 | 43.4 s |
| 10x | 317 | 63.4 s |
| 100x | 1217 | 243.4 s |

After cashing out, optional 1x/2x/4x speeds divide the tick interval only — the same
increments lead to the same crash point, just sooner; the payout is already locked in.

### Provably fair scheme

Per round, in order:

1. Generate the seed `s` (above), compute the crash point `C` from it, and publish the
   commitment `SHA256(s)` (SHA-256 of the seed string as UTF-8 text) in the UI.
2. Play the round. The seed is **not** shown while the round is running.
3. On crash, reveal `s`. Anyone can then check both:
   - `SHA256(s)` equals the commitment published in step 1 (seed wasn't swapped), and
   - recomputing `C` from `s` and `g` with the formula above equals the round's crash point.

The in-app checker performs exactly these two checks (plus shows every intermediate value).

> Honest scope note: this is a local, single-player build — the seed is generated in
> your browser, there is no separate game server. The commitment scheme makes the round
> verifiable and tamper-evident *within the app's own logic*; it does not protect against
> a malicious operator who controls the client code. A real-money deployment would
> generate and hold the seed server-side.

### Round flow notes

- Recent bets keeps the latest 5 crashed multipliers.
- A plane rides the head of the chart line (scales in at take-off, nose-dives with a burst on crash).

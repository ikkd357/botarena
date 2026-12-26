[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ikkd357/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard) [![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ikkd357/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena

BotArena is a complete, dependency-free static browser app for replayable delivery-order bidding duels. It runs entirely offline: the app makes no network requests, loads no external fonts or libraries, uses classic scripts, and needs no build step.

![Arena view](screenshots/1-arena.png)

## Open it

Open [`game/index.html`](game/index.html) directly in a modern browser, or serve the folder:

```powershell
cd game
python -m http.server 8080
```

Then visit `http://localhost:8080`. The app supports both `file://` and a static server. A URL hash can reopen a view, for example `index.html#replay?seed=arena-042&a=sprint&b=zufall-fix&turn=18`.

## Duel rules

1. A duel uses one seeded order book containing exactly **30 delivery orders**.
2. Every order has an integer size from **1–5 capacity units** and a price ceiling from **8–28 points**. Base cost is **3 points per unit**, so an order's cost is `3 × size`. Generated ceilings are always at least `cost + 1`.
3. Each playing gives both bots **24 capacity**. The duel then plays the same order sequence a second time with the seats swapped.
4. Before each order, Seat A and Seat B independently submit a hidden bid. A bot returns an integer or `null` to pass. Both bots see the order size and ceiling, their own remaining capacity and score, and public context such as the seed, playing, seat, and orders remaining. Neither sees the opponent's offer.
5. A bid is valid only when it is an integer, `cost < bid <= ceiling`, and the bot's remaining capacity is at least the order size.
6. The **lowest valid bid wins**. If both valid bids are equal, **Seat A wins the tie**; this rule is also shown beside the Arena setup and in every replay explanation.
7. The winner spends the order's size from capacity and earns `bid − cost` points. If neither seat has a valid bid, the order is unsold: no capacity is spent and no points move.
8. After both playings, the bot with the higher aggregate score wins the duel. Equal aggregate scores are a draw.

## Built-in bots

All strategies are deterministic and live in [`game/bots.js`](game/bots.js).

| Bot | Strategy |
| --- | --- |
| **Sprint** | Bids close to cost to capture volume. It can run out of capacity early and leaves margin on the table. |
| **Marge** | Protects contribution margin, raises its minimum acceptable margin when capacity is scarce, and passes thin orders. |
| **Taktik v1** | Capacity scout: compares capacity per remaining order with order size, then lowers its bid when stock is plentiful and conserves capacity under scarcity. |
| **Taktik v2** | Load balancer: a variant that raises its bid for orders that are heavy relative to remaining capacity and adjusts near the end of a playing. |
| **Zufall-fix** | Uses a seeded PRNG keyed by seed, bot, playing, seat, and order index. It looks random but is exactly repeatable. |

The **Leaderboard** computes a full round-robin locally: every unordered pair appears in both seat orders, for 20 ordered duels and 1,200 decisions. Wins earn 3 league points and draws earn 1. Average score is points per duel across both playings.

The **Version lab** compares two selected bots against all three remaining bots on three shared derived seeds. Each pairing is run in both seat orders. It shows the candidate score difference and every order where the candidate's win/loss status or points result changed.

## Bot interface

A bot is a registry entry with metadata and a synchronous `bid(state)` method:

```js
{
  id: "cash",
  name: "Cash",
  family: "Bid personality",
  version: "v1",
  role: "Margin seeker",
  mark: "C",
  accent: "#7bd88f",
  description: "A short explanation shown in the interface.",
  bid(state) {
    const cost = state.order.size * state.costPerUnit;
    if (state.capacity < state.order.size) return null;
    return Math.min(state.order.ceiling, cost + 2);
  }
}
```

`bid(state)` must return a safe integer or `null` to pass. It must be deterministic and must not mutate `state`. The engine validates the return value; an invalid value is recorded as invalid and cannot win.

The public `state` is:

```text
{
  seed, playing, totalPlayings, seat, botId, opponentId,
  orderIndex, orderNumber, ordersLeft, totalOrders,
  order: { size, ceiling },
  capacity, score, costPerUnit
}
```

`playing` is 1-based, `orderIndex` is 0-based, and `ordersLeft` includes the current order. `capacity` and `score` are the bidding bot's values before the current order is settled.

### Add a bot

1. Add its object to `createBuiltinBots()` in `game/bots.js`. The registry key is its stable ID.
2. Keep the bid function pure and deterministic. Do not use `Math.random()`, wall-clock time, browser state, or network access. For pseudo-random behavior, derive a PRNG from values in `state`, as `Zufall-fix` does.
3. Add a short strategy description to this README and, if useful, a version comparison case.
4. Run `node verify.js`. New bots are automatically included in the bot registry, deterministic duel checks, and the 20-duel/1,200-action verification league.

The object's key is what gets stored in logs. Renaming or changing a bot's algorithm under the same ID means old logs for that ID will fail deterministic replay verification; give material strategy changes a new versioned ID.

## Replay, hashes, and import verification

Every full duel log contains the seed, bot IDs, 30 orders, both 30-step playings, capacity and score traces, bids, validation reasons, award reason, totals, result, and a SHA-256 `hash`.

The hash is calculated over sorted-key canonical JSON with the `hash` field omitted. The **Developer** view can export the current full log and import a pasted or chosen JSON log. Import succeeds only if both checks pass:

1. The SHA-256 in the JSON matches its contents.
2. Re-running the seed and recorded bots regenerates the exact same log and hash.

A changed bid, order, score, bot ID, or forged hash is rejected. The Replay view can then step through the verified log and explains validation, comparison, award, tie handling, capacity spend, and points for each order.

## Verify

Node 22 or newer is required; there are no dependencies.

```powershell
node verify.js
```

The suite checks SHA-256 parity with Node's native crypto, order bounds, 30 orders × 2 playings, seat swapping, valid-bid rules, lowest-bid awards, Seat A ties, capacity and score continuity, aggregate totals, deterministic byte-identical logs and hashes, all built-in bots, and tamper/forged-hash rejection. By default it checks **400 duels / 24,000 actions across 20 seeds**.

## Produce the deliverable

[`main.ts`](main.ts) uses plain JavaScript syntax and no dependencies. Current Node 22.18+ releases run it directly:

```powershell
node main.ts
```

On an earlier Node 22 release, use `node --experimental-strip-types main.ts`.

It verifies the engine, copies `game/` and `screenshots/` into `OUTPUT_DIR`, checks copied-file hashes and screenshot dimensions, and writes `dossier.json`. The default output directory is `/output`; override it with an environment variable:

```powershell
$env:OUTPUT_DIR = "D:\botarena-output"
node main.ts
```

`OUTPUT_DIR` must not be the source repository root. The builder creates:

```text
game/
  index.html
  styles.css
  engine.js
  bots.js
  app.js
screenshots/
  1-arena.png
  2-replay.png
  3-leaderboard.png
  4-compare.png
dossier.json
```

All screenshots are real captures of the local static app at 1280 pixels wide. The seed and short hash are rendered at 50px in Replay.

## Project map

| Path | Purpose |
| --- | --- |
| `game/engine.js` | Deterministic PRNG, order generator, duel simulator, canonical JSON, SHA-256, replay verification, and tamper checks. |
| `game/bots.js` | Five built-in bot strategies. |
| `game/app.js` | Arena, Replay, Leaderboard, Version lab, and Developer views; playback and JSON I/O. |
| `game/styles.css` | Responsive dark arena visual system; no external assets. |
| `game/index.html` | Single static entry point using classic scripts. |
| `verify.js` | Node invariant and determinism suite. |
| `main.ts` | Reproducible output builder. |
| `screenshots/` | Four 1280px-wide captures of the real app. |
| `dossier.json` | Generated artifact manifest at the output location. |

## License

MIT — see [`LICENSE`](LICENSE).

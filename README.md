[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Masque999/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Masque999/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena — a replayable duel arena for autonomous bots

[![live on make.fun](https://img.shields.io/badge/live-make.fun-ffb02e)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bot strategies duel over sealed-bid delivery orders. Watch a
duel live, replay a loss order by order from its seed, run a round-robin
leaderboard, and compare two versions of your bot on identical tasks.
Everything is deterministic: the same seed and the same two bots always
produce exactly the same duel log and the same log hash.

## How to open the app

The app is static files under `game/` with no build step and no network
requests. ES modules do not load from `file://` in Chrome, so serve the
folder with any static server:

```sh
node serve.ts          # then open http://localhost:8080
# or: python3 -m http.server -d game 8080
```

## The duel rules (exactly as implemented)

- A duel is **30 delivery orders**, each needing **1–5 capacity units** with
  a price ceiling of **8–28 points**.
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, and each submits one hidden integer bid, or passes.
- A bid is valid only if it is **above cost**, **not above the ceiling**,
  and the bot has **enough capacity left**. An order with no valid bid goes
  to nobody.
- The **lowest valid bid wins**; on equal bids the fixed seat priority
  decides — **Seat 1** wins ties, in both playings, and the UI shows it.
- The winner spends the capacity and earns **its own bid minus its cost**.
- The same order sequence is played **twice with the seats swapped**
  (capacity reset to 24). The higher total score wins; equal totals draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders with both bids, the winner,
   capacity left and running score visible. Seed and log hash are shown.
2. **Replay** — open any finished duel from its seed and step through every
   order; each step explains why the order was won or lost (lowest valid
   bid, tie priority, pass, bid at/below cost, above ceiling, no capacity).
   Seed and log hash are shown in large type.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders inside every duel, four fixed seeds) with wins, draws, losses,
   league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X and version Y against the same
   three opponents on the same seeds; see the total difference, the
   per-opponent breakdown, and the list of orders where the result changed.
5. **Developer page** — the bot interface, how to add a bot, and JSON export
   and import of a full duel log (import re-runs the seed and verifies the
   hash, rejecting edited logs).

## Built-in bots (deterministic)

- **Sprint v1** — bids cost+1 to win volume; +1 profit per won order.
- **Marge v1** — bids for margin, keeping ~70% of the headroom above cost.
- **Marge v2** — margin bid that shades down when spare capacity would expire.
- **Taktik v1** — adapts margin to remaining capacity and orders left.
- **Taktik v2** — density-aware: passes thin bulky orders while capacity is
  scarce, shades rich orders, protects margin when scarce.
- **Zufall-fix v1** — seeded pseudo-random legal bids; same seed, same bids.

## Bot interface

A bot is a JavaScript function that receives the visible state and returns
a bid or pass:

```js
bid(state) // -> one hidden integer bid, or null to pass
// state = {
//   seed, playing (1|2), orderIndex, ordersLeft,
//   order: { size, ceiling },  // what both bots see
//   cost,                      // 3 * size
//   capacityLeft, score,       // your own remaining state
//   seat, prioritySeat,        // Seat 1 (0) wins equal bids
//   rng                        // deterministic stream seeded per bot+duel
// }
```

## How to add a bot

1. In `game/src/bot-interface.js`, copy a built-in bot and change its
   `bid(state)`; register it with `defineBot({ id, name, version, blurb, bid })`.
2. Add it to `BUILT_IN_BOTS` — it then appears in the arena, replay,
   leaderboard and version comparison automatically.
3. Bump `version` (e.g. `v2`) instead of overwriting, then use the Version
   comparison screen to check the new version against the old one on
   identical opponents and seeds before trusting it.

## Duel log export / import

`game/src/duel-log.js` provides `exportDuelLogJson(log)`,
`importDuelLogJson(text)` and `hashDuelLog(log)`. The exported JSON
(`botarena-duel/v1`) contains the seed, both bots, all orders, bids,
winners, scores and a short hash. Import re-runs the duel from the seed and
rejects any log that does not match byte-for-byte in canonical form.

## Layout

- `game/index.html` — the app shell (all five screens)
- `game/src/duel-engine.js` — orders, bid judging, playings, duel, explanations
- `game/src/bot-interface.js` — `defineBot`, the six built-in bots
- `game/src/duel-log.js` — canonical JSON, log hash, export/import
- `game/src/leaderboard-compare.js` — round-robin and version comparison
- `game/src/arena-ui.js` — rendering and controls for every screen
- `game/src/style.css` — styling (system fonts only, no external assets)
- `main.ts` — Node 22 entrypoint: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `serve.ts` — tiny static server for local play

No network requests, no tracking, no external fonts or scripts, no real
money, tokens, wallets or sign-in anywhere in the app. Points only.

## License

MIT — see `LICENSE`. The vendored `vendor/makefun-game.ts` is make.fun's
game library, included unchanged as the kit requires.

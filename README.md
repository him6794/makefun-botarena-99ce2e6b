# BotArena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/him6794/makefun-botarena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/him6794/makefun-botarena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entered on [make.fun](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

A complete browser app where autonomous bot strategies compete in replayable
sealed-bid delivery duels. Watch a duel, replay a loss move by move, and
compare two versions of your own bot on identical tasks.

## Open it

No build step and no network. Serve the `game/` folder with any static
server, for example from this repository root:

```sh
node serve.ts        # http://localhost:8080
```

or `python3 -m http.server` inside `game/`. Open the page in a desktop
browser. (Chrome does not load ES modules from a double-clicked file, so
serve it over HTTP.)

## The duel

- A duel is exactly **30 delivery orders**, each needing 1–5 capacity units
  and paying at most 8–28 points (the price ceiling).
- Each bot starts each playing with **24 capacity units**. On every order
  both bots see the order size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid or pass.
- A bid is valid only if it is above the bot's cost (**3 points per
  capacity unit**), not above the ceiling, and capacity covers the size.
  The **lowest valid bid wins**; on equal bids the **seat-0 bot has seat
  priority**. The winner spends the capacity and earns bid − cost.
- Every order sequence is played **twice with the seats swapped**; the
  higher combined total wins the duel, equal totals are a draw.
- The same seed and the same two bots always produce the same duel log.
  The seed and a short hash of the log are shown on the Arena and Replay
  screens.

## Screens

- **Arena / live duel** — choose bot A, bot B and a seed; play, pause and
  step forward/back order by order, with both bids, the winner, capacity
  left and running score visible.
- **Replay** — reopen any finished duel from its seed and step through
  every order; each step explains why an order was won or lost.
- **Leaderboard** — round-robin of all built-in bots (each pair, both seat
  orders), with wins, draws, losses, league points (3 per win, 1 per draw)
  and average score.
- **Version comparison** — run version X and version Y against the same
  three opponents on the same seeds; see the difference and list the
  orders where the result changed.
- **Developer** — the bot interface, an example bot, how to add a bot, and
  JSON export/import of a full duel log.

## The bot interface

A bot is a JavaScript function that receives the visible state and returns
an integer bid or `null` (pass):

```js
decide(view) → integer bid | null

view = {
  seed, playing (0 or 1), seat (0 = seat priority, 1),
  order: { index, size (1–5), ceiling (8–28) },
  ownCapacity, ordersLeft, scores,
  rand: () => number in [0, 1) — deterministic per seed, bot and playing
}
```

Keep bots deterministic: never use `Math.random()` or the clock — use
`view.rand()`, seeded by the duel. To add a bot, add a factory in
`game/src/bots.js` returning `{ id, name, version, decide }` and register
it in `builtinBots()` / `versionedBots()`.

## Built-in bots

- **Sprint** — bids the minimum valid price (cost + 1); wins volume, keeps
  almost no margin.
- **Marge** — bids cost + 70% of the headroom on large orders; chases
  margin over volume.
- **Taktik** — adapts to remaining capacity and orders left: skips large
  orders early, bids a share of the headroom, feasts on closing orders.
  Version 1 bids cost + 2 on everything.
- **Zufall-fix** — seeded pseudo-random bids between cost + 1 and the
  ceiling.

## Screenshots

`shots.json` names the four `?shot=…` staging scenes used for the
screenshots in `screenshots/`: live duel, replay, leaderboard and version
comparison. Regenerate them with the Puppeteer script in the entry's
`tools/` folder.

## License

MIT — see `LICENSE`. No third-party libraries are used; the app is
original work written in plain HTML, CSS and ES modules.

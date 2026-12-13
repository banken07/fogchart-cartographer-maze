# FOGCHART — The Cartographer's Maze

[![make.fun competition](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/banken07/fogchart-cartographer-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/banken07/fogchart-cartographer-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

You are a cartographer with a lantern, charting a maze that hides in ink
fog. Cells your light has touched turn to parchment and are inked onto
your chart; everything beyond your lantern's radius stays dark — walls
included. The Dawn Gate glows through the fog so the way out is always
marked, but sealed gates bar the only route to it, and each gate needs
its ink key, hidden somewhere in the dark behind you. Ink wardens patrol
the corridors: if one sees you it gives chase, and three catches end the
expedition. Your lantern oil burns with every step and every second —
when it dies, so does the run.

Built for the [make.fun best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).

## Play

Open `game/index.html` in a desktop browser, or serve it:

```
node serve.ts        # http://localhost:8080
```

- **WASD / arrow keys** — step one cell at a time (no click-to-destination
  pathfinding; the fog must be explored, not wished across)
- **Click a neighbouring cell** — step there
- **H** — red-ink hint thread toward the next objective (−8 oil)
- **R** — restart · **Space** — pause · **M** — mute · **N** — next atlas

## The atlases

| Atlas | Maze | Gates | Wardens | Optimal | Par |
|---|---|---|---|---|---|
| I · First Ink | 13×9 | 1 | 0 | 62 moves | 81 moves · 1:05 |
| II · The Sealed Stacks | 15×10 | 1 | 1 | 83 moves | 108 moves · 1:27 |
| III · Atlas of Embers | 17×11 | 2 | 2 | 108 moves | 141 moves · 1:53 |
| IV · Warden's Margin | 19×12 | 2 | 3 | 131 moves | 171 moves · 2:17 |
| V · The Unmapped Deep | 21×13 | 3 | 4 | 166 moves | 216 moves · 2:53 |

Par is calibrated from a state-space solver (position + keys + gates):
par moves = optimal × 1.3 for fog-exploration decisions, par time =
par moves × 0.8 s. Stars: finish, finish within par moves, finish within
both. Lose by oil (0%) or hearts (0/3) — both end on a game-over screen.

Scoring: ink key +150, gate unsealed +200, relic +100, oil flask +40,
checkpoint +50, clear bonus +500 plus 2 per point of oil remaining. The
expedition panel shows the live breakdown, so the score always adds up.

## Gate-leak audit

Gates are sealed across the unique route of a perfect maze, and each key
is placed in the region reachable before its gate opens. Audited over
200 seeds per tier with the shipped solver: **exit reachable without
keys 0% on every tier, solvable with keys 100% on every tier**
(average optimal 64.5 / 78.4 / 105.2 / 127.5 / 162.4 moves).

# BotArena

A replayable duel arena for autonomous bots: sealed-bid delivery orders,
deterministic replays, a round-robin leaderboard and version comparison.

## Open the app
Open `game/index.html` in desktop Chrome. No build step, no network requests.

## The duel
30 delivery orders (size 1-5 capacity units, ceiling 8-28 points). Each bot
starts with 24 capacity; cost is 3 points per unit. On every order both bots
submit one hidden integer bid or pass. A bid is valid only if it is above
cost, not above the ceiling, and capacity allows. Lowest valid bid wins
(ties: seat priority); the winner spends capacity and earns bid minus cost.
The same order sequence is played twice with seats swapped; higher total wins.

## Bot interface
A bot is a JavaScript function `fn(view) -> integer bid | null` where
`view = { order:{size,ceiling}, index, ordersLeft, myCapacity, oppCapacity,
myScore, oppScore, costPerUnit, seed }`. Built-ins: Sprint (volume),
Marge (margin), Taktik (adaptive), Zufall-fix (seeded random), Sniper
(waits for dense orders). Add a bot by appending `{name, desc, fn}` to
`BOTS` in `game/engine.js` — it appears in every screen automatically.

## Determinism & logs
Same seed + same bots always produce the identical duel log; the replay
screen shows the seed and a short FNV-1a hash of the log. The Developer
page exports/imports a full duel log as JSON.

## Tests
`node test.js` — determinism, bid validity, capacity, totals, mirror-draw,
leaderboard and comparison checks.

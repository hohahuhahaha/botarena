"use strict";
const assert = require("assert");
const BA = require("./game/engine.js");
let n = 0; const ok = (c, m) => { assert(c, m); n++; };

// Determinism: same seed+bots => identical log & hash, 20 seeds x all pairs
for (let seed = 1; seed <= 20; seed++)
  for (const a of BA.BOTS) for (const b of BA.BOTS) {
    const l1 = BA.playDuel(a, b, seed), l2 = BA.playDuel(a, b, seed);
    ok(l1.hash === l2.hash && JSON.stringify(l1) === JSON.stringify(l2), "determinism");
    ok(l1.leg1.length === 30 && l1.leg2.length === 30, "30 orders x2 legs");
    ok(l1.orders.every(o => o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28), "order ranges");
    for (const r of [...l1.leg1, ...l1.leg2]) {
      ok(r.capA >= 0 && r.capB >= 0, "capacity never negative");
      if (r.winner >= 0) {
        const bid = r.winner === 0 ? r.bidA : r.bidB;
        ok(bid > 3 * r.size && bid <= r.ceiling, "winning bid valid");
        ok(r.profit === bid - 3 * r.size, "profit = bid - cost");
      } else ok(r.profit === 0, "no winner, no profit");
    }
    const sum = rows => rows.reduce((s, r) => s + r.profit, 0);
    ok(l1.totalA + l1.totalB === sum(l1.leg1) + sum(l1.leg2), "totals reconcile");
  }
// Seat swap fairness: identical bot vs itself draws on totals
for (let seed = 1; seed <= 10; seed++) {
  const l = BA.playDuel(BA.BOTS[2], BA.BOTS[2], seed);
  ok(l.totalA === l.totalB && l.winner === "draw", "mirror duel draws");
}
// Leaderboard sanity
const board = BA.roundRobin(7);
ok(board.length === BA.BOTS.length, "all bots ranked");
ok(board.every(r => r.games === BA.BOTS.length - 1), "round-robin games");
ok(board.reduce((s, r) => s + r.w, 0) === board.reduce((s, r) => s + r.l, 0), "W=L total");
// Version comparison: same opponents/seeds, changed orders listed
const cmp = BA.compareVersions(BA.BOTS[0], BA.BOTS[2], BA.BOTS.slice(1, 4), 100);
ok(cmp.length === 3 && cmp.every(r => Array.isArray(r.changed)), "compare shape");
console.log(`ALL TESTS PASSED (${n} assertions)`);
console.log("Leaderboard seed7:", board.map(r => `${r.name} ${r.pts}pts`).join(", "));
const demo = BA.playDuel(BA.botByName("Sprint"), BA.botByName("Taktik"), 47);
console.log(`Demo duel seed47: Sprint ${demo.totalA} : ${demo.totalB} Taktik, hash ${demo.hash}`);

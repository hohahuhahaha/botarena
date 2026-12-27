// BotArena engine — deterministic sealed-bid delivery duel.
// Pure logic, no DOM, no network. Same seed + same bots => same log.
(function (global) {
  "use strict";
  var COST_PER_UNIT = 3, START_CAPACITY = 24, ORDERS_PER_DUEL = 30;

  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashLog(log) { // FNV-1a over canonical JSON
    var s = JSON.stringify(log), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return ("0000000" + (h >>> 0).toString(16)).slice(-8);
  }
  function makeOrders(seed) {
    var r = rng(seed), orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = 1 + Math.floor(r() * 5);            // 1..5 units
      var ceiling = 8 + Math.floor(r() * 21);        // 8..28 points
      orders.push({ size: size, ceiling: ceiling });
    }
    return orders;
  }
  function validBid(bid, order, capacity) {
    return Number.isInteger(bid) && bid > COST_PER_UNIT * order.size &&
           bid <= order.ceiling && order.size <= capacity;
  }
  // One leg: botA sits seat 0 (wins ties), botB seat 1.
  function playLeg(botA, botB, orders, seed) {
    var cap = [START_CAPACITY, START_CAPACITY], score = [0, 0], rows = [];
    orders.forEach(function (order, i) {
      var view = function (me) {
        return { order: order, index: i, ordersLeft: orders.length - i,
                 myCapacity: cap[me], oppCapacity: cap[1 - me],
                 myScore: score[me], oppScore: score[1 - me],
                 costPerUnit: COST_PER_UNIT, seed: seed };
      };
      var bidA = botA.fn(view(0)), bidB = botB.fn(view(1));
      var okA = validBid(bidA, order, cap[0]), okB = validBid(bidB, order, cap[1]);
      var winner = -1, reason;
      if (okA && okB) {
        if (bidA < bidB) { winner = 0; reason = "lower bid"; }
        else if (bidB < bidA) { winner = 1; reason = "lower bid"; }
        else { winner = 0; reason = "tie: seat priority"; }
      } else if (okA) { winner = 0; reason = "only valid bid"; }
      else if (okB) { winner = 1; reason = "only valid bid"; }
      else reason = "no valid bid";
      var profit = 0;
      if (winner >= 0) {
        var bid = winner === 0 ? bidA : bidB;
        profit = bid - COST_PER_UNIT * order.size;
        cap[winner] -= order.size; score[winner] += profit;
      }
      rows.push({ i: i, size: order.size, ceiling: order.ceiling,
                  bidA: okA ? bidA : null, bidB: okB ? bidB : null,
                  winner: winner, profit: profit, reason: reason,
                  capA: cap[0], capB: cap[1], scoreA: score[0], scoreB: score[1] });
    });
    return { rows: rows, scoreA: score[0], scoreB: score[1] };
  }
  // Full duel: same orders twice, seats swapped. Totals decide.
  function playDuel(botA, botB, seed) {
    var orders = makeOrders(seed);
    var leg1 = playLeg(botA, botB, orders, seed);
    var leg2 = playLeg(botB, botA, orders, seed); // seats swapped
    var totalA = leg1.scoreA + leg2.scoreB;
    var totalB = leg1.scoreB + leg2.scoreA;
    var log = { seed: seed, botA: botA.name, botB: botB.name, orders: orders,
                leg1: leg1.rows, leg2: leg2.rows, totalA: totalA, totalB: totalB,
                winner: totalA > totalB ? botA.name : totalB > totalA ? botB.name : "draw" };
    log.hash = hashLog({ seed: seed, a: botA.name, b: botB.name, l1: leg1.rows, l2: leg2.rows });
    return log;
  }

  // ---- Built-in deterministic bots: fn(view) -> integer bid or null (pass)
  function clampBid(v, want) {
    var lo = COST_PER_UNIT * v.order.size + 1;
    if (lo > v.order.ceiling || v.order.size > v.myCapacity) return null;
    return Math.max(lo, Math.min(v.order.ceiling, Math.round(want)));
  }
  var BOTS = [
    { name: "Sprint", desc: "Bids just above cost to win volume.",
      fn: function (v) { return clampBid(v, COST_PER_UNIT * v.order.size + 1); } },
    { name: "Marge", desc: "Bids near the ceiling for margin; passes on thin orders.",
      fn: function (v) {
        if (v.order.ceiling - COST_PER_UNIT * v.order.size < 6) return null;
        return clampBid(v, v.order.ceiling - 1);
      } },
    { name: "Taktik", desc: "Adapts margin to remaining capacity and orders left.",
      fn: function (v) {
        var pressure = v.myCapacity / Math.max(1, v.ordersLeft); // units per order
        var margin = pressure > 1.2 ? 1 : pressure > 0.7 ? 3 : 6;
        return clampBid(v, COST_PER_UNIT * v.order.size + margin);
      } },
    { name: "Zufall-fix", desc: "Seeded pseudo-random margin, fully deterministic.",
      fn: function (v) {
        var r = rng(v.seed * 1000 + v.index * 17 + v.myCapacity)();
        return clampBid(v, COST_PER_UNIT * v.order.size + 1 + Math.floor(r * 8));
      } },
    { name: "Sniper", desc: "Waits for high-ceiling small orders, then bids mid.",
      fn: function (v) {
        var density = v.order.ceiling / v.order.size;
        if (density < 7 && v.ordersLeft > 6) return null;
        return clampBid(v, (COST_PER_UNIT * v.order.size + v.order.ceiling) / 2);
      } }
  ];
  function botByName(name) { return BOTS.filter(function (b) { return b.name === name; })[0]; }

  function roundRobin(seed) {
    var table = {};
    BOTS.forEach(function (b) { table[b.name] = { name: b.name, w: 0, d: 0, l: 0, pts: 0, score: 0, games: 0 }; });
    for (var i = 0; i < BOTS.length; i++) for (var j = i + 1; j < BOTS.length; j++) {
      var log = playDuel(BOTS[i], BOTS[j], seed + i * 100 + j);
      var A = table[BOTS[i].name], B = table[BOTS[j].name];
      A.games++; B.games++; A.score += log.totalA; B.score += log.totalB;
      if (log.totalA > log.totalB) { A.w++; B.l++; A.pts += 3; }
      else if (log.totalB > log.totalA) { B.w++; A.l++; B.pts += 3; }
      else { A.d++; B.d++; A.pts++; B.pts++; }
    }
    return Object.values(table).sort(function (x, y) { return y.pts - x.pts || y.score - x.score; });
  }
  // Version comparison: X and Y vs same 3 opponents, same seeds.
  function compareVersions(botX, botY, opponents, seed) {
    return opponents.map(function (opp, k) {
      var s = seed + k * 7919;
      var lx = playDuel(botX, opp, s), ly = playDuel(botY, opp, s);
      var changed = [];
      [0, 1].forEach(function (leg) {
        var rx = leg === 0 ? lx.leg1 : lx.leg2, ry = leg === 0 ? ly.leg1 : ly.leg2;
        rx.forEach(function (row, i) {
          if (row.winner !== ry[i].winner || row.profit !== ry[i].profit)
            changed.push({ leg: leg + 1, order: i + 1, x: row, y: ry[i] });
        });
      });
      return { opponent: opp.name, seed: s, xTotal: lx.totalA, yTotal: ly.totalA,
               xOpp: lx.totalB, yOpp: ly.totalB, changed: changed };
    });
  }

  // Developer interface: a bot is fn(view) -> integer bid | null (see BOTS for examples).
  function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }
  function importDuelLogJson(text) {
    var log = JSON.parse(text);
    if (!log || typeof log.seed !== "number" || !Array.isArray(log.leg1) || !Array.isArray(log.leg2))
      throw new Error("not a BotArena duel log");
    return log;
  }
  var api = { BOTS: BOTS, botByName: botByName, playDuel: playDuel, makeOrders: makeOrders,
              roundRobin: roundRobin, compareVersions: compareVersions, hashLog: hashLog,
              exportDuelLogJson: exportDuelLogJson, importDuelLogJson: importDuelLogJson,
              COST_PER_UNIT: COST_PER_UNIT, START_CAPACITY: START_CAPACITY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== "undefined" ? window : globalThis);

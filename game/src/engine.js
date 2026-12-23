// BotArena duel engine: pure, deterministic, DOM-free.
// A duel is 30 delivery orders played twice with the seats swapped.
// Each playing starts both bots at START_CAPACITY. On every order both bots
// see the order size, the price ceiling and their own remaining capacity,
// then hand in one hidden integer bid (or pass). A bid is valid only when
// it is above the bot's cost (3 points per capacity unit), not above the
// ceiling, and the bot still has enough capacity. The lowest valid bid
// wins; on equal bids the seat-0 bot has the fixed seat priority (shown in
// every view). The winner spends the capacity and earns bid minus cost.
// Same seed + same two bots always produce the same duel log.

export const ORDER_COUNT = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_SIZE = 1;
export const MAX_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;
export const SEAT_PRIORITY = 0; // seat 0 wins equal bids, in both playings

/** Seeded PRNG (mulberry32): the same seed always walks the same numbers. */
export function createSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A per-bot random stream for one playing, so Zufall-fix stays deterministic. */
export function botRandom(seed, botId, playing) {
  const mixed = (seed ^ 0x9e3779b9 ^ Math.imul(botId.length * 31 + botId.charCodeAt(0), 2654435761) ^ (playing * 40503)) >>> 0;
  return createSeededRandom(mixed || 1);
}

/** The 30 delivery orders for a seed: size 1-5, price ceiling 8-28. */
export function generateOrders(seed) {
  const rand = createSeededRandom(seed);
  const orders = [];
  for (let i = 0; i < ORDER_COUNT; i++) {
    orders.push({
      index: i,
      size: MIN_SIZE + Math.floor(rand() * (MAX_SIZE - MIN_SIZE + 1)),
      ceiling: MIN_CEILING + Math.floor(rand() * (MAX_CEILING - MIN_CEILING + 1)),
    });
  }
  return orders;
}

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

/** Why a bid is invalid, or null when it is a valid bid. */
export function bidProblem(bid, order, ownCapacity) {
  if (bid === null || bid === undefined) return 'pass';
  if (!Number.isInteger(bid)) return 'not an integer';
  if (bid <= orderCost(order)) return 'at or below cost';
  if (bid > order.ceiling) return 'above ceiling';
  if (ownCapacity < order.size) return 'not enough capacity left';
  return null;
}

/** The visible state a bot receives. The bot returns an integer bid or null. */
export function botView({ seed, playing, seat, order, ownCapacity, ordersLeft, scores }) {
  return {
    seed,
    playing, // 0 = first playing, 1 = seats swapped
    seat, // 0 = seat priority, 1 = other seat
    order: { index: order.index, size: order.size, ceiling: order.ceiling },
    ownCapacity,
    ordersLeft, // orders still to play after this one, in this playing
    scores: { ...scores },
    rand: null, // filled in by the engine with this bot's deterministic stream
  };
}

/**
 * Simulate one playing (seat 0 = `seat0Bot`, seat 1 = `seat1Bot`).
 * Returns every order step with both bids, validity, winner and scores.
 */
export function simulatePlaying({ seed, playing, seat0Bot, seat1Bot, orders }) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const bots = [seat0Bot, seat1Bot];
  const streams = bots.map((bot) => botRandom(seed, bot.id, playing));
  const steps = [];
  for (const order of orders) {
    const bids = [];
    for (let seat = 0; seat < 2; seat++) {
      const view = botView({ seed, playing, seat, order, ownCapacity: capacity[seat], ordersLeft: ORDER_COUNT - 1 - order.index, scores: score });
      view.rand = streams[seat];
      let bid;
      try { bid = bots[seat].decide(view); } catch { bid = null; }
      if (bid !== null && bid !== undefined && !Number.isInteger(bid)) bid = Math.round(bid);
      bids.push(bid === undefined ? null : bid);
    }
    const problems = bids.map((bid, seat) => bidProblem(bid, order, capacity[seat]));
    const validSeats = [0, 1].filter((seat) => problems[seat] === null);
    let winner = null;
    let why;
    if (validSeats.length === 0) {
      why = 'no valid bid — the order goes to nobody';
    } else {
      winner = validSeats.reduce((best, seat) => (bids[seat] < bids[best] ? seat : best), validSeats[0]);
      why = validSeats.length > 1 && validSeats.some((seat) => bids[seat] === bids[winner] && seat !== winner)
        ? `equal bids — seat ${SEAT_PRIORITY} has seat priority`
        : 'lowest valid bid wins';
    }
    const earned = winner === null ? 0 : bids[winner] - orderCost(order);
    if (winner !== null) {
      capacity[winner] -= order.size;
      score[winner] += earned;
    }
    steps.push({
      playing, orderIndex: order.index, order: { ...order },
      bids, problems, validSeats, winner, why, earned,
      capacityAfter: [...capacity], scoreAfter: [...score],
    });
  }
  return { playing, seat0: seat0Bot.id, seat1: seat1Bot.id, steps, finalScore: [...score], finalCapacity: [...capacity] };
}

/**
 * Simulate a full duel: playing 0 with `botA` in seat 0, then playing 1
 * with the seats swapped. The higher combined total wins the duel.
 * A bot is { id, name, version, decide(view) }.
 */
export function simulateDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = simulatePlaying({ seed, playing: 0, seat0Bot: botA, seat1Bot: botB, orders });
  const second = simulatePlaying({ seed, playing: 1, seat0Bot: botB, seat1Bot: botA, orders });
  const totals = {
    [botA.id]: first.finalScore[0] + second.finalScore[1],
    [botB.id]: first.finalScore[1] + second.finalScore[0],
  };
  const winner = totals[botA.id] === totals[botB.id] ? null : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  const log = {
    format: 'botarena-duel/v1',
    seed, orders, playings: [first, second],
    bots: [botA, botB].map((b) => ({ id: b.id, name: b.name, version: b.version || 1 })),
    totals, winner, seatPriority: SEAT_PRIORITY,
  };
  log.hash = duelLogHash(log);
  return log;
}

/** Short stable hash of a duel log (FNV-1a over the canonical summary). */
export function duelLogHash(log) {
  const summary = JSON.stringify({
    seed: log.seed,
    bots: log.bots.map((b) => `${b.id}@v${b.version || 1}`),
    steps: log.playings.flatMap((p) => p.steps.map((s) => [s.playing, s.orderIndex, s.bids, s.winner, s.capacityAfter, s.scoreAfter])),
    totals: log.totals, winner: log.winner,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < summary.length; i++) {
    hash ^= summary.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Human label for a bot id in a duel log (seat-0 bot of a playing). */
export function seatBotId(playing, log) {
  return playing === 0 ? log.bots[0].id : log.bots[1].id;
}

/**
 * Round-robin leaderboard over the built-in bots: every pair, both seat
 * orders, on fixed seeds (shown in the view). League points: 3 per win,
 * 1 per draw. Average score is the mean duel total of that bot.
 */
export function runLeaderboard(bots, seedBase = 1001) {
  const rows = new Map(bots.map((b) => [b.id, { id: b.id, name: b.name, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0, duels: 0 }]));
  const results = [];
  let seed = seedBase;
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
        const duel = simulateDuel(first, second, seed);
        results.push({ seed, botA: first.id, botB: second.id, totals: duel.totals, winner: duel.winner, hash: duel.hash });
        for (const bot of [first, second]) {
          const row = rows.get(bot.id);
          row.duels++; row.scoreTotal += duel.totals[bot.id];
          if (duel.winner === null) { row.draws++; row.points += 1; }
          else if (duel.winner === bot.id) { row.wins++; row.points += 3; }
          else row.losses++;
        }
        seed += 17;
      }
    }
  }
  const standings = [...rows.values()]
    .map((r) => ({ ...r, averageScore: r.duels ? Math.round((r.scoreTotal / r.duels) * 10) / 10 : 0 }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || b.averageScore - a.averageScore || a.name.localeCompare(b.name));
  return { standings, results, seedBase };
}

/**
 * Version comparison: run version X and version Y against the same
 * opponents on the same seeds. Reports both totals per duel and lists
 * every order (in either playing) whose winner changed between versions.
 */
export function compareVersions(versionX, versionY, opponents, seeds) {
  const rows = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = simulateDuel(versionX, opponent, seed);
      const duelY = simulateDuel(versionY, opponent, seed);
      const changedOrders = [];
      for (let playing = 0; playing < 2; playing++) {
        for (let index = 0; index < ORDER_COUNT; index++) {
          const stepX = duelX.playings[playing].steps[index];
          const stepY = duelY.playings[playing].steps[index];
          const winnerX = stepX.winner === null ? null : (playing === 0 ? duelX.bots[0].id : duelX.bots[1].id);
          const winnerY = stepY.winner === null ? null : (playing === 0 ? duelY.bots[0].id : duelY.bots[1].id);
          if (winnerX !== winnerY) changedOrders.push({ playing, orderIndex: index, order: stepX.order, winnerX, winnerY, bidsX: stepX.bids, bidsY: stepY.bids });
        }
      }
      rows.push({
        opponent: opponent.id, opponentName: opponent.name, seed,
        xTotal: duelX.totals[versionX.id], yTotal: duelY.totals[versionY.id],
        xWinner: duelX.winner, yWinner: duelY.winner,
        hashX: duelX.hash, hashY: duelY.hash, changedOrders,
      });
    }
  }
  return { versionX: versionX.id, versionY: versionY.id, rows };
}

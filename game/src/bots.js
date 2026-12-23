// Built-in BotArena bots. Every bot is a pure function of the visible
// state the engine hands it, so the same seed always replays the same duel.
// A bot decides(view) and returns an integer bid, or null to pass.
// view = { seed, playing, seat, order: {index, size, ceiling},
//          ownCapacity, ordersLeft, scores, rand }.

const cost = (view) => 3 * view.order.size;

/** Sprint v1: always bids the minimum valid price. Wins volume. */
export function makeBotSprint() {
  return {
    id: 'sprint', name: 'Sprint', version: 1,
    description: 'Bids the minimum valid price (cost + 1) whenever it can. Wins volume, keeps almost no margin.',
    decide(view) {
      if (view.ownCapacity < view.order.size || view.order.ceiling <= cost(view)) return null;
      return cost(view) + 1;
    },
  };
}

/** Marge v1: bids high for margin, only when the headroom is worth it. */
export function makeBotMarge() {
  return {
    id: 'marge', name: 'Marge', version: 1,
    description: 'Bids cost + 70% of the headroom to the ceiling, and passes small orders. Chases margin over volume.',
    decide(view) {
      if (view.ownCapacity < view.order.size || view.order.ceiling <= cost(view)) return null;
      if (view.order.size < 3) return null;
      const headroom = view.order.ceiling - cost(view);
      if (headroom < 4) return null;
      return cost(view) + Math.floor(headroom * 0.7);
    },
  };
}

/** Taktik v1: the older, single-minded rule — bid cost + 2, always. */
export function makeBotTaktikV1() {
  return {
    id: 'taktik', name: 'Taktik', version: 1,
    description: 'Version 1: bids cost + 2 on every order it can take. Simple, and spends capacity early.',
    decide(view) {
      if (view.ownCapacity < view.order.size || view.order.ceiling <= cost(view) + 1) return null;
      return cost(view) + 2;
    },
  };
}

/**
 * Taktik v2 (current): adapts to remaining capacity and orders left.
 * Desperate when capacity is nearly gone, opportunistic when it is rich,
 * and saves capacity for the closing orders instead of spending it early.
 */
export function makeBotTaktik() {
  return {
    id: 'taktik', name: 'Taktik', version: 2,
    description: 'Version 2: skips large orders early to save capacity, then bids a share of the headroom — cheap orders for cost + 1, rich ceilings for a real margin.',
    decide(view) {
      if (view.ownCapacity < view.order.size || view.order.ceiling <= cost(view)) return null;
      // Early duel: skip large orders so the 24 units survive to the
      // closing orders, where a low bidder feasts on a spent opponent.
      if (view.ordersLeft > 15 && view.order.size >= 4) return null;
      // Bid a share of the headroom: cheap orders are won for cost + 1,
      // rich ceilings carry a real margin — but never the whole ceiling.
      const headroom = view.order.ceiling - cost(view);
      return cost(view) + Math.max(1, Math.min(4, Math.floor(headroom / 3)));
    },
  };
}

/** Zufall-fix: seeded pseudo-random bids, fixed by the duel seed. */
export function makeBotZufallFix() {
  return {
    id: 'zufall-fix', name: 'Zufall-fix', version: 1,
    description: 'Seeded pseudo-random: bids anywhere between cost + 1 and the ceiling, drawn from the duel seed. Same seed, same bids.',
    decide(view) {
      if (view.ownCapacity < view.order.size || view.order.ceiling <= cost(view)) return null;
      const headroom = view.order.ceiling - cost(view);
      return cost(view) + 1 + Math.floor(view.rand() * headroom);
    },
  };
}

/** The four reference bots shipped with the app (current versions). */
export function builtinBots() {
  return [makeBotSprint(), makeBotMarge(), makeBotTaktik(), makeBotZufallFix()];
}

/** Every version offered in the version-comparison screen. */
export function versionedBots() {
  return [makeBotTaktikV1(), makeBotTaktik(), makeBotSprint(), makeBotMarge(), makeBotZufallFix()];
}

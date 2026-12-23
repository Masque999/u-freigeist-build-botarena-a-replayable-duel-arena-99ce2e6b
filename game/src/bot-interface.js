// Bot interface: a bot is { id, name, version, blurb, bid(state) }.
// bid(state) returns one hidden integer bid, or null to pass.
// state = { seed, playing, orderIndex, ordersLeft, order:{size,ceiling},
//           cost, capacityLeft, score, seat, prioritySeat, rng }
// A bid counts only when cost < bid <= ceiling and capacityLeft >= order.size.
// rng() is a deterministic stream seeded from the duel seed and bot id,
// so a bot that uses it still replays exactly.

export function defineBot({ id, name, version = "v1", blurb, bid }) {
  if (!id || typeof bid !== "function") throw new Error("bot needs id and bid(state)");
  return Object.freeze({ id, name, version, blurb, bid });
}

const clampBid = (state, wanted) => {
  const { order, cost, capacityLeft } = state;
  if (capacityLeft < order.size || order.ceiling <= cost) return null;
  return Math.max(cost + 1, Math.min(order.ceiling, Math.round(wanted)));
};

// Sprint: bids cost+1, the lowest legal bid, to win volume. Profit is
// exactly 1 point per won order, but it almost never loses a contest.
export const sprintBot = defineBot({
  id: "sprint", name: "Sprint", blurb: "Bids cost+1 to win volume; +1 profit per order.",
  bid: (state) => clampBid(state, state.cost + 1),
});

// Marge: bids for margin, keeping about 70% of the headroom above cost.
// Loses to aggressive bots, earns a lot when it does win.
export const margeBot = defineBot({
  id: "marge", name: "Marge", blurb: "Bids for margin: keeps ~70% of the headroom above cost.",
  bid: (state) => clampBid(state, state.cost + Math.ceil((state.order.ceiling - state.cost) * 0.7)),
});

// Marge v2: margin-aware but shades the bid down when capacity is plentiful
// late in the playing, so idle capacity is not wasted.
export const margeV2Bot = defineBot({
  id: "marge-v2", name: "Marge", version: "v2",
  blurb: "Margin bid that shades down when spare capacity would otherwise expire.",
  bid: (state) => {
    const spare = state.capacityLeft - state.ordersLeft * 2;
    const keep = spare > 4 ? 0.35 : spare > 0 ? 0.55 : 0.75;
    return clampBid(state, state.cost + Math.ceil((state.order.ceiling - state.cost) * keep));
  },
});

// Taktik: adapts to remaining capacity and orders left. When capacity is
// scarce relative to the orders still to come it protects margin; when
// capacity would expire unused it bids low to convert it into points.
export const taktikBot = defineBot({
  id: "taktik", name: "Taktik", blurb: "Adapts margin to remaining capacity and orders left.",
  bid: (state) => {
    const headroom = state.order.ceiling - state.cost;
    if (headroom <= 0) return null;
    const pressure = state.capacityLeft / Math.max(1, state.ordersLeft); // units per order left
    const keep = pressure < 0.8 ? 0.65 : pressure < 1.4 ? 0.4 : 0.15;
    return clampBid(state, state.cost + Math.max(1, Math.ceil(headroom * keep)));
  },
});

// Taktik v2: density-aware. It passes thin, bulky orders while capacity
// is scarce, shades its bid on rich orders (high headroom per unit) so it
// actually wins them, and protects margin when capacity is tight because
// late orders often go unopposed once the rival's capacity is spent.
export const taktikV2Bot = defineBot({
  id: "taktik-v2", name: "Taktik", version: "v2",
  blurb: "Density-aware: passes thin bulky orders, shades rich ones, protects margin when scarce.",
  bid: (state) => {
    const headroom = state.order.ceiling - state.cost;
    if (headroom <= 0 || state.capacityLeft < state.order.size) return null;
    const density = headroom / state.order.size;
    const pressure = state.capacityLeft / Math.max(1, state.ordersLeft);
    if (density < 0.8 && pressure < 1 && state.ordersLeft > 8) return null;
    const keep = density >= 3 ? 0.45 : pressure < 0.8 ? 0.8 : pressure < 1.4 ? 0.6 : 0.35;
    return clampBid(state, state.cost + Math.max(1, Math.ceil(headroom * keep)));
  },
});

// Zufall-fix: seeded pseudo-random. Passes 15% of orders, otherwise bids
// uniformly in the legal range. Same seed, same bids, every replay.
export const zufallFixBot = defineBot({
  id: "zufall-fix", name: "Zufall-fix", blurb: "Seeded pseudo-random legal bids; deterministic per seed.",
  bid: (state) => {
    const { order, cost, capacityLeft, rng } = state;
    if (capacityLeft < order.size || order.ceiling <= cost) return null;
    if (rng() < 0.15) return null;
    return cost + 1 + Math.floor(rng() * (order.ceiling - cost));
  },
});

export const BUILT_IN_BOTS = [sprintBot, margeBot, margeV2Bot, taktikBot, taktikV2Bot, zufallFixBot];
export const botById = (id) => BUILT_IN_BOTS.find((b) => b.id === id) ?? BUILT_IN_BOTS[0];
export const botLabel = (bot) => `${bot.name} ${bot.version}`;

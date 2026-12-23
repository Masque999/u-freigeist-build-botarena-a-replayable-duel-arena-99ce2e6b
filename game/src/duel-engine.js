// Duel engine: the sealed-bid delivery-order rules, exactly as briefed.
// 30 orders (size 1-5, ceiling 8-28), each bot starts a playing with 24
// capacity, cost is 3 points per unit, a valid bid is cost < bid <= ceiling
// with enough capacity left, the lowest valid bid wins and earns bid-cost,
// equal bids go to the fixed priority seat (Seat 1), an order with no valid
// bid goes to nobody, and the same orders are played twice with seats
// swapped (capacity reset to 24). Higher total wins; equal totals draw.

export const ORDERS_PER_PLAYING = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const PRIORITY_SEAT = 0; // Seat 1 wins equal bids, in both playings.

// Deterministic string/number seed -> uint32 (xmur3-style finalizer).
export function hashSeed(seed) {
  const text = String(seed);
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

// mulberry32: small, fast, fully deterministic PRNG stream.
export function seededRng(seed) {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders for a seed: size 1-5 units, ceiling 8-28 points.
export function ordersForSeed(seed) {
  const rng = seededRng(`orders:${seed}`);
  return Array.from({ length: ORDERS_PER_PLAYING }, (_, i) => ({
    index: i,
    size: 1 + Math.floor(rng() * 5),
    ceiling: 8 + Math.floor(rng() * 21),
  }));
}

// Why a bid counts or not. Returns { valid, reason } with a plain reason
// the replay screen shows verbatim.
export function judgeBid(bid, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (bid === null || bid === undefined) return { valid: false, reason: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not a whole number` };
  if (capacityLeft < order.size)
    return { valid: false, reason: `needs ${order.size} capacity, only ${capacityLeft} left` };
  if (bid <= cost) return { valid: false, reason: `bid ${bid} is not above cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: `valid bid ${bid} (cost ${cost}, ceiling ${order.ceiling})` };
}

// One playing: seatBots[0] sits in Seat 1 (tie priority), seatBots[1] in Seat 2.
export function playOrders(seed, orders, seatBots, playing) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rngs = seatBots.map((bot) => seededRng(`bot:${seed}:${playing}:${bot.id}`));
  const events = orders.map((order) => {
    const bids = seatBots.map((bot, seat) =>
      bot.bid({
        seed, playing, orderIndex: order.index,
        ordersLeft: ORDERS_PER_PLAYING - order.index,
        order, cost: COST_PER_UNIT * order.size,
        capacityLeft: capacity[seat], score: score[seat],
        seat, prioritySeat: PRIORITY_SEAT, rng: rngs[seat],
      }));
    const judged = bids.map((bid, seat) => judgeBid(bid, order, capacity[seat]));
    let winnerSeat = null;
    for (let seat = 0; seat < 2; seat++) {
      if (!judged[seat].valid) continue;
      if (winnerSeat === null || bids[seat] < bids[winnerSeat]) winnerSeat = seat;
      // Equal bids: the earlier seat (Seat 1, the fixed priority) keeps it.
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - COST_PER_UNIT * order.size;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    return {
      playing, index: order.index, size: order.size, ceiling: order.ceiling,
      cost: COST_PER_UNIT * order.size,
      bids, valid: judged.map((j) => j.valid), reasons: judged.map((j) => j.reason),
      winnerSeat, winnerBotId: winnerSeat === null ? null : seatBots[winnerSeat].id,
      profit, capacityAfter: [...capacity], scoreAfter: [...score],
      why: explainEvent(bids, judged, winnerSeat, seatBots),
    };
  });
  return { playing, seatBotIds: seatBots.map((b) => b.id), events, score, capacityLeft: capacity };
}

// Plain-language reason an order was won, tied, or went to nobody.
export function explainEvent(bids, judged, winnerSeat, seatBots) {
  const name = (seat) => `${seatBots[seat].name} ${seatBots[seat].version} (Seat ${seat + 1})`;
  if (winnerSeat === null)
    return `Nobody wins: Seat 1 ${judged[0].reason}; Seat 2 ${judged[1].reason}.`;
  const loser = 1 - winnerSeat;
  if (!judged[loser].valid)
    return `${name(winnerSeat)} wins with the only valid bid ${bids[winnerSeat]}; ${name(loser)} ${judged[loser].reason}.`;
  if (bids[0] === bids[1])
    return `Equal bids ${bids[0]}: fixed seat priority gives the order to Seat 1, ${name(winnerSeat)}.`;
  return `${name(winnerSeat)} wins: lowest valid bid ${bids[winnerSeat]} beats ${bids[loser]}.`;
}

// A full duel: the same 30 orders twice, seats swapped, capacity reset.
// botA starts in Seat 1 for playing 1; botB takes Seat 1 for playing 2.
export function runDuel(seed, botA, botB) {
  const orders = ordersForSeed(seed);
  const playings = [
    playOrders(seed, orders, [botA, botB], 1),
    playOrders(seed, orders, [botB, botA], 2),
  ];
  const totals = {
    [botA.id]: playings[0].score[0] + playings[1].score[1],
    [botB.id]: playings[0].score[1] + playings[1].score[0],
  };
  const winnerBotId =
    totals[botA.id] === totals[botB.id] ? null
    : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  return {
    format: "botarena-duel/v1", seed: String(seed),
    botA: botA.id, botB: botB.id, prioritySeat: PRIORITY_SEAT,
    orders, playings, totals, winnerBotId,
    events: playings.flatMap((p) => p.events),
  };
}

// Leaderboard and version comparison, both driven by the real duel engine.
// Leaderboard: round-robin of all built-in bots; every pair duels on the
// same fixed seeds, and each duel already plays both seat orders (the same
// 30 orders twice, seats swapped). League points: 3 per win, 1 per draw.
// Version comparison: bot X and bot Y each face the same three opponents
// on the same seeds; orders whose outcome for the focal bot changed are
// listed one by one.

import { runDuel } from "./duel-engine.js";
import { BUILT_IN_BOTS, botLabel } from "./bot-interface.js";

export const LEADERBOARD_SEEDS = [101, 202, 303, 404];
export const COMPARE_SEEDS = [11, 22, 33, 44, 55];

export function runRoundRobinLeaderboard(bots = BUILT_IN_BOTS, seeds = LEADERBOARD_SEEDS) {
  const rows = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(seed, bots[i], bots[j]);
        const a = rows.get(bots[i].id), b = rows.get(bots[j].id);
        a.played++; b.played++;
        a.scoreFor += log.totals[bots[i].id]; a.scoreAgainst += log.totals[bots[j].id];
        b.scoreFor += log.totals[bots[j].id]; b.scoreAgainst += log.totals[bots[i].id];
        if (log.winnerBotId === null) { a.draws++; b.draws++; a.points += 1; b.points += 1; }
        else if (log.winnerBotId === bots[i].id) { a.wins++; b.losses++; a.points += 3; }
        else { b.wins++; a.losses++; b.points += 3; }
        matches.push({ seed, aId: bots[i].id, bId: bots[j].id, totals: log.totals, winnerBotId: log.winnerBotId });
      }
    }
  }
  const table = [...rows.values()]
    .map((r) => ({ ...r, avgScore: r.scoreFor / r.played, diff: r.scoreFor - r.scoreAgainst }))
    .sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore);
  return { table, matches, seeds };
}

// Outcome of one order from the focal bot's point of view.
function focalOutcome(log, focalId) {
  return log.events.map((event) => {
    const seat = log.playings[event.playing - 1].seatBotIds.indexOf(focalId);
    return {
      playing: event.playing, index: event.index, size: event.size, ceiling: event.ceiling,
      bid: event.bids[seat], won: event.winnerBotId === focalId,
      nobody: event.winnerBotId === null,
      profit: event.winnerBotId === focalId ? event.profit : 0,
    };
  });
}

export function compareBotVersions(botX, botY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let xTotal = 0, yTotal = 0, xWins = 0, yWins = 0, draws = 0;
  for (const opponent of opponents) {
    let xScore = 0, yScore = 0, oppScoreVsX = 0, oppScoreVsY = 0;
    for (const seed of seeds) {
      const logX = runDuel(seed, botX, opponent);
      const logY = runDuel(seed, botY, opponent);
      xScore += logX.totals[botX.id]; oppScoreVsX += logX.totals[opponent.id];
      yScore += logY.totals[botY.id]; oppScoreVsY += logY.totals[opponent.id];
      if (logX.winnerBotId === botX.id) xWins++; else if (logX.winnerBotId === null) draws++;
      if (logY.winnerBotId === botY.id) yWins++; else if (logY.winnerBotId === null) draws++;
      const outX = focalOutcome(logX, botX.id);
      const outY = focalOutcome(logY, botY.id);
      for (let k = 0; k < outX.length; k++) {
        const a = outX[k], b = outY[k];
        if (a.won !== b.won || a.profit !== b.profit || a.bid !== b.bid) {
          changedOrders.push({
            opponent: botLabel(opponent), seed, playing: a.playing, index: a.index,
            size: a.size, ceiling: a.ceiling,
            x: { bid: a.bid, won: a.won, profit: a.profit },
            y: { bid: b.bid, won: b.won, profit: b.profit },
          });
        }
      }
    }
    xTotal += xScore; yTotal += yScore;
    perOpponent.push({ opponent, xScore, yScore, oppScoreVsX, oppScoreVsY, diff: yScore - xScore });
  }
  return {
    botX, botY, opponents, seeds, perOpponent, changedOrders,
    xTotal, yTotal, diff: yTotal - xTotal, xWins, yWins, draws,
    duelsEach: opponents.length * seeds.length,
  };
}

// Default comparison the screen opens with: Taktik v1 vs v2 against the
// same three opponents (Sprint, Marge, Zufall-fix) on the same seeds.
export function defaultOpponentsFor(botX, botY) {
  const preferred = ["sprint", "marge", "zufall-fix", "taktik", "marge-v2", "taktik-v2"];
  return preferred
    .map((id) => BUILT_IN_BOTS.find((b) => b.id === id))
    .filter((b) => b && b.id !== botX.id && b.id !== botY.id)
    .slice(0, 3);
}

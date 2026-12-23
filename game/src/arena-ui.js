// Arena UI: renders all five screens from the real duel engine.
// Arena (live duel, play/pause/step), Replay (open from seed, step with
// why-won explanations), Leaderboard, Version comparison, Developer page
// (bot interface + duel-log JSON export/import). No network requests.

import { runDuel, START_CAPACITY } from "./duel-engine.js";
import { BUILT_IN_BOTS, botById, botLabel } from "./bot-interface.js";
import { withLogHash, exportDuelLogJson, importDuelLogJson } from "./duel-log.js";
import { runRoundRobinLeaderboard, compareBotVersions, defaultOpponentsFor } from "./leaderboard-compare.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- shared duel rendering ----------
function fillBotSelect(select, selectedId) {
  select.innerHTML = BUILT_IN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${esc(botLabel(b))}</option>`).join("");
}

// State after `cursor` revealed events (0..60), from the log itself.
function stateAt(log, cursor) {
  const revealed = log.events.slice(0, cursor);
  const playing = cursor < 30 ? 1 : 2;
  const seatBotIds = log.playings[playing - 1].seatBotIds;
  const score = { [log.botA]: 0, [log.botB]: 0 };
  for (const e of revealed) if (e.winnerBotId) score[e.winnerBotId] += e.profit;
  const capacity = { [log.botA]: START_CAPACITY, [log.botB]: START_CAPACITY };
  const inPlaying = revealed.filter((e) => e.playing === playing);
  if (inPlaying.length) {
    const last = inPlaying[inPlaying.length - 1];
    seatBotIds.forEach((id, seat) => { capacity[id] = last.capacityAfter[seat]; });
  }
  return { revealed, playing, seatBotIds, score, capacity, last: revealed[revealed.length - 1] ?? null };
}

function botCardHtml(log, botId, cursor) {
  const bot = botById(botId);
  const st = stateAt(log, cursor);
  const seat = st.seatBotIds.indexOf(botId);
  const last = st.last;
  let bidHtml = `<div class="bidline">bid <b>hidden</b> <span class="invalid">sealed until the order is played</span></div>`;
  if (last) {
    const lastSeat = log.playings[last.playing - 1].seatBotIds.indexOf(botId);
    const bid = last.bids[lastSeat];
    bidHtml = `<div class="bidline">bid <b>${bid === null ? "pass" : bid}</b>` +
      (last.winnerBotId === botId ? ` <span class="ok">won +${last.profit}</span>`
        : last.valid[lastSeat] && last.bids[0] === last.bids[1] ? ` <span class="invalid">valid, lost tie priority</span>`
        : last.valid[lastSeat] ? ` <span class="invalid">valid, outbid</span>`
        : ` <span class="invalid">${esc(last.reasons[lastSeat])}</span>`) + `</div>`;
  }
  const cap = st.capacity[botId];
  return `<div class="seat">Seat ${seat + 1}${seat === 0 ? " · tie priority" : ""} · playing ${st.playing} of 2</div>
    <div class="name">${esc(botLabel(bot))}</div><div class="blurb">${esc(bot.blurb)}</div>
    <div class="bigscore">${st.score[botId]} <small>points (both playings)</small></div>
    <div class="capbar"><div class="capfill" style="width:${(cap / START_CAPACITY) * 100}%"></div></div>
    <div>capacity left <b>${cap}</b> / ${START_CAPACITY} units</div>${bidHtml}`;
}

function orderCardHtml(log, cursor) {
  const event = log.events[Math.max(0, cursor - 1)] ?? log.events[0];
  const next = log.events[cursor];
  const shown = cursor === 0 ? next : event;
  return `<div class="ttl">${cursor === 0 ? "First order" : `Playing ${shown.playing} · order ${shown.index + 1} of 30`}</div>
    <div class="units">${"▦".repeat(shown.size)}${"▢".repeat(5 - shown.size)}</div>
    <div class="size">${shown.size} unit${shown.size > 1 ? "s" : ""}</div>
    <div class="ceil">ceiling <b>${shown.ceiling}</b> · cost <b>${shown.cost}</b></div>
    <div class="ceil">${shown.ceiling > shown.cost ? `legal bids ${shown.cost + 1}–${shown.ceiling}` : "no legal bid exists (ceiling ≤ cost)"}</div>
    <div class="ttl" style="margin-top:8px">${cursor >= 60 ? "duel finished" : `next: playing ${next.playing}, order ${next.index + 1}`}</div>`;
}

function logTableHtml(log, cursor, rows = 8) {
  const head = `<tr><th>Play</th><th>#</th><th>Size</th><th>Ceil</th><th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th><th class="num">Profit</th><th>Score after (Seat1–Seat2)</th><th>Capacity left</th></tr>`;
  const body = log.events.slice(Math.max(0, cursor - rows), cursor).map((e, i, arr) => {
    const seatIds = log.playings[e.playing - 1].seatBotIds;
    const winner = e.winnerBotId === null ? `<span class="win-none">nobody</span>`
      : `<span class="${e.winnerBotId === log.botA ? "win-a" : "win-b"}">${esc(botLabel(botById(e.winnerBotId)))}</span>`;
    const bid = (seat) => e.bids[seat] === null ? "pass" : e.valid[seat] ? e.bids[seat] : `${e.bids[seat]} ✗`;
    return `<tr class="${i === arr.length - 1 ? "now" : ""}"><td>${e.playing}</td><td>${e.index + 1}</td><td>${e.size}</td><td>${e.ceiling}</td>
      <td>${bid(0)} <small>${esc(botLabel(botById(seatIds[0])))}</small></td>
      <td>${bid(1)} <small>${esc(botLabel(botById(seatIds[1])))}</small></td>
      <td>${winner}</td><td class="num">${e.profit ? "+" + e.profit : "—"}</td>
      <td>${e.scoreAfter[0]}–${e.scoreAfter[1]}</td><td>${e.capacityAfter[0]} / ${e.capacityAfter[1]}</td></tr>`;
  }).join("");
  return head + (body || `<tr><td colspan="10">No orders played yet — press Play or Step.</td></tr>`);
}

function verdictText(log, cursor) {
  if (cursor < 60) return `Playing ${cursor < 30 ? 1 : 2} of 2 · order ${(cursor % 30) + 1} of 30`;
  const a = botLabel(botById(log.botA)), b = botLabel(botById(log.botB));
  if (log.winnerBotId === null) return `Draw ${log.totals[log.botA]}–${log.totals[log.botB]}`;
  return `${botLabel(botById(log.winnerBotId))} wins ${log.totals[log.botA]}–${log.totals[log.botB]} (${a} vs ${b})`;
}

// ---------- arena ----------
let arenaLog, arenaCursor = 18, arenaTimer = null;
function newArenaDuel() {
  arenaLog = withLogHash(runDuel($("arena-seed").value.trim() || "1",
    botById($("arena-a").value), botById($("arena-b").value)));
  arenaCursor = Math.min(60, Math.max(0, Number(params.get("cursor") ?? arenaCursor) || 0));
  renderArena();
}
function renderArena() {
  $("arena-seed-show").textContent = arenaLog.seed;
  $("arena-hash").textContent = arenaLog.hash;
  $("arena-verdict").textContent = verdictText(arenaLog, arenaCursor);
  $("arena-progress").textContent = `${arenaCursor} / 60 orders revealed`;
  $("card-a").innerHTML = botCardHtml(arenaLog, arenaLog.botA, arenaCursor);
  $("card-b").innerHTML = botCardHtml(arenaLog, arenaLog.botB, arenaCursor);
  $("card-a").classList.toggle("winner", arenaCursor === 60 && arenaLog.winnerBotId === arenaLog.botA);
  $("card-b").classList.toggle("winner", arenaCursor === 60 && arenaLog.winnerBotId === arenaLog.botB);
  $("order-card").innerHTML = orderCardHtml(arenaLog, arenaCursor);
  $("order-strip").innerHTML = arenaLog.events.map((e, i) => {
    const cls = i >= arenaCursor ? "" : e.winnerBotId === null ? "done-none"
      : e.winnerBotId === arenaLog.botA ? "done-a" : "done-b";
    return `<div class="cell ${cls}${i === arenaCursor - 1 ? " now" : ""}" title="Playing ${e.playing} order ${e.index + 1}">${e.index + 1}</div>`;
  }).join("");
  const last = arenaLog.events[arenaCursor - 1];
  $("arena-why").innerHTML = last
    ? `<b>Why:</b> ${esc(last.why)} Winner earns bid − cost; capacity is spent only by the winner.`
    : `<b>Sealed bids:</b> both bots bid without seeing each other's bid. Press Play.`;
  $("arena-log").innerHTML = logTableHtml(arenaLog, arenaCursor);
  $("arena-play").textContent = arenaTimer ? "Pause" : "Play";
}
function arenaStep(delta) {
  arenaCursor = Math.min(60, Math.max(0, arenaCursor + delta));
  if (arenaCursor >= 60) stopArena();
  renderArena();
}
function stopArena() { if (arenaTimer) { clearInterval(arenaTimer); arenaTimer = null; } }

// ---------- replay ----------
let replayLog, replayCursor = 42;
function openReplay() {
  replayLog = withLogHash(runDuel($("replay-seed").value.trim() || "1",
    botById($("replay-a").value), botById($("replay-b").value)));
  replayCursor = Math.min(60, Math.max(0, Number(params.get("rcursor") ?? replayCursor) || 0));
  renderReplay();
}
function renderReplay() {
  $("replay-seed-show").textContent = replayLog.seed;
  $("replay-hash").textContent = replayLog.hash;
  $("replay-slider").value = replayCursor;
  $("replay-progress").textContent = `order ${replayCursor} / 60 · ${verdictText(replayLog, replayCursor)}`;
  $("replay-card-a").innerHTML = botCardHtml(replayLog, replayLog.botA, replayCursor);
  $("replay-card-b").innerHTML = botCardHtml(replayLog, replayLog.botB, replayCursor);
  $("replay-order").innerHTML = orderCardHtml(replayLog, replayCursor);
  const last = replayLog.events[replayCursor - 1];
  $("replay-why").innerHTML = last
    ? `<b>Why this order was ${last.winnerBotId ? "won" : "lost by both"}:</b> ${esc(last.why)}`
    : `<b>Replay from seed ${esc(replayLog.seed)}:</b> step through all 60 orders; the hash above must match the live duel.`;
  $("replay-log").innerHTML = logTableHtml(replayLog, replayCursor, 6);
}

// ---------- leaderboard ----------
function renderLeaderboard() {
  const { table, matches, seeds } = runRoundRobinLeaderboard();
  $("leaderboard-note").textContent =
    `${BUILT_IN_BOTS.length} bots · every pair duels on seeds ${seeds.join(", ")} · each duel = same 30 orders twice, seats swapped · ${matches.length} duels total · 3 pts win, 1 pt draw`;
  $("leaderboard-table").innerHTML =
    `<tr><th>#</th><th>Bot</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">League pts</th><th class="num">Avg score</th><th class="num">Score for–against</th></tr>` +
    table.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(botLabel(r.bot))}</td><td class="num">${r.played}</td><td class="num">${r.wins}</td><td class="num">${r.draws}</td><td class="num">${r.losses}</td><td class="num"><b>${r.points}</b></td><td class="num">${r.avgScore.toFixed(1)}</td><td class="num">${r.scoreFor}–${r.scoreAgainst}</td></tr>`).join("");
  $("bot-list").innerHTML = BUILT_IN_BOTS.map((b) => `<li><b>${esc(botLabel(b))}</b> — ${esc(b.blurb)}</li>`).join("");
}

// ---------- version comparison ----------
function renderCompare() {
  const botX = botById($("compare-x").value), botY = botById($("compare-y").value);
  const opponents = defaultOpponentsFor(botX, botY);
  const r = compareBotVersions(botX, botY, opponents);
  $("compare-meta").textContent = `${r.duelsEach} duels each · opponents ${opponents.map(botLabel).join(", ")} · seeds ${r.seeds.join(", ")}`;
  $("compare-summary").innerHTML = `
    <div class="vcard x"><div class="name">${esc(botLabel(botX))} (X)</div><div class="total">${r.xTotal}</div><div class="sub">total points · ${r.xWins} duel wins</div></div>
    <div class="diffcard"><div>Y − X</div><div class="d">${r.diff >= 0 ? "+" : ""}${r.diff}</div><div class="sub">${r.diff === 0 ? "identical totals" : r.diff > 0 ? `${esc(botLabel(botY))} is ahead` : `${esc(botLabel(botX))} is ahead`}</div></div>
    <div class="vcard y"><div class="name">${esc(botLabel(botY))} (Y)</div><div class="total">${r.yTotal}</div><div class="sub">total points · ${r.yWins} duel wins</div></div>`;
  $("compare-table").innerHTML =
    `<tr><th>Opponent</th><th class="num">X score</th><th class="num">Y score</th><th class="num">Y−X</th></tr>` +
    r.perOpponent.map((p) => `<tr><td>${esc(botLabel(p.opponent))}</td><td class="num">${p.xScore}</td><td class="num">${p.yScore}</td><td class="num"><b>${p.diff >= 0 ? "+" : ""}${p.diff}</b></td></tr>`).join("");
  $("changed-title").textContent = `Orders where the result changed (${r.changedOrders.length})`;
  $("changed-list").innerHTML = r.changedOrders.slice(0, 60).map((c) => {
    const fmt = (s) => s.bid === null ? "pass" : `bid ${s.bid}${s.won ? ` won +${s.profit}` : " lost"}`;
    return `<div>vs ${esc(c.opponent)} · seed ${c.seed} · playing ${c.playing} order ${c.index + 1} (size ${c.size}, ceiling ${c.ceiling}): X ${fmt(c.x)} → Y ${fmt(c.y)}</div>`;
  }).join("") || "<div>No order changed: the two versions behaved identically.</div>";
}

// ---------- developer log export / import ----------
function exportToBox() {
  $("log-io").value = exportDuelLogJson(arenaLog);
  $("dev-io-msg").innerHTML = `<span class="ok">Exported seed ${esc(arenaLog.seed)}, hash ${arenaLog.hash}.</span>`;
}
function importFromBox() {
  try {
    const log = importDuelLogJson($("log-io").value);
    arenaLog = log; arenaCursor = 60;
    $("arena-a").value = log.botA; $("arena-b").value = log.botB; $("arena-seed").value = log.seed;
    renderArena();
    $("dev-io-msg").innerHTML = `<span class="ok">Verified: re-running seed ${esc(log.seed)} reproduces hash ${log.hash}. Loaded into Arena.</span>`;
  } catch (err) {
    $("dev-io-msg").innerHTML = `<span class="err">Import rejected: ${esc(err.message)}</span>`;
  }
}

// ---------- wiring ----------
function showView(name) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === `view-${name}`));
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

fillBotSelect($("arena-a"), params.get("a") ?? "taktik");
fillBotSelect($("arena-b"), params.get("b") ?? "taktik-v2");
fillBotSelect($("replay-a"), params.get("a") ?? "taktik");
fillBotSelect($("replay-b"), params.get("b") ?? "taktik-v2");
fillBotSelect($("compare-x"), "taktik");
fillBotSelect($("compare-y"), "taktik-v2");
if (params.get("seed")) { $("arena-seed").value = params.get("seed"); $("replay-seed").value = params.get("seed"); }

$("arena-new").addEventListener("click", () => { stopArena(); arenaCursor = 0; params.delete("cursor"); newArenaDuel(); });
$("arena-step").addEventListener("click", () => arenaStep(1));
$("arena-back").addEventListener("click", () => arenaStep(-1));
$("arena-play").addEventListener("click", () => {
  if (arenaTimer) { stopArena(); renderArena(); return; }
  if (arenaCursor >= 60) arenaCursor = 0;
  arenaTimer = setInterval(() => arenaStep(1), 650);
  renderArena();
});
$("replay-open").addEventListener("click", () => { replayCursor = 0; params.delete("rcursor"); openReplay(); });
$("replay-step").addEventListener("click", () => { replayCursor = Math.min(60, replayCursor + 1); renderReplay(); });
$("replay-back").addEventListener("click", () => { replayCursor = Math.max(0, replayCursor - 1); renderReplay(); });
$("replay-slider").addEventListener("input", (e) => { replayCursor = Number(e.target.value); renderReplay(); });
$("compare-run").addEventListener("click", renderCompare);
$("compare-x").addEventListener("change", renderCompare);
$("compare-y").addEventListener("change", renderCompare);
$("dev-export").addEventListener("click", exportToBox);
$("dev-import").addEventListener("click", importFromBox);
$("dev-download").addEventListener("click", () => {
  const blob = new Blob([exportDuelLogJson(arenaLog)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `botarena-duel-seed-${arenaLog.seed}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$("compare-export").addEventListener("click", () => { exportToBox(); showView("developer"); });
$("compare-import").addEventListener("click", () => showView("developer"));

newArenaDuel();
openReplay();
renderLeaderboard();
renderCompare();
showView(params.get("shot") ?? "arena");

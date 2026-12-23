// Duel log: canonical JSON export, import with validation, and the short
// log hash shown on the arena and replay screens. The hash covers the seed,
// both bots, every order, bid, winner and score, so the same seed and bots
// always show the same hash, and any edited log shows a different one.

import { runDuel } from "./duel-engine.js";
import { botById } from "./bot-interface.js";

// Stable stringify: object keys sorted, arrays in order, no whitespace.
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

// Two FNV-1a passes with different offsets -> 16 hex chars; display 12.
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = canonicalJson(rest);
  const pass = (offset) => {
    let h = offset >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  return (pass(2166136261) + pass(4242424242)).slice(0, 12);
}

export function withLogHash(log) {
  return { ...log, hash: hashDuelLog(log) };
}

// Export: pretty JSON a developer can save, diff, or paste back in.
export function exportDuelLogJson(log) {
  return JSON.stringify(withLogHash(log), null, 2);
}

// Import: parse, check the shape, then re-run the duel from its seed and
// bots and confirm the imported log matches the re-run byte for byte in
// canonical form. A tampered or stale log is rejected with the reason.
export function importDuelLogJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("not valid JSON");
  }
  if (!parsed || parsed.format !== "botarena-duel/v1")
    throw new Error('format must be "botarena-duel/v1"');
  if (typeof parsed.seed !== "string" || !parsed.botA || !parsed.botB)
    throw new Error("log needs seed, botA and botB");
  const rerun = withLogHash(runDuel(parsed.seed, botById(parsed.botA), botById(parsed.botB)));
  if (parsed.hash && parsed.hash !== rerun.hash)
    throw new Error(`hash mismatch: log says ${parsed.hash}, re-running seed ${parsed.seed} gives ${rerun.hash}`);
  const { hash: _a, ...importedRest } = parsed;
  const { hash: _b, ...rerunRest } = rerun;
  if (canonicalJson(importedRest) !== canonicalJson(rerunRest))
    throw new Error("log does not match a re-run of its seed and bots (edited or from another rules version)");
  return rerun;
}

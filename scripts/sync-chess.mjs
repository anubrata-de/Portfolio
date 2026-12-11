#!/usr/bin/env node
/**
 * Writes src/data/chess-stats.json from the public chess.com API, so the site's
 * chess ratings follow the real ones without anyone typing them in.
 *
 *   https://api.chess.com/pub/player/<username>          joined date, profile link
 *   https://api.chess.com/pub/player/<username>/stats    ratings and records
 *
 * For rapid, blitz and bullet it keeps the current rating, the best rating ever
 * reached (with its date and game) and the win / draw / loss record. It also keeps
 * the best puzzle rating, the best Puzzle Rush score and daily chess, for anything
 * that wants them.
 *
 * The game behind each best rating comes from the monthly game archive
 *   https://api.chess.com/pub/player/<username>/games/<yyyy>/<mm>
 * not from the stats response: its "best.game" link is unreliable (often the game
 * before the best, or one from days or weeks earlier). The right game is the one
 * that ended at the best rating's exact time with that rating after it. A best
 * rating that hasn't changed keeps the game found before, so the archive is only
 * read when there's a new best.
 *
 * The file only changes when a rating or record changes, so a day without games
 * makes no commit. If chess.com can't be reached the old file is kept and the run
 * still passes (with a warning), because a short outage there is not worth a
 * failed workflow. A username that doesn't exist does fail the run.
 *
 * The shaping and the best-game lookup live in src/lib/chess-core.mjs, which the
 * site also uses to read the same numbers live on each visit; this file is the
 * snapshot the site starts from and falls back to.
 *
 * Usage: node scripts/sync-chess.mjs    (CHESS_USERNAME overrides the username)
 * Runs twice a day in .github/workflows/sync-chess.yml.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { USER_AGENT, addBestGames, buildStats } from "../src/lib/chess-core.mjs";

export * from "../src/lib/chess-core.mjs";

const USERNAME = (process.env.CHESS_USERNAME || "anubratade").toLowerCase();
const OUT = fileURLToPath(new URL("../src/data/chess-stats.json", import.meta.url));
const API = `https://api.chess.com/pub/player/${encodeURIComponent(USERNAME)}`;
const HEADERS = { "User-Agent": USER_AGENT, Accept: "application/json" };

class NotFound extends Error {}

async function getJson(url) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (res.status === 404) throw new NotFound(`${url} answered 404`);
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
      return await res.json();
    } catch (err) {
      if (err instanceof NotFound) throw err;
      lastError = err;
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
  throw lastError;
}

async function main() {
  let profile, stats;
  try {
    [profile, stats] = await Promise.all([getJson(API), getJson(`${API}/stats`)]);
  } catch (err) {
    if (err instanceof NotFound) {
      console.error(`::error::No chess.com player called "${USERNAME}". Check the username at the top of scripts/sync-chess.mjs.`);
      process.exit(1);
    }
    console.log(`::warning::chess.com could not be reached (${err.message}); keeping the current ratings.`);
    return;
  }

  const next = buildStats(USERNAME, profile, stats);
  if (next.modes.length === 0) {
    console.log("::warning::chess.com returned no rapid, blitz or bullet ratings; keeping the current file.");
    return;
  }

  const before = await readFile(OUT, "utf8").catch(() => "");
  let previous = null;
  try {
    previous = JSON.parse(before);
  } catch {}
  await addBestGames(next, previous, (month) => getJson(`${API}/games/${month}`));

  const text = `${JSON.stringify(next, null, 2)}\n`;
  if (before === text) {
    console.log("Chess ratings unchanged.");
    return;
  }
  await writeFile(OUT, text);
  for (const m of next.modes) {
    console.log(`${m.name}: ${m.current} (best ${m.best}, ${m.bestGame ?? "game not found"}), ${m.win}W ${m.draw}D ${m.loss}L`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

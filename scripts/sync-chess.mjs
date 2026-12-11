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
 * Usage: node scripts/sync-chess.mjs    (CHESS_USERNAME overrides the username)
 * Runs twice a day in .github/workflows/sync-chess.yml.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const USERNAME = (process.env.CHESS_USERNAME || "anubratade").toLowerCase();
const OUT = fileURLToPath(new URL("../src/data/chess-stats.json", import.meta.url));
const API = `https://api.chess.com/pub/player/${encodeURIComponent(USERNAME)}`;
// chess.com asks API users to say who they are
const HEADERS = {
  "User-Agent": "anubrata-de portfolio sync (+https://github.com/anubrata-de/Portfolio)",
  Accept: "application/json",
};

export const MODES = [
  { key: "rapid", name: "Rapid", field: "chess_rapid", clock: "10 min or more" },
  { key: "blitz", name: "Blitz", field: "chess_blitz", clock: "3 to 9 min" },
  { key: "bullet", name: "Bullet", field: "chess_bullet", clock: "Under 3 min" },
];
const DAILY = { key: "daily", name: "Daily", field: "chess_daily", clock: "Days per move" };

class NotFound extends Error {}

/** A unix time (seconds) as a YYYY-MM-DD date in India, or null. */
export function isoDay(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(seconds * 1000));
}

const count = (n) => (Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);
const rating = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : null);

/** One time control from the stats response, or null if it was never played. */
export function modeFrom(raw, meta) {
  const current = rating(raw?.last?.rating);
  if (!current) return null;
  // chess.com only reports a best rating once enough games are played
  const best = Math.max(rating(raw?.best?.rating) ?? current, current);
  const bestIsCurrent = best === current && rating(raw?.best?.rating) !== best;
  const bestAt = (bestIsCurrent ? raw?.last?.date : raw?.best?.date) ?? null;
  return {
    key: meta.key,
    name: meta.name,
    clock: meta.clock,
    current,
    best,
    bestOn: isoDay(bestAt),
    // unix time the best was reached; used to find its game in the archive
    bestAt: Number.isFinite(bestAt) ? bestAt : null,
    bestGame: null,
    lastPlayed: isoDay(raw?.last?.date),
    win: count(raw?.record?.win),
    draw: count(raw?.record?.draw),
    loss: count(raw?.record?.loss),
  };
}

/** The whole file, from the two API responses. */
export function buildStats(username, profile, stats) {
  const modes = MODES.map((m) => modeFrom(stats?.[m.field], m)).filter(Boolean);
  const daily = modeFrom(stats?.[DAILY.field], DAILY);
  const played = [...modes, daily].map((m) => m?.lastPlayed).filter(Boolean).sort();
  return {
    username,
    profile: typeof profile?.url === "string" ? profile.url : `https://www.chess.com/member/${username}`,
    joined: isoDay(profile?.joined),
    // the day of the latest rated game, so the file only changes after games
    asOf: played.at(-1) ?? null,
    modes,
    daily,
    puzzles: rating(stats?.tactics?.highest?.rating)
      ? { best: rating(stats.tactics.highest.rating), bestOn: isoDay(stats.tactics.highest.date) }
      : null,
    puzzleRush: count(stats?.puzzle_rush?.best?.score) || null,
  };
}

const GAME_URL = /^https:\/\/www\.chess\.com\/game\/(live|daily)\/\d+$/;

/**
 * The game in a month's archive that took `username` to `best` rating in this
 * time control: the one that ended at `bestAt` with that rating after it. If no
 * game ended at that exact second, the closest game within a day that left the
 * same rating. Otherwise null, so the site shows no link rather than a wrong one.
 */
export function findBestGame(games, username, timeClass, best, bestAt) {
  if (!Array.isArray(games) || !Number.isFinite(bestAt)) return null;
  const name = username.toLowerCase();
  const hits = [];
  for (const g of games) {
    if (g?.time_class !== timeClass || g?.rules !== "chess" || g?.rated === false) continue;
    const side = [g.white, g.black].find((p) => String(p?.username ?? "").toLowerCase() === name);
    if (!side || side.rating !== best || typeof g.url !== "string" || !GAME_URL.test(g.url)) continue;
    hits.push({ url: g.url, gap: Math.abs(g.end_time - bestAt) });
  }
  hits.sort((a, b) => a.gap - b.gap);
  return hits[0] && hits[0].gap <= 86400 ? hits[0].url : null;
}

/** The archive months (yyyy/mm) that could hold a game ending at `at`. */
export function monthsAround(at) {
  const months = new Set();
  for (const t of [at, at - 86400, at + 86400]) {
    const d = new Date(t * 1000);
    months.add(`${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return [...months];
}

/**
 * Fills in bestGame for each time control. A best that hasn't changed since the
 * last run keeps its game; a new one is looked up with `readMonth(yyyy/mm)`.
 */
export async function addBestGames(stats, previous, readMonth) {
  const before = new Map([...(previous?.modes ?? []), previous?.daily].filter(Boolean).map((m) => [m.key, m]));
  for (const mode of [...stats.modes, stats.daily].filter(Boolean)) {
    const old = before.get(mode.key);
    if (old?.bestGame && old.best === mode.best && old.bestAt === mode.bestAt) {
      mode.bestGame = old.bestGame;
      continue;
    }
    if (!mode.bestAt) continue;
    for (const month of monthsAround(mode.bestAt)) {
      try {
        const archive = await readMonth(month);
        mode.bestGame = findBestGame(archive?.games, stats.username, mode.key, mode.best, mode.bestAt);
      } catch (err) {
        console.log(`::warning::Could not read the ${month} games (${err.message}); no link for the best ${mode.name.toLowerCase()} game this time.`);
      }
      if (mode.bestGame) break;
    }
  }
  return stats;
}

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

/**
 * Chess stats from the public chess.com API, shaped for the site. Shared by
 * scripts/sync-chess.mjs (the twice-daily snapshot in src/data/chess-stats.json)
 * and src/data/chess-live.ts (the live numbers the site reads on each visit).
 * Plain JavaScript with no Node or Next imports, so both can use it.
 */

// chess.com asks API users to say who they are
export const USER_AGENT = "anubrata-de portfolio (+https://github.com/anubrata-de/Portfolio)";

export const MODES = [
  { key: "rapid", name: "Rapid", field: "chess_rapid", clock: "10 min or more" },
  { key: "blitz", name: "Blitz", field: "chess_blitz", clock: "3 to 9 min" },
  { key: "bullet", name: "Bullet", field: "chess_bullet", clock: "Under 3 min" },
];
const DAILY = { key: "daily", name: "Daily", field: "chess_daily", clock: "Days per move" };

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

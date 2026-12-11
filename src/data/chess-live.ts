/**
 * Live chess ratings, read from the public chess.com API while a page is being
 * served. chess.com refreshes its own numbers every few seconds, so a visitor
 * sees ratings that are at most about half a minute old. The snapshot in
 * src/data/chess.ts is shown while these load and whenever chess.com is down.
 */
import { cacheLife } from "next/cache";
import { USER_AGENT, buildStats, findBestGame, monthsAround, type ChessStats } from "@/lib/chess-core.mjs";
import { chess as snapshot } from "./chess";

const API = `https://api.chess.com/pub/player/${encodeURIComponent(snapshot.username)}`;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    // a slow chess.com shouldn't hold the page up: the snapshot stays instead
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

/**
 * The game that took the rating to `best`, from the monthly archive. A best's
 * game never changes, so a found game is kept for good; a miss is retried after
 * a few minutes.
 */
async function bestGameFor(timeClass: string, best: number, bestAt: number): Promise<string | null> {
  "use cache: remote";
  let url: string | null = null;
  for (const month of monthsAround(bestAt)) {
    try {
      const archive = (await getJson(`${API}/games/${month}`)) as { games?: unknown[] } | null;
      url = findBestGame(archive?.games, snapshot.username, timeClass, best, bestAt);
    } catch {
      // try the next month
    }
    if (url) break;
  }
  if (url) cacheLife("max");
  else cacheLife("minutes");
  return url;
}

/**
 * The ratings as chess.com has them now, or null if it can't be reached. One
 * read is shared by every visitor for up to 30 seconds, so a burst of visits
 * makes one request to chess.com rather than one each.
 */
export async function getLiveChessStats(): Promise<ChessStats | null> {
  "use cache: remote";
  let result: ChessStats | null = null;
  try {
    const [profile, stats] = await Promise.all([getJson(API), getJson(`${API}/stats`)]);
    const live = buildStats(snapshot.username, profile, stats);
    if (live.modes.length > 0) {
      const known = new Map([...snapshot.modes, snapshot.daily].flatMap((m) => (m ? [[m.key, m] as const] : [])));
      for (const mode of [...live.modes, live.daily]) {
        if (!mode?.bestAt) continue;
        const old = known.get(mode.key);
        mode.bestGame =
          old?.bestGame && old.best === mode.best && old.bestAt === mode.bestAt
            ? old.bestGame
            : await bestGameFor(mode.key, mode.best, mode.bestAt);
      }
      result = { ...live, checkedAt: Date.now() };
    }
  } catch {
    // chess.com is down or slow: the page keeps the snapshot
  }
  // short-lived, so it's read at request time rather than baked into the page;
  // a failed read is retried sooner
  if (result) cacheLife({ stale: 30, revalidate: 10, expire: 30 });
  else cacheLife({ stale: 30, revalidate: 5, expire: 10 });
  return result;
}

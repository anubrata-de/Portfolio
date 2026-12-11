/** Types for chess-core.mjs, so the site's TypeScript sees its exact shapes. */

export type ChessMode = {
  key: string;
  name: string;
  /** How long a game is, in words. */
  clock: string;
  current: number;
  /** The highest rating ever reached in this time control. */
  best: number;
  bestOn: string | null;
  /** Unix time (seconds) the best was reached; used to find its game. */
  bestAt: number | null;
  /** The game that reached the best rating, from the monthly archive. */
  bestGame: string | null;
  lastPlayed: string | null;
  win: number;
  draw: number;
  loss: number;
};

export type ChessStats = {
  username: string;
  profile: string;
  joined: string | null;
  /** The day of the latest rated game. */
  asOf: string | null;
  modes: ChessMode[];
  daily: ChessMode | null;
  puzzles: { best: number; bestOn: string | null } | null;
  puzzleRush: number | null;
  /** When the numbers were read from chess.com (ms); only on live data. */
  checkedAt?: number;
};

export const USER_AGENT: string;
export const MODES: { key: string; name: string; field: string; clock: string }[];
export function isoDay(seconds: number | null | undefined): string | null;
export function modeFrom(raw: unknown, meta: { key: string; name: string; clock: string }): ChessMode | null;
export function buildStats(username: string, profile: unknown, stats: unknown): ChessStats;
export function findBestGame(games: unknown, username: string, timeClass: string, best: number, bestAt: number): string | null;
export function monthsAround(at: number): string[];
export function addBestGames(
  stats: ChessStats,
  previous: ChessStats | null,
  readMonth: (month: string) => Promise<{ games?: unknown[] } | null | undefined>,
): Promise<ChessStats>;

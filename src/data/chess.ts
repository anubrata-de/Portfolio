/**
 * Chess ratings, read from src/data/chess-stats.json. That file is rewritten
 * twice a day from the public chess.com API by scripts/sync-chess.mjs, so
 * nothing here needs editing when the ratings change.
 */
import data from "./chess-stats.json";

export type ChessMode = {
  key: string;
  name: string;
  /** How long a game is, in words. */
  clock: string;
  current: number;
  /** The highest rating ever reached in this time control. */
  best: number;
  bestOn: string | null;
  /** Unix time the best was reached; the sync uses it to find the game. */
  bestAt?: number | null;
  /** The game that reached the best rating, from the monthly archive. */
  bestGame: string | null;
  lastPlayed: string | null;
  win: number;
  draw: number;
  loss: number;
};

type ChessStats = {
  username: string;
  profile: string;
  joined: string | null;
  /** The day of the latest rated game. */
  asOf: string | null;
  modes: ChessMode[];
  daily: ChessMode | null;
  puzzles: { best: number; bestOn: string | null } | null;
  puzzleRush: number | null;
};

export const chess = data as ChessStats;

export const rapid = chess.modes.find((m) => m.key === "rapid") ?? null;

export const gamesOf = (m: ChessMode) => m.win + m.draw + m.loss;

export const totalGames = chess.modes.reduce((sum, m) => sum + gamesOf(m), 0);

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** A best rating reached within two weeks of the latest game counts as new. */
export function isFreshBest(m: ChessMode) {
  if (!m.bestOn || !chess.asOf) return false;
  return time(chess.asOf) - time(m.bestOn) < 14 * DAY;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "11 Dec 2026" */
export function formatDay(iso: string | null) {
  if (!iso) return "";
  const d = new Date(time(iso));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function formatMonth(iso: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(time(iso));
}

export const formatCount = (n: number) => n.toLocaleString("en-US");

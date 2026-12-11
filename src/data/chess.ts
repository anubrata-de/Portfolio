/**
 * Chess ratings. The site reads them live from chess.com on each visit
 * (src/data/chess-live.ts); this file holds the snapshot it starts from and falls
 * back to, src/data/chess-stats.json, which scripts/sync-chess.mjs rewrites twice
 * a day. Nothing here needs editing when the ratings change.
 */
import type { ChessMode, ChessStats } from "@/lib/chess-core.mjs";
import data from "./chess-stats.json";

export type { ChessMode, ChessStats };

/** The latest snapshot: shown while live numbers load, and if chess.com is down. */
export const chess = data as ChessStats;

export const rapidOf = (stats: ChessStats) => stats.modes.find((m) => m.key === "rapid") ?? null;

export const rapid = rapidOf(chess);

export const gamesOf = (m: ChessMode) => m.win + m.draw + m.loss;

export const totalGamesOf = (stats: ChessStats) => stats.modes.reduce((sum, m) => sum + gamesOf(m), 0);

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** A best rating reached within two weeks of the latest game counts as new. */
export function isFreshBest(m: ChessMode, asOf: string | null) {
  if (!m.bestOn || !asOf) return false;
  return time(asOf) - time(m.bestOn) < 14 * DAY;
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

/** "6:52 pm, 11 Dec" in India time, for when live numbers were read. */
export function formatChecked(ms: number) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}, ${get("day")} ${get("month")}`;
}

export const formatCount = (n: number) => n.toLocaleString("en-US");

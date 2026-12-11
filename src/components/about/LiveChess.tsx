import { connection } from "next/server";
import { chess, rapidOf } from "@/data/chess";
import { getLiveChessStats } from "@/data/chess-live";
import { ChessRatings } from "./ChessRatings";

/**
 * Parts of the page that show live chess ratings. Each waits for a request
 * (so it's never baked into the build), reads the live numbers and falls back
 * to the snapshot if chess.com can't be reached. Wrap them in <Suspense> with
 * the snapshot version as the fallback, so the page never waits on chess.com.
 */
export async function LiveChessRatings() {
  await connection();
  const live = await getLiveChessStats();
  return <ChessRatings stats={live ?? chess} />;
}

/** "Chess: 2002 rapid", for the home page strip. */
export async function LiveRapidLabel() {
  await connection();
  const live = await getLiveChessStats();
  const rapid = rapidOf(live ?? chess);
  return <>{rapid ? `Chess: ${rapid.current} rapid` : "Chess on chess.com"}</>;
}

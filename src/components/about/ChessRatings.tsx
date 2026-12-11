import { TileDoodle } from "@/components/doodles/Doodles";
import {
  formatChecked,
  formatCount,
  formatDay,
  formatMonth,
  gamesOf,
  isFreshBest,
  totalGamesOf,
  type ChessMode,
  type ChessStats,
} from "@/data/chess";

const doodleFor = { rapid: "stopwatch", blitz: "spark", bullet: "bullet" } as const;

function Record({ mode }: { mode: ChessMode }) {
  const games = gamesOf(mode);
  if (games === 0) return null;
  const parts = [
    { key: "win", label: "won", n: mode.win },
    { key: "draw", label: "drawn", n: mode.draw },
    { key: "loss", label: "lost", n: mode.loss },
  ];
  return (
    <div className="record">
      <div className="record__bar" aria-hidden="true">
        {parts.map((p) =>
          p.n > 0 ? <span key={p.key} className={`record__part record__part--${p.key}`} style={{ flexGrow: p.n }} /> : null,
        )}
      </div>
      <ul className="record__key">
        {parts.map((p) => (
          <li key={p.key}>
            <span className={`record__swatch record__part--${p.key}`} aria-hidden="true" />
            {formatCount(p.n)} {p.label}
          </li>
        ))}
      </ul>
      <p className="record__total">
        {formatCount(games)} games, {Math.round((mode.win / games) * 100)}% won
      </p>
    </div>
  );
}

/** The About page's chess section, for live numbers or the snapshot. */
export function ChessRatings({ stats: chess }: { stats: ChessStats }) {
  if (chess.modes.length === 0) return null;
  return (
    <section className="project__section" aria-labelledby="chess-title">
      <h2 id="chess-title" className="project__h2">
        Chess ratings <span className="h2-note">live from chess.com</span>
      </h2>
      <p className="ratings__lead">
        {formatCount(totalGamesOf(chess))} rated games of {chess.modes.map((m) => m.name.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1")}
        {chess.joined ? ` since ${formatMonth(chess.joined)}` : ""}.
      </p>

      <ul className="ratings">
        {chess.modes.map((m) => {
          const doodle = doodleFor[m.key as keyof typeof doodleFor] ?? "pawn";
          const fresh = isFreshBest(m, chess.asOf);
          return (
            <li key={m.key} className="rating">
              <h3 className="rating__name">
                <TileDoodle name={doodle} className="rating__doodle" />
                {m.name}
                <span className="rating__clock">{m.clock}</span>
              </h3>
              <dl className="rating__numbers">
                <div className="rating__now">
                  <dt>Now</dt>
                  <dd>{m.current}</dd>
                </div>
                <div className="rating__best">
                  <dt>Best ever</dt>
                  <dd>
                    {m.best}
                    {fresh && <span className="rating__fresh">new best!</span>}
                  </dd>
                  {m.bestOn && <dd className="rating__when">{formatDay(m.bestOn)}</dd>}
                  {m.bestGame && (
                    <dd className="rating__when">
                      <a href={m.bestGame} className="text-link" target="_blank" rel="noopener noreferrer">
                        See the game<span className="visually-hidden"> where I reached {m.best} in {m.name.toLowerCase()}</span>
                      </a>
                    </dd>
                  )}
                </div>
              </dl>
              <Record mode={m} />
            </li>
          );
        })}
      </ul>

      <div className="ratings__more">
        {chess.puzzles && (
          <p className="ratings__extra">
            <TileDoodle name="puzzle" className="ratings__extra-doodle" />
            <span>
              Puzzles: best <strong>{chess.puzzles.best}</strong>
            </span>
          </p>
        )}
        {chess.puzzleRush && (
          <p className="ratings__extra">
            <TileDoodle name="pawn" className="ratings__extra-doodle" />
            <span>
              Puzzle Rush: best <strong>{chess.puzzleRush}</strong> solved
            </span>
          </p>
        )}
        <a href={chess.profile} className="button button--ghost" target="_blank" rel="noopener noreferrer">
          My chess.com profile
        </a>
      </div>
      <p className="ratings__asof">
        {chess.checkedAt
          ? `Checked on chess.com at ${formatChecked(chess.checkedAt)} (India time).`
          : chess.asOf
            ? `Ratings as of ${formatDay(chess.asOf)}.`
            : null}
      </p>
    </section>
  );
}

// Match play scoring for 2v2 scramble matches: the lower net score wins the
// hole, equal scores halve it, and after nine holes the team with more holes
// won wins the match. Mirrors the database's score_hole and finalize logic so
// the scorecard can show the position live.

export type Side = "team_a" | "team_b";
export type HoleOutcome = Side | "halved" | null;

/** Strokes received on one hole: spread over the nine holes played by stroke index (hardest first). */
export function strokesOnHole(strokes: number, holeStrokeIndex: number, nineStrokeIndexes: number[]): number {
  if (strokes <= 0) return 0;
  const rank = nineStrokeIndexes.filter((si) => si <= holeStrokeIndex).length;
  if (rank === 0) throw new Error("This hole is not one of the nine being played.");
  const holes = nineStrokeIndexes.length;
  return Math.floor(strokes / holes) + (rank <= strokes % holes ? 1 : 0);
}

export function netScore(gross: number | null, strokes: number): number | null {
  return gross === null ? null : gross - strokes;
}

export function holeWinner(netA: number | null, netB: number | null): HoleOutcome {
  if (netA === null || netB === null) return null;
  if (netA < netB) return "team_a";
  if (netB < netA) return "team_b";
  return "halved";
}

/** "ALL SQUARE", "2 UP" or "2 DOWN" for a lead in holes (positive = ahead). */
export function formatStatus(lead: number): string {
  if (lead === 0) return "ALL SQUARE";
  return lead > 0 ? `${lead} UP` : `${-lead} DOWN`;
}

export interface MatchPosition {
  holesWonA: number;
  holesWonB: number;
  halved: number;
  played: number;
  remaining: number;
  /** Team A's lead in holes (negative when team B leads). */
  lead: number;
  /** Status from each team's side: "2 UP", "2 DOWN", "ALL SQUARE". */
  statusA: string;
  statusB: string;
  complete: boolean;
  /** Set once every hole has a result. */
  result: { winner: Side | null; margin: string } | null;
}

export function matchPosition(outcomes: HoleOutcome[], totalHoles = 9): MatchPosition {
  const scored = outcomes.slice(0, totalHoles).filter((o): o is Exclude<HoleOutcome, null> => o !== null);
  const holesWonA = scored.filter((o) => o === "team_a").length;
  const holesWonB = scored.filter((o) => o === "team_b").length;
  const halved = scored.filter((o) => o === "halved").length;
  const lead = holesWonA - holesWonB;
  const complete = scored.length === totalHoles;
  return {
    holesWonA,
    holesWonB,
    halved,
    played: scored.length,
    remaining: totalHoles - scored.length,
    lead,
    statusA: formatStatus(lead),
    statusB: formatStatus(-lead),
    complete,
    result: complete
      ? { winner: lead > 0 ? "team_a" : lead < 0 ? "team_b" : null, margin: lead === 0 ? "All square" : `${Math.abs(lead)} UP` }
      : null,
  };
}

/** A one-line description, e.g. "Aces 2 UP thru 6" or "ALL SQUARE thru 3". */
export function positionLabel(p: MatchPosition, nameA: string, nameB: string): string {
  if (p.played === 0) return "Not started";
  if (p.result) {
    return p.result.winner === null ? "Match halved, ALL SQUARE" : `${p.result.winner === "team_a" ? nameA : nameB} wins ${p.result.margin}`;
  }
  const thru = `thru ${p.played}`;
  if (p.lead === 0) return `ALL SQUARE ${thru}`;
  return `${p.lead > 0 ? nameA : nameB} ${Math.abs(p.lead)} UP ${thru}`;
}

// Player and team statistics, calculated from final matches and their
// scorecards. In a 2v2 scramble every score is a team score, so a player's
// statistics are their team's results in that season.

export type Result = "W" | "L" | "T";

export interface Round {
  matchId: string;
  seasonId: string;
  date: string;
  courseId?: string;
  teamId: string;
  opponentTeamId: string;
  result: Result;
  /** The 9 regulation holes, in order. Extra playoff holes are excluded. */
  holes: { gross: number | null; par: number | null }[];
}

export interface StatLine {
  matchesPlayed: number;
  wins: number;
  losses: number;
  ties: number;
  /** Rounds with all 9 gross scores entered; only these count toward scoring. */
  scoredRounds: number;
  averageScore: number | null;
  lowestScore: number | null;
  birdies: number;
  pars: number;
}

export const EMPTY_LINE: StatLine = {
  matchesPlayed: 0, wins: 0, losses: 0, ties: 0, scoredRounds: 0, averageScore: null, lowestScore: null, birdies: 0, pars: 0,
};

/**
 * Totals for a set of rounds.
 * - Average and low score use only complete 9-hole cards.
 * - Birdies (one under par) and pars count only holes whose par is known
 *   from the course scorecard.
 */
export function statLine(rounds: Round[]): StatLine {
  const totals: number[] = [];
  let birdies = 0;
  let pars = 0;
  let wins = 0, losses = 0, ties = 0;
  for (const r of rounds) {
    if (r.result === "W") wins++;
    else if (r.result === "L") losses++;
    else ties++;
    const regulation = r.holes.slice(0, 9);
    if (regulation.length === 9 && regulation.every((h) => h.gross !== null)) {
      totals.push(regulation.reduce((s, h) => s + (h.gross as number), 0));
    }
    for (const h of regulation) {
      if (h.gross === null || h.par === null) continue;
      if (h.gross === h.par - 1) birdies++;
      else if (h.gross === h.par) pars++;
    }
  }
  return {
    matchesPlayed: rounds.length,
    wins,
    losses,
    ties,
    scoredRounds: totals.length,
    averageScore: totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 100) / 100 : null,
    lowestScore: totals.length ? Math.min(...totals) : null,
    birdies,
    pars,
  };
}

/** A partnership is the same two players, whatever the team is called that season. */
export function partnershipKey(playerIds: [string, string] | string[]): string {
  return [...playerIds].sort().join("+");
}

export interface HeadToHead {
  opponentKey: string;
  wins: number;
  losses: number;
  ties: number;
  lastMatchId: string;
  lastDate: string;
}

/**
 * Head-to-head record against each opposing partnership, across seasons.
 * teamKey maps a team id (from any season) to its partnership key.
 */
export function headToHead(rounds: Round[], teamKey: (teamId: string) => string | undefined): HeadToHead[] {
  const map = new Map<string, HeadToHead>();
  for (const r of [...rounds].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = teamKey(r.opponentTeamId);
    if (!key) continue;
    const h = map.get(key) ?? { opponentKey: key, wins: 0, losses: 0, ties: 0, lastMatchId: r.matchId, lastDate: r.date };
    if (r.result === "W") h.wins++;
    else if (r.result === "L") h.losses++;
    else h.ties++;
    h.lastMatchId = r.matchId;
    h.lastDate = r.date;
    map.set(key, h);
  }
  return [...map.values()];
}

/** Result of a final match from one team's point of view. */
export function resultFor(teamId: string, winnerTeamId: string | null): Result {
  return winnerTeamId === null ? "T" : winnerTeamId === teamId ? "W" : "L";
}

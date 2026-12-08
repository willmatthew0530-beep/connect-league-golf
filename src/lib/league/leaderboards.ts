// Individual leaderboards.
//
// Two kinds of numbers are kept strictly apart:
//   - Individual scoring (gross, net, low round, birdies, pars) comes only from
//     individual rounds: a player's own ball, entered as an individual score.
//     A team scramble score is never used, because it isn't any one player's
//     score.
//   - Match results (wins, record) are team scramble results. Both partners
//     share them, and they are labelled that way wherever they appear.
//   - Handicap leaders come from the handicap index history.

export interface IndividualRound {
  id: string;
  playerId: string;
  date: string;
  courseId: string;
  /** 9-hole gross score. */
  gross: number;
  /** 9-hole net score, only when a course handicap was recorded for the round. */
  net: number | null;
  /** Hole-by-hole scores with par, when they were entered. */
  holes: { gross: number; par: number | null }[] | null;
}

export interface LeaderEntry {
  playerId: string;
  value: number;
  /** Supporting count, e.g. rounds played or matches played. */
  count: number;
  rank: number;
}

export interface Leaderboard {
  key: string;
  title: string;
  /** What the numbers are made of, shown with the board. */
  basis: "individual" | "team_scramble" | "handicap";
  unit: string;
  /** Lower values rank higher. */
  lowerIsBetter: boolean;
  /** Smallest count to qualify, when there is one. */
  minimum: number | null;
  entries: LeaderEntry[];
  /** Shown when the board is empty. */
  emptyNote: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Ranks entries, sharing a rank on equal values. Ties are listed by count, then by the given name order. */
function rank(entries: Omit<LeaderEntry, "rank">[], lowerIsBetter: boolean, nameOf: (id: string) => string): LeaderEntry[] {
  const sorted = [...entries].sort(
    (a, b) => (lowerIsBetter ? a.value - b.value : b.value - a.value) || b.count - a.count || nameOf(a.playerId).localeCompare(nameOf(b.playerId)),
  );
  const out: LeaderEntry[] = [];
  sorted.forEach((e, i) => {
    const prev = out[i - 1];
    out.push({ ...e, rank: prev && prev.value === e.value ? prev.rank : i + 1 });
  });
  return out;
}

/** Half of the most rounds (or matches) anyone has, rounded up, so one good night can't top an average. */
export function qualifyingMinimum(counts: number[]): number {
  const most = Math.max(0, ...counts);
  return most === 0 ? 0 : Math.max(1, Math.ceil(most / 2));
}

function byPlayer<T extends { playerId: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const i of items) map.set(i.playerId, [...(map.get(i.playerId) ?? []), i]);
  return map;
}

export function individualLeaderboards(rounds: IndividualRound[], nameOf: (id: string) => string): Leaderboard[] {
  const players = byPlayer(rounds);
  const grossMin = qualifyingMinimum([...players.values()].map((r) => r.length));
  const netCounts = [...players.values()].map((r) => r.filter((x) => x.net !== null).length);
  const netMin = qualifyingMinimum(netCounts);

  const avgGross: Omit<LeaderEntry, "rank">[] = [];
  const avgNet: Omit<LeaderEntry, "rank">[] = [];
  const low: Omit<LeaderEntry, "rank">[] = [];
  const birdies: Omit<LeaderEntry, "rank">[] = [];
  const pars: Omit<LeaderEntry, "rank">[] = [];

  for (const [playerId, list] of players) {
    if (list.length >= grossMin) avgGross.push({ playerId, value: round2(list.reduce((s, r) => s + r.gross, 0) / list.length), count: list.length });
    const nets = list.filter((r) => r.net !== null).map((r) => r.net as number);
    if (nets.length && nets.length >= netMin) avgNet.push({ playerId, value: round2(nets.reduce((a, b) => a + b, 0) / nets.length), count: nets.length });
    low.push({ playerId, value: Math.min(...list.map((r) => r.gross)), count: list.length });
    const withHoles = list.filter((r) => r.holes);
    if (withHoles.length) {
      let b = 0, p = 0;
      for (const r of withHoles) {
        for (const h of r.holes ?? []) {
          if (h.par === null) continue;
          if (h.gross === h.par - 1) b++;
          else if (h.gross === h.par) p++;
        }
      }
      if (b > 0) birdies.push({ playerId, value: b, count: withHoles.length });
      if (p > 0) pars.push({ playerId, value: p, count: withHoles.length });
    }
  }
  const none = "No individual scores entered yet.";
  return [
    { key: "avg_gross", title: "Lowest average 9-hole gross", basis: "individual", unit: "avg", lowerIsBetter: true, minimum: grossMin || null, entries: rank(avgGross, true, nameOf), emptyNote: none },
    { key: "avg_net", title: "Lowest average 9-hole net", basis: "individual", unit: "avg", lowerIsBetter: true, minimum: netMin || null, entries: rank(avgNet, true, nameOf), emptyNote: "No individual scores with a course handicap yet." },
    { key: "low_round", title: "Lowest individual round", basis: "individual", unit: "gross", lowerIsBetter: true, minimum: null, entries: rank(low, true, nameOf), emptyNote: none },
    { key: "birdies", title: "Most birdies", basis: "individual", unit: "birdies", lowerIsBetter: false, minimum: null, entries: rank(birdies, false, nameOf), emptyNote: "Birdies count only from individual rounds entered hole by hole." },
    { key: "pars", title: "Most pars", basis: "individual", unit: "pars", lowerIsBetter: false, minimum: null, entries: rank(pars, false, nameOf), emptyNote: "Pars count only from individual rounds entered hole by hole." },
  ];
}

export interface PlayerMatchRecord { playerId: string; wins: number; losses: number; ties: number }

/** Win percentage with a tie counted as half a win. */
export function winPercentage(r: { wins: number; losses: number; ties: number }): number | null {
  const played = r.wins + r.losses + r.ties;
  return played === 0 ? null : round2(((r.wins + r.ties / 2) / played) * 100);
}

export function matchLeaderboards(records: PlayerMatchRecord[], nameOf: (id: string) => string): Leaderboard[] {
  const played = records.filter((r) => r.wins + r.losses + r.ties > 0);
  const min = qualifyingMinimum(played.map((r) => r.wins + r.losses + r.ties));
  const none = "No final matches yet.";
  return [
    {
      key: "match_wins", title: "Most match wins", basis: "team_scramble", unit: "wins", lowerIsBetter: false, minimum: null,
      entries: rank(played.filter((r) => r.wins > 0).map((r) => ({ playerId: r.playerId, value: r.wins, count: r.wins + r.losses + r.ties })), false, nameOf),
      emptyNote: none,
    },
    {
      key: "match_record", title: "Best match record", basis: "team_scramble", unit: "win %", lowerIsBetter: false, minimum: min || null,
      entries: rank(
        played
          .filter((r) => r.wins + r.losses + r.ties >= min)
          .map((r) => ({ playerId: r.playerId, value: winPercentage(r) as number, count: r.wins + r.losses + r.ties })),
        false,
        nameOf,
      ),
      emptyNote: none,
    },
  ];
}

export interface IndexPoint { index: number; date: string }

/** The index in effect on a date: the latest entry on or before it. */
export function indexAt(history: IndexPoint[], date: string): number | null {
  let best: IndexPoint | null = null;
  for (const h of history) if (h.date <= date && (!best || h.date >= best.date)) best = h;
  return best ? best.index : null;
}

/**
 * Handicap leaders for a period.
 * - Lowest handicap: the index in effect at the end of the period.
 * - Most improved: index at the start of the period (or the first one
 *   recorded during it) minus the index at the end. Needs a change recorded
 *   during the period.
 */
export function handicapLeaderboards(
  histories: Map<string, IndexPoint[]>,
  period: { start: string; end: string },
  nameOf: (id: string) => string,
): Leaderboard[] {
  const lowest: Omit<LeaderEntry, "rank">[] = [];
  const improved: Omit<LeaderEntry, "rank">[] = [];
  for (const [playerId, history] of histories) {
    const end = indexAt(history, period.end);
    if (end !== null) lowest.push({ playerId, value: end, count: history.length });
    const during = history.filter((h) => h.date > period.start && h.date <= period.end).sort((a, b) => a.date.localeCompare(b.date));
    if (!during.length) continue;
    const startIndex = indexAt(history, period.start) ?? (during.length > 1 ? during[0].index : null);
    if (startIndex === null || end === null) continue;
    const change = Math.round((startIndex - end) * 10) / 10;
    if (change > 0) improved.push({ playerId, value: change, count: during.length });
  }
  return [
    { key: "low_handicap", title: "Lowest handicap", basis: "handicap", unit: "index", lowerIsBetter: true, minimum: null, entries: rank(lowest, true, nameOf), emptyNote: "No handicap indexes recorded yet." },
    { key: "most_improved", title: "Most improved golfer", basis: "handicap", unit: "strokes", lowerIsBetter: false, minimum: null, entries: rank(improved, false, nameOf), emptyNote: "No one's index has come down during this period yet." },
  ];
}

export interface IndividualLine {
  rounds: number;
  averageGross: number | null;
  averageNet: number | null;
  netRounds: number;
  lowGross: number | null;
  birdies: number;
  pars: number;
  /** Rounds entered hole by hole; birdies and pars come only from these. */
  holeByHoleRounds: number;
}

/** One player's individual scoring totals. */
export function individualLine(rounds: IndividualRound[]): IndividualLine {
  const nets = rounds.filter((r) => r.net !== null).map((r) => r.net as number);
  let birdies = 0, pars = 0, byHole = 0;
  for (const r of rounds) {
    if (!r.holes) continue;
    byHole++;
    for (const h of r.holes) {
      if (h.par === null) continue;
      if (h.gross === h.par - 1) birdies++;
      else if (h.gross === h.par) pars++;
    }
  }
  return {
    rounds: rounds.length,
    averageGross: rounds.length ? round2(rounds.reduce((s, r) => s + r.gross, 0) / rounds.length) : null,
    averageNet: nets.length ? round2(nets.reduce((a, b) => a + b, 0) / nets.length) : null,
    netRounds: nets.length,
    lowGross: rounds.length ? Math.min(...rounds.map((r) => r.gross)) : null,
    birdies,
    pars,
    holeByHoleRounds: byHole,
  };
}

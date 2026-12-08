// Regular-season standings, worked out from final matches every time they are
// read, so they are always in step with confirmed results.
//
// Order:
//   1. The admin's tiebreakers, in the order the season's rules list them.
//   2. Head-to-head is a mini-league among only the tied teams. When it splits
//      a group into smaller ties, each smaller tie starts again from the first
//      tiebreaker (head-to-head among just those teams, and so on).
//   3. If teams are still level, the commissioner's decided order (a playoff
//      or other decision recorded by an admin) puts them in order.
//   4. Otherwise they stay tied, share a rank and are flagged.

export type TiebreakerKey =
  | "points"
  | "head_to_head"
  | "match_differential"
  | "hole_differential"
  | "net_average"
  | "holes_won"
  | "wins";

export const TIEBREAKERS: Record<TiebreakerKey, { label: string; short: string; help: string }> = {
  points: { label: "Total league points", short: "points", help: "Points for wins, ties and losses." },
  head_to_head: {
    label: "Head-to-head record",
    short: "head-to-head",
    help: "Points in matches between only the tied teams. Used only when every pair of tied teams has played each other the same number of times.",
  },
  match_differential: { label: "Match differential", short: "match differential", help: "Matches won minus matches lost." },
  hole_differential: { label: "Hole differential", short: "hole differential", help: "Holes won minus holes lost, over all matches." },
  net_average: {
    label: "Net scoring average",
    short: "net scoring average",
    help: "Average 9-hole team net score (lower is better). Only complete 9-hole cards count.",
  },
  holes_won: { label: "Holes won", short: "holes won", help: "Total holes won." },
  wins: { label: "Wins", short: "wins", help: "Total matches won." },
};

export const DEFAULT_TIEBREAKERS: TiebreakerKey[] = ["points", "head_to_head", "match_differential", "hole_differential", "net_average"];
/** The original default, which seasons created before standings rules existed still carry. */
const LEGACY_DEFAULT = ["points", "head_to_head", "hole_differential", "holes_won"];

export interface PointsRule { win: number; tie: number; loss: number }
export const DEFAULT_POINTS: PointsRule = { win: 2, tie: 1, loss: 0 };

export interface StandingsRules {
  points: PointsRule;
  tiebreakers: TiebreakerKey[];
  /** Team ids in the order the commissioner decided, for ties nothing else breaks. */
  manualOrder: string[];
  manualNote: string | null;
}

const isKey = (k: unknown): k is TiebreakerKey => typeof k === "string" && k in TIEBREAKERS;

/** Reads the standings rules from a season's config, filling in defaults. */
export function standingsRules(config: unknown): StandingsRules {
  const c = (config && typeof config === "object" ? config : {}) as Record<string, unknown>;
  const p = (c.points ?? {}) as Record<string, unknown>;
  const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const raw = Array.isArray(c.tiebreakers) ? c.tiebreakers : null;
  let tiebreakers: TiebreakerKey[] =
    !raw || JSON.stringify(raw) === JSON.stringify(LEGACY_DEFAULT) ? [...DEFAULT_TIEBREAKERS] : [...new Set(raw.filter(isKey))];
  tiebreakers = ["points", ...tiebreakers.filter((k) => k !== "points")];
  const s = (c.standings ?? {}) as Record<string, unknown>;
  return {
    points: { win: n(p.win, DEFAULT_POINTS.win), tie: n(p.tie, DEFAULT_POINTS.tie), loss: n(p.loss, DEFAULT_POINTS.loss) },
    tiebreakers,
    manualOrder: Array.isArray(s.manual_order) ? s.manual_order.filter((x): x is string => typeof x === "string") : [],
    manualNote: typeof s.manual_note === "string" && s.manual_note.trim() ? s.manual_note.trim() : null,
  };
}

/** A final regular-season match, reduced to what standings need. */
export interface StandingsMatch {
  id: string;
  round: number;
  teamA: string;
  teamB: string;
  winner: string | null;
  aHolesWon: number;
  bHolesWon: number;
  /** Points stored when the match was finalized; null means use the rules. */
  aPoints: number | null;
  bPoints: number | null;
  /** 9-hole team net totals; null when the card is incomplete. */
  aNet: number | null;
  bNet: number | null;
}

export interface StandingLine {
  teamId: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  ties: number;
  points: number;
  holesWon: number;
  holesLost: number;
  holeDifferential: number;
  matchDifferential: number;
  netAverage: number | null;
  netRounds: number;
  /** Shared when teams remain tied. */
  rank: number;
  tied: boolean;
  /** Why this team is above the next team on the same points, if a tiebreaker decided it. */
  decidedBy: TiebreakerKey | "commissioner" | null;
}

function emptyLine(teamId: string): StandingLine {
  return {
    teamId, matchesPlayed: 0, wins: 0, losses: 0, ties: 0, points: 0, holesWon: 0, holesLost: 0,
    holeDifferential: 0, matchDifferential: 0, netAverage: null, netRounds: 0, rank: 0, tied: false, decidedBy: null,
  };
}

function pointsFor(m: StandingsMatch, side: "a" | "b", rules: PointsRule): number {
  const stored = side === "a" ? m.aPoints : m.bPoints;
  if (stored !== null) return stored;
  const me = side === "a" ? m.teamA : m.teamB;
  return m.winner === null ? rules.tie : m.winner === me ? rules.win : rules.loss;
}

/** Totals for each team, before ordering. */
export function tally(teamIds: string[], matches: StandingsMatch[], rules: PointsRule = DEFAULT_POINTS): Map<string, StandingLine> {
  const lines = new Map(teamIds.map((id) => [id, emptyLine(id)]));
  const nets = new Map<string, number[]>();
  for (const m of matches) {
    for (const side of ["a", "b"] as const) {
      const id = side === "a" ? m.teamA : m.teamB;
      const line = lines.get(id);
      if (!line) continue;
      line.matchesPlayed++;
      if (m.winner === null) line.ties++;
      else if (m.winner === id) line.wins++;
      else line.losses++;
      line.points += pointsFor(m, side, rules);
      line.holesWon += side === "a" ? m.aHolesWon : m.bHolesWon;
      line.holesLost += side === "a" ? m.bHolesWon : m.aHolesWon;
      const net = side === "a" ? m.aNet : m.bNet;
      if (net !== null) nets.set(id, [...(nets.get(id) ?? []), net]);
    }
  }
  for (const line of lines.values()) {
    line.holeDifferential = line.holesWon - line.holesLost;
    line.matchDifferential = line.wins - line.losses;
    const n = nets.get(line.teamId) ?? [];
    line.netRounds = n.length;
    line.netAverage = n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 100) / 100 : null;
  }
  return lines;
}

/**
 * A comparable value per team for one tiebreaker, higher is better. Returns
 * null when the tiebreaker can't be used for this group (head-to-head when the
 * tied teams haven't all played each other equally, or net average when a
 * team has no complete card).
 */
function values(key: TiebreakerKey, group: StandingLine[], matches: StandingsMatch[], rules: PointsRule): Map<string, number> | null {
  const v = new Map<string, number>();
  if (key === "head_to_head") {
    const ids = new Set(group.map((l) => l.teamId));
    const among = matches.filter((m) => ids.has(m.teamA) && ids.has(m.teamB));
    const pairCount = new Map<string, number>();
    for (const m of among) {
      const k = [m.teamA, m.teamB].sort().join("|");
      pairCount.set(k, (pairCount.get(k) ?? 0) + 1);
    }
    const pairs = (group.length * (group.length - 1)) / 2;
    const counts = [...pairCount.values()];
    if (counts.length !== pairs || new Set(counts).size !== 1) return null;
    for (const l of group) v.set(l.teamId, 0);
    for (const m of among) {
      v.set(m.teamA, (v.get(m.teamA) as number) + pointsFor(m, "a", rules));
      v.set(m.teamB, (v.get(m.teamB) as number) + pointsFor(m, "b", rules));
    }
    return v;
  }
  for (const l of group) {
    switch (key) {
      case "points": v.set(l.teamId, l.points); break;
      case "match_differential": v.set(l.teamId, l.matchDifferential); break;
      case "hole_differential": v.set(l.teamId, l.holeDifferential); break;
      case "holes_won": v.set(l.teamId, l.holesWon); break;
      case "wins": v.set(l.teamId, l.wins); break;
      case "net_average":
        if (l.netAverage === null) return null;
        v.set(l.teamId, -l.netAverage);
        break;
    }
  }
  return v;
}

/** Splits a group into ordered sub-groups by value, best first. */
function split(group: StandingLine[], v: Map<string, number>): StandingLine[][] {
  const sorted = [...group].sort((a, b) => (v.get(b.teamId) as number) - (v.get(a.teamId) as number));
  const out: StandingLine[][] = [];
  for (const l of sorted) {
    const last = out[out.length - 1];
    if (last && v.get(last[0].teamId) === v.get(l.teamId)) last.push(l);
    else out.push([l]);
  }
  return out;
}

interface Ordered { lines: StandingLine[]; ties: StandingLine[][] }

/**
 * Orders a group that is level on points. Returns the order and the groups
 * still tied after every rule. decidedBy is set on each team that finishes
 * above the next team in the group.
 */
function breakTie(group: StandingLine[], keys: TiebreakerKey[], matches: StandingsMatch[], rules: StandingsRules): Ordered {
  if (group.length === 1) return { lines: group, ties: [] };
  for (let i = 0; i < keys.length; i++) {
    const v = values(keys[i], group, matches, rules.points);
    if (!v) continue;
    const parts = split(group, v);
    if (parts.length === 1) continue;
    const lines: StandingLine[] = [];
    const ties: StandingLine[][] = [];
    parts.forEach((part, pi) => {
      // A smaller tie starts again from the first tiebreaker.
      const sub = part.length === group.length ? { lines: part, ties: [part] } : breakTie(part, keys, matches, rules);
      if (pi < parts.length - 1) {
        const last = sub.lines[sub.lines.length - 1];
        if (!last.decidedBy) last.decidedBy = keys[i];
      }
      lines.push(...sub.lines);
      ties.push(...sub.ties);
    });
    return { lines, ties };
  }
  // Nothing separated them: the commissioner's order, then a shared rank.
  const pos = new Map(rules.manualOrder.map((id, i) => [id, i]));
  const decided = group.filter((l) => pos.has(l.teamId)).sort((a, b) => (pos.get(a.teamId) as number) - (pos.get(b.teamId) as number));
  const undecided = group.filter((l) => !pos.has(l.teamId));
  if (decided.length >= group.length - 1) {
    const lines = [...decided, ...undecided];
    lines.slice(0, -1).forEach((l) => { l.decidedBy = "commissioner"; });
    return { lines, ties: [] };
  }
  return { lines: group, ties: [group] };
}

export interface StandingsResult {
  lines: StandingLine[];
  /** Groups of team ids still level after every tiebreaker. */
  unresolved: string[][];
}

/**
 * Full standings. Teams with the same points are ordered by the tiebreakers;
 * team names only order teams that remain tied (for a stable display).
 */
export function computeStandings(
  teamIds: string[],
  matches: StandingsMatch[],
  rules: StandingsRules,
  nameOf: (id: string) => string = (id) => id,
): StandingsResult {
  const lines = [...tally(teamIds, matches, rules.points).values()];
  const keys = rules.tiebreakers.filter((k) => k !== "points");
  const byPoints = split(lines, new Map(lines.map((l) => [l.teamId, l.points])));
  const ordered: StandingLine[] = [];
  const unresolved: string[][] = [];
  const noneYet = matches.length === 0;
  for (const group of byPoints) {
    if (noneYet) {
      // Before any result, everyone is level: list by name, no ranks implied.
      ordered.push(...[...group].sort((a, b) => nameOf(a.teamId).localeCompare(nameOf(b.teamId))));
      continue;
    }
    const { lines: g, ties } = breakTie(group, keys, matches, rules);
    for (const t of ties) {
      t.sort((a, b) => nameOf(a.teamId).localeCompare(nameOf(b.teamId)));
      unresolved.push(t.map((l) => l.teamId));
    }
    // Keep each unresolved tie's name order in the final list.
    const tieOf = new Map<string, StandingLine[]>();
    for (const t of ties) for (const l of t) tieOf.set(l.teamId, t);
    const seen = new Set<StandingLine[]>();
    for (const l of g) {
      const t = tieOf.get(l.teamId);
      if (!t) ordered.push(l);
      else if (!seen.has(t)) { seen.add(t); ordered.push(...t); }
    }
  }
  const tiedIds = new Set(unresolved.flat());
  ordered.forEach((l, i) => {
    const prev = ordered[i - 1];
    l.tied = noneYet || tiedIds.has(l.teamId);
    const sameTie = prev && l.tied && prev.tied && (noneYet || unresolved.some((t) => t.includes(l.teamId) && t.includes(prev.teamId)));
    l.rank = sameTie ? prev.rank : i + 1;
  });
  return { lines: ordered, unresolved: noneYet ? [] : unresolved };
}

export interface ProgressionPoint { round: number; ranks: Map<string, number>; points: Map<string, number> }

/**
 * Standings after each round that has at least one final match, using only
 * matches from that round and earlier.
 */
export function standingsProgression(
  teamIds: string[],
  matches: StandingsMatch[],
  rules: StandingsRules,
  nameOf?: (id: string) => string,
): ProgressionPoint[] {
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  return rounds.map((round) => {
    const { lines } = computeStandings(teamIds, matches.filter((m) => m.round <= round), rules, nameOf);
    return {
      round,
      ranks: new Map(lines.map((l) => [l.teamId, l.rank])),
      points: new Map(lines.map((l) => [l.teamId, l.points])),
    };
  });
}

/** Plain-language note for why a team sits above the next one. */
export function decidedByLabel(d: StandingLine["decidedBy"]): string | null {
  if (!d) return null;
  if (d === "commissioner") return "commissioner's decision";
  return TIEBREAKERS[d].short;
}

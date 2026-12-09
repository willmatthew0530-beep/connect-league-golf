// The championship: a 4-team bracket. Every team qualifies; seeds come from
// the final regular-season standings. The semifinals are 1 v 4 and 2 v 3;
// the winners play the championship and the losers the third-place match.
// A higher seed gets scheduling priority (first pick of tee times, and the
// home designation as team A) but never strokes or any scoring edge.

export type Slot = "SF1" | "SF2" | "F" | "3P";
export type PlayoffRound = 1 | 2;

export const SLOTS: Slot[] = ["SF1", "SF2", "F", "3P"];

export const SLOT_INFO: Record<Slot, { round: PlayoffRound; label: string; short: string }> = {
  SF1: { round: 1, label: "Semifinal 1", short: "SF1" },
  SF2: { round: 1, label: "Semifinal 2", short: "SF2" },
  F: { round: 2, label: "Championship", short: "Final" },
  "3P": { round: 2, label: "Third-place match", short: "3rd" },
};

export const ROUND_NAMES: Record<PlayoffRound, string> = { 1: "Semifinals", 2: "Finals" };

/** Semifinal pairings by seed. */
export const SEMIFINALS: Record<"SF1" | "SF2", [number, number]> = {
  SF1: [1, 4],
  SF2: [2, 3],
};

/** Where each later match's teams come from. */
export const FEEDS: Record<"F" | "3P", { from: [Slot, Slot]; take: "winner" | "loser" }> = {
  F: { from: ["SF1", "SF2"], take: "winner" },
  "3P": { from: ["SF1", "SF2"], take: "loser" },
};

export const TEAMS_IN_BRACKET = 4;

// ---------------------------------------------------------------------------
// Seeds
// ---------------------------------------------------------------------------

export interface SeedingInput {
  teamId: string;
  rank: number;
  tied: boolean;
  matchesPlayed: number;
}

export interface Seeding {
  seeds: { seed: number; teamId: string }[];
  /** Reasons the seeds can't be confirmed yet; empty when they can. */
  problems: string[];
}

/**
 * Seeds from standings already in order. Seeds can be confirmed only when
 * there are 4 teams, the regular season is complete, and no tie is left for
 * the commissioner to settle.
 */
export function seedsFromStandings(
  rows: SeedingInput[],
  regular: { total: number; unfinished: number },
): Seeding {
  const problems: string[] = [];
  if (rows.length !== TEAMS_IN_BRACKET) problems.push(`The bracket needs exactly ${TEAMS_IN_BRACKET} teams; this season has ${rows.length}.`);
  if (regular.total === 0) problems.push("No regular-season matches have been scheduled.");
  else if (regular.unfinished > 0)
    problems.push(`${regular.unfinished} regular-season ${regular.unfinished === 1 ? "match is" : "matches are"} not final or cancelled yet.`);
  if (rows.some((r) => r.tied && r.matchesPlayed > 0))
    problems.push("Some teams are still tied after every tiebreaker. Record the commissioner's decision in Standings rules first.");
  return { seeds: rows.map((r, i) => ({ seed: i + 1, teamId: r.teamId })), problems };
}

/**
 * The order matches in a round pick their tee times: the match with the best
 * (lowest) seed in it picks first.
 */
export function schedulingOrder<T extends { slot: Slot; seeds: [number, number] }>(matches: T[]): T[] {
  return [...matches].sort((a, b) => Math.min(...a.seeds) - Math.min(...b.seeds) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
}

// ---------------------------------------------------------------------------
// Bracket view
// ---------------------------------------------------------------------------

export interface BracketMatchInput {
  id: string;
  slot: Slot;
  teamA: string;
  teamB: string;
  status: string;
  winner: string | null;
  aHolesWon: number | null;
  bHolesWon: number | null;
  margin: string | null;
  date: string;
  teeTime: string | null;
}

export interface BracketEntrant {
  teamId: string | null;
  seed: number | null;
  /** Shown when the team isn't known yet, e.g. "Winner of SF1". */
  placeholder: string;
  holesWon: number | null;
  won: boolean;
  lost: boolean;
}

export interface BracketSlotView {
  slot: Slot;
  label: string;
  round: PlayoffRound;
  matchId: string | null;
  status: string | null;
  date: string | null;
  teeTime: string | null;
  margin: string | null;
  /** Higher seed first: team A, the home designation. */
  top: BracketEntrant;
  bottom: BracketEntrant;
  final: boolean;
}

export interface BracketView {
  slots: Record<Slot, BracketSlotView>;
  champion: string | null;
  runnerUp: string | null;
  third: string | null;
  fourth: string | null;
  /** Each team's finish so far. */
  finish: Map<string, "champion" | "runner_up" | "third_place" | "fourth_place" | "alive">;
}

function feederLabel(slot: Slot, take: "winner" | "loser") {
  return `${take === "winner" ? "Winner" : "Loser"} of ${SLOT_INFO[slot].short}`;
}

/**
 * Builds the bracket from seeds and playoff matches. Teams not yet known
 * appear as "Winner of SF1" and similar. Works for a projected bracket too
 * (seeds and no matches).
 */
export function buildBracket(seeds: { seed: number; teamId: string }[], matches: BracketMatchInput[]): BracketView {
  const seedOf = new Map(seeds.map((s) => [s.teamId, s.seed]));
  const teamAt = new Map(seeds.map((s) => [s.seed, s.teamId]));
  const bySlot = new Map(matches.map((m) => [m.slot, m]));
  const resultOf = (slot: Slot) => {
    const m = bySlot.get(slot);
    if (!m || m.status !== "final" || !m.winner) return null;
    return { winner: m.winner, loser: m.winner === m.teamA ? m.teamB : m.teamA };
  };

  const entrant = (teamId: string | null, placeholder: string, m: BracketMatchInput | undefined, side: "a" | "b" | null): BracketEntrant => {
    const final = m?.status === "final" && m.winner !== null;
    return {
      teamId,
      seed: teamId ? seedOf.get(teamId) ?? null : null,
      placeholder,
      holesWon: final && side ? (side === "a" ? m.aHolesWon : m.bHolesWon) : null,
      won: Boolean(final && teamId && m?.winner === teamId),
      lost: Boolean(final && teamId && m?.winner !== teamId),
    };
  };

  const view = {} as Record<Slot, BracketSlotView>;
  for (const slot of SLOTS) {
    const m = bySlot.get(slot);
    let a: string | null;
    let b: string | null;
    let pa: string;
    let pb: string;
    if (slot === "SF1" || slot === "SF2") {
      const [sa, sb] = SEMIFINALS[slot];
      a = teamAt.get(sa) ?? null;
      b = teamAt.get(sb) ?? null;
      pa = `Seed ${sa}`;
      pb = `Seed ${sb}`;
    } else {
      const feed = FEEDS[slot as keyof typeof FEEDS];
      const r1 = resultOf(feed.from[0]);
      const r2 = resultOf(feed.from[1]);
      a = r1 ? r1[feed.take] : null;
      b = r2 ? r2[feed.take] : null;
      pa = feederLabel(feed.from[0], feed.take);
      pb = feederLabel(feed.from[1], feed.take);
    }
    // A created match is the source of truth for who is playing.
    if (m) {
      a = m.teamA;
      b = m.teamB;
    }
    // Show the higher seed on top.
    let top = entrant(a, pa, m, m ? "a" : null);
    let bottom = entrant(b, pb, m, m ? "b" : null);
    if (!m && top.seed !== null && bottom.seed !== null && bottom.seed < top.seed) [top, bottom] = [bottom, top];
    if (m && top.seed !== null && bottom.seed !== null && bottom.seed < top.seed) [top, bottom] = [bottom, top];
    view[slot] = {
      slot,
      label: SLOT_INFO[slot].label,
      round: SLOT_INFO[slot].round,
      matchId: m?.id ?? null,
      status: m?.status ?? null,
      date: m?.date ?? null,
      teeTime: m?.teeTime ?? null,
      margin: m?.status === "final" ? m.margin : null,
      top,
      bottom,
      final: m?.status === "final" && m.winner !== null,
    };
  }

  const f = resultOf("F");
  const third = resultOf("3P");
  const finish: BracketView["finish"] = new Map(seeds.map((s) => [s.teamId, "alive" as const]));
  if (f) { finish.set(f.winner, "champion"); finish.set(f.loser, "runner_up"); }
  if (third) { finish.set(third.winner, "third_place"); finish.set(third.loser, "fourth_place"); }
  return {
    slots: view,
    champion: f?.winner ?? null,
    runnerUp: f?.loser ?? null,
    third: third?.winner ?? null,
    fourth: third?.loser ?? null,
    finish,
  };
}

// ---------------------------------------------------------------------------
// Round schedule
// ---------------------------------------------------------------------------

export interface RoundSchedule {
  date: string;
  courseId: string;
  startHole: number;
  /** Tee times in pick order: the match with the best seed takes the first. */
  teeTimes: string[];
}

export const MATCHES_IN_ROUND: Record<PlayoffRound, number> = { 1: 2, 2: 2 };

/** Readable problems with a round schedule; empty when it's usable. */
export function roundScheduleProblems(round: PlayoffRound, s: Partial<RoundSchedule>, after?: string): string[] {
  const name = ROUND_NAMES[round];
  const out: string[] = [];
  if (!s.date || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) out.push(`${name}: pick a date.`);
  if (!s.courseId) out.push(`${name}: pick a course.`);
  if (s.startHole !== 1 && s.startHole !== 10) out.push(`${name}: pick the front or back nine.`);
  const times = (s.teeTimes ?? []).filter(Boolean);
  if (times.length < MATCHES_IN_ROUND[round]) out.push(`${name}: enter ${MATCHES_IN_ROUND[round]} tee times.`);
  if (new Set(times).size !== times.length) out.push(`${name}: each tee time must be different.`);
  if (times.some((t) => !/^\d{2}:\d{2}$/.test(t))) out.push(`${name}: tee times look like 17:30.`);
  if (after && s.date && s.date <= after) out.push(`${name} must be after the ${round === 1 ? "last regular-season match" : ROUND_NAMES[1].toLowerCase()}.`);
  return out;
}

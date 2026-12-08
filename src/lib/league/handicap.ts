// Handicaps, following the World Handicap System (WHS) Rules of Handicapping
// (2024 edition) where the league has the verified data the rules need.
//
//   Handicap Index    A player's portable measure of ability, issued by an
//                     authorized association (Golf Canada) or, in this app's
//                     optional workflow, calculated from entered scores.
//   Course Handicap   Strokes for a specific set of tees (Rule 6.1):
//                     18 holes: HI x (Slope / 113) + (Course Rating - Par)
//                     9 holes:  (HI / 2, to the nearest tenth) x (9-hole Slope / 113)
//                               + (9-hole Course Rating - 9-hole Par)
//   Playing Handicap  Course Handicap x the format's handicap allowance
//                     (Rule 6.2). The allowance is applied to the unrounded
//                     Course Handicap; rounding is the final step.
//   Team scramble     The league's own rule: a percentage of each partner's
//   handicap          Course Handicap, set by the commissioner. WHS Appendix C
//                     recommends 35% of the lower + 15% of the higher for a
//                     two-player scramble, but the league decides.
//
// There is no universal scramble formula; every percentage here comes from
// the season's settings.

// ---------------------------------------------------------------------------
// Rounding
// ---------------------------------------------------------------------------

/** Nearest whole number, .5 rounded up (so a plus value like -2.5 rounds toward zero). */
export function roundWhole(n: number): number {
  return Math.round(n + 1e-9);
}

/** Nearest tenth, .05 rounded up. */
export function roundTenth(n: number): number {
  return Math.round(n * 10 + 1e-9) / 10;
}

// ---------------------------------------------------------------------------
// Course and playing handicaps
// ---------------------------------------------------------------------------

export interface NineRating {
  courseRating: number;
  slopeRating: number;
  par: number;
}

/** 18-hole Course Handicap, unrounded (Rule 6.1a). */
export function courseHandicap18(index: number, slopeRating: number, courseRating: number, par: number): number {
  return index * (slopeRating / 113) + (courseRating - par);
}

/** 9-hole Course Handicap, unrounded (Rule 6.1b). */
export function courseHandicap9(index: number, nine: NineRating): number {
  return roundTenth(index / 2) * (nine.slopeRating / 113) + (nine.courseRating - nine.par);
}

/** Playing Handicap: allowance applied to the unrounded Course Handicap, then rounded (Rule 6.2). */
export function playingHandicap(courseHandicapUnrounded: number, allowancePercent: number): number {
  return roundWhole(courseHandicapUnrounded * (allowancePercent / 100));
}

// ---------------------------------------------------------------------------
// League settings
// ---------------------------------------------------------------------------

export interface HandicapSettings {
  /** gross: no strokes. calculated: strokes from the team scramble handicap. manual: the commissioner types strokes per match. */
  mode: "gross" | "calculated" | "manual";
  /** Where Handicap Indexes come from: entered official indexes, or this app's WHS calculation. */
  indexSource: "manual" | "calculated";
  /** Percent of the lower Course Handicap in the team handicap. */
  lowAllowance: number;
  /** Percent of the higher Course Handicap in the team handicap. */
  highAllowance: number;
  /** difference: the higher team receives the difference (match play); full: each team receives its whole team handicap. */
  strokes: "difference" | "full";
  /** Optional cap on strokes received in a match. */
  maxStrokes: number | null;
}

export const DEFAULT_HANDICAP_SETTINGS: HandicapSettings = {
  mode: "gross",
  indexSource: "manual",
  lowAllowance: 35,
  highAllowance: 15,
  strokes: "difference",
  maxStrokes: null,
};

/** Reads the season's settings from its config, with safe defaults. */
export function handicapSettings(config: unknown): HandicapSettings {
  const c = (config && typeof config === "object" ? config : {}) as Record<string, unknown>;
  const h = (c.handicap && typeof c.handicap === "object" ? c.handicap : {}) as Record<string, unknown>;
  const pct = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 100 ? v : d);
  const legacyMode = c.handicap_mode === "manual" ? "manual" : "gross";
  return {
    mode: h.mode === "calculated" || h.mode === "manual" || h.mode === "gross" ? h.mode : legacyMode,
    indexSource: h.index_source === "calculated" ? "calculated" : "manual",
    lowAllowance: pct(h.low_allowance, DEFAULT_HANDICAP_SETTINGS.lowAllowance),
    highAllowance: pct(h.high_allowance, DEFAULT_HANDICAP_SETTINGS.highAllowance),
    strokes: h.strokes === "full" ? "full" : "difference",
    maxStrokes: typeof h.max_strokes === "number" && h.max_strokes >= 0 ? h.max_strokes : null,
  };
}

export function settingsToConfig(s: HandicapSettings) {
  return {
    mode: s.mode,
    index_source: s.indexSource,
    low_allowance: s.lowAllowance,
    high_allowance: s.highAllowance,
    strokes: s.strokes,
    max_strokes: s.maxStrokes,
  };
}

// ---------------------------------------------------------------------------
// Team scramble handicap and match strokes
// ---------------------------------------------------------------------------

export interface PlayerHandicapLine {
  playerId: string;
  name: string;
  index: number;
  indexDate: string;
  courseHandicap: number; // unrounded
  courseHandicapRounded: number;
  allowance: number; // percent applied to this player
  contribution: number; // unrounded share of the team handicap
}

export interface TeamHandicap {
  players: PlayerHandicapLine[];
  unrounded: number;
  teamHandicap: number;
}

/**
 * Team scramble handicap: the lower Course Handicap times the low allowance
 * plus the higher times the high allowance, each on the unrounded Course
 * Handicap, rounded once at the end.
 */
export function teamScrambleHandicap(
  players: { playerId: string; name: string; index: number; indexDate: string }[],
  nine: NineRating,
  settings: Pick<HandicapSettings, "lowAllowance" | "highAllowance">,
): TeamHandicap {
  if (players.length !== 2) throw new Error("A scramble team needs exactly two players with a Handicap Index.");
  const withCh = players
    .map((p) => ({ ...p, courseHandicap: courseHandicap9(p.index, nine) }))
    .sort((a, b) => a.courseHandicap - b.courseHandicap);
  const lines: PlayerHandicapLine[] = withCh.map((p, i) => {
    const allowance = i === 0 ? settings.lowAllowance : settings.highAllowance;
    return {
      ...p,
      courseHandicapRounded: roundWhole(p.courseHandicap),
      allowance,
      contribution: p.courseHandicap * (allowance / 100),
    };
  });
  const unrounded = lines.reduce((s, l) => s + l.contribution, 0);
  return { players: lines, unrounded, teamHandicap: roundWhole(unrounded) };
}

export function matchStrokes(teamA: number, teamB: number, settings: Pick<HandicapSettings, "strokes" | "maxStrokes">): { a: number; b: number } {
  let a: number, b: number;
  if (settings.strokes === "full") {
    a = Math.max(0, teamA);
    b = Math.max(0, teamB);
  } else {
    const low = Math.min(teamA, teamB);
    a = teamA - low;
    b = teamB - low;
  }
  if (settings.maxStrokes !== null) {
    a = Math.min(a, settings.maxStrokes);
    b = Math.min(b, settings.maxStrokes);
  }
  return { a: Math.min(a, 36), b: Math.min(b, 36) };
}

/** The Handicap Index in effect on a date: the latest entry effective on or before it. */
export function indexOn<T extends { index: number; effectiveDate: string }>(history: T[], date: string): T | null {
  return [...history].filter((h) => h.effectiveDate <= date).sort((x, y) => y.effectiveDate.localeCompare(x.effectiveDate))[0] ?? null;
}

// ---------------------------------------------------------------------------
// Optional WHS Handicap Index calculation (Rule 5)
// ---------------------------------------------------------------------------
// Uses 18-hole Score Differentials only (Rule 5.1a), entered from acceptable
// individual rounds. Scramble scores are not acceptable for handicap
// purposes, so league match scores are never used. 9-hole scores, which the
// 2024 rules combine with an expected score, are not supported.

/** Rule 5.1a: (113 / Slope Rating) x (adjusted gross score - Course Rating - PCC), to the nearest tenth. */
export function scoreDifferential(adjustedGross: number, courseRating: number, slopeRating: number, pcc = 0): number {
  return roundTenth((113 / slopeRating) * (adjustedGross - courseRating - pcc));
}

/** Rule 5.2a/b: how many of the lowest differentials to average, and the adjustment, by record size. */
export function differentialsToUse(count: number): { use: number; adjustment: number } | null {
  if (count < 3) return null;
  if (count === 3) return { use: 1, adjustment: -2 };
  if (count === 4) return { use: 1, adjustment: -1 };
  if (count === 5) return { use: 1, adjustment: 0 };
  if (count === 6) return { use: 2, adjustment: -1 };
  if (count <= 8) return { use: 2, adjustment: 0 };
  if (count <= 11) return { use: 3, adjustment: 0 };
  if (count <= 14) return { use: 4, adjustment: 0 };
  if (count <= 16) return { use: 5, adjustment: 0 };
  if (count <= 18) return { use: 6, adjustment: 0 };
  if (count === 19) return { use: 7, adjustment: 0 };
  return { use: 8, adjustment: 0 };
}

export const MAX_INDEX = 54;

export interface ScoreRecord {
  id: string;
  date: string; // YYYY-MM-DD
  differential: number;
}

export interface IndexRevision {
  date: string;
  scoreId: string;
  index: number;
  scoresInRecord: number;
  /** Differentials averaged (after any exceptional-score adjustment). */
  used: number;
  lowIndex: number | null;
  capped: "soft" | "hard" | null;
  exceptional: -1 | -2 | null;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Recalculates a Handicap Index after each score, in date order:
 * lowest-of-most-recent-20 averaging (Rule 5.2), exceptional score
 * reduction (Rule 5.9: 7.0-9.9 better than the index in effect gives -1,
 * 10.0 or more gives -2, applied to the most recent 20 differentials), and
 * the soft and hard caps against the Low Handicap Index once 20 scores are
 * held (Rule 5.8: above 3.0 strokes only half counts; never more than 5.0).
 */
export function calculateIndexHistory(scores: ScoreRecord[]): IndexRevision[] {
  const sorted = [...scores].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const adjustments = new Map<string, number>();
  const revisions: IndexRevision[] = [];

  sorted.forEach((score, i) => {
    const window = sorted.slice(Math.max(0, i - 19), i + 1);
    const previous = revisions.length ? revisions[revisions.length - 1].index : null;

    let exceptional: -1 | -2 | null = null;
    if (previous !== null) {
      const better = previous - score.differential;
      if (better >= 10) exceptional = -2;
      else if (better >= 7) exceptional = -1;
      if (exceptional !== null) for (const s of window) adjustments.set(s.id, (adjustments.get(s.id) ?? 0) + exceptional);
    }

    const rule = differentialsToUse(window.length);
    if (!rule) return;
    const diffs = window.map((s) => s.differential + (adjustments.get(s.id) ?? 0)).sort((a, b) => a - b).slice(0, rule.use);
    let index = roundTenth(diffs.reduce((a, b) => a + b, 0) / diffs.length + rule.adjustment);

    // Low Handicap Index: the lowest index in the 365 days before this score, once 20 scores are held.
    let lowIndex: number | null = null;
    let capped: IndexRevision["capped"] = null;
    if (i + 1 >= 20) {
      const from = addDays(score.date, -365);
      const inYear = revisions.filter((r) => r.date >= from && r.date < score.date && r.scoresInRecord >= 20);
      if (inYear.length) {
        lowIndex = Math.min(...inYear.map((r) => r.index));
        const increase = index - lowIndex;
        if (increase > 3) {
          let capValue = lowIndex + 3 + (increase - 3) / 2;
          capped = "soft";
          if (capValue > lowIndex + 5) {
            capValue = lowIndex + 5;
            capped = "hard";
          }
          index = roundTenth(capValue);
        }
      }
    }

    revisions.push({
      date: score.date,
      scoreId: score.id,
      index: Math.min(index, MAX_INDEX),
      scoresInRecord: Math.min(i + 1, 20),
      used: rule.use,
      lowIndex,
      capped,
      exceptional,
    });
  });

  return revisions;
}

// ---------------------------------------------------------------------------
// A match's strokes, with the working shown
// ---------------------------------------------------------------------------

export interface MatchHandicapInput {
  startHole: number;
  tee: { id: string; name: string; source: string | null; front: { courseRating: number; slopeRating: number } | null; back: { courseRating: number; slopeRating: number } | null };
  /** Par of each course hole, keyed by hole number. */
  pars: Map<number, number>;
  teamA: { teamId: string; players: { playerId: string; name: string; index: number | null; indexDate: string | null }[] };
  teamB: { teamId: string; players: { playerId: string; name: string; index: number | null; indexDate: string | null }[] };
  settings: HandicapSettings;
  now: string;
}

/**
 * Works out both teams' scramble handicaps and the strokes for one match.
 * Throws a readable error when verified data is missing: 9-hole ratings for
 * the nine being played, the par of every hole, or a player's index.
 */
export function buildMatchHandicap(input: MatchHandicapInput) {
  const nine = input.startHole === 1 ? "front" : input.startHole === 10 ? "back" : null;
  if (!nine) {
    throw new Error("WHS 9-hole ratings exist only for the front nine (1-9) and back nine (10-18). For other starting holes, enter strokes by hand.");
  }
  const rating = input.tee[nine];
  if (!rating) throw new Error(`The ${input.tee.name} tees have no ${nine}-nine course and slope rating. Add them on the course page from the scorecard.`);
  const holes = nine === "front" ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [10, 11, 12, 13, 14, 15, 16, 17, 18];
  if (!holes.every((h) => input.pars.has(h))) throw new Error(`Par is missing for some ${nine}-nine holes. Complete the course scorecard first.`);
  const par = holes.reduce((s, h) => s + (input.pars.get(h) as number), 0);
  const nineRating: NineRating = { courseRating: rating.courseRating, slopeRating: rating.slopeRating, par };

  const team = (side: "team_a" | "team_b", t: MatchHandicapInput["teamA"]) => {
    const missing = t.players.filter((p) => p.index === null);
    if (missing.length) throw new Error(`${missing.map((p) => p.name).join(" and ")} ${missing.length === 1 ? "has" : "have"} no Handicap Index on or before the match date.`);
    const th = teamScrambleHandicap(
      t.players.map((p) => ({ playerId: p.playerId, name: p.name, index: p.index as number, indexDate: p.indexDate as string })),
      nineRating,
      input.settings,
    );
    return { side, teamId: t.teamId, teamHandicap: th.teamHandicap, unrounded: th.unrounded, players: th.players };
  };
  const a = team("team_a", input.teamA);
  const b = team("team_b", input.teamB);
  const strokes = matchStrokes(a.teamHandicap, b.teamHandicap, input.settings);
  return {
    calculatedAt: input.now,
    tee: { id: input.tee.id, name: input.tee.name, nine, ...nineRating, source: input.tee.source },
    allowances: { low: input.settings.lowAllowance, high: input.settings.highAllowance },
    strokesMethod: input.settings.strokes,
    maxStrokes: input.settings.maxStrokes,
    teams: [a, b],
    strokes,
  };
}

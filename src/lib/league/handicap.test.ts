import { describe, expect, it } from "vitest";
import {
  buildMatchHandicap, calculateIndexHistory, courseHandicap18, courseHandicap9, differentialsToUse, handicapSettings, indexOn, matchStrokes,
  playingHandicap, roundWhole, scoreDifferential, teamScrambleHandicap, type ScoreRecord,
} from "./handicap";

// Sample (made-up) nine-hole ratings for tests only.
const NINE = { courseRating: 35.6, slopeRating: 124, par: 36 };

describe("course and playing handicaps", () => {
  it("18-hole Course Handicap: HI x Slope/113 + (CR - Par)", () => {
    // 14.2 x 128/113 + (71.8 - 72) = 15.885... -> 16
    expect(courseHandicap18(14.2, 128, 71.8, 72)).toBeCloseTo(15.885, 3);
    expect(roundWhole(courseHandicap18(14.2, 128, 71.8, 72))).toBe(16);
  });

  it("9-hole Course Handicap halves the index to the nearest tenth first", () => {
    // 14.3 / 2 = 7.15 -> 7.2; 7.2 x 124/113 + (35.6 - 36) = 7.501...
    expect(courseHandicap9(14.3, NINE)).toBeCloseTo(7.2 * 124 / 113 - 0.4, 6);
    expect(roundWhole(courseHandicap9(14.3, NINE))).toBe(8);
  });

  it("plus handicaps", () => {
    // +2.0 index: -1.0 x 124/113 - 0.4 = -1.497 -> -1 (plus 1)
    expect(roundWhole(courseHandicap9(-2.0, NINE))).toBe(-1);
    expect(roundWhole(-2.5)).toBe(-2); // .5 rounds toward zero for plus values
  });

  it("Playing Handicap applies the allowance to the unrounded Course Handicap", () => {
    // 15.885 x 90% = 14.2965 -> 14 (rounding 16 first would give 14.4 -> 14 too)
    expect(playingHandicap(15.885, 90)).toBe(14);
    // 10.5 x 85% = 8.925 -> 9, while rounding first (11 x 85% = 9.35) also 9; 10.4 x 85% = 8.84 -> 9, rounded-first 10 x 85% = 8.5 -> 9
    expect(playingHandicap(5.45, 50)).toBe(3); // 2.725 -> 3; rounding first gives 5 x 50% = 2.5 -> 3
    expect(playingHandicap(5.3, 50)).toBe(3); // 2.65 -> 3
    expect(playingHandicap(4.6, 50)).toBe(2); // 2.3 -> 2; rounding first would give 5 x 50% = 2.5 -> 3
  });
});

describe("team scramble handicap", () => {
  const players = [
    { playerId: "p1", name: "High", index: 20.0, indexDate: "2027-04-01" },
    { playerId: "p2", name: "Low", index: 8.0, indexDate: "2027-04-01" },
  ];

  it("uses the league's percentages on the lower and higher Course Handicap", () => {
    const t = teamScrambleHandicap(players, NINE, { lowAllowance: 35, highAllowance: 15 });
    const low = courseHandicap9(8, NINE); // 4 x 124/113 - 0.4 = 3.989
    const high = courseHandicap9(20, NINE); // 10 x 124/113 - 0.4 = 10.573
    expect(t.players[0].name).toBe("Low");
    expect(t.players[0].allowance).toBe(35);
    expect(t.players[1].allowance).toBe(15);
    expect(t.unrounded).toBeCloseTo(low * 0.35 + high * 0.15, 6); // 3.0
    expect(t.teamHandicap).toBe(3);
  });

  it("any allowance can be configured", () => {
    const t = teamScrambleHandicap(players, NINE, { lowAllowance: 25, highAllowance: 25 });
    expect(t.teamHandicap).toBe(roundWhole((courseHandicap9(8, NINE) + courseHandicap9(20, NINE)) * 0.25));
  });

  it("needs exactly two players", () => {
    expect(() => teamScrambleHandicap([players[0]], NINE, { lowAllowance: 35, highAllowance: 15 })).toThrow();
  });
});

describe("match strokes", () => {
  it("difference: the higher team receives the difference", () => {
    expect(matchStrokes(5, 2, { strokes: "difference", maxStrokes: null })).toEqual({ a: 3, b: 0 });
    expect(matchStrokes(2, 2, { strokes: "difference", maxStrokes: null })).toEqual({ a: 0, b: 0 });
  });
  it("full: each team receives its own handicap; caps apply", () => {
    expect(matchStrokes(5, 2, { strokes: "full", maxStrokes: null })).toEqual({ a: 5, b: 2 });
    expect(matchStrokes(9, 1, { strokes: "difference", maxStrokes: 4 })).toEqual({ a: 4, b: 0 });
    expect(matchStrokes(-1, 3, { strokes: "full", maxStrokes: null })).toEqual({ a: 0, b: 3 });
  });
});

describe("settings", () => {
  it("defaults to gross with the WHS-recommended percentages pre-filled", () => {
    expect(handicapSettings({ handicap_mode: "none" })).toMatchObject({ mode: "gross", indexSource: "manual", lowAllowance: 35, highAllowance: 15, strokes: "difference" });
  });
  it("reads saved settings", () => {
    const s = handicapSettings({ handicap: { mode: "calculated", index_source: "calculated", low_allowance: 40, high_allowance: 10, strokes: "full", max_strokes: 6 } });
    expect(s).toEqual({ mode: "calculated", indexSource: "calculated", lowAllowance: 40, highAllowance: 10, strokes: "full", maxStrokes: 6 });
  });
});

describe("indexOn", () => {
  it("uses the entry in effect on the match date", () => {
    const h = [{ index: 12.4, effectiveDate: "2027-04-01" }, { index: 11.8, effectiveDate: "2027-05-15" }];
    expect(indexOn(h, "2027-05-14")?.index).toBe(12.4);
    expect(indexOn(h, "2027-05-15")?.index).toBe(11.8);
    expect(indexOn(h, "2027-03-01")).toBeNull();
  });
});

describe("WHS index calculation", () => {
  it("Score Differential (Rule 5.1a)", () => {
    expect(scoreDifferential(85, 71.3, 125)).toBe(12.4);
    expect(scoreDifferential(85, 71.3, 125, 1)).toBe(11.5); // PCC +1
    expect(scoreDifferential(70, 72.1, 130)).toBe(-1.8); // 113/130 x -2.1 = -1.825
  });

  it("follows the fewer-than-20 table (Rule 5.2a)", () => {
    expect(differentialsToUse(2)).toBeNull();
    expect(differentialsToUse(3)).toEqual({ use: 1, adjustment: -2 });
    expect(differentialsToUse(4)).toEqual({ use: 1, adjustment: -1 });
    expect(differentialsToUse(6)).toEqual({ use: 2, adjustment: -1 });
    expect(differentialsToUse(8)).toEqual({ use: 2, adjustment: 0 });
    expect(differentialsToUse(11)).toEqual({ use: 3, adjustment: 0 });
    expect(differentialsToUse(19)).toEqual({ use: 7, adjustment: 0 });
    expect(differentialsToUse(40)).toEqual({ use: 8, adjustment: 0 });
  });

  const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
  const scores = (diffs: number[], start = 0): ScoreRecord[] => diffs.map((d, i) => ({ id: `s${String(start + i).padStart(3, "0")}`, date: day(start + i), differential: d }));

  it("needs three scores, then applies the adjustment", () => {
    const h = calculateIndexHistory(scores([20, 18, 22]));
    expect(h).toHaveLength(1);
    expect(h[0].index).toBe(16); // lowest 1 (18) - 2
  });

  it("averages the lowest 8 of the most recent 20", () => {
    const diffs = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29];
    const h = calculateIndexHistory(scores(diffs));
    // lowest 8: 10..17 -> 13.5
    expect(h[h.length - 1].index).toBe(13.5);
    // a 21st score pushes the oldest (10) out of the window: lowest 8 of 11..29 plus 30 -> 11..18 = 14.5
    const h2 = calculateIndexHistory(scores([...diffs, 30]));
    expect(h2[h2.length - 1].index).toBe(14.5);
  });

  it("does not simply average recent scores", () => {
    const h = calculateIndexHistory(scores([30, 30, 30, 30, 30, 10, 30, 30, 30]));
    // The 10 is 20 better than the 30.0 index in effect, so -2 applies to every score so far.
    // 9 scores: lowest 3 of (8, 28 x8) = (8 + 28 + 28) / 3 = 21.3. A plain average would be 27.8.
    expect(h[h.length - 1].index).toBe(21.3);
  });

  it("reduces for an exceptional score (Rule 5.9)", () => {
    // Index 18.0 from six scores of 20 (lowest 2 - 1 = 19.0)... then a 9.0 (10.0 better than 19.0) -> -2 on all.
    const base = scores([20, 20, 20, 20, 20, 20]);
    const before = calculateIndexHistory(base);
    expect(before[before.length - 1].index).toBe(19);
    const h = calculateIndexHistory([...base, { id: "s100", date: day(10), differential: 9 }]);
    const last = h[h.length - 1];
    expect(last.exceptional).toBe(-2);
    // 7 scores: lowest 2 of (18 x6, 7) = (7 + 18) / 2 = 12.5
    expect(last.index).toBe(12.5);
  });

  it("applies the soft and hard caps after 20 scores (Rule 5.8)", () => {
    // 20 scores of 10 set a low index of 10.0; then 20 scores of 30 drive the calculation up.
    const low = scores(Array(20).fill(10));
    const high = scores(Array(20).fill(30), 20);
    const h = calculateIndexHistory([...low, ...high]);
    const final = h[h.length - 1];
    expect(final.lowIndex).toBe(10);
    expect(final.capped).toBe("hard");
    expect(final.index).toBe(15); // never more than 5.0 above the low
    const soft = h.find((r) => r.capped === "soft");
    expect(soft).toBeDefined();
    // Soft cap: 3.0 plus half of the rest.
    const raw = 10 + 3 + ((soft as { index: number }).index - 13) ; // sanity: soft index between 13 and 15
    expect(raw).toBeGreaterThanOrEqual(13);
    expect((soft as { index: number }).index).toBeLessThan(15);
  });

  it("never exceeds 54.0", () => {
    const h = calculateIndexHistory(scores([70, 70, 70, 70, 70]));
    expect(h[h.length - 1].index).toBe(54);
  });
});

describe("buildMatchHandicap", () => {
  const settings = handicapSettings({ handicap: { mode: "calculated", low_allowance: 35, high_allowance: 15 } });
  const pars = new Map(Array.from({ length: 18 }, (_, i) => [i + 1, 4]));
  const tee = { id: "t", name: "White", source: "Scorecard", front: { courseRating: 35.6, slopeRating: 124 }, back: null };
  const team = (id: string, a: number | null, b: number | null) => ({
    teamId: id,
    players: [
      { playerId: `${id}1`, name: `${id} One`, index: a, indexDate: "2027-04-01" },
      { playerId: `${id}2`, name: `${id} Two`, index: b, indexDate: "2027-04-01" },
    ],
  });
  const NINE36 = { courseRating: 35.6, slopeRating: 124, par: 36 };

  it("calculates both teams and gives the difference to the higher team", () => {
    const r = buildMatchHandicap({ startHole: 1, tee, pars, teamA: team("A", 8, 20), teamB: team("B", 2, 6), settings, now: "x" });
    const a = roundWhole(courseHandicap9(8, NINE36) * 0.35 + courseHandicap9(20, NINE36) * 0.15);
    const b = roundWhole(courseHandicap9(2, NINE36) * 0.35 + courseHandicap9(6, NINE36) * 0.15);
    expect(r.teams[0].teamHandicap).toBe(a);
    expect(r.teams[1].teamHandicap).toBe(b);
    expect(r.strokes).toEqual({ a: a - b, b: 0 });
    expect(r.tee).toMatchObject({ nine: "front", par: 36 });
  });

  it("refuses when the verified data is missing", () => {
    expect(() => buildMatchHandicap({ startHole: 10, tee, pars, teamA: team("A", 8, 20), teamB: team("B", 2, 6), settings, now: "x" })).toThrow(/back-nine course and slope rating/);
    expect(() => buildMatchHandicap({ startHole: 5, tee, pars, teamA: team("A", 8, 20), teamB: team("B", 2, 6), settings, now: "x" })).toThrow(/enter strokes by hand/);
    expect(() => buildMatchHandicap({ startHole: 1, tee, pars, teamA: team("A", null, 20), teamB: team("B", 2, 6), settings, now: "x" })).toThrow(/A One has no Handicap Index/);
    expect(() => buildMatchHandicap({ startHole: 1, tee, pars: new Map([[1, 4]]), teamA: team("A", 8, 20), teamB: team("B", 2, 6), settings, now: "x" })).toThrow(/Par is missing/);
  });
});

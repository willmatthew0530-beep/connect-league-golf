// End-to-end check of the app's own calculations over one designed season:
// 8 teams, 16 players, a 7-round round robin with 4 matches a round,
// halved matches, a handicap match, three-way and two-way ties, and a full
// 8-team playoff. Expected values are worked out by hand in the comments.
// The database test supabase/tests/009_full_season.sql plays the same
// season through the real database.

import { describe, expect, it } from "vitest";
import { buildMatchHandicap, courseHandicap9, DEFAULT_HANDICAP_SETTINGS, matchStrokes, teamScrambleHandicap } from "./handicap";
import { holeWinner, matchPosition, netScore, strokesOnHole } from "./match-play";
import { buildBracket, seedsFromStandings, type BracketMatchInput, type Slot } from "./playoffs";
import { buildSchedule, roundDates, scheduleBalance, scheduleProblems } from "./schedule";
import { computeStandings, standingsRules, type StandingsMatch } from "./standings";
import { statLine, type Round } from "./stats";

const TEAMS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"];
const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5]; // every nine is par 36

// round, team A, team B, course, start hole, tee time, holes won by A, holes won by B
const PLAN: [number, string, string, string, number, string, number, number][] = [
  [1, "T3", "T6", "EAST", 1, "17:00", 4, 2], [1, "T5", "T4", "EAST", 1, "17:10", 3, 3], [1, "T1", "T8", "WEST", 1, "17:00", 5, 1], [1, "T7", "T2", "WEST", 1, "17:10", 2, 4],
  [2, "T2", "T5", "EAST", 10, "17:00", 4, 3], [2, "T7", "T1", "EAST", 10, "17:10", 3, 5], [2, "T4", "T3", "WEST", 10, "17:00", 3, 2], [2, "T6", "T8", "WEST", 10, "17:10", 2, 2],
  [3, "T8", "T4", "EAST", 1, "17:00", 1, 4], [3, "T3", "T2", "EAST", 1, "17:10", 4, 3], [3, "T5", "T7", "WEST", 1, "17:00", 4, 1], [3, "T1", "T6", "WEST", 1, "17:10", 6, 0],
  [4, "T7", "T3", "EAST", 10, "17:00", 4, 2], [4, "T2", "T8", "EAST", 10, "17:10", 5, 1], [4, "T5", "T1", "WEST", 10, "17:00", 4, 3], [4, "T4", "T6", "WEST", 10, "17:10", 3, 3],
  [5, "T1", "T4", "EAST", 1, "17:00", 4, 2], [5, "T8", "T7", "EAST", 1, "17:10", 2, 4], [5, "T6", "T2", "WEST", 1, "17:00", 1, 3], [5, "T3", "T5", "WEST", 1, "17:10", 3, 3],
  [6, "T7", "T6", "EAST", 10, "17:00", 2, 4], [6, "T5", "T8", "EAST", 10, "17:10", 5, 0], [6, "T2", "T4", "WEST", 10, "17:00", 4, 2], [6, "T3", "T1", "WEST", 10, "17:10", 4, 3],
  [7, "T1", "T2", "EAST", 1, "17:00", 2, 2], [7, "T6", "T5", "EAST", 1, "17:10", 3, 2], [7, "T8", "T3", "WEST", 1, "17:00", 1, 5], [7, "T4", "T7", "WEST", 1, "17:10", 3, 1],
];

describe("schedule: 8 teams, 7 rounds, 4 matches a round, two courses", () => {
  const schedule = buildSchedule({
    teamIds: TEAMS, format: "single", roundDates: roundDates("2027-05-06", "weekly", 7),
    courseIds: ["EAST", "WEST"], courseMode: "split", holes: "alternate", firstTeeTime: "17:00", teeInterval: 10,
  });

  it("is the schedule the season test plays", () => {
    expect(schedule.map((m) => [m.round, m.teamA, m.teamB, m.courseId, m.startHole, m.teeTime])).toEqual(PLAN.map((p) => p.slice(0, 6)));
  });
  it("has every team once a round and every pair once", () => {
    expect(schedule).toHaveLength(28);
    for (let r = 1; r <= 7; r++) {
      const round = schedule.filter((m) => m.round === r);
      expect(round).toHaveLength(4);
      expect(new Set(round.flatMap((m) => [m.teamA, m.teamB])).size).toBe(8);
      expect(new Set(round.map((m) => m.date)).size).toBe(1);
    }
    expect(new Set(schedule.map((m) => [m.teamA, m.teamB].sort().join("-"))).size).toBe(28);
    expect(scheduleProblems(TEAMS, schedule)).toEqual([]);
  });
  it("rotates courses, nines and tee times fairly", () => {
    const balance = scheduleBalance(TEAMS, schedule);
    for (const line of balance) {
      expect(line.matches).toBe(7);
      // 7 rounds over two courses: every team plays each course 3 or 4 times.
      expect([...line.courses.values()].sort()).toEqual([3, 4]);
    }
    for (let r = 1; r <= 7; r++) {
      const round = schedule.filter((m) => m.round === r);
      expect(round.filter((m) => m.courseId === "EAST")).toHaveLength(2);
      expect(new Set(round.map((m) => m.startHole))).toEqual(new Set([r % 2 === 1 ? 1 : 10]));
    }
    // Nobody always has the first tee time: each team gets 17:00 three or four times.
    for (const t of TEAMS) {
      const early = schedule.filter((m) => (m.teamA === t || m.teamB === t) && m.teeTime === "17:00").length;
      expect(early).toBeGreaterThanOrEqual(3);
      expect(early).toBeLessThanOrEqual(4);
    }
  });
  it("gives each team home (team A) and away (team B) turns", () => {
    for (const t of TEAMS) {
      const home = schedule.filter((m) => m.teamA === t).length;
      expect(home).toBeGreaterThanOrEqual(2);
      expect(home).toBeLessThanOrEqual(5);
    }
  });
});

describe("handicaps: different levels, WHS 9-hole Course Handicap, scramble allowances", () => {
  // Front nine: Course Rating 35.1, Slope 125, par 36. Allowances 35% / 15%.
  const nine = { courseRating: 35.1, slopeRating: 125, par: 36 };
  it("works out each player's 9-hole Course Handicap", () => {
    // 2.4 -> 1.2 x 125/113 + (35.1 - 36) = 0.4274
    expect(courseHandicap9(2.4, nine)).toBeCloseTo(0.4274, 4);
    // 26.4 -> 13.2 x 125/113 - 0.9 = 13.7018
    expect(courseHandicap9(26.4, nine)).toBeCloseTo(13.7018, 4);
    // plus 1.0 (stored as -1.0) -> -0.5 x 125/113 - 0.9 = -1.4531
    expect(courseHandicap9(-1.0, nine)).toBeCloseTo(-1.4531, 4);
  });
  it("combines partners as 35% of the lower plus 15% of the higher, rounded once", () => {
    // Team A 2.4 + 18.0: 0.35 x 0.4274 + 0.15 x 9.0558 = 1.508 -> 2
    const a = teamScrambleHandicap([{ playerId: "p1", name: "A1", index: 2.4, indexDate: "2027-04-01" }, { playerId: "p2", name: "A2", index: 18.0, indexDate: "2027-04-01" }], nine, { lowAllowance: 35, highAllowance: 15 });
    expect(a.unrounded).toBeCloseTo(1.508, 3);
    expect(a.teamHandicap).toBe(2);
    // Team B 20.0 + 26.4: 0.35 x 10.1619 + 0.15 x 13.7018 = 5.612 -> 6
    const b = teamScrambleHandicap([{ playerId: "p3", name: "B1", index: 26.4, indexDate: "2027-04-01" }, { playerId: "p4", name: "B2", index: 20.0, indexDate: "2027-04-01" }], nine, { lowAllowance: 35, highAllowance: 15 });
    expect(b.unrounded).toBeCloseTo(5.612, 3);
    expect(b.teamHandicap).toBe(6);
    expect(b.players[0].index).toBe(20.0); // the lower handicap gets the 35%
    // Difference method: the higher team gets 4, the other plays off 0. Full: 2 and 6.
    expect(matchStrokes(2, 6, { strokes: "difference", maxStrokes: null })).toEqual({ a: 0, b: 4 });
    expect(matchStrokes(2, 6, { strokes: "full", maxStrokes: null })).toEqual({ a: 2, b: 6 });
    expect(matchStrokes(2, 6, { strokes: "difference", maxStrokes: 3 })).toEqual({ a: 0, b: 3 });
  });
  it("refuses to guess when ratings or an index are missing", () => {
    const base = {
      startHole: 1, pars: new Map(PAR.map((p, i) => [i + 1, p])), settings: DEFAULT_HANDICAP_SETTINGS, now: "2027-05-01",
      teamA: { teamId: "T1", players: [{ playerId: "p1", name: "A1", index: 10, indexDate: "2027-04-01" }, { playerId: "p2", name: "A2", index: 12, indexDate: "2027-04-01" }] },
      teamB: { teamId: "T2", players: [{ playerId: "p3", name: "B1", index: null, indexDate: null }, { playerId: "p4", name: "B2", index: 12, indexDate: "2027-04-01" }] },
    };
    expect(() => buildMatchHandicap({ ...base, tee: { id: "t", name: "White", source: null, front: null, back: null } })).toThrow(/no front-nine course and slope rating/);
    expect(() => buildMatchHandicap({ ...base, tee: { id: "t", name: "White", source: "card", front: { courseRating: 35.1, slopeRating: 125 }, back: null } })).toThrow(/B1 has no Handicap Index/);
  });
});

describe("scramble match play with strokes (round 7: T1 v T2, T2 gets 3)", () => {
  const SI = [7, 3, 15, 1, 11, 5, 17, 9, 13]; // East front nine
  const grossA = [4, 4, 3, 5, 4, 4, 3, 4, 5]; // 36
  const grossB = [5, 5, 3, 5, 4, 4, 4, 4, 5]; // 39
  it("puts the strokes on the hardest holes and halves the match", () => {
    const strokes = SI.map((si) => strokesOnHole(3, si, SI));
    expect(strokes).toEqual([0, 1, 0, 1, 0, 1, 0, 0, 0]);
    const outcomes = grossA.map((g, i) => holeWinner(netScore(g, 0), netScore(grossB[i], strokes[i])));
    expect(outcomes).toEqual(["team_a", "halved", "halved", "team_b", "halved", "team_b", "team_a", "halved", "halved"]);
    const p = matchPosition(outcomes);
    expect([p.holesWonA, p.holesWonB, p.halved, p.result]).toEqual([2, 2, 5, { winner: null, margin: "All square" }]);
  });
  it("spreads more than nine strokes over the nine", () => {
    expect(SI.map((si) => strokesOnHole(11, si, SI))).toEqual([1, 2, 1, 2, 1, 1, 1, 1, 1]);
  });
});

// The designed season reduced to what standings need. Net totals: in the
// designed matches every hole is par except the holes won (a birdie), so a
// team's 9-hole score is 36 minus holes won.
const results: StandingsMatch[] = PLAN.map(([round, a, b, , , , ha, hb], i) => ({
  id: `m${i}`, round, teamA: a, teamB: b, winner: ha > hb ? a : hb > ha ? b : null, aHolesWon: ha, bHolesWon: hb,
  aPoints: null, bPoints: null,
  aNet: round === 7 && a === "T1" ? 36 : 36 - ha,
  bNet: round === 7 && a === "T1" ? 36 : 36 - hb,
}));

describe("standings and tiebreakers", () => {
  it("ranks the season with head to head and hole differential deciding the ties", () => {
    const { lines, unresolved } = computeStandings(TEAMS, results, standingsRules(undefined));
    expect(unresolved).toEqual([]);
    expect(lines.map((l) => [l.teamId, l.rank, l.points, `${l.wins}-${l.losses}-${l.ties}`, l.holeDifferential, l.decidedBy])).toEqual([
      ["T2", 1, 11, "5-1-1", 10, null],
      // T3 and T1 both 9 points: T3 beat T1 in round 6, so head to head puts T3 first
      // even though T1's hole differential (+12) is better than T3's (+5).
      ["T3", 2, 9, "4-2-1", 5, "head_to_head"],
      ["T1", 3, 9, "4-2-1", 12, null],
      // T5 and T4 both 8: they halved their match, both are 3-2-2, so hole differential: +7 v +2.
      ["T5", 4, 8, "3-2-2", 7, "hole_differential"],
      ["T4", 5, 8, "3-2-2", 2, null],
      ["T6", 6, 6, "2-3-2", -7, null],
      ["T7", 7, 4, "2-5-0", -7, null],
      ["T8", 8, 1, "0-6-1", -22, null],
    ]);
  });
  it("follows the commissioner's tiebreaker order", () => {
    const rules = standingsRules({ tiebreakers: ["points", "hole_differential", "head_to_head"] });
    const { lines } = computeStandings(TEAMS, results, rules);
    expect(lines.slice(1, 3).map((l) => [l.teamId, l.decidedBy])).toEqual([["T1", "hole_differential"], ["T3", null]]);
  });
  it("uses the season's points for a win, halve and loss", () => {
    const { lines } = computeStandings(TEAMS, results, standingsRules({ points: { win: 3, tie: 1, loss: 0 } }));
    expect(lines.find((l) => l.teamId === "T2")?.points).toBe(16); // 5 x 3 + 1
    expect(lines.find((l) => l.teamId === "T8")?.points).toBe(1);
  });
  it("leaves a tie nothing can break for the commissioner, and seeding waits for it", () => {
    // Two teams that only halved each other and are identical in everything.
    const two: StandingsMatch[] = [{ id: "x", round: 1, teamA: "A", teamB: "B", winner: null, aHolesWon: 2, bHolesWon: 2, aPoints: null, bPoints: null, aNet: 35, bNet: 35 }];
    const { lines, unresolved } = computeStandings(["A", "B"], two, standingsRules(undefined));
    expect(unresolved).toEqual([["A", "B"]]);
    expect(lines.map((l) => [l.rank, l.tied])).toEqual([[1, true], [1, true]]);
    const decided = computeStandings(["A", "B"], two, standingsRules({ standings: { manual_order: ["B", "A"] } }));
    expect(decided.lines.map((l) => [l.teamId, l.rank, l.decidedBy])).toEqual([["B", 1, "commissioner"], ["A", 2, null]]);
  });
});

describe("individual statistics", () => {
  it("counts team 8's rounds, scoring, birdies and pars", () => {
    const rounds: Round[] = PLAN.filter((p) => p[1] === "T8" || p[2] === "T8").map(([, a, b, , , , ha, hb], i) => {
      const mineA = a === "T8";
      const won = mineA ? ha : hb, lost = mineA ? hb : ha;
      return {
        matchId: `r${i}`, seasonId: "s", date: "2027-05-06", teamId: "T8", opponentTeamId: mineA ? b : a,
        result: won > lost ? "W" : won < lost ? "L" : "T",
        holes: PAR.map((par, h) => ({ par, gross: h < won ? par - 1 : par })),
      };
    });
    expect(statLine(rounds)).toEqual({ matchesPlayed: 7, wins: 0, losses: 6, ties: 1, scoredRounds: 7, averageScore: 34.86, lowestScore: 34, birdies: 8, pars: 55 });
  });
});

describe("playoffs: seeds, quarterfinals, semifinals, championship", () => {
  const { lines } = computeStandings(TEAMS, results, standingsRules(undefined));
  const seeding = seedsFromStandings(lines.map((l) => ({ teamId: l.teamId, rank: l.rank, tied: l.tied, matchesPlayed: l.matchesPlayed })), { total: 28, unfinished: 0 });

  it("seeds 1 to 8 from the final standings", () => {
    expect(seeding.problems).toEqual([]);
    expect(seeding.seeds.map((s) => s.teamId)).toEqual(["T2", "T3", "T1", "T5", "T4", "T6", "T7", "T8"]);
  });
  it("waits while regular-season matches are unfinished", () => {
    expect(seedsFromStandings(lines.map((l) => ({ teamId: l.teamId, rank: l.rank, tied: l.tied, matchesPlayed: l.matchesPlayed })), { total: 28, unfinished: 1 }).problems)
      .toEqual(["1 regular-season match is not final or cancelled yet."]);
  });

  const m = (slot: Slot, a: string, b: string, winner: string | null, ah: number, bh: number): BracketMatchInput =>
    ({ id: slot, slot, teamA: a, teamB: b, status: winner ? "final" : "scheduled", winner, aHolesWon: ah, bHolesWon: bh, margin: null, date: "2027-06-24", teeTime: null });

  it("pairs 1v8, 4v5, 2v7, 3v6 and feeds winners forward", () => {
    const qf = [m("QF1", "T2", "T8", "T2", 4, 1), m("QF2", "T5", "T4", "T4", 2, 3), m("QF3", "T3", "T7", "T7", 1, 3), m("QF4", "T1", "T6", "T1", 3, 2)];
    const view = buildBracket(seeding.seeds, qf);
    expect(["QF1", "QF2", "QF3", "QF4"].map((s) => [view.slots[s as Slot].top.teamId, view.slots[s as Slot].bottom.teamId]))
      .toEqual([["T2", "T8"], ["T5", "T4"], ["T3", "T7"], ["T1", "T6"]]);
    // Semifinals before they're created: QF1 v QF2 winners, QF3 v QF4 winners, higher seed on top.
    expect([view.slots.SF1.top.teamId, view.slots.SF1.bottom.teamId]).toEqual(["T2", "T4"]);
    expect([view.slots.SF2.top.teamId, view.slots.SF2.bottom.teamId]).toEqual(["T1", "T7"]);
    expect(view.finish.get("T3")).toBe("eliminated_qf");
    expect(view.champion).toBeNull();
  });
  it("crowns the champion and places third and fourth", () => {
    const all = [
      m("QF1", "T2", "T8", "T2", 4, 1), m("QF2", "T5", "T4", "T4", 2, 3), m("QF3", "T3", "T7", "T7", 1, 3), m("QF4", "T1", "T6", "T1", 3, 2),
      m("SF1", "T2", "T4", "T4", 1, 2), m("SF2", "T1", "T7", "T1", 5, 0),
      m("F", "T1", "T4", "T4", 2, 3), m("3P", "T2", "T7", "T2", 4, 2),
    ];
    const view = buildBracket(seeding.seeds, all);
    expect([view.champion, view.runnerUp, view.third, view.fourth]).toEqual(["T4", "T1", "T2", "T7"]);
    expect([view.slots.F.top.teamId, view.slots.F.bottom.teamId]).toEqual(["T1", "T4"]);
    expect(view.slots.F.bottom.won).toBe(true);
    expect([...view.finish.entries()].filter(([, f]) => f === "eliminated_qf").map(([t]) => t).sort()).toEqual(["T3", "T5", "T6", "T8"]);
  });
});

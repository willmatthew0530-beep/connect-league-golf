// End-to-end check of the app's own calculations over one designed season:
// 4 teams, 8 players, each pair meeting three times (9 rounds, 2 matches a
// round), halved matches, a handicap match, a tie broken on hole
// differential, and the 4-team playoff: semifinals, a final and a third-place
// match. Expected values are worked out by hand in the comments.
// The database test supabase/tests/009_full_season.sql plays the same
// season through the real database.

import { describe, expect, it } from "vitest";
import { buildMatchHandicap, courseHandicap9, DEFAULT_HANDICAP_SETTINGS, matchStrokes, teamScrambleHandicap } from "./handicap";
import { holeWinner, matchPosition, netScore, strokesOnHole } from "./match-play";
import { buildBracket, seedsFromStandings, type BracketMatchInput, type Slot } from "./playoffs";
import { buildSchedule, roundDates, scheduleBalance, scheduleProblems } from "./schedule";
import { computeStandings, standingsRules, type StandingsMatch } from "./standings";
import { statLine, type Round } from "./stats";

const TEAMS = ["T1", "T2", "T3", "T4"];
const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5]; // every nine is par 36

// round, team A, team B, course, start hole, tee time, holes won by A, holes won by B
const PLAN: [number, string, string, string, number, string, number, number][] = [
  [1, "T3", "T2", "EAST", 1, "17:00", 4, 2], [1, "T1", "T4", "WEST", 1, "17:00", 5, 1],
  [2, "T2", "T4", "EAST", 1, "17:00", 4, 3], [2, "T3", "T1", "WEST", 1, "17:00", 2, 4],
  [3, "T4", "T3", "EAST", 1, "17:00", 3, 3], [3, "T1", "T2", "WEST", 1, "17:00", 3, 2],
  [4, "T2", "T3", "EAST", 1, "17:00", 3, 4], [4, "T4", "T1", "WEST", 1, "17:00", 2, 4],
  [5, "T4", "T2", "EAST", 1, "17:00", 2, 5], [5, "T1", "T3", "WEST", 1, "17:00", 3, 3],
  [6, "T3", "T4", "EAST", 1, "17:00", 5, 1], [6, "T2", "T1", "WEST", 1, "17:00", 4, 3],
  [7, "T1", "T4", "EAST", 1, "17:00", 6, 0], [7, "T3", "T2", "WEST", 1, "17:00", 2, 3],
  [8, "T3", "T1", "EAST", 1, "17:00", 4, 2], [8, "T2", "T4", "WEST", 1, "17:00", 2, 2],
  [9, "T1", "T2", "EAST", 1, "17:00", 2, 2], [9, "T4", "T3", "WEST", 1, "17:00", 1, 4],
];

describe("schedule: 4 teams, each pair three times, 2 matches a round, two courses", () => {
  const schedule = buildSchedule({
    teamIds: TEAMS, format: 3, roundDates: roundDates("2027-05-06", "weekly", 9),
    courseIds: ["EAST", "WEST"], courseMode: "split", holes: "front", firstTeeTime: "17:00", teeInterval: 10,
  });

  it("is the schedule the season test plays", () => {
    expect(schedule.map((m) => [m.round, m.teamA, m.teamB, m.courseId, m.startHole, m.teeTime])).toEqual(PLAN.map((p) => p.slice(0, 6)));
  });
  it("has every team once a round and every pair three times", () => {
    expect(schedule).toHaveLength(18);
    for (let r = 1; r <= 9; r++) {
      const round = schedule.filter((m) => m.round === r);
      expect(round).toHaveLength(2);
      expect(new Set(round.flatMap((m) => [m.teamA, m.teamB])).size).toBe(4);
      expect(new Set(round.map((m) => m.date)).size).toBe(1);
    }
    const pairs = new Map<string, number>();
    for (const m of schedule) { const k = [m.teamA, m.teamB].sort().join("-"); pairs.set(k, (pairs.get(k) ?? 0) + 1); }
    expect([...pairs.values()]).toEqual([3, 3, 3, 3, 3, 3]);
    expect(scheduleProblems(TEAMS, schedule)).toEqual([]);
  });
  it("splits each round over both courses, front nine only", () => {
    for (let r = 1; r <= 9; r++) {
      const round = schedule.filter((m) => m.round === r);
      expect(new Set(round.map((m) => m.courseId))).toEqual(new Set(["EAST", "WEST"]));
    }
    expect(new Set(schedule.map((m) => m.startHole))).toEqual(new Set([1]));
    // Nine rounds over two courses can't split evenly; the best possible is
    // 4-5 for three teams and 3-6 for one.
    const spreads = scheduleBalance(TEAMS, schedule).map((l) => Math.abs((l.courses.get("EAST") ?? 0) - (l.courses.get("WEST") ?? 0))).sort();
    expect(spreads).toEqual([1, 1, 1, 3]);
  });
  it("gives each team home (team A) and away (team B) turns", () => {
    for (const t of TEAMS) {
      const home = schedule.filter((m) => m.teamA === t).length;
      expect(home).toBeGreaterThanOrEqual(3);
      expect(home).toBeLessThanOrEqual(6);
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

describe("scramble match play with strokes (round 9: T1 v T2, T2 gets 3)", () => {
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
  aNet: round === 9 && a === "T1" ? 36 : 36 - ha,
  bNet: round === 9 && a === "T1" ? 36 : 36 - hb,
}));

describe("standings and tiebreakers", () => {
  it("ranks the season with hole differential deciding the tie at the top", () => {
    const { lines, unresolved } = computeStandings(TEAMS, results, standingsRules(undefined));
    expect(unresolved).toEqual([]);
    expect(lines.map((l) => [l.teamId, l.rank, l.points, `${l.wins}-${l.losses}-${l.ties}`, l.holesWon, l.holeDifferential, l.decidedBy])).toEqual([
      // T1 and T3 both 12 points. They went 1-1-1 against each other and have
      // the same match record, so hole differential decides it: +12 v +9.
      ["T1", 1, 12, "5-2-2", 32, 12, "hole_differential"],
      ["T3", 2, 12, "5-2-2", 31, 9, null],
      ["T2", 3, 10, "4-3-2", 27, 2, null],
      ["T4", 4, 2, "0-7-2", 15, -23, null],
    ]);
  });
  it("follows the commissioner's tiebreaker order", () => {
    // Points then total holes won: T1 still first, 32 holes to 31.
    const won = computeStandings(TEAMS, results, standingsRules({ tiebreakers: ["points", "holes_won"] })).lines;
    expect(won.slice(0, 2).map((l) => [l.teamId, l.decidedBy])).toEqual([["T1", "holes_won"], ["T3", null]]);
    // Head to head alone can't split them: the commissioner has to decide.
    const h2h = computeStandings(TEAMS, results, standingsRules({ tiebreakers: ["points", "head_to_head"] }));
    expect(h2h.unresolved).toEqual([["T1", "T3"]]);
  });
  it("uses the season's points for a win, halve and loss", () => {
    const { lines } = computeStandings(TEAMS, results, standingsRules({ points: { win: 3, tie: 1, loss: 0 } }));
    expect(lines.find((l) => l.teamId === "T2")?.points).toBe(14); // 4 x 3 + 2
    expect(lines.find((l) => l.teamId === "T4")?.points).toBe(2);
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
  const roundsOf = (team: string): Round[] => PLAN.filter((p) => p[1] === team || p[2] === team).map(([, a, b, , , , ha, hb], i) => {
    const mineA = a === team;
    const won = mineA ? ha : hb, lost = mineA ? hb : ha;
    return {
      matchId: `r${i}`, seasonId: "s", date: "2027-05-06", teamId: team, opponentTeamId: mineA ? b : a,
      result: won > lost ? "W" : won < lost ? "L" : "T",
      holes: PAR.map((par, h) => ({ par, gross: h < won ? par - 1 : par })),
    };
  });
  it("counts team 4's rounds, scoring, birdies and pars", () => {
    expect(statLine(roundsOf("T4"))).toEqual({ matchesPlayed: 9, wins: 0, losses: 7, ties: 2, scoredRounds: 9, averageScore: 34.33, lowestScore: 33, birdies: 15, pars: 66 });
  });
  it("counts team 2's", () => {
    // 27 holes won, one birdie each: 36 - 27/9 = 33.00 a round.
    expect(statLine(roundsOf("T2"))).toMatchObject({ matchesPlayed: 9, wins: 4, losses: 3, ties: 2, averageScore: 33, lowestScore: 31, birdies: 27 });
  });
});

describe("playoffs: seeds, semifinals, championship", () => {
  const { lines } = computeStandings(TEAMS, results, standingsRules(undefined));
  const rows = lines.map((l) => ({ teamId: l.teamId, rank: l.rank, tied: l.tied, matchesPlayed: l.matchesPlayed }));
  const seeding = seedsFromStandings(rows, { total: 18, unfinished: 0 });

  it("seeds 1 to 4 from the final standings", () => {
    expect(seeding.problems).toEqual([]);
    expect(seeding.seeds.map((s) => s.teamId)).toEqual(["T1", "T3", "T2", "T4"]);
  });
  it("waits while regular-season matches are unfinished", () => {
    expect(seedsFromStandings(rows, { total: 18, unfinished: 1 }).problems).toEqual(["1 regular-season match is not final or cancelled yet."]);
  });

  const m = (slot: Slot, a: string, b: string, winner: string | null, ah: number, bh: number): BracketMatchInput =>
    ({ id: slot, slot, teamA: a, teamB: b, status: winner ? "final" : "scheduled", winner, aHolesWon: ah, bHolesWon: bh, margin: null, date: "2027-07-08", teeTime: null });

  it("pairs 1v4 and 2v3 and feeds winners and losers forward", () => {
    const sf = [m("SF1", "T1", "T4", "T4", 4, 5), m("SF2", "T3", "T2", "T2", 2, 4)];
    const view = buildBracket(seeding.seeds, sf);
    expect([view.slots.SF1.top.teamId, view.slots.SF1.bottom.teamId]).toEqual(["T1", "T4"]);
    expect([view.slots.SF2.top.teamId, view.slots.SF2.bottom.teamId]).toEqual(["T3", "T2"]);
    // Higher seed on top: T2 (seed 3) over T4 (seed 4); T1 (seed 1) over T3 (seed 2).
    expect([view.slots.F.top.teamId, view.slots.F.bottom.teamId]).toEqual(["T2", "T4"]);
    expect([view.slots["3P"].top.teamId, view.slots["3P"].bottom.teamId]).toEqual(["T1", "T3"]);
    expect(view.champion).toBeNull();
  });
  it("crowns the champion and places third and fourth", () => {
    const all = [
      m("SF1", "T1", "T4", "T4", 4, 5), m("SF2", "T3", "T2", "T2", 2, 4),
      m("F", "T2", "T4", "T4", 2, 3), m("3P", "T1", "T3", "T1", 4, 2),
    ];
    const view = buildBracket(seeding.seeds, all);
    expect([view.champion, view.runnerUp, view.third, view.fourth]).toEqual(["T4", "T2", "T1", "T3"]);
    expect(view.slots.F.bottom.won).toBe(true);
    expect(view.finish.get("T3")).toBe("fourth_place");
  });
});

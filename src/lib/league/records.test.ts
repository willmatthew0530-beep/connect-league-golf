import { describe, expect, it } from "vitest";
import { allTimeRecords, playerOfWeekCandidates, suggestAward, type AwardContext, type RecMatch, type RecTeam, type RecordsInput } from "./records";
import type { IndividualRound } from "./leaderboards";

const names = { player: (id: string) => id.toUpperCase(), team: (id: string) => `Team ${id}`, season: (id: string) => `Season ${id}` };

// Two seasons; partnership a+b is team t1 in s1 and u1 in s2.
const teams: RecTeam[] = [
  { id: "t1", seasonId: "s1", name: "T1", playerIds: ["a", "b"] },
  { id: "t2", seasonId: "s1", name: "T2", playerIds: ["c", "d"] },
  { id: "u1", seasonId: "s2", name: "U1", playerIds: ["a", "b"] },
  { id: "u2", seasonId: "s2", name: "U2", playerIds: ["c", "e"] },
];

let n = 0;
const m = (seasonId: string, date: string, teamA: string, teamB: string, winner: string | null, aHoles = 3, bHoles = 1, stage: "regular" | "playoff" = "regular", slot: string | null = null): RecMatch => ({
  id: `m${++n}`, seasonId, stage, slot, weekNumber: n, date, teamA, teamB, winner, aHoles, bHoles,
});

const matches: RecMatch[] = [
  m("s1", "2026-05-01", "t1", "t2", "t1"),
  m("s1", "2026-05-08", "t1", "t2", "t1"),
  m("s1", "2026-05-15", "t1", "t2", null, 2, 2),
  m("s1", "2026-09-01", "t1", "t2", "t1", 4, 2, "playoff", "F"),
  m("s2", "2027-05-01", "u1", "u2", "u1"),
  m("s2", "2027-05-08", "u1", "u2", "u1"),
  m("s2", "2027-05-15", "u1", "u2", "u1"),
  m("s2", "2027-09-01", "u2", "u1", "u2", 5, 4, "playoff", "F"),
];

const rounds: IndividualRound[] = [
  { id: "r1", playerId: "a", date: "2026-05-01", courseId: "c", gross: 40, net: null, holes: [{ gross: 3, par: 4 }, { gross: 2, par: 3 }] },
  { id: "r2", playerId: "a", date: "2026-05-08", courseId: "c", gross: 38, net: null, holes: null },
  { id: "r3", playerId: "c", date: "2026-05-01", courseId: "c", gross: 36, net: null, holes: [{ gross: 3, par: 4 }] },
];

const input: RecordsInput = {
  seasons: [{ id: "s1", name: "S1", startDate: "2026-04-01", endDate: "2026-10-01", status: "completed" }, { id: "s2", name: "S2", startDate: "2027-04-01", endDate: "2027-10-01", status: "completed" }],
  teams,
  matches,
  placements: [
    { seasonId: "s1", teamId: "t1", status: "champion" }, { seasonId: "s1", teamId: "t2", status: "runner_up" },
    { seasonId: "s2", teamId: "u2", status: "champion" }, { seasonId: "s2", teamId: "u1", status: "runner_up" },
  ],
  rounds,
  names,
};

const board = (key: string) => allTimeRecords(input).find((b) => b.key === key)!;

describe("allTimeRecords", () => {
  it("counts championships and appearances by player, across partnerships", () => {
    expect(board("championships").entries.map((e) => [e.id, e.value])).toEqual([["a", 1], ["b", 1], ["c", 1], ["e", 1]]);
    const app = board("appearances").entries;
    expect(app.find((e) => e.id === "a")?.value).toBe(2);
    expect(app.find((e) => e.id === "e")?.value).toBe(1);
  });
  it("totals regular-season wins and playoff wins separately", () => {
    expect(board("regular_wins").entries[0]).toMatchObject({ id: "a", value: 5 });
    expect(board("playoff_wins").entries.map((e) => e.id).sort()).toEqual(["a", "b", "c", "e"]);
  });
  it("finds the longest streak across seasons; a halve breaks it", () => {
    // a: W W T W(F) | W W W L(F) -> 4 in a row from the s1 final through s2 week 3
    expect(board("win_streak").entries[0]).toMatchObject({ id: "a", value: 4 });
  });
  it("uses individual rounds only for scoring records", () => {
    expect(board("birdies").entries.map((e) => [e.id, e.value])).toEqual([["a", 2], ["c", 1]]);
    expect(board("low_round").entries[0]).toMatchObject({ id: "c", value: 36 });
    // a has 2 rounds, c has 1: the minimum is 1, so both qualify.
    expect(board("scoring_average").entries.map((e) => e.id)).toEqual(["c", "a"]);
  });
  it("ranks team seasons by win %, then hole differential", () => {
    expect(board("team_season").entries[0]).toMatchObject({ id: "u1", value: 100 });
    expect(board("team_season").entries[1].id).toBe("t1");
  });
  it("requires a minimum number of matches for win %", () => {
    expect(board("win_pct").minimum).toBe(4);
    expect(board("win_pct").entries.every((e) => e.id !== "d" || e.value >= 0)).toBe(true);
  });
});

describe("suggestAward", () => {
  const ctx: AwardContext = {
    season: { startDate: "2026-04-01", endDate: "2026-10-01" },
    teams: teams.filter((t) => t.seasonId === "s1"),
    standings: [
      { teamId: "t1", rank: 1, wins: 2, losses: 0, ties: 1, points: 5, holeDifferential: 4 },
      { teamId: "t2", rank: 2, wins: 0, losses: 2, ties: 1, points: 1, holeDifferential: -4 },
    ],
    matches: matches.filter((x) => x.seasonId === "s1"),
    placements: input.placements.filter((p) => p.seasonId === "s1"),
    rounds,
    handicaps: new Map([
      ["a", [{ index: 12, date: "2026-03-01" }, { index: 9.5, date: "2026-07-01" }]],
      ["c", [{ index: 5, date: "2026-03-01" }, { index: 5.4, date: "2026-07-01" }]],
    ]),
    potwCounts: new Map([["b", 2]]),
    names,
  };
  it("suggests the regular-season leader for Best Team", () => {
    expect(suggestAward("regular_season_leader", ctx).suggestions[0]).toMatchObject({ id: "t1", kind: "team" });
  });
  it("suggests most improved and lowest handicap from the index history", () => {
    expect(suggestAward("most_improved", ctx).suggestions).toEqual([expect.objectContaining({ id: "a", display: "−2.5" })]);
    expect(suggestAward("lowest_handicap", ctx).suggestions[0]).toMatchObject({ id: "c", display: "5.4" });
  });
  it("breaks MVP ties with Player of the Week picks", () => {
    expect(suggestAward("mvp", ctx).suggestions[0].id).toBe("b");
  });
  it("needs 3 rounds for most consistent", () => {
    expect(suggestAward("most_consistent", ctx).suggestions).toEqual([]);
  });
  it("offers nothing for a manual award", () => {
    expect(suggestAward("manual", ctx).suggestions).toEqual([]);
  });
});

describe("playerOfWeekCandidates", () => {
  it("ranks winners by margin and individual play", () => {
    const week = [m("s1", "2026-05-01", "t1", "t2", "t1", 5, 1)];
    const c = playerOfWeekCandidates(week, teams, rounds, names);
    // a: win 3 + margin 4 + 2 birdies + low round? (c shot 36, the low) -> 9; b: 7; c: 0 + 1 birdie + 2 = 3
    expect(c[0]).toMatchObject({ playerId: "a", score: 9 });
    expect(c[1]).toMatchObject({ playerId: "b", score: 7 });
    expect(c.find((x) => x.playerId === "c")).toMatchObject({ score: 3 });
    expect(c.find((x) => x.playerId === "c")?.reasons).toContain("Low individual round of the week");
  });
});

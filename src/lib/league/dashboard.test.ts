import { describe, expect, it } from "vitest";
import {
  formatMatchDate,
  formatTeeTime,
  leagueLeaders,
  leagueToday,
  nextMatch,
  pickCurrentSeason,
  playersOfTheWeek,
  recentResults,
  seasonProgress,
  sortStandings,
  upcomingMatches,
} from "./dashboard";
import type { MatchSummary, PlayerSeasonStats, Season, StandingRow, Team } from "./types";

// Test fixtures only.
const team = (id: string, name: string): Team => ({
  id,
  name,
  slug: id,
  logoUrl: null,
  players: [
    { id: `${id}-1`, firstName: "A", lastName: id },
    { id: `${id}-2`, firstName: "B", lastName: id },
  ],
});
const T1 = team("t1", "Alpha");
const T2 = team("t2", "Bravo");
const T3 = team("t3", "Charlie");
const T4 = team("t4", "Delta");

let n = 0;
const match = (over: Partial<MatchSummary>): MatchSummary => ({
  id: `m${++n}`,
  seasonId: "s1",
  stage: "regular",
  weekNumber: 1,
  playoffRound: null,
  date: "2027-05-06",
  teeTime: "17:00:00",
  courseName: "Course",
  courseId: "c1",
  startHole: 1,
  finishHole: 9,
  teeId: null,
  status: "scheduled",
  teamA: T1,
  teamB: T2,
  winnerTeamId: null,
  teamAHolesWon: null,
  teamBHolesWon: null,
  margin: null,
  ...over,
});

const season = (id: string, status: Season["status"], start: string): Season => ({
  id,
  name: id,
  startDate: start,
  endDate: start,
  status,
});

describe("pickCurrentSeason", () => {
  it("prefers the running season", () => {
    expect(pickCurrentSeason([season("old", "completed", "2026-05-01"), season("now", "active", "2027-05-01")])?.id).toBe("now");
  });
  it("then the next upcoming season", () => {
    expect(
      pickCurrentSeason([season("old", "completed", "2026-05-01"), season("later", "draft", "2028-05-01"), season("next", "scheduled", "2027-05-01")])?.id,
    ).toBe("next");
  });
  it("then the most recent season", () => {
    expect(pickCurrentSeason([season("a", "completed", "2025-05-01"), season("b", "completed", "2026-05-01")])?.id).toBe("b");
  });
  it("returns null with no seasons", () => {
    expect(pickCurrentSeason([])).toBeNull();
  });
});

describe("seasonProgress", () => {
  it("is zero for an empty schedule", () => {
    expect(seasonProgress([])).toEqual({ totalWeeks: 0, completedWeeks: 0, totalMatches: 0, finalMatches: 0, percent: 0 });
  });
  it("counts completed weeks and final matches, ignoring cancelled ones", () => {
    const p = seasonProgress([
      match({ weekNumber: 1, status: "final" }),
      match({ weekNumber: 1, status: "cancelled" }),
      match({ weekNumber: 2, status: "final" }),
      match({ weekNumber: 2, status: "scheduled" }),
      match({ weekNumber: 3, status: "scheduled", stage: "regular" }),
      match({ weekNumber: 4, stage: "playoff", playoffRound: 1, status: "final" }),
    ]);
    expect(p).toEqual({ totalWeeks: 3, completedWeeks: 1, totalMatches: 4, finalMatches: 2, percent: 50 });
  });
});

describe("upcoming and next match", () => {
  const ms = [
    match({ id: "past", date: "2027-05-01" }),
    match({ id: "later", date: "2027-05-20" }),
    match({ id: "soon", date: "2027-05-13", teamA: T3, teamB: T4 }),
    match({ id: "done", date: "2027-05-14", status: "final" }),
    match({ id: "today", date: "2027-05-10", teeTime: "18:00:00" }),
  ];
  it("lists open matches from today, soonest first", () => {
    expect(upcomingMatches(ms, "2027-05-10").map((m) => m.id)).toEqual(["today", "soon", "later"]);
  });
  it("finds the next match for a team", () => {
    expect(nextMatch(ms, "2027-05-11", "t1")?.id).toBe("later");
    expect(nextMatch(ms, "2027-05-11", "t3")?.id).toBe("soon");
    expect(nextMatch(ms, "2027-06-01")).toBeNull();
  });
});

describe("recentResults", () => {
  it("returns final matches, newest first", () => {
    const ms = [
      match({ id: "a", date: "2027-05-06", status: "final" }),
      match({ id: "b", date: "2027-05-13", status: "final" }),
      match({ id: "c", date: "2027-05-20", status: "scheduled" }),
    ];
    expect(recentResults(ms).map((m) => m.id)).toEqual(["b", "a"]);
  });
});

describe("playersOfTheWeek", () => {
  it("picks the biggest winning margin from the latest completed week", () => {
    const ms = [
      match({ weekNumber: 1, status: "final", teamA: T1, teamB: T2, winnerTeamId: "t1", teamAHolesWon: 5, teamBHolesWon: 1 }),
      match({ weekNumber: 2, status: "final", teamA: T1, teamB: T3, winnerTeamId: "t3", teamAHolesWon: 2, teamBHolesWon: 4 }),
      match({ weekNumber: 2, status: "final", teamA: T2, teamB: T4, winnerTeamId: "t2", teamAHolesWon: 6, teamBHolesWon: 1 }),
      match({ weekNumber: 3, status: "scheduled", teamA: T1, teamB: T4 }),
    ];
    const pow = playersOfTheWeek(ms, [T1, T2, T3, T4]);
    expect(pow?.weekNumber).toBe(2);
    expect(pow?.team.id).toBe("t2");
    expect(pow?.holesUp).toBe(5);
  });
  it("is null when no week is complete", () => {
    expect(playersOfTheWeek([match({ status: "scheduled" })], [T1, T2])).toBeNull();
  });
  it("is null when the latest complete week had only halved matches", () => {
    expect(playersOfTheWeek([match({ status: "final", teamAHolesWon: 3, teamBHolesWon: 3 })], [T1, T2])).toBeNull();
  });
});

describe("leagueLeaders", () => {
  const row = (t: Team, mp: number, pts: number, diff: number): StandingRow => ({
    team: t, matchesPlayed: mp, wins: 0, losses: 0, ties: 0, points: pts, differential: diff, holesWon: 0, rank: null, seed: null,
  });
  const stat = (playerId: string, rounds: number, avg: number | null, birdies: number): PlayerSeasonStats => ({
    playerId, seasonId: "s1", roundsPlayed: rounds, averageScore: avg, lowestScore: null, birdies, pars: 0, wins: 0, losses: 0, ties: 0,
  });
  const names = new Map([["p1", "Pat"], ["p2", "Sam"]]);

  it("is empty before anything is played", () => {
    expect(leagueLeaders([row(T1, 0, 0, 0)], [stat("p1", 0, null, 0)], names)).toEqual([]);
  });
  it("finds leaders in each category", () => {
    const leaders = leagueLeaders(
      [row(T1, 2, 4, 3), row(T2, 2, 4, 6), row(T3, 2, 2, -1)],
      [stat("p1", 2, 34.5, 3), stat("p2", 2, 33, 5)],
      names,
    );
    expect(leaders.map((l) => [l.label, l.name, l.value])).toEqual([
      ["Most points", "Bravo", "4"],
      ["Best hole differential", "Bravo", "+6"],
      ["Lowest scoring average", "Sam", "33"],
      ["Most birdies", "Sam", "5"],
    ]);
  });
});

describe("sortStandings", () => {
  it("uses rank first, then points, differential and name", () => {
    const r = (t: Team, rank: number | null, pts: number, diff: number): StandingRow => ({
      team: t, matchesPlayed: 0, wins: 0, losses: 0, ties: 0, points: pts, differential: diff, holesWon: 0, rank, seed: null,
    });
    expect(sortStandings([r(T1, null, 0, 0), r(T2, null, 2, 0), r(T3, null, 2, 3), r(T4, null, 0, 0)]).map((x) => x.team.name)).toEqual([
      "Charlie", "Bravo", "Alpha", "Delta",
    ]);
    expect(sortStandings([r(T1, 2, 9, 9), r(T2, 1, 0, 0)]).map((x) => x.team.name)).toEqual(["Bravo", "Alpha"]);
  });
});

describe("formatting", () => {
  it("formats dates without shifting the day", () => {
    expect(formatMatchDate("2027-05-06")).toBe("Thu, May 6");
  });
  it("formats tee times", () => {
    expect(formatTeeTime("17:30:00")).toMatch(/5:30/);
    expect(formatTeeTime(null)).toBeNull();
  });
  it("gives today's date in Toronto", () => {
    expect(leagueToday(new Date("2027-05-07T02:00:00Z"))).toBe("2027-05-06");
  });
});

import { quarterfinalPairs } from "./dashboard";
describe("quarterfinalPairs", () => {
  it("pairs 1v8, 4v5, 2v7, 3v6 in bracket order", () => {
    const pairs = quarterfinalPairs(["a", "b", "c", "d", "e", "f", "g", "h"]);
    expect(pairs.map(([x, y]) => `${x.seed}${x.team}-${y.seed}${y.team}`)).toEqual(["1a-8h", "4d-5e", "2b-7g", "3c-6f"]);
  });
  it("needs eight teams", () => {
    expect(quarterfinalPairs(["a", "b"])).toEqual([]);
  });
});

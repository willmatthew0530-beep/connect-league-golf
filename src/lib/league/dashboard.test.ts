import { individualLeaderboards } from "./leaderboards";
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
  upcomingMatches,
} from "./dashboard";
import type { MatchSummary, Season, StandingRow, Team } from "./types";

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
  bracketSlot: null,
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
  const row = (t: Team, mp: number, pts: number, diff: number, rank: number): StandingRow => ({
    team: t, matchesPlayed: mp, wins: 0, losses: 0, ties: 0, points: pts, holesWon: 0, holesLost: 0, holeDifferential: diff,
    matchDifferential: 0, netAverage: null, rank, tied: false, decidedBy: null,
  });
  const names = new Map([["p1", "Pat"], ["p2", "Sam"]]);

  it("is empty before anything is played", () => {
    expect(leagueLeaders([row(T1, 0, 0, 0, 1)], individualLeaderboards([], (id) => id), names)).toEqual([]);
  });
  it("takes team leaders from standings and individual leaders only from individual scores", () => {
    const boards = individualLeaderboards(
      [
        { id: "r1", playerId: "p1", date: "2027-05-06", courseId: "c", gross: 40, net: null, holes: null },
        { id: "r2", playerId: "p2", date: "2027-05-06", courseId: "c", gross: 38, net: null, holes: [{ gross: 3, par: 4 }] },
      ],
      (id) => id,
    );
    const leaders = leagueLeaders([row(T2, 2, 4, 3, 1), row(T1, 2, 4, 6, 2), row(T3, 2, 2, -1, 3)], boards, names);
    expect(leaders.map((l) => [l.label, l.name, l.value, l.basis])).toEqual([
      ["Most points", "Bravo", "4", "team"],
      ["Best hole differential", "Alpha", "+6", "team"],
      ["Lowest individual average", "Sam", "38", "individual"],
      ["Most individual birdies", "Sam", "1", "individual"],
    ]);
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


import { currentMatch, matchPhase } from "./dashboard";
describe("match phase", () => {
  const m = (status: string, date: string, id = "m", a = "A", b = "B") =>
    ({ id, status, date, weekNumber: 1, teamA: { id: a }, teamB: { id: b } }) as unknown as Parameters<typeof currentMatch>[0][number];
  it("opens scoring on match day, not before", () => {
    expect(matchPhase(m("scheduled", "2027-06-10"), "2027-06-09")).toBe("upcoming");
    expect(matchPhase(m("scheduled", "2027-06-10"), "2027-06-10")).toBe("ready");
    expect(matchPhase(m("scheduled", "2027-06-10"), "2027-06-12")).toBe("ready");
    expect(matchPhase(m("scheduled", "2027-06-10"), "2027-06-10", 2)).toBe("live");
    expect(matchPhase(m("in_progress", "2027-06-10"), "2027-06-10")).toBe("live");
    expect(matchPhase(m("submitted", "2027-06-10"), "2027-06-11")).toBe("live");
    expect(matchPhase(m("final", "2027-06-10"), "2027-06-11")).toBe("final");
    expect(matchPhase(m("postponed", "2027-06-10"), "2027-06-10")).toBe("off");
  });
  it("finds the team's match to play now", () => {
    const list = [m("final", "2027-06-03", "w5"), m("scheduled", "2027-06-10", "w6"), m("scheduled", "2027-06-17", "w7")];
    expect(currentMatch(list, "2027-06-09", "A")).toBeNull();
    expect(currentMatch(list, "2027-06-10", "A")?.id).toBe("w6");
    expect(currentMatch(list, "2027-06-10", "C")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { addMinutes, buildSchedule, roundDates, roundRobin, roundsNeeded, scheduleBalance, scheduleProblems, type ScheduleOptions } from "./schedule";

const TEAMS = ["A", "B", "C", "D", "E", "F", "G", "H"];

function base(overrides: Partial<ScheduleOptions> = {}): ScheduleOptions {
  return {
    teamIds: TEAMS,
    format: "single",
    roundDates: roundDates("2027-05-06", "weekly", 14),
    courseIds: ["north", "south"],
    courseMode: "split",
    holes: "front",
    firstTeeTime: "17:00",
    teeInterval: 10,
    ...overrides,
  };
}

describe("roundRobin", () => {
  it("gives 8 teams 7 rounds of 4 matches, each pair meeting once", () => {
    const rounds = roundRobin(TEAMS, "single");
    expect(rounds).toHaveLength(7);
    expect(rounds.every((r) => r.length === 4)).toBe(true);
    const pairs = rounds.flat().map(([a, b]) => [a, b].sort().join("-"));
    expect(new Set(pairs).size).toBe(28);
  });

  it("never books a team twice in a round", () => {
    for (const round of roundRobin(TEAMS, "double")) {
      const teams = round.flat();
      expect(new Set(teams).size).toBe(teams.length);
    }
  });

  it("double round robin: 14 rounds, every pair twice with sides swapped, rematches a full cycle apart", () => {
    const rounds = roundRobin(TEAMS, "double");
    expect(rounds).toHaveLength(14);
    for (let r = 0; r < 7; r++) {
      expect(rounds[r + 7]).toEqual(rounds[r].map(([a, b]) => [b, a]));
    }
  });

  it("balances which side a team is listed on", () => {
    const counts = new Map<string, number>();
    for (const [a] of roundRobin(TEAMS, "single").flat()) counts.set(a, (counts.get(a) ?? 0) + 1);
    for (const t of TEAMS) expect(Math.abs((counts.get(t) ?? 0) - 3.5)).toBeLessThanOrEqual(1.5);
  });

  it("handles an odd number of teams with a bye each round", () => {
    const rounds = roundRobin(["A", "B", "C", "D", "E"], "single");
    expect(rounds).toHaveLength(5);
    expect(rounds.every((r) => r.length === 2)).toBe(true);
    expect(new Set(rounds.flat().map(([a, b]) => [a, b].sort().join("-"))).size).toBe(10);
  });

  it("rejects duplicate teams", () => {
    expect(() => roundRobin(["A", "A"], "single")).toThrow();
  });
});

describe("four teams, each pair meeting several times", () => {
  const FOUR = ["A", "B", "C", "D"];
  it("repeats the cycle with sides swapped every other pass", () => {
    const rounds = roundRobin(FOUR, 3);
    expect(rounds).toHaveLength(9);
    expect(rounds.every((r) => r.length === 2)).toBe(true);
    for (let r = 0; r < 3; r++) {
      expect(rounds[r + 3]).toEqual(rounds[r].map(([a, b]) => [b, a]));
      expect(rounds[r + 6]).toEqual(rounds[r]);
    }
  });
  it("needs 3 rounds per meeting and accepts 1 to 4 meetings", () => {
    expect([1, 2, 3, 4].map((n) => roundsNeeded(4, n))).toEqual([3, 6, 9, 12]);
    expect(() => roundsNeeded(4, 5)).toThrow();
    expect(() => roundsNeeded(4, 0)).toThrow();
  });
  it("splits every round over both courses and keeps each team as even as nine rounds allow", () => {
    const s = buildSchedule(base({ teamIds: FOUR, format: 3, roundDates: roundDates("2027-05-06", "weekly", 9) }));
    expect(s).toHaveLength(18);
    expect(scheduleProblems(FOUR, s)).toEqual([]);
    for (let r = 1; r <= 9; r++) expect(new Set(s.filter((m) => m.round === r).map((m) => m.courseId)).size).toBe(2);
    const spreads = scheduleBalance(FOUR, s).map((l) => Math.abs((l.courses.get("north") ?? 0) - (l.courses.get("south") ?? 0))).sort();
    expect(spreads).toEqual([1, 1, 1, 3]);
    // One match per course, so everyone tees off at the first time.
    expect(new Set(s.map((m) => m.teeTime))).toEqual(new Set(["17:00"]));
  });
  it("balances twelve rounds exactly", () => {
    const s = buildSchedule(base({ teamIds: FOUR, format: 4, roundDates: roundDates("2027-05-06", "weekly", 12) }));
    for (const line of scheduleBalance(FOUR, s)) expect([line.courses.get("north"), line.courses.get("south")]).toEqual([6, 6]);
  });
});

describe("roundsNeeded", () => {
  it("matches the league's reference numbers", () => {
    expect(roundsNeeded(8, "single")).toBe(7);
    expect(roundsNeeded(8, "double")).toBe(14);
    expect(roundsNeeded(5, "single")).toBe(5);
    expect(roundsNeeded(1, "single")).toBe(0);
  });
});

describe("roundDates", () => {
  it("steps weekly or every second week, across month ends", () => {
    expect(roundDates("2027-05-27", "weekly", 3)).toEqual(["2027-05-27", "2027-06-03", "2027-06-10"]);
    expect(roundDates("2027-05-27", "biweekly", 3)).toEqual(["2027-05-27", "2027-06-10", "2027-06-24"]);
  });
});

describe("buildSchedule", () => {
  it("schedules 28 matches on 7 dates with no conflicts", () => {
    const s = buildSchedule(base());
    expect(s).toHaveLength(28);
    expect(new Set(s.map((m) => m.date)).size).toBe(7);
    expect(scheduleProblems(TEAMS, s)).toEqual([]);
  });

  it("splitting rounds balances both courses for every team (within one)", () => {
    const s = buildSchedule(base());
    for (const line of scheduleBalance(TEAMS, s)) {
      const north = line.courses.get("north") ?? 0;
      const south = line.courses.get("south") ?? 0;
      expect(north + south).toBe(7);
      expect(Math.abs(north - south)).toBeLessThanOrEqual(1);
    }
    // Each round uses both courses equally.
    for (let r = 1; r <= 7; r++) {
      expect(s.filter((m) => m.round === r && m.courseId === "north")).toHaveLength(2);
    }
  });

  it("alternating rounds puts a whole round on one course and still balances", () => {
    const s = buildSchedule(base({ courseMode: "alternate", format: "double" }));
    expect(s).toHaveLength(56);
    expect(new Set(s.filter((m) => m.round === 1).map((m) => m.courseId))).toEqual(new Set(["north"]));
    expect(new Set(s.filter((m) => m.round === 2).map((m) => m.courseId))).toEqual(new Set(["south"]));
    for (const line of scheduleBalance(TEAMS, s)) {
      expect(line.courses.get("north")).toBe(7);
      expect(line.courses.get("south")).toBe(7);
      expect([...line.opponents.values()].every((n) => n === 2)).toBe(true);
    }
  });

  it("gives each course its own tee sheet and never repeats a tee time", () => {
    const s = buildSchedule(base());
    const keys = s.map((m) => `${m.date}|${m.courseId}|${m.teeTime}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(s.filter((m) => m.round === 1).map((m) => m.teeTime))).toEqual(new Set(["17:00", "17:10"]));
  });

  it("rotates tee-time order so no team always goes first", () => {
    const s = buildSchedule(base({ courseIds: ["north"] }));
    const avg = TEAMS.map((t) => {
      const mine = s.filter((m) => m.teamA === t || m.teamB === t);
      return mine.reduce((sum, m) => sum + (Number(m.teeTime.slice(3)) / 10), 0) / mine.length;
    });
    expect(Math.max(...avg) - Math.min(...avg)).toBeLessThan(1);
  });

  it("applies the holes rule", () => {
    expect(new Set(buildSchedule(base({ holes: "back" })).map((m) => m.startHole))).toEqual(new Set([10]));
    const alt = buildSchedule(base({ holes: "alternate" }));
    expect(alt.filter((m) => m.round === 1).every((m) => m.startHole === 1)).toBe(true);
    expect(alt.filter((m) => m.round === 2).every((m) => m.startHole === 10)).toBe(true);
    expect(new Set(buildSchedule(base({ holes: 5 })).map((m) => m.startHole))).toEqual(new Set([5]));
    expect(() => buildSchedule(base({ holes: 19 }))).toThrow(/between 1 and 18/);
  });

  it("refuses too few or repeated dates", () => {
    expect(() => buildSchedule(base({ roundDates: roundDates("2027-05-06", "weekly", 6) }))).toThrow(/needs 7 match dates/);
    expect(() => buildSchedule(base({ roundDates: Array(7).fill("2027-05-06") }))).toThrow(/own date/);
  });
});

describe("scheduleProblems", () => {
  it("finds double bookings and unequal counts", () => {
    const problems = scheduleProblems(["A", "B", "C"], [
      { round: 1, date: "2027-05-06", teamA: "A", teamB: "B" },
      { round: 1, date: "2027-05-06", teamA: "A", teamB: "C" },
    ]);
    expect(problems.some((p) => p.includes("two matches in round 1"))).toBe(true);
    expect(problems.some((p) => p.includes("two matches on 2027-05-06"))).toBe(true);
    expect(problems.some((p) => p.includes("between 1 and 2"))).toBe(true);
  });
});

it("addMinutes wraps past the hour", () => {
  expect(addMinutes("17:50", 20)).toBe("18:10");
});

import { describe, expect, it } from "vitest";
import { buildBracket, roundScheduleProblems, schedulingOrder, seedsFromStandings, type BracketMatchInput, type Slot } from "./playoffs";

const teams = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"];
const seeds = teams.map((teamId, i) => ({ seed: i + 1, teamId }));
const rows = teams.map((teamId, i) => ({ teamId, rank: i + 1, tied: false, matchesPlayed: 7 }));

function match(slot: Slot, a: string, b: string, winner: string | null = null, holes: [number, number] = [0, 0]): BracketMatchInput {
  return {
    id: slot, slot, teamA: a, teamB: b, status: winner ? "final" : "scheduled", winner,
    aHolesWon: winner ? holes[0] : null, bHolesWon: winner ? holes[1] : null, margin: winner ? `${Math.abs(holes[0] - holes[1])} UP` : null,
    date: "2027-09-09", teeTime: "17:00:00",
  };
}

describe("seedsFromStandings", () => {
  it("seeds teams in standings order", () => {
    const s = seedsFromStandings(rows, { total: 28, unfinished: 0 });
    expect(s.problems).toEqual([]);
    expect(s.seeds[0]).toEqual({ seed: 1, teamId: "t1" });
    expect(s.seeds[7]).toEqual({ seed: 8, teamId: "t8" });
  });
  it("won't confirm while matches are unfinished, ties are unsettled or teams are missing", () => {
    expect(seedsFromStandings(rows, { total: 28, unfinished: 2 }).problems[0]).toMatch(/2 regular-season matches/);
    expect(seedsFromStandings(rows.map((r, i) => (i < 2 ? { ...r, tied: true } : r)), { total: 28, unfinished: 0 }).problems[0]).toMatch(/tied/);
    expect(seedsFromStandings(rows.slice(0, 6), { total: 28, unfinished: 0 }).problems[0]).toMatch(/exactly 8/);
    expect(seedsFromStandings(rows, { total: 0, unfinished: 0 }).problems[0]).toMatch(/No regular-season/);
  });
});

describe("schedulingOrder", () => {
  it("lets the match with the best seed pick tee times first", () => {
    const order = schedulingOrder([
      { slot: "QF1" as Slot, seeds: [1, 8] as [number, number] },
      { slot: "QF2" as Slot, seeds: [4, 5] as [number, number] },
      { slot: "QF3" as Slot, seeds: [2, 7] as [number, number] },
      { slot: "QF4" as Slot, seeds: [3, 6] as [number, number] },
    ]);
    expect(order.map((o) => o.slot)).toEqual(["QF1", "QF3", "QF4", "QF2"]);
  });
});

describe("buildBracket", () => {
  it("pairs the quarterfinals 1v8, 4v5, 2v7, 3v6 before any match exists", () => {
    const b = buildBracket(seeds, []);
    expect([b.slots.QF1.top.seed, b.slots.QF1.bottom.seed]).toEqual([1, 8]);
    expect([b.slots.QF2.top.seed, b.slots.QF2.bottom.seed]).toEqual([4, 5]);
    expect([b.slots.QF3.top.seed, b.slots.QF3.bottom.seed]).toEqual([2, 7]);
    expect([b.slots.QF4.top.seed, b.slots.QF4.bottom.seed]).toEqual([3, 6]);
    expect(b.slots.SF1.top.teamId).toBeNull();
    expect(b.slots.SF1.top.placeholder).toBe("Winner of QF1");
    expect(b.slots["3P"].bottom.placeholder).toBe("Loser of SF2");
    expect(b.champion).toBeNull();
  });

  it("advances winners according to the bracket and puts the higher seed on top", () => {
    const b = buildBracket(seeds, [match("QF1", "t1", "t8", "t8", [3, 4]), match("QF2", "t4", "t5", "t4", [5, 2])]);
    expect(b.slots.QF1.bottom).toMatchObject({ teamId: "t8", won: true, holesWon: 4 });
    expect(b.slots.QF1.top).toMatchObject({ teamId: "t1", lost: true });
    // SF1: winner of QF1 (seed 8) v winner of QF2 (seed 4). Seed 4 shows on top.
    expect([b.slots.SF1.top.teamId, b.slots.SF1.bottom.teamId]).toEqual(["t4", "t8"]);
    expect(b.slots.SF2.top.teamId).toBeNull();
    expect(b.finish.get("t1")).toBe("eliminated_qf");
  });

  it("sends semifinal winners to the championship and losers to the third-place match, and names the champion", () => {
    const ms = [
      match("QF1", "t1", "t8", "t1", [4, 2]), match("QF2", "t4", "t5", "t5", [2, 3]),
      match("QF3", "t2", "t7", "t2", [3, 1]), match("QF4", "t3", "t6", "t3", [5, 2]),
      match("SF1", "t1", "t5", "t1", [3, 2]), match("SF2", "t2", "t3", "t3", [1, 2]),
    ];
    const before = buildBracket(seeds, ms);
    expect([before.slots.F.top.teamId, before.slots.F.bottom.teamId]).toEqual(["t1", "t3"]);
    expect([before.slots["3P"].top.teamId, before.slots["3P"].bottom.teamId]).toEqual(["t2", "t5"]);

    const after = buildBracket(seeds, [...ms, match("F", "t1", "t3", "t3", [2, 3]), match("3P", "t2", "t5", "t5", [1, 2])]);
    expect(after.champion).toBe("t3");
    expect(after.runnerUp).toBe("t1");
    expect(after.third).toBe("t5");
    expect(after.fourth).toBe("t2");
    expect(after.finish.get("t3")).toBe("champion");
    expect(after.finish.get("t2")).toBe("fourth_place");
  });

  it("uses the teams of a created match even if it was entered with the lower seed as team A", () => {
    const b = buildBracket(seeds, [match("QF1", "t8", "t1")]);
    expect(b.slots.QF1.top.teamId).toBe("t1");
    expect(b.slots.QF1.matchId).toBe("QF1");
  });
});

describe("roundScheduleProblems", () => {
  it("needs a date, course, nine and enough distinct tee times", () => {
    expect(roundScheduleProblems(1, { date: "2027-09-09", courseId: "c", startHole: 1, teeTimes: ["17:00", "17:10", "17:20", "17:30"] })).toEqual([]);
    const p = roundScheduleProblems(1, { date: "", courseId: "", startHole: 5, teeTimes: ["17:00", "17:00"] });
    expect(p).toHaveLength(5);
  });
  it("keeps rounds in order", () => {
    expect(roundScheduleProblems(2, { date: "2027-09-09", courseId: "c", startHole: 10, teeTimes: ["17:00", "17:10"] }, "2027-09-09")[0]).toMatch(/after the Quarterfinals/);
  });
});

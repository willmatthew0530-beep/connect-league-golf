import { describe, expect, it } from "vitest";
import { buildBracket, roundScheduleProblems, schedulingOrder, seedsFromStandings, type BracketMatchInput, type Slot } from "./playoffs";

const teams = ["t1", "t2", "t3", "t4"];
const seeds = teams.map((teamId, i) => ({ seed: i + 1, teamId }));
const rows = teams.map((teamId, i) => ({ teamId, rank: i + 1, tied: false, matchesPlayed: 9 }));

function match(slot: Slot, a: string, b: string, winner: string | null = null, holes: [number, number] = [0, 0]): BracketMatchInput {
  return {
    id: slot, slot, teamA: a, teamB: b, status: winner ? "final" : "scheduled", winner,
    aHolesWon: winner ? holes[0] : null, bHolesWon: winner ? holes[1] : null, margin: winner ? `${Math.abs(holes[0] - holes[1])} UP` : null,
    date: "2027-09-09", teeTime: "17:00:00",
  };
}

describe("seedsFromStandings", () => {
  it("seeds teams in standings order", () => {
    const s = seedsFromStandings(rows, { total: 18, unfinished: 0 });
    expect(s.problems).toEqual([]);
    expect(s.seeds[0]).toEqual({ seed: 1, teamId: "t1" });
    expect(s.seeds[3]).toEqual({ seed: 4, teamId: "t4" });
  });
  it("won't confirm while matches are unfinished, ties are unsettled or teams are missing", () => {
    expect(seedsFromStandings(rows, { total: 18, unfinished: 2 }).problems[0]).toMatch(/2 regular-season matches/);
    expect(seedsFromStandings(rows.map((r, i) => (i < 2 ? { ...r, tied: true } : r)), { total: 18, unfinished: 0 }).problems[0]).toMatch(/tied/);
    expect(seedsFromStandings(rows.slice(0, 3), { total: 18, unfinished: 0 }).problems[0]).toMatch(/exactly 4/);
    expect(seedsFromStandings(rows, { total: 0, unfinished: 0 }).problems[0]).toMatch(/No regular-season/);
  });
});

describe("schedulingOrder", () => {
  it("lets the match with the best seed pick tee times first", () => {
    const order = schedulingOrder([
      { slot: "SF2" as Slot, seeds: [2, 3] as [number, number] },
      { slot: "SF1" as Slot, seeds: [1, 4] as [number, number] },
    ]);
    expect(order.map((o) => o.slot)).toEqual(["SF1", "SF2"]);
  });
});

describe("buildBracket", () => {
  it("pairs the semifinals 1v4 and 2v3 before any match exists", () => {
    const b = buildBracket(seeds, []);
    expect([b.slots.SF1.top.seed, b.slots.SF1.bottom.seed]).toEqual([1, 4]);
    expect([b.slots.SF2.top.seed, b.slots.SF2.bottom.seed]).toEqual([2, 3]);
    expect(b.slots.F.top.teamId).toBeNull();
    expect(b.slots.F.top.placeholder).toBe("Winner of SF1");
    expect(b.slots["3P"].bottom.placeholder).toBe("Loser of SF2");
    expect(b.champion).toBeNull();
  });

  it("marks winners and losers and puts the higher seed on top", () => {
    const b = buildBracket(seeds, [match("SF1", "t1", "t4", "t4", [3, 4])]);
    expect(b.slots.SF1.bottom).toMatchObject({ teamId: "t4", won: true, holesWon: 4 });
    expect(b.slots.SF1.top).toMatchObject({ teamId: "t1", lost: true });
    expect(b.slots.F.top.teamId).toBe("t4");
    expect(b.slots["3P"].top.teamId).toBe("t1");
    expect(b.slots.F.bottom.teamId).toBeNull();
    expect(b.finish.get("t4")).toBe("alive");
  });

  it("sends semifinal winners to the championship and losers to the third-place match, and names the champion", () => {
    const ms = [match("SF1", "t1", "t4", "t1", [3, 2]), match("SF2", "t2", "t3", "t3", [1, 2])];
    const before = buildBracket(seeds, ms);
    // Higher seed on top: t1 (seed 1) over t3 (seed 3); t2 (seed 2) over t4.
    expect([before.slots.F.top.teamId, before.slots.F.bottom.teamId]).toEqual(["t1", "t3"]);
    expect([before.slots["3P"].top.teamId, before.slots["3P"].bottom.teamId]).toEqual(["t2", "t4"]);

    const after = buildBracket(seeds, [...ms, match("F", "t1", "t3", "t3", [2, 3]), match("3P", "t2", "t4", "t4", [1, 2])]);
    expect(after.champion).toBe("t3");
    expect(after.runnerUp).toBe("t1");
    expect(after.third).toBe("t4");
    expect(after.fourth).toBe("t2");
    expect(after.finish.get("t3")).toBe("champion");
    expect(after.finish.get("t2")).toBe("fourth_place");
  });

  it("uses the teams of a created match even if it was entered with the lower seed as team A", () => {
    const b = buildBracket(seeds, [match("SF1", "t4", "t1")]);
    expect(b.slots.SF1.top.teamId).toBe("t1");
    expect(b.slots.SF1.matchId).toBe("SF1");
  });
});

describe("roundScheduleProblems", () => {
  it("needs a date, course, nine and enough distinct tee times", () => {
    expect(roundScheduleProblems(1, { date: "2027-09-09", courseId: "c", startHole: 1, teeTimes: ["17:00", "17:10"] })).toEqual([]);
    const p = roundScheduleProblems(1, { date: "", courseId: "", startHole: 5, teeTimes: ["17:00", "17:00"] });
    expect(p.length).toBeGreaterThanOrEqual(4);
  });
  it("keeps rounds in order", () => {
    expect(roundScheduleProblems(2, { date: "2027-09-09", courseId: "c", startHole: 10, teeTimes: ["17:00", "17:10"] }, "2027-09-09")[0]).toMatch(/after the semifinals/);
  });
});

import { describe, expect, it } from "vitest";
import { headToHead, partnershipKey, resultFor, statLine, type Round } from "./stats";

// Test fixtures only.
const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5]; // 36
const card = (scores: (number | null)[], pars: (number | null)[] = PARS) => scores.map((gross, i) => ({ gross, par: pars[i] }));
let n = 0;
const round = (over: Partial<Round>): Round => ({
  matchId: `m${++n}`, seasonId: "s1", date: "2027-05-06", teamId: "t1", opponentTeamId: "t2", result: "W",
  holes: card([4, 4, 3, 5, 4, 4, 3, 4, 5]), ...over,
});

describe("statLine", () => {
  it("is empty with no rounds", () => {
    expect(statLine([])).toMatchObject({ matchesPlayed: 0, averageScore: null, lowestScore: null, birdies: 0, pars: 0 });
  });

  it("counts results, scoring, birdies and pars", () => {
    const s = statLine([
      round({ result: "W", holes: card([3, 4, 3, 5, 4, 4, 3, 4, 4]) }), // 34: birdies on 1 and 9, 7 pars
      round({ result: "L", holes: card([5, 4, 3, 5, 4, 4, 3, 4, 5]) }), // 37: 8 pars, 1 bogey
      round({ result: "T", holes: card([4, 3, 2, 4, 4, 4, 3, 4, 5]) }), // 33: 3 birdies, 6 pars
    ]);
    expect(s).toEqual({
      matchesPlayed: 3, wins: 1, losses: 1, ties: 1, scoredRounds: 3,
      averageScore: 34.67, lowestScore: 33, birdies: 5, pars: 21,
    });
  });

  it("does not count an eagle as a birdie", () => {
    expect(statLine([round({ holes: card([4, 4, 3, 3, 4, 4, 3, 4, 5]) })]).birdies).toBe(0);
  });

  it("leaves incomplete cards out of the scoring average but counts the result", () => {
    const s = statLine([round({ holes: card([3, 4, 3, 5, null, null, null, null, null]) }), round({ holes: card([4, 4, 3, 5, 4, 4, 3, 4, 5]) })]);
    expect(s.matchesPlayed).toBe(2);
    expect(s.scoredRounds).toBe(1);
    expect(s.averageScore).toBe(36);
    expect(s.birdies).toBe(1);
  });

  it("skips birdies and pars when the course par is unknown", () => {
    const s = statLine([round({ holes: card([3, 4, 3, 5, 4, 4, 3, 4, 5], Array(9).fill(null)) })]);
    expect(s).toMatchObject({ birdies: 0, pars: 0, averageScore: 35 });
  });

  it("ignores extra playoff holes beyond nine", () => {
    const holes = [...card([4, 4, 3, 5, 4, 4, 3, 4, 5]), { gross: 3, par: 4 }];
    expect(statLine([round({ holes })])).toMatchObject({ averageScore: 36, birdies: 0 });
  });
});

describe("partnerships and head-to-head", () => {
  it("gives the same key whatever the player order", () => {
    expect(partnershipKey(["b", "a"])).toBe(partnershipKey(["a", "b"]));
  });

  it("totals records per opposing partnership across seasons", () => {
    const keys: Record<string, string> = { t2: "x+y", t2old: "x+y", t3: "p+q" };
    const h = headToHead(
      [
        round({ opponentTeamId: "t2old", result: "L", date: "2026-06-01", seasonId: "s0" }),
        round({ opponentTeamId: "t2", result: "W", date: "2027-05-06" }),
        round({ opponentTeamId: "t3", result: "T", date: "2027-05-13" }),
      ],
      (id) => keys[id],
    );
    expect(h.find((x) => x.opponentKey === "x+y")).toMatchObject({ wins: 1, losses: 1, ties: 0, lastDate: "2027-05-06" });
    expect(h.find((x) => x.opponentKey === "p+q")).toMatchObject({ wins: 0, losses: 0, ties: 1 });
  });

  it("reads a result from each side", () => {
    expect(resultFor("t1", "t1")).toBe("W");
    expect(resultFor("t1", "t2")).toBe("L");
    expect(resultFor("t1", null)).toBe("T");
  });
});

import { describe, expect, it } from "vitest";
import { handicapLeaderboards, indexAt, individualLeaderboards, individualLine, matchLeaderboards, qualifyingMinimum, winPercentage, type IndividualRound } from "./leaderboards";

const name = (id: string) => id;
let n = 0;
const r = (playerId: string, gross: number, net: number | null = null, holes: IndividualRound["holes"] = null): IndividualRound => ({
  id: `r${++n}`, playerId, date: "2026-06-01", courseId: "c", gross, net, holes,
});
const board = (list: { key: string }[], key: string) => list.find((b) => b.key === key) as ReturnType<typeof individualLeaderboards>[number];

describe("qualifyingMinimum", () => {
  it("is half the most played, rounded up", () => {
    expect(qualifyingMinimum([]) ).toBe(0);
    expect(qualifyingMinimum([1])).toBe(1);
    expect(qualifyingMinimum([5, 2])).toBe(3);
    expect(qualifyingMinimum([4, 4])).toBe(2);
  });
});

describe("individualLeaderboards", () => {
  it("ranks averages lowest first and needs the qualifying number of rounds", () => {
    const b = individualLeaderboards([r("A", 40), r("A", 42), r("A", 44), r("A", 46), r("B", 41), r("B", 43), r("C", 35)], name);
    const avg = board(b, "avg_gross");
    expect(avg.minimum).toBe(2);
    expect(avg.entries.map((e) => [e.playerId, e.value])).toEqual([["B", 42], ["A", 43]]);
    // C's single round still counts as the low round.
    expect(board(b, "low_round").entries[0]).toMatchObject({ playerId: "C", value: 35, rank: 1 });
  });

  it("uses only rounds with a net score for the net average", () => {
    const b = individualLeaderboards([r("A", 40, 36), r("A", 42), r("B", 44, 35)], name);
    expect(board(b, "avg_net").entries.map((e) => [e.playerId, e.value, e.count])).toEqual([["B", 35, 1], ["A", 36, 1]]);
  });

  it("counts birdies and pars only from hole-by-hole rounds with known par", () => {
    const holes = [{ gross: 3, par: 4 }, { gross: 4, par: 4 }, { gross: 2, par: 3 }, { gross: 5, par: null }, { gross: 6, par: 5 }];
    const b = individualLeaderboards([r("A", 38, null, holes), r("B", 33)], name);
    expect(board(b, "birdies").entries).toEqual([{ playerId: "A", value: 2, count: 1, rank: 1 }]);
    expect(board(b, "pars").entries[0].value).toBe(1);
  });

  it("shares a rank on equal values", () => {
    const b = individualLeaderboards([r("A", 40), r("B", 40), r("C", 41)], name);
    expect(board(b, "low_round").entries.map((e) => e.rank)).toEqual([1, 1, 3]);
  });

  it("is empty, not invented, when no individual scores exist", () => {
    const b = individualLeaderboards([], name);
    expect(b.every((x) => x.entries.length === 0 && x.basis === "individual")).toBe(true);
  });
});

describe("matchLeaderboards", () => {
  it("counts a tie as half a win for the record", () => {
    expect(winPercentage({ wins: 3, losses: 1, ties: 2 })).toBe(66.67);
    expect(winPercentage({ wins: 0, losses: 0, ties: 0 })).toBeNull();
  });

  it("labels match results as team scramble results and applies a minimum to the record", () => {
    const b = matchLeaderboards([
      { playerId: "A", wins: 5, losses: 1, ties: 0 },
      { playerId: "B", wins: 2, losses: 0, ties: 0 },
      { playerId: "C", wins: 4, losses: 2, ties: 0 },
    ], name);
    expect(b.every((x) => x.basis === "team_scramble")).toBe(true);
    expect(board(b, "match_wins").entries.map((e) => e.playerId)).toEqual(["A", "C", "B"]);
    const rec = board(b, "match_record");
    expect(rec.minimum).toBe(3);
    expect(rec.entries.map((e) => e.playerId)).toEqual(["A", "C"]);
  });
});

describe("handicapLeaderboards", () => {
  const period = { start: "2026-05-01", end: "2026-09-30" };
  it("uses the index in effect on a date", () => {
    expect(indexAt([{ index: 10, date: "2026-04-01" }, { index: 9, date: "2026-06-01" }], "2026-05-15")).toBe(10);
    expect(indexAt([{ index: 10, date: "2026-06-01" }], "2026-05-15")).toBeNull();
  });

  it("finds the lowest index at the end of the period and the biggest drop during it", () => {
    const h = new Map([
      ["A", [{ index: 12.4, date: "2026-04-01" }, { index: 10.1, date: "2026-08-01" }]],
      ["B", [{ index: 8.0, date: "2026-04-01" }, { index: 7.5, date: "2026-07-01" }]],
      ["C", [{ index: 15.0, date: "2026-04-01" }, { index: 16.2, date: "2026-07-01" }]],
      ["D", [{ index: 20.0, date: "2026-06-01" }]],
    ]);
    const b = handicapLeaderboards(h, period, name);
    expect(board(b, "low_handicap").entries.map((e) => e.playerId)).toEqual(["B", "A", "C", "D"]);
    // A dropped 2.3, B 0.5; C went up; D has nothing to compare against.
    expect(board(b, "most_improved").entries.map((e) => [e.playerId, e.value])).toEqual([["A", 2.3], ["B", 0.5]]);
  });

  it("compares against the first index recorded during the period when there was none before it", () => {
    const h = new Map([["A", [{ index: 18, date: "2026-05-10" }, { index: 16.5, date: "2026-09-01" }]]]);
    expect(board(handicapLeaderboards(h, period, name), "most_improved").entries[0].value).toBe(1.5);
  });
});

describe("individualLine", () => {
  it("totals one player's own scores", () => {
    const l = individualLine([r("A", 40, 35, [{ gross: 3, par: 4 }, { gross: 4, par: 4 }]), r("A", 44)]);
    expect(l).toEqual({ rounds: 2, averageGross: 42, averageNet: 35, netRounds: 1, lowGross: 40, birdies: 1, pars: 1, holeByHoleRounds: 1 });
  });
  it("is empty without rounds", () => {
    expect(individualLine([]).averageGross).toBeNull();
  });
});

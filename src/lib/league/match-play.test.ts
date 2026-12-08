import { describe, expect, it } from "vitest";
import { formatStatus, holeWinner, matchPosition, netScore, positionLabel, strokesOnHole, type HoleOutcome } from "./match-play";

// Stroke indexes of a sample front nine (hole 1..9).
const SI = [7, 15, 3, 11, 1, 17, 9, 5, 13];

describe("strokesOnHole", () => {
  it("gives strokes to the hardest holes of the nine first", () => {
    const got = SI.map((si) => strokesOnHole(2, si, SI));
    // Hardest two: SI 1 (hole 5) and SI 3 (hole 3).
    expect(got).toEqual([0, 0, 1, 0, 1, 0, 0, 0, 0]);
  });

  it("wraps past nine strokes: one per hole plus extras on the hardest", () => {
    const got = SI.map((si) => strokesOnHole(11, si, SI));
    expect(got.reduce((a, b) => a + b, 0)).toBe(11);
    expect(got[4]).toBe(2); // SI 1
    expect(got[2]).toBe(2); // SI 3
    expect(got[0]).toBe(1);
  });

  it("works for a back nine with stroke indexes 2..18", () => {
    const back = [8, 16, 4, 12, 2, 18, 10, 6, 14];
    expect(back.map((si) => strokesOnHole(1, si, back))).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0]);
  });

  it("zero strokes means gross", () => {
    expect(SI.every((si) => strokesOnHole(0, si, SI) === 0)).toBe(true);
  });
});

describe("hole results", () => {
  it("lower net score wins, equal halves, missing is undecided", () => {
    expect(holeWinner(3, 4)).toBe("team_a");
    expect(holeWinner(5, 4)).toBe("team_b");
    expect(holeWinner(4, 4)).toBe("halved");
    expect(holeWinner(4, null)).toBeNull();
    expect(netScore(5, 1)).toBe(4);
    expect(netScore(null, 1)).toBeNull();
  });

  it("a stroke can turn a lost hole into a halve", () => {
    expect(holeWinner(netScore(4, 0), netScore(5, 1))).toBe("halved");
  });
});

describe("matchPosition", () => {
  it("formats golf status terms", () => {
    expect(formatStatus(0)).toBe("ALL SQUARE");
    expect(formatStatus(1)).toBe("1 UP");
    expect(formatStatus(2)).toBe("2 UP");
    expect(formatStatus(-1)).toBe("1 DOWN");
    expect(formatStatus(-2)).toBe("2 DOWN");
  });

  it("tracks a match in progress from both sides", () => {
    const p = matchPosition(["team_a", "halved", "team_a", "team_b", null, null, null, null, null]);
    expect(p).toMatchObject({ holesWonA: 2, holesWonB: 1, halved: 1, played: 4, remaining: 5, lead: 1, statusA: "1 UP", statusB: "1 DOWN", complete: false, result: null });
    expect(positionLabel(p, "Aces", "Birdies")).toBe("Aces 1 UP thru 4");
  });

  it("finishes after nine holes with the winner and margin", () => {
    const holes: HoleOutcome[] = ["team_a", "team_a", "halved", "halved", "team_b", "halved", "halved", "halved", "team_a"];
    const p = matchPosition(holes);
    expect(p.result).toEqual({ winner: "team_a", margin: "2 UP" });
    expect(p.statusB).toBe("2 DOWN");
    expect(positionLabel(p, "Aces", "Birdies")).toBe("Aces wins 2 UP");
  });

  it("an equal match after nine is halved, all square", () => {
    const holes: HoleOutcome[] = ["team_a", "team_b", "halved", "halved", "halved", "halved", "halved", "halved", "halved"];
    const p = matchPosition(holes);
    expect(p.result).toEqual({ winner: null, margin: "All square" });
    expect(p.statusA).toBe("ALL SQUARE");
    expect(positionLabel(p, "A", "B")).toBe("Match halved, ALL SQUARE");
  });

  it("team B can win", () => {
    const holes: HoleOutcome[] = Array(9).fill("team_b");
    expect(matchPosition(holes).result).toEqual({ winner: "team_b", margin: "9 UP" });
    expect(positionLabel(matchPosition([]), "A", "B")).toBe("Not started");
  });
});

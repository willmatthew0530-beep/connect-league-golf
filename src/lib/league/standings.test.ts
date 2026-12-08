import { describe, expect, it } from "vitest";
import {
  computeStandings, DEFAULT_TIEBREAKERS, standingsProgression, standingsRules, tally, type StandingsMatch, type StandingsRules,
} from "./standings";

let n = 0;
/** A final match. holes = [team A holes won, team B holes won]. */
function m(round: number, a: string, b: string, holes: [number, number], nets: [number | null, number | null] = [null, null]): StandingsMatch {
  const winner = holes[0] > holes[1] ? a : holes[1] > holes[0] ? b : null;
  return { id: `m${++n}`, round, teamA: a, teamB: b, winner, aHolesWon: holes[0], bHolesWon: holes[1], aPoints: null, bPoints: null, aNet: nets[0], bNet: nets[1] };
}

const rules = (over: Partial<StandingsRules> = {}): StandingsRules => ({ ...standingsRules({}), ...over });
const order = (r: { lines: { teamId: string }[] }) => r.lines.map((l) => l.teamId);

describe("standingsRules", () => {
  it("defaults to 2/1/0 and the league's tiebreaker order", () => {
    const r = standingsRules({});
    expect(r.points).toEqual({ win: 2, tie: 1, loss: 0 });
    expect(r.tiebreakers).toEqual(DEFAULT_TIEBREAKERS);
  });
  it("upgrades the original default order", () => {
    expect(standingsRules({ tiebreakers: ["points", "head_to_head", "hole_differential", "holes_won"] }).tiebreakers).toEqual(DEFAULT_TIEBREAKERS);
  });
  it("keeps a custom order, always starts with points, and drops unknown keys", () => {
    expect(standingsRules({ tiebreakers: ["hole_differential", "made_up", "head_to_head"] }).tiebreakers).toEqual(["points", "hole_differential", "head_to_head"]);
  });
  it("reads custom points and the commissioner's order", () => {
    const r = standingsRules({ points: { win: 3, tie: 1, loss: 0 }, standings: { manual_order: ["x", "y"], manual_note: "Playoff Aug 30" } });
    expect(r.points.win).toBe(3);
    expect(r.manualOrder).toEqual(["x", "y"]);
    expect(r.manualNote).toBe("Playoff Aug 30");
  });
});

describe("tally", () => {
  it("counts points, holes won and lost, and both differentials", () => {
    const t = tally(["A", "B", "C"], [m(1, "A", "B", [4, 2]), m(2, "A", "C", [3, 3]), m(3, "C", "A", [5, 1])]);
    const a = t.get("A")!;
    expect([a.matchesPlayed, a.wins, a.losses, a.ties, a.points]).toEqual([3, 1, 1, 1, 3]);
    expect([a.holesWon, a.holesLost, a.holeDifferential, a.matchDifferential]).toEqual([8, 10, -2, 0]);
  });
  it("uses points stored when the match was finalized over today's rules", () => {
    const match = { ...m(1, "A", "B", [4, 2]), aPoints: 3, bPoints: 0 };
    expect(tally(["A", "B"], [match]).get("A")!.points).toBe(3);
  });
  it("averages net only over complete cards", () => {
    const t = tally(["A", "B"], [m(1, "A", "B", [3, 2], [33, 35]), m(2, "A", "B", [3, 2], [null, 36]), m(3, "B", "A", [2, 3], [34, 36])]);
    expect(t.get("A")!.netAverage).toBe(34.5);
    expect(t.get("A")!.netRounds).toBe(2);
    expect(t.get("B")!.netAverage).toBe(35);
  });
});

describe("computeStandings", () => {
  it("lists teams by name with a shared rank before any match is final", () => {
    const r = computeStandings(["b", "a"], [], rules(), (id) => id);
    expect(order(r)).toEqual(["a", "b"]);
    expect(r.lines.every((l) => l.rank === 1 && l.tied)).toBe(true);
    expect(r.unresolved).toEqual([]);
  });

  it("orders by points first", () => {
    const r = computeStandings(["A", "B", "C"], [m(1, "A", "B", [1, 4]), m(1, "C", "A", [2, 2])], rules());
    expect(order(r)).toEqual(["B", "C", "A"]);
    expect(r.lines.map((l) => l.rank)).toEqual([1, 2, 3]);
  });

  it("breaks a two-team tie on head-to-head before differentials", () => {
    // A and B both 2-1. B beat A, but A has the better hole and match differential.
    const ms = [m(1, "A", "C", [8, 0]), m(2, "B", "A", [3, 2]), m(3, "A", "D", [7, 0]), m(1, "B", "D", [3, 2]), m(2, "C", "B", [4, 3])];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules());
    expect(order(r).slice(0, 2)).toEqual(["B", "A"]);
    expect(r.lines[0].decidedBy).toBe("head_to_head");
  });

  it("uses the configured order, so differentials can come before head-to-head", () => {
    const ms = [m(1, "A", "C", [8, 0]), m(2, "B", "A", [3, 2]), m(3, "A", "D", [7, 0]), m(1, "B", "D", [3, 2]), m(2, "C", "B", [4, 3])];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules({ tiebreakers: ["points", "hole_differential", "head_to_head"] }));
    expect(order(r).slice(0, 2)).toEqual(["A", "B"]);
    expect(r.lines[0].decidedBy).toBe("hole_differential");
  });

  it("skips head-to-head when the tied teams haven't all played each other equally", () => {
    // A, B, C all on 2 points; only A v B has been played among them.
    const ms = [m(1, "A", "B", [4, 3]), m(2, "C", "D", [5, 1]), m(2, "B", "D", [6, 0])];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules());
    // Match differential: A +1, B 0, C +1. Hole differential: A +1, C +4.
    expect(order(r).slice(0, 3)).toEqual(["C", "A", "B"]);
    expect(r.lines[0].decidedBy).toBe("hole_differential");
    expect(r.lines[1].decidedBy).toBe("match_differential");
  });

  it("restarts from head-to-head when a three-way tie becomes a two-way tie", () => {
    // Round robin among A, B, C: each 1-1. Then each beats D, so all on 4 points.
    // Head-to-head among three: all 2 points, no split. Match differential: all +1.
    // Hole differential: C clearly best; A and B level, so head-to-head between them decides: A beat B.
    const ms = [
      m(1, "A", "B", [3, 2]), m(2, "B", "C", [3, 2]), m(3, "C", "A", [3, 2]),
      m(1, "C", "D", [6, 0]), m(2, "A", "D", [2, 1]), m(3, "B", "D", [2, 1]),
    ];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules());
    expect(order(r)).toEqual(["C", "A", "B", "D"]);
    expect(r.lines[0].decidedBy).toBe("hole_differential");
    expect(r.lines[1].decidedBy).toBe("head_to_head");
  });

  it("uses net scoring average (lower is better) when everything else is level", () => {
    const ms = [m(1, "A", "C", [3, 2], [34, 36]), m(1, "B", "D", [3, 2], [33, 37]), m(2, "A", "D", [2, 3], [35, 34]), m(2, "B", "C", [2, 3], [36, 33])];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules());
    // A and B: 1-1, +0 holes, never played each other. A avg 34.5, B avg 34.5 -> still tied.
    expect(r.unresolved.some((g) => g.includes("A") && g.includes("B"))).toBe(true);
    const ms2 = ms.map((x) => (x.teamA === "B" && x.round === 1 ? { ...x, aNet: 32 } : x));
    const r2 = computeStandings(["A", "B", "C", "D"], ms2, rules());
    expect(order(r2).indexOf("B")).toBeLessThan(order(r2).indexOf("A"));
    expect(r2.lines.find((l) => l.teamId === "B")!.decidedBy).toBe("net_average");
  });

  it("flags teams still tied after every rule and gives them a shared rank", () => {
    const ms = [m(1, "A", "C", [3, 2]), m(1, "B", "D", [3, 2])];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules(), (id) => id);
    expect(order(r)).toEqual(["A", "B", "C", "D"]);
    expect(r.lines.map((l) => l.rank)).toEqual([1, 1, 3, 3]);
    expect(r.unresolved).toEqual([["A", "B"], ["C", "D"]]);
    expect(r.lines[0].tied).toBe(true);
  });

  it("applies the commissioner's decided order to a tie nothing else breaks", () => {
    const ms = [m(1, "A", "C", [3, 2]), m(1, "B", "D", [3, 2])];
    const r = computeStandings(["A", "B", "C", "D"], ms, rules({ manualOrder: ["B", "A"] }), (id) => id);
    expect(order(r).slice(0, 2)).toEqual(["B", "A"]);
    expect(r.lines.map((l) => l.rank).slice(0, 2)).toEqual([1, 2]);
    expect(r.lines[0].decidedBy).toBe("commissioner");
    expect(r.unresolved).toEqual([["C", "D"]]);
  });

  it("never lets the commissioner's order override points or tiebreakers", () => {
    const ms = [m(1, "A", "B", [4, 2])];
    const r = computeStandings(["A", "B"], ms, rules({ manualOrder: ["B", "A"] }));
    expect(order(r)).toEqual(["A", "B"]);
  });
});

describe("standingsProgression", () => {
  it("gives each team's rank after every round", () => {
    const ms = [m(1, "A", "B", [4, 2]), m(1, "C", "D", [5, 1]), m(2, "B", "C", [4, 1]), m(2, "D", "A", [3, 2])];
    const p = standingsProgression(["A", "B", "C", "D"], ms, rules(), (id) => id);
    expect(p.map((x) => x.round)).toEqual([1, 2]);
    expect(p[0].ranks.get("C")).toBe(1);
    expect(p[0].ranks.get("A")).toBe(2);
    expect(p[1].points.get("A")).toBe(2);
  });
});

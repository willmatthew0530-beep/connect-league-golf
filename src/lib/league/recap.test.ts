import { describe, expect, it } from "vitest";
import { buildRecap, type RecapMatch } from "./recap";

const m = (id: string, week: number, a: string, b: string, winner: string | null, aHoles: number, bHoles: number, extra: Partial<RecapMatch> = {}): RecapMatch => ({
  id, week, stage: "regular", label: `Week ${week}`, date: `2027-05-${String(week * 7).padStart(2, "0")}`, teeTime: "17:00:00", courseName: "C",
  status: "final", teamA: { id: a, name: a.toUpperCase() }, teamB: { id: b, name: b.toUpperCase() }, winner, aHoles, bHoles,
  margin: winner ? `${Math.abs(aHoles - bHoles)} up` : "Halved", aGross: 36, bGross: 38, aPar: 36, aBirdies: 2, bBirdies: 0, ...extra,
});

const names = new Map([["a", "A"], ["b", "B"], ["c", "C"], ["d", "D"]]);
const ranksAfter = new Map([
  [1, new Map([["a", 1], ["b", 2], ["c", 3], ["d", 4]])],
  [2, new Map([["d", 1], ["a", 2], ["b", 3], ["c", 4]])],
]);

describe("buildRecap", () => {
  const matches = [
    m("1", 1, "a", "d", "a", 3, 1), m("2", 1, "b", "c", "b", 2, 1),
    m("3", 2, "a", "d", "d", 1, 5, { aGross: 40, bGross: 33 }), m("4", 2, "b", "c", null, 2, 2),
    m("5", 3, "a", "b", null, 0, 0, { status: "scheduled", aGross: null, bGross: null }),
  ];
  const r = buildRecap({ week: 2, matches, ranksAfter, seeds: new Map(), teamNames: names, individual: [{ playerId: "p", name: "Pat", date: "2027-05-14", gross: 38, par: 36, birdies: 1 }] });

  it("finds the biggest result and the biggest upset", () => {
    expect(r.biggest?.headline).toBe("D beat A 4 up");
    expect(r.upset?.headline).toBe("D (4th) beat A (1st)");
  });
  it("shows standings movement from the week before", () => {
    expect(r.movers[0]).toMatchObject({ teamId: "d", before: 4, after: 1, change: 3 });
    expect(r.movers.find((x) => x.teamId === "a")?.change).toBe(-1);
  });
  it("lists top performances, team and individual", () => {
    expect(r.performances.map((p) => p.title)).toEqual(["Low team round", "Most team birdies", "Most holes won", "Low individual round", "Most individual birdies"]);
    expect(r.performances[0].headline).toBe("D: 33 (−3)");
    expect(r.performances[3].headline).toBe("Pat: 38 (+2)");
  });
  it("previews next week's matchups", () => {
    expect(r.upcomingWeek).toBe(3);
    expect(r.upcoming.map((x) => x.id)).toEqual(["5"]);
  });
  it("uses seeds for playoff upsets", () => {
    const po = [m("6", 8, "a", "d", "d", 1, 3, { stage: "playoff", label: "Quarterfinal" })];
    const p = buildRecap({ week: 8, matches: po, ranksAfter, seeds: new Map([["a", 1], ["d", 8]]), teamNames: names, individual: [] });
    expect(p.upset?.headline).toBe("Seed 8 D beat seed 1 A");
    expect(p.movers).toEqual([]);
  });
});

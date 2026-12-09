import { describe, expect, it } from "vitest";
import { describeFrequency, nextStep, setupSteps, type SetupInput } from "./setup";

const empty: SetupInput = { season: null, handicapSaved: false, players: [], teams: 0, courses: [], matchDates: [], nines: [] };

const weekly = Array.from({ length: 9 }, (_, r) => new Date(Date.UTC(2027, 4, 4 + r * 7)).toISOString().slice(0, 10)).flatMap((d) => [d, d]);

const ready: SetupInput = {
  season: { id: "s1", name: "2027 Summer", startDate: "2027-05-01", endDate: "2027-09-30", status: "active" },
  handicapSaved: true,
  players: Array.from({ length: 8 }, () => ({ active: true, hasIndex: true, account: "linked" as const })),
  teams: 4,
  courses: ["Old Course", "New Course"].map((name) => ({ name, active: true, frontHoles: 9, backHoles: 9, tees: [{ front: true, back: false, full: true }] })),
  matchDates: weekly,
  nines: ["front"],
};

describe("setup checklist", () => {
  it("starts with creating a season and blocks steps that need one", () => {
    const steps = setupSteps(empty);
    expect(steps).toHaveLength(13);
    expect(nextStep(steps)?.key).toBe("season");
    expect(steps.find((s) => s.key === "teams")?.state).toBe("blocked");
    expect(steps.find((s) => s.key === "schedule")?.state).toBe("blocked");
  });

  it("is complete for a league that is ready", () => {
    const steps = setupSteps(ready);
    expect(steps.filter((s) => s.state !== "done").map((s) => s.key)).toEqual([]);
    expect(nextStep(steps)).toBeNull();
  });

  it("treats missing 9-hole ratings as optional, and 18-hole ratings as not enough", () => {
    const steps = setupSteps({ ...ready, courses: ready.courses.map((c) => ({ ...c, tees: [{ front: false, back: false, full: true }] })) });
    const ratings = steps.find((s) => s.key === "ratings")!;
    expect(ratings.state).toBe("optional");
    expect(ratings.detail).toContain("18-hole ratings alone");
    expect(nextStep(steps)).toBeNull();
  });

  it("needs only the front nine when the schedule plays the front nine", () => {
    const steps = setupSteps({ ...ready, courses: ready.courses.map((c) => ({ ...c, backHoles: 0 })) });
    expect(steps.find((s) => s.key === "courses")?.state).toBe("done");
  });

  it("counts invitations and players without an index", () => {
    const players = ready.players.map((p, i) => ({ ...p, hasIndex: i > 1, account: i < 4 ? ("linked" as const) : i < 6 ? ("invited" as const) : ("none" as const) }));
    const steps = setupSteps({ ...ready, players });
    expect(steps.find((s) => s.key === "handicaps")?.detail).toMatch(/^6 of 8/);
    const invite = steps.find((s) => s.key === "invite")!;
    expect(invite.state).toBe("todo");
    expect(invite.detail).toBe("4 signed up, 2 invited and waiting, 2 not invited yet.");
  });

  it("describes the schedule and flags an uneven one", () => {
    expect(setupSteps(ready).find((s) => s.key === "schedule")?.detail).toBe("18 matches over 9 rounds: each pair of teams meets 3 times.");
    const uneven = setupSteps({ ...ready, matchDates: weekly.slice(0, 15) }).find((s) => s.key === "schedule")!;
    expect(uneven.state).toBe("todo");
    expect(uneven.detail).toMatch(/Regenerate/);
  });

  it("asks to publish once the schedule is generated in a draft season", () => {
    const steps = setupSteps({ ...ready, season: { ...ready.season!, status: "draft" } });
    expect(steps.find((s) => s.key === "publish")?.state).toBe("todo");
    expect(steps.find((s) => s.key === "start")?.state).toBe("blocked");
  });
});

describe("describeFrequency", () => {
  it("recognises weekly, every two weeks and moved dates", () => {
    expect(describeFrequency(weekly)).toBe("Weekly");
    expect(describeFrequency(["2027-05-04", "2027-05-18", "2027-06-01"])).toBe("Every two weeks");
    expect(describeFrequency(["2027-05-04", "2027-05-11", "2027-05-18", "2027-05-26", "2027-06-01"])).toBe("Mostly weekly");
    expect(describeFrequency(["2027-05-04"])).toBeNull();
  });
});

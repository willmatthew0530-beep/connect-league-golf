import { describe, expect, it } from "vitest";
import { confirmPhrase, describeAudit, matchCounts, scorecardIssues, type AuditNames } from "./admin";

const m = (id: string, status: string, date: string) => ({ id, status: status as never, date });

describe("matchCounts", () => {
  it("counts completed, remaining and upcoming, leaving out cancelled matches", () => {
    const c = matchCounts([m("1", "final", "2027-05-01"), m("2", "scheduled", "2027-05-01"), m("3", "scheduled", "2027-06-10"), m("4", "cancelled", "2027-06-10"), m("5", "postponed", "2027-06-20")], "2027-06-01");
    expect(c).toEqual({ total: 4, completed: 1, remaining: 3, upcoming: 1, cancelled: 1 });
  });
});

describe("scorecardIssues", () => {
  const card = (id: string, status: string, date: string, a: number, b: number, ca = false, cb = false) => ({ match: m(id, status, date), enteredA: a, enteredB: b, confirmedA: ca, confirmedB: cb });
  it("sorts ready cards first and ignores future matches with no scores", () => {
    const out = scorecardIssues([
      card("late", "scheduled", "2027-05-01", 0, 0),
      card("partial", "in_progress", "2027-05-20", 9, 6),
      card("future", "scheduled", "2027-07-01", 0, 0),
      card("waiting", "in_progress", "2027-05-20", 9, 9, true, false),
      card("ready", "submitted", "2027-05-20", 9, 9, true, true),
      card("done", "final", "2027-05-20", 9, 9, true, true),
      card("moved", "postponed", "2027-05-20", 0, 0),
    ], "2027-06-01");
    expect(out.map((i) => [i.input.match.id, i.state])).toEqual([
      ["ready", "ready"], ["waiting", "awaiting"], ["partial", "in_progress"], ["late", "not_started"], ["moved", "postponed"],
    ]);
    expect(out[1].detail).toContain("Team B still to confirm");
  });
});

const names: AuditNames = {
  team: (id) => ({ t1: "Team Oak", t2: "Team Pine" })[id], player: () => "Avery Sample", season: () => "2027 Season",
  course: () => "Hidden Lake (East)", match: () => "Week 3: Team Oak vs Team Pine", member: () => "Avery Sample",
};

describe("describeAudit", () => {
  it("describes a result correction with team names and flags it as important", () => {
    const v = describeAudit({ id: 1, table: "matches", rowId: "m1", action: "UPDATE", at: "2027-05-20T23:00:00Z", actorId: "u",
      oldData: { status: "final", winner_team_id: "t1", updated_at: "a" }, newData: { status: "in_progress", winner_team_id: null, updated_at: "b" } }, names);
    expect(v.subject).toBe("Week 3: Team Oak vs Team Pine");
    expect(v.changes).toEqual([{ field: "Status", from: "final", to: "in progress" }, { field: "Winner", from: "Team Oak", to: "empty" }]);
    expect(v.important).toBe(true);
    expect(v.link).toBe("/admin/matches/m1");
  });
  it("lists which league rules changed", () => {
    const v = describeAudit({ id: 2, table: "seasons", rowId: "s1", action: "UPDATE", at: "2027-05-20T23:00:00Z", actorId: "u",
      oldData: { name: "2027", config: { points: { win: 2, tie: 1, loss: 0 }, tiebreakers: ["points"] } },
      newData: { name: "2027", config: { points: { win: 3, tie: 1, loss: 0 }, tiebreakers: ["points"] } } }, names);
    expect(v.areaLabel).toBe("Seasons and rules");
    expect(v.changes).toEqual([{ field: "Rules: points", from: "win 2, tie 1, loss 0", to: "win 3, tie 1, loss 0" }]);
  });
  it("marks deletions important and drops the link", () => {
    const v = describeAudit({ id: 3, table: "teams", rowId: "t9", action: "DELETE", at: "2027-05-20T23:00:00Z", actorId: null, oldData: { name: "Team Fir", season_id: "s1" }, newData: null }, names);
    expect([v.verb, v.subject, v.important, v.link]).toEqual(["Deleted", "Team Fir · 2027 Season", true, null]);
  });
});

describe("describeAudit team names", () => {
  it("names the teams instead of Team A and Team B on scores", () => {
    const v = describeAudit({ id: 4, table: "scorecards", rowId: "m1:4", action: "UPDATE", at: "2027-05-20T23:00:00Z", actorId: "u",
      oldData: { match_id: "m1", hole_sequence: 4, team_a_gross: 5, hole_winner: "team_b" }, newData: { match_id: "m1", hole_sequence: 4, team_a_gross: 4, hole_winner: "halved" } },
      { ...names, matchTeams: () => ["Team Oak", "Team Pine"] });
    expect(v.changes).toEqual([{ field: "Team Oak score", from: "5", to: "4" }, { field: "Hole won by", from: "Team Pine", to: "halved" }]);
  });
});

describe("confirmPhrase", () => {
  it("ignores case and surrounding spaces but nothing else", () => {
    expect(confirmPhrase("Team Fir", " team fir ")).toBe(true);
    expect(confirmPhrase("Team Fir", "Team Fi")).toBe(false);
    expect(confirmPhrase("DELETE", null)).toBe(false);
  });
});

import "server-only";
import { cache } from "react";
import { roundLabel } from "@/components/league";
import { AUDIT_AREAS, describeAudit, matchCounts, scorecardIssues, type AuditArea, type AuditView, type CardIssue, type CardInput, type MatchCounts } from "@/lib/league/admin";
import { leagueToday, upcomingMatches } from "@/lib/league/dashboard";
import type { BracketData, MatchSummary, Season, StandingRow } from "@/lib/league/types";
import { setupSteps, type SetupStep } from "@/lib/league/setup";
import { getAdminPlayers, getBracket, getCourses, getCurrentSeason, getHandicapSaved, getSeasonData, getSeasons, getSource, getViewer } from "./league";

/** Belt and braces: the admin layout already hides these pages, and the database's row-level security limits what non-admins can read. */
async function assertAdmin() {
  if (!(await getViewer())?.isAdmin) throw new Error("Admins only.");
}

const label = (m: MatchSummary) => `${m.stage === "playoff" ? roundLabel(m) : `Week ${m.weekNumber}`}: ${m.teamA.name} vs ${m.teamB.name}`;

export interface QueueItem extends CardInput { summary: MatchSummary; label: string }

async function cardInputs(matches: MatchSummary[]): Promise<QueueItem[]> {
  const open = matches.filter((m) => m.status !== "final" && m.status !== "cancelled");
  const src = await getSource();
  const [cards, rows] = await Promise.all([
    src.scorecardsFor(open.map((m) => m.id)),
    Promise.all(open.map((m) => src.match(m.id))),
  ]);
  const row = new Map(rows.filter((r) => r).map((r) => [r!.id, r!]));
  return open.map((m) => {
    const c = cards.filter((x) => x.match_id === m.id && x.hole_sequence <= 9);
    const r = row.get(m.id);
    return {
      match: m, summary: m, label: label(m),
      enteredA: c.filter((x) => x.team_a_gross !== null).length,
      enteredB: c.filter((x) => x.team_b_gross !== null).length,
      confirmedA: Boolean(r?.team_a_confirmed_at), confirmedB: Boolean(r?.team_b_confirmed_at),
    };
  });
}

export interface AdminDashboard {
  season: Season | null;
  players: { total: number; active: number; linked: number; invited: number };
  teams: number;
  counts: MatchCounts;
  upcoming: MatchSummary[];
  issues: CardIssue<QueueItem>[];
  standings: StandingRow[];
  playoff: { headline: string; detail: string; tone: "info" | "ok" | "warn" } | null;
  courses: { total: number; ready: number };
  seasons: number;
}

function playoffStatus(b: BracketData | null, season: Season): AdminDashboard["playoff"] {
  if (!b) return null;
  const name = (id: string | null) => (id ? b.teams[id]?.name ?? "A team" : null);
  if (b.champion) return { headline: `${name(b.champion)} are champions`, detail: `Runner-up ${name(b.runnerUp) ?? "–"}. ${season.status === "completed" ? "Season archived." : "Ready to archive the season."}`, tone: "ok" };
  if (b.state === "confirmed") {
    const finals = Object.values(b.slots).filter((s) => s.final).length;
    return { headline: b.started ? "Playoffs under way" : "Bracket confirmed", detail: `${finals} of ${Object.keys(b.slots).length} playoff matches final.`, tone: "info" };
  }
  if (b.regular.unfinished > 0) return { headline: "Regular season in progress", detail: `${b.regular.unfinished} regular-season match${b.regular.unfinished === 1 ? "" : "es"} left before seeds can be confirmed.`, tone: "info" };
  if (b.problems.length) return { headline: "Seeds need a decision", detail: b.problems[0], tone: "warn" };
  return { headline: "Ready to generate the bracket", detail: "The regular season is complete. Confirm the seeds to build the bracket.", tone: "warn" };
}

export const getAdminDashboard = cache(async (): Promise<AdminDashboard> => {
  await assertAdmin();
  const [season, players, seasons, courses] = await Promise.all([getCurrentSeason(), getAdminPlayers(), getSeasons(), getCourses()]);
  const playerStats = {
    total: players.length,
    active: players.filter((p) => p.isActive).length,
    linked: players.filter((p) => p.isActive && p.account === "linked").length,
    invited: players.filter((p) => p.isActive && p.account === "invited").length,
  };
  const courseStats = { total: courses.length, ready: courses.filter((c) => c.holes.length >= 9).length };
  if (!season) {
    return { season: null, players: playerStats, teams: 0, counts: matchCounts([], ""), upcoming: [], issues: [], standings: [], playoff: null, courses: courseStats, seasons: seasons.length };
  }
  const today = leagueToday();
  const [{ teams, matches, standings }, bracket] = await Promise.all([getSeasonData(season.id), getBracket(season.id)]);
  const issues = scorecardIssues(await cardInputs(matches), today);
  return {
    season, players: playerStats, teams: teams.length, counts: matchCounts(matches, today),
    upcoming: upcomingMatches(matches, today, 5), issues, standings,
    playoff: teams.length === 8 ? playoffStatus(bracket, season) : null, courses: courseStats, seasons: seasons.length,
  };
});

export const getScorecardQueue = cache(async (seasonId?: string) => {
  await assertAdmin();
  const seasons = await getSeasons();
  const season = (seasonId && seasons.find((s) => s.id === seasonId)) || (await getCurrentSeason());
  if (!season) return null;
  const { matches } = await getSeasonData(season.id);
  const today = leagueToday();
  return { season, seasons, issues: scorecardIssues(await cardInputs(matches), today), finals: matches.filter((m) => m.status === "final").reverse().slice(0, 12) };
});

const PAGE = 50;

export const getAuditPage = cache(async (area: AuditArea | null, beforeId: number | null, importantOnly: boolean) => {
  await assertAdmin();
  const src = await getSource();
  const tables = area ? AUDIT_AREAS[area].tables : undefined;
  const [rows, profiles, players, seasons, courses, allTeams, allMatches] = await Promise.all([
    src.auditLog({ limit: PAGE, beforeId: beforeId ?? undefined, tables }), src.profiles(), src.players(), getSeasons(), getCourses(), src.allTeams(), src.allMatches(),
  ]);
  const team = new Map(allTeams.map((t) => [t.id, t.name]));
  const player = new Map(players.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const member = new Map(profiles.map((p) => [p.id, p.full_name || "Member"]));
  const season = new Map(seasons.map((s) => [s.id, s.name]));
  const course = new Map(courses.map((c) => [c.id, c.name]));
  const match = new Map(allMatches.map((m) => [m.id, `${m.stage === "playoff" ? `Playoff ${m.bracket_slot ?? ""}`.trim() : `Week ${m.week_number}`}: ${team.get(m.team_a_id) ?? "?"} vs ${team.get(m.team_b_id) ?? "?"}`]));
  const pairs = new Map(allMatches.map((m) => [m.id, [team.get(m.team_a_id) ?? "Team A", team.get(m.team_b_id) ?? "Team B"] as [string, string]]));
  const names = { matchTeams: (id: string) => pairs.get(id), team: (id: string) => team.get(id), player: (id: string) => player.get(id), season: (id: string) => season.get(id), course: (id: string) => course.get(id), match: (id: string) => match.get(id), member: (id: string) => member.get(id) };
  const views: (AuditView & { actor: string })[] = rows.map((r) => ({
    ...describeAudit({ id: r.id, table: r.table_name, rowId: r.row_id, action: r.action, at: r.at, actorId: r.actor_id, oldData: r.old_data, newData: r.new_data }, names),
    actor: r.actor_id ? member.get(r.actor_id) ?? "A member" : "The system",
  }));
  // A change with nothing readable left (only timestamps or derived numbers) is noise.
  const shown = views.filter((v) => v.verb !== "Changed" || v.changes.length > 0).filter((v) => !importantOnly || v.important);
  return { entries: shown, nextBefore: rows.length === PAGE ? rows[rows.length - 1].id : null };
});

export const getAccessList = cache(async () => {
  await assertAdmin();
  const src = await getSource();
  const [profiles, players, viewer] = await Promise.all([src.profiles(), src.players(), getViewer()]);
  const playerOf = new Map(players.filter((p) => p.user_id).map((p) => [p.user_id as string, p]));
  return {
    viewerId: viewer?.userId ?? null,
    members: profiles.map((p) => {
      const pl = playerOf.get(p.id);
      return { id: p.id, name: p.full_name || (pl ? `${pl.first_name} ${pl.last_name}` : "Member"), email: p.email, role: p.role, isActive: p.is_active, playerId: pl?.id ?? null };
    }).sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "admin" ? -1 : 1)),
  };
});

export interface SetupProgress {
  season: Season | null;
  steps: SetupStep[];
  uninvited: number;
}

/** The launch checklist, for the newest season that isn't finished. */
export const getSetupProgress = cache(async (): Promise<SetupProgress> => {
  await assertAdmin();
  const [seasons, players, courses] = await Promise.all([getSeasons(), getAdminPlayers(), getCourses()]);
  const season = [...seasons].filter((s) => s.status !== "completed").sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
  const data = season ? await getSeasonData(season.id) : null;
  const regular = data ? data.matches.filter((m) => m.stage === "regular" && m.status !== "cancelled") : [];
  const steps = setupSteps({
    season,
    handicapSaved: season ? await getHandicapSaved(season.id) : false,
    players: players.map((p) => ({ active: p.isActive, hasIndex: p.currentHandicapIndex !== null, account: p.account })),
    teams: data ? data.teams.filter((t) => t.players.length === 2 && t.players.every(Boolean)).length : 0,
    courses: courses.map((c) => ({
      name: c.name,
      active: c.isActive,
      frontHoles: c.holes.filter((h) => h.number <= 9).length,
      backHoles: c.holes.filter((h) => h.number >= 10).length,
      tees: c.tees.map((t) => ({ front: t.front !== null, back: t.back !== null, full: t.courseRating !== null && t.slopeRating !== null })),
    })),
    matchDates: regular.map((m) => m.date),
    nines: [...new Set(regular.map((m) => (m.startHole === 1 ? "front" : m.startHole === 10 ? "back" : "other") as "front" | "back" | "other"))],
  });
  const uninvited = players.filter((p) => p.isActive && p.account === "none").length;
  return { season, steps, uninvited };
});

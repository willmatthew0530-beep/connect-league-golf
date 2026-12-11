// Pure functions that turn league data into dashboard figures.
// No database access here, so everything is unit-tested.

import type { Leaderboard } from "./leaderboards";
import type { MatchSummary, Season, StandingRow, Team } from "./types";

const LEAGUE_TIME_ZONE = "America/Toronto";

/** Today's date (YYYY-MM-DD) at Hidden Lake. */
export function leagueToday(now: Date = new Date()): string {
  // Local layout previews can pretend it's another day (never on Vercel).
  if (typeof process !== "undefined" && !process.env.VERCEL && process.env.LOCAL_TODAY && /^\d{4}-\d{2}-\d{2}$/.test(process.env.LOCAL_TODAY)) {
    return process.env.LOCAL_TODAY;
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: LEAGUE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The season the app should feature: running, then upcoming, then most recent. */
export function pickCurrentSeason(seasons: Season[]): Season | null {
  const byStartDesc = [...seasons].sort((a, b) => b.startDate.localeCompare(a.startDate));
  return (
    byStartDesc.find((s) => s.status === "active" || s.status === "playoffs") ??
    [...seasons]
      .filter((s) => s.status === "scheduled" || s.status === "draft")
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ??
    byStartDesc[0] ??
    null
  );
}

const DONE: MatchSummary["status"][] = ["final", "cancelled"];
const OPEN: MatchSummary["status"][] = ["scheduled", "in_progress", "submitted", "postponed"];

function byDateThenWeek(a: MatchSummary, b: MatchSummary) {
  return a.date.localeCompare(b.date) || a.weekNumber - b.weekNumber || (a.teeTime ?? "").localeCompare(b.teeTime ?? "");
}

export interface SeasonProgress {
  totalWeeks: number;
  completedWeeks: number;
  totalMatches: number;
  finalMatches: number;
  percent: number; // 0-100, by matches
}

/** Regular-season progress. A week is complete when every match in it is final or cancelled. */
export function seasonProgress(matches: MatchSummary[]): SeasonProgress {
  const regular = matches.filter((m) => m.stage === "regular");
  const weeks = new Map<number, MatchSummary[]>();
  for (const m of regular) weeks.set(m.weekNumber, [...(weeks.get(m.weekNumber) ?? []), m]);
  const completedWeeks = [...weeks.values()].filter((ms) => ms.every((m) => DONE.includes(m.status))).length;
  const counted = regular.filter((m) => m.status !== "cancelled");
  const finalMatches = counted.filter((m) => m.status === "final").length;
  return {
    totalWeeks: weeks.size,
    completedWeeks,
    totalMatches: counted.length,
    finalMatches,
    percent: counted.length === 0 ? 0 : Math.round((finalMatches / counted.length) * 100),
  };
}

/** Matches not yet played, from today on, soonest first. */
export function upcomingMatches(matches: MatchSummary[], today: string, limit = 5): MatchSummary[] {
  return matches
    .filter((m) => OPEN.includes(m.status) && m.date >= today)
    .sort(byDateThenWeek)
    .slice(0, limit);
}

/** The next match, optionally for one team. */
export function nextMatch(matches: MatchSummary[], today: string, teamId?: string | null): MatchSummary | null {
  const mine = teamId ? matches.filter((m) => m.teamA.id === teamId || m.teamB.id === teamId) : matches;
  return upcomingMatches(mine, today, 1)[0] ?? null;
}

/**
 * Where a match stands for the people playing it:
 * - "upcoming": before match day; scoring isn't open yet
 * - "ready": match day (or later) and nobody has started; show Begin match
 * - "live": scores are going in or waiting on confirmation; show Continue
 * - "final", or "off" for a postponed or cancelled match
 */
export type MatchPhase = "upcoming" | "ready" | "live" | "final" | "off";

export function matchPhase(m: Pick<MatchSummary, "status" | "date">, today: string, holesScored = 0): MatchPhase {
  if (m.status === "final") return "final";
  if (m.status === "cancelled" || m.status === "postponed") return "off";
  if (m.status === "in_progress" || m.status === "submitted" || holesScored > 0) return "live";
  return m.date <= today ? "ready" : "upcoming";
}

/** A team's match to play now: one already under way, or one due today or overdue. */
export function currentMatch(matches: MatchSummary[], today: string, teamId: string | null | undefined): MatchSummary | null {
  if (!teamId) return null;
  const mine = matches.filter((m) => m.teamA.id === teamId || m.teamB.id === teamId).sort(byDateThenWeek);
  return mine.find((m) => matchPhase(m, today) === "live") ?? mine.find((m) => matchPhase(m, today) === "ready") ?? null;
}

/** Final results, most recent first. */
export function recentResults(matches: MatchSummary[], limit = 4): MatchSummary[] {
  return matches
    .filter((m) => m.status === "final")
    .sort((a, b) => byDateThenWeek(b, a))
    .slice(0, limit);
}

export interface Leader {
  label: string;
  value: string;
  /** Team results (scramble) or an individual's own scores. */
  basis: "team" | "individual";
  playerId?: string;
  teamId?: string;
  name: string;
}

/**
 * Category leaders. Team categories come from the standings; individual
 * categories come only from individual scores (never scramble scores).
 * Returns only categories that have real results.
 */
export function leagueLeaders(standings: StandingRow[], individual: Leaderboard[], playerNames: Map<string, string>): Leader[] {
  const leaders: Leader[] = [];
  const played = standings.filter((s) => s.matchesPlayed > 0);
  if (played.length) {
    const top = played[0];
    leaders.push({ label: "Most points", value: formatNumber(top.points), basis: "team", teamId: top.team.id, name: top.team.name });
    const diff = [...played].sort((a, b) => b.holeDifferential - a.holeDifferential || a.rank - b.rank)[0];
    leaders.push({ label: "Best hole differential", value: signed(diff.holeDifferential), basis: "team", teamId: diff.team.id, name: diff.team.name });
  }
  const pick = (key: string, label: string, fmt: (n: number) => string) => {
    const e = individual.find((b) => b.key === key)?.entries[0];
    if (e) leaders.push({ label, value: fmt(e.value), basis: "individual", playerId: e.playerId, name: playerNames.get(e.playerId) ?? "" });
  };
  pick("avg_gross", "Lowest individual average", formatNumber);
  pick("birdies", "Most individual birdies", String);
  return leaders;
}

export interface PlayersOfTheWeek {
  weekNumber: number;
  match: MatchSummary;
  team: Team;
  holesUp: number;
}

/**
 * Players of the week: from the most recent completed week, the winning team
 * with the biggest margin (holes won minus holes lost). In a scramble both
 * partners share the honour. Ties go to the earlier tee time.
 */
export function playersOfTheWeek(matches: MatchSummary[], teams: Team[]): PlayersOfTheWeek | null {
  const regular = matches.filter((m) => m.stage === "regular");
  const weeks = [...new Set(regular.map((m) => m.weekNumber))].sort((a, b) => b - a);
  for (const week of weeks) {
    const inWeek = regular.filter((m) => m.weekNumber === week);
    if (!inWeek.every((m) => DONE.includes(m.status))) continue;
    const wins = inWeek
      .filter((m) => m.status === "final" && m.winnerTeamId && m.teamAHolesWon !== null && m.teamBHolesWon !== null)
      .map((m) => ({ m, up: Math.abs((m.teamAHolesWon as number) - (m.teamBHolesWon as number)) }))
      .sort((a, b) => b.up - a.up || (a.m.teeTime ?? "").localeCompare(b.m.teeTime ?? ""));
    const best = wins[0];
    if (!best) return null;
    const team = teams.find((t) => t.id === best.m.winnerTeamId);
    return team ? { weekNumber: week, match: best.m, team, holesUp: best.up } : null;
  }
  return null;
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** "Thu, May 6" style date for a YYYY-MM-DD string, without time-zone shifts. */
export function formatMatchDate(date: string, opts: { weekday?: boolean; year?: boolean } = { weekday: true }): string {
  const [y, m, d] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    weekday: opts.weekday ? "short" : undefined,
    month: "short",
    day: "numeric",
    year: opts.year ? "numeric" : undefined,
  }).format(utc);
}

/** "5:30 p.m." from "17:30:00". */
export function formatTeeTime(time: string | null): string | null {
  if (!time) return null;
  const [h, min] = time.split(":").map(Number);
  const utc = new Date(Date.UTC(2000, 0, 1, h, min));
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(utc);
}

export function playerName(p: { firstName: string; lastName: string }): string {
  return `${p.firstName} ${p.lastName}`;
}

export function teamPlayersLabel(team: Team): string {
  return `${playerName(team.players[0])} & ${playerName(team.players[1])}`;
}


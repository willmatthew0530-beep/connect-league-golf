// Pure functions that turn league data into dashboard figures.
// No database access here, so everything is unit-tested.

import type { MatchSummary, PlayerSeasonStats, Season, StandingRow, Team } from "./types";

const LEAGUE_TIME_ZONE = "America/Toronto";

/** Today's date (YYYY-MM-DD) at Hidden Lake. */
export function leagueToday(now: Date = new Date()): string {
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
  playerId?: string;
  teamId?: string;
  name: string;
}

/**
 * Category leaders. Returns only categories that have real results;
 * an empty list means nothing has been played yet.
 */
export function leagueLeaders(
  standings: StandingRow[],
  stats: PlayerSeasonStats[],
  playerNames: Map<string, string>,
  minRounds = 1,
): Leader[] {
  const leaders: Leader[] = [];
  const played = standings.filter((s) => s.matchesPlayed > 0);

  const topPoints = [...played].sort((a, b) => b.points - a.points || b.differential - a.differential)[0];
  if (topPoints) {
    leaders.push({ label: "Most points", value: formatNumber(topPoints.points), teamId: topPoints.team.id, name: topPoints.team.name });
  }
  const topDiff = [...played].sort((a, b) => b.differential - a.differential || b.points - a.points)[0];
  if (topDiff) {
    leaders.push({ label: "Best hole differential", value: signed(topDiff.differential), teamId: topDiff.team.id, name: topDiff.team.name });
  }

  const qualified = stats.filter((s) => s.roundsPlayed >= minRounds);
  const lowAvg = qualified
    .filter((s) => s.averageScore !== null)
    .sort((a, b) => (a.averageScore as number) - (b.averageScore as number))[0];
  if (lowAvg) {
    leaders.push({ label: "Lowest scoring average", value: formatNumber(lowAvg.averageScore as number), playerId: lowAvg.playerId, name: playerNames.get(lowAvg.playerId) ?? "" });
  }
  const birdies = [...qualified].sort((a, b) => b.birdies - a.birdies)[0];
  if (birdies && birdies.birdies > 0) {
    leaders.push({ label: "Most birdies", value: String(birdies.birdies), playerId: birdies.playerId, name: playerNames.get(birdies.playerId) ?? "" });
  }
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

/** Standings sorted for display: by rank if set, otherwise points, differential, then name. */
export function sortStandings(rows: StandingRow[]): StandingRow[] {
  return [...rows].sort(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      b.points - a.points ||
      b.differential - a.differential ||
      a.team.name.localeCompare(b.team.name),
  );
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

/** Quarterfinal pairings for an 8-team bracket by seed: 1v8, 4v5, 2v7, 3v6 (bracket order). */
export function quarterfinalPairs<T>(seeded: T[]): [{ seed: number; team: T }, { seed: number; team: T }][] {
  if (seeded.length < 8) return [];
  const s = (n: number) => ({ seed: n, team: seeded[n - 1] });
  return [
    [s(1), s(8)],
    [s(4), s(5)],
    [s(2), s(7)],
    [s(3), s(6)],
  ];
}

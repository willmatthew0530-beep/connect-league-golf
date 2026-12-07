// Converts stored rows into the view models pages use.

import type {
  MatchSummary, PlayerRef, PlayerSeasonStats, Season, StandingRow, Team,
} from "@/lib/league/types";
import type { CourseRow, MatchRow, PlayerRow, SeasonRow, StandingDbRow, StatsRow, TeamRow } from "./rows";

const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

export function toSeason(r: SeasonRow): Season {
  return { id: r.id, name: r.name, startDate: r.start_date, endDate: r.end_date, status: r.status };
}

export function toPlayerRef(p: PlayerRow | undefined, fallbackId: string): PlayerRef {
  return p
    ? { id: p.id, firstName: p.first_name, lastName: p.last_name }
    : { id: fallbackId, firstName: "Unknown", lastName: "player" };
}

export function toTeams(rows: TeamRow[], players: PlayerRow[]): Team[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    logoUrl: t.logo_url,
    players: [toPlayerRef(byId.get(t.player_1_id), t.player_1_id), toPlayerRef(byId.get(t.player_2_id), t.player_2_id)],
  }));
}

export function toMatchSummaries(rows: MatchRow[], teams: Team[], courses: CourseRow[]): MatchSummary[] {
  const team = new Map(teams.map((t) => [t.id, t]));
  const course = new Map(courses.map((c) => [c.id, c]));
  const ref = (teamId: string) => {
    const t = team.get(teamId);
    return t ? { id: t.id, name: t.name, slug: t.slug } : { id: teamId, name: "Unknown team", slug: "" };
  };
  return rows.map((m) => ({
    id: m.id,
    seasonId: m.season_id,
    stage: m.stage,
    weekNumber: m.week_number,
    playoffRound: m.playoff_round,
    date: m.match_date,
    teeTime: m.tee_time,
    courseName: course.get(m.course_id)?.name ?? "Course",
    courseId: m.course_id,
    startHole: m.start_hole,
    finishHole: ((m.start_hole + 7) % 18) + 1,
    teeId: m.tee_id,
    status: m.status,
    teamA: ref(m.team_a_id),
    teamB: ref(m.team_b_id),
    winnerTeamId: m.winner_team_id,
    teamAHolesWon: m.team_a_holes_won,
    teamBHolesWon: m.team_b_holes_won,
    margin: m.result_margin,
  }));
}

/**
 * Standings rows for every team in the season. Teams with no stored row yet
 * (nothing played) appear with zeros.
 */
export function toStandings(rows: StandingDbRow[], teams: Team[]): StandingRow[] {
  const byTeam = new Map(rows.map((r) => [r.team_id, r]));
  return teams.map((team) => {
    const r = byTeam.get(team.id);
    return {
      team,
      matchesPlayed: r?.matches_played ?? 0,
      wins: r?.wins ?? 0,
      losses: r?.losses ?? 0,
      ties: r?.ties ?? 0,
      points: r ? Number(r.points) : 0,
      differential: r?.match_differential ?? 0,
      holesWon: r?.holes_won ?? 0,
      rank: r?.current_rank ?? null,
      seed: r?.current_seed ?? null,
    };
  });
}

export function toStats(r: StatsRow): PlayerSeasonStats {
  return {
    playerId: r.player_id,
    seasonId: r.season_id,
    roundsPlayed: r.rounds_played,
    averageScore: num(r.average_score),
    lowestScore: r.lowest_score,
    birdies: r.birdies,
    pars: r.pars,
    wins: r.wins,
    losses: r.losses,
    ties: r.ties,
  };
}

// Converts stored rows into the view models pages use.

import type {
  MatchSummary, PlayerRef, PlayerSeasonStats, Season, StandingRow, Team,
} from "@/lib/league/types";
import type { StandingLine, StandingsMatch } from "@/lib/league/standings";
import type { CourseRow, MatchRow, PlayerRow, ScorecardRow, SeasonRow, StatsRow, TeamRow } from "./rows";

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
    description: t.description ?? null,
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
    bracketSlot: m.bracket_slot ?? null,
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
 * Final regular-season matches in the shape the standings engine needs.
 * Net totals come from the scorecard and only count complete 9-hole cards.
 */
export function toStandingsMatches(rows: MatchRow[], cards: ScorecardRow[]): StandingsMatch[] {
  const byMatch = new Map<string, ScorecardRow[]>();
  for (const c of cards) if (c.hole_sequence <= 9) byMatch.set(c.match_id, [...(byMatch.get(c.match_id) ?? []), c]);
  const total = (list: ScorecardRow[], side: "a" | "b") => {
    const nets = list.map((c) => (side === "a" ? c.team_a_net : c.team_b_net));
    return nets.length === 9 && nets.every((n) => n !== null) ? (nets as number[]).reduce((a, b) => a + b, 0) : null;
  };
  return rows
    .filter((m) => m.stage === "regular" && m.status === "final")
    .map((m) => {
      const list = byMatch.get(m.id) ?? [];
      return {
        id: m.id,
        round: m.week_number,
        teamA: m.team_a_id,
        teamB: m.team_b_id,
        winner: m.winner_team_id,
        aHolesWon: m.team_a_holes_won ?? 0,
        bHolesWon: m.team_b_holes_won ?? 0,
        aPoints: num(m.team_a_points ?? null),
        bPoints: num(m.team_b_points ?? null),
        aNet: total(list, "a"),
        bNet: total(list, "b"),
      };
    });
}

/** Standings rows in display order. */
export function toStandingRows(lines: StandingLine[], teams: Team[]): StandingRow[] {
  const team = new Map(teams.map((t) => [t.id, t]));
  return lines
    .filter((l) => team.has(l.teamId))
    .map((l) => ({
      team: team.get(l.teamId) as Team,
      matchesPlayed: l.matchesPlayed,
      wins: l.wins,
      losses: l.losses,
      ties: l.ties,
      points: l.points,
      holesWon: l.holesWon,
      holesLost: l.holesLost,
      holeDifferential: l.holeDifferential,
      matchDifferential: l.matchDifferential,
      netAverage: l.netAverage,
      rank: l.rank,
      tied: l.tied,
      decidedBy: l.decidedBy,
    }));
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

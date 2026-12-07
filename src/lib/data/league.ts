import "server-only";
import { cache } from "react";
import { pickCurrentSeason, sortStandings } from "@/lib/league/dashboard";
import type {
  AdminOverview, MatchDetail, PlayerDetail, PlayerSummary, PlayoffEntry, Season, Viewer,
} from "@/lib/league/types";
import { toMatchSummaries, toSeason, toStandings, toStats, toTeams } from "./mappers";
import type { LeagueSource } from "./rows";
import { sampleMode, sampleSource } from "./sample-source";
import { supabaseSource } from "./supabase-source";

// Each function is cached for the length of one request, so a page and its
// components can ask for the same data without repeat queries.

export const getSource = cache(async (): Promise<LeagueSource> => {
  const mode = sampleMode();
  return mode ? sampleSource(mode) : supabaseSource();
});

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const v = await (await getSource()).viewer();
  if (!v || !v.profile.is_active) return null;
  return {
    userId: v.profile.id,
    name: v.profile.full_name || v.profile.email,
    email: v.profile.email,
    isAdmin: v.profile.role === "admin",
    playerId: v.playerId,
  };
});

export const getSeasons = cache(async (): Promise<Season[]> => {
  return (await (await getSource()).seasons()).map(toSeason);
});

export const getCurrentSeason = cache(async (): Promise<Season | null> => pickCurrentSeason(await getSeasons()));

const getPlayerRows = cache(async () => (await getSource()).players());
const getCourseRows = cache(async () => (await getSource()).courses());

export const getSeasonData = cache(async (seasonId: string) => {
  const src = await getSource();
  const [teamRows, players, courses, matchRows, standingRows] = await Promise.all([
    src.teams(seasonId),
    getPlayerRows(),
    getCourseRows(),
    src.matches(seasonId),
    src.standings(seasonId),
  ]);
  const teams = toTeams(teamRows, players);
  return {
    teams,
    matches: toMatchSummaries(matchRows, teams, courses),
    standings: sortStandings(toStandings(standingRows, teams)),
  };
});

export const getSeasonStats = cache(async (seasonId: string) => {
  return (await (await getSource()).stats({ seasonId })).map(toStats);
});

export const getMatchDetail = cache(async (matchId: string): Promise<MatchDetail | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return null;
  const src = await getSource();
  const row = await src.match(matchId);
  if (!row) return null;
  const [{ teams }, courses, cards, holes] = await Promise.all([
    getSeasonData(row.season_id),
    getCourseRows(),
    src.scorecards(matchId),
    src.holes(row.course_id),
  ]);
  const [summary] = toMatchSummaries([row], teams, courses);
  const holeInfo = new Map(holes.map((h) => [h.hole_number, h]));
  return {
    ...summary,
    teamAStrokes: row.team_a_strokes,
    teamBStrokes: row.team_b_strokes,
    holes: cards.map((c) => ({
      sequence: c.hole_sequence,
      courseHoleNumber: c.course_hole_number,
      par: holeInfo.get(c.course_hole_number)?.par ?? null,
      strokeIndex: holeInfo.get(c.course_hole_number)?.stroke_index ?? null,
      teamAGross: c.team_a_gross,
      teamBGross: c.team_b_gross,
      teamANet: c.team_a_net,
      teamBNet: c.team_b_net,
      winner: c.hole_winner,
    })),
  };
});

export const getPlayers = cache(async (): Promise<PlayerSummary[]> => {
  const [players, season] = await Promise.all([getPlayerRows(), getCurrentSeason()]);
  const teams = season ? (await getSeasonData(season.id)).teams : [];
  return players.map((p) => {
    const team = teams.find((t) => t.players.some((tp) => tp.id === p.id));
    return {
      id: p.id,
      firstName: p.first_name,
      lastName: p.last_name,
      isActive: p.is_active,
      currentHandicapIndex: p.current_handicap_index === null ? null : Number(p.current_handicap_index),
      team: team ? { id: team.id, name: team.name, slug: team.slug } : null,
    };
  });
});

export const getPlayerDetail = cache(async (playerId: string): Promise<PlayerDetail | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) return null;
  const src = await getSource();
  const [players, list, handicaps, stats, seasons] = await Promise.all([
    getPlayerRows(),
    getPlayers(),
    src.handicaps(playerId),
    src.stats({ playerId }),
    getSeasons(),
  ]);
  const row = players.find((p) => p.id === playerId);
  const summary = list.find((p) => p.id === playerId);
  if (!row || !summary) return null;
  const seasonName = new Map(seasons.map((s) => [s.id, s.name]));
  const seasonStart = new Map(seasons.map((s) => [s.id, s.startDate]));
  return {
    ...summary,
    previousHandicapIndex: row.previous_handicap_index === null ? null : Number(row.previous_handicap_index),
    handicapHistory: handicaps.map((h) => ({
      index: Number(h.handicap_index),
      effectiveDate: h.effective_date,
      source: h.source,
      reference: h.source_reference,
    })),
    seasons: stats
      .map((s) => ({ ...toStats(s), seasonName: seasonName.get(s.season_id) ?? "Season" }))
      .sort((a, b) => (seasonStart.get(b.seasonId) ?? "").localeCompare(seasonStart.get(a.seasonId) ?? "")),
  };
});

export const getPlayoffs = cache(async (seasonId: string): Promise<PlayoffEntry[]> => {
  return (await (await getSource()).playoffs(seasonId)).map((p) => ({
    teamId: p.team_id,
    seed: p.seed,
    round: p.round,
    matchId: p.match_id,
    status: p.advancement_status,
  }));
});

export const getAdminOverview = cache(async (): Promise<AdminOverview> => {
  const src = await getSource();
  const [seasons, players, courses, season, counts, withHoles] = await Promise.all([
    getSeasons(),
    getPlayerRows(),
    getCourseRows(),
    getCurrentSeason(),
    src.memberCounts(),
    src.coursesWithHoles(),
  ]);
  const data = season ? await getSeasonData(season.id) : null;
  return {
    seasons: seasons.length,
    players: players.length,
    activePlayers: players.filter((p) => p.is_active).length,
    courses: courses.length,
    coursesWithHoles: withHoles,
    teamsInCurrentSeason: data?.teams.length ?? 0,
    matchesInCurrentSeason: data?.matches.length ?? 0,
    members: counts.members,
    admins: counts.admins,
  };
});

export const isSampleData = () => sampleMode() !== null;

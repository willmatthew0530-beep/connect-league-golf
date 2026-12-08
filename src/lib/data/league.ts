import "server-only";
import { cache } from "react";
import { pickCurrentSeason, sortStandings } from "@/lib/league/dashboard";
import { handicapSettings, type HandicapSettings } from "@/lib/league/handicap";
import { strokesOnHole } from "@/lib/league/match-play";
import { EMPTY_LINE, headToHead, partnershipKey, resultFor, statLine, type Round } from "@/lib/league/stats";
import type {
  AdminOverview, AdminPlayer, AdminPlayerDetail, AdminSchedule, AdminSeason, CourseInfo, HandicapScore, MatchDetail, MatchEvent, MatchHandicapSnapshot, PlayerProfile, PlayerSummary, PlayoffEntry, Season, Team, TeamProfile, Viewer,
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

const getSeasonRows = cache(async () => (await getSource()).seasons());

export const getSeasons = cache(async (): Promise<Season[]> => (await getSeasonRows()).map(toSeason));

export interface SeasonRules {
  handicap: HandicapSettings;
  requireConfirmation: boolean;
  points: { win: number; tie: number; loss: number };
}

export const getSeasonRules = cache(async (seasonId: string): Promise<SeasonRules> => {
  const row = (await getSeasonRows()).find((s) => s.id === seasonId);
  const c = (row?.config ?? {}) as Record<string, unknown>;
  const p = (c.points ?? {}) as Record<string, unknown>;
  const n = (v: unknown, d: number) => (typeof v === "number" ? v : d);
  return {
    handicap: handicapSettings(c),
    requireConfirmation: c.require_opponent_confirmation !== false,
    points: { win: n(p.win, 2), tie: n(p.tie, 1), loss: n(p.loss, 0) },
  };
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
  const nineSi = cards.filter((c) => c.hole_sequence <= 9).map((c) => holeInfo.get(c.course_hole_number)?.stroke_index ?? null);
  const haveSi = nineSi.every((si) => si !== null);
  const strokesFor = (strokes: number) =>
    cards.map((c) => {
      const si = holeInfo.get(c.course_hole_number)?.stroke_index;
      return haveSi && si !== undefined && strokes > 0 ? strokesOnHole(strokes, si, nineSi as number[]) : 0;
    });
  return {
    ...summary,
    teamAStrokes: row.team_a_strokes,
    teamBStrokes: row.team_b_strokes,
    strokesA: strokesFor(row.team_a_strokes),
    strokesB: strokesFor(row.team_b_strokes),
    teamAConfirmedAt: row.team_a_confirmed_at ?? null,
    teamBConfirmedAt: row.team_b_confirmed_at ?? null,
    handicapSnapshot: (row.handicap_snapshot as MatchHandicapSnapshot | null | undefined) ?? null,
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
  const [players, season, src] = await Promise.all([getPlayerRows(), getCurrentSeason(), getSource()]);
  const teams = season ? (await getSeasonData(season.id)).teams : [];
  const photos = await src.photoUrls(players.map((p) => p.photo_path ?? "").filter(Boolean));
  return players.map((p) => {
    const team = teams.find((t) => t.players.some((tp) => tp.id === p.id));
    return {
      id: p.id,
      firstName: p.first_name,
      lastName: p.last_name,
      isActive: p.is_active,
      photoUrl: p.photo_path ? photos.get(p.photo_path) ?? null : null,
      currentHandicapIndex: p.current_handicap_index === null ? null : Number(p.current_handicap_index),
      team: team ? { id: team.id, name: team.name, slug: team.slug } : null,
    };
  });
});

// ---------------------------------------------------------------------------
// History across all seasons, for profiles and head-to-head records
// ---------------------------------------------------------------------------

export const getLeagueHistory = cache(async () => {
  const src = await getSource();
  const [seasons, teamRows, players, matchRows, holes, playoffs, courses] = await Promise.all([
    getSeasons(), src.allTeams(), getPlayerRows(), src.allMatches(), src.allHoles(), src.allPlayoffs(), getCourseRows(),
  ]);
  const teams = toTeams(teamRows, players);
  const finals = matchRows.filter((m) => m.status === "final");
  const cards = await src.scorecardsFor(finals.map((m) => m.id));
  const par = new Map(holes.map((h) => [`${h.course_id}:${h.hole_number}`, h.par]));
  const cardsByMatch = new Map<string, typeof cards>();
  for (const c of cards) cardsByMatch.set(c.match_id, [...(cardsByMatch.get(c.match_id) ?? []), c]);

  /** Every final round a team played, from that team's side. */
  const roundsFor = (teamId: string): Round[] =>
    finals
      .filter((m) => m.team_a_id === teamId || m.team_b_id === teamId)
      .map((m) => {
        const isA = m.team_a_id === teamId;
        const holesPlayed = (cardsByMatch.get(m.id) ?? [])
          .filter((c) => c.hole_sequence <= 9)
          .sort((a, b) => a.hole_sequence - b.hole_sequence)
          .map((c) => ({ gross: isA ? c.team_a_gross : c.team_b_gross, par: par.get(`${m.course_id}:${c.course_hole_number}`) ?? null }));
        return {
          matchId: m.id, seasonId: m.season_id, date: m.match_date, teamId,
          opponentTeamId: isA ? m.team_b_id : m.team_a_id, result: resultFor(teamId, m.winner_team_id), holes: holesPlayed,
        };
      });

  const keyOf = new Map(teams.map((t) => [t.id, partnershipKey([t.players[0].id, t.players[1].id])]));
  return {
    seasons, teams, playoffs, roundsFor, keyOf,
    matches: toMatchSummaries(matchRows, teams, courses),
    seasonOf: new Map(teamRows.map((t) => [t.id, t.season_id])),
  };
});

export const getPlayerProfile = cache(async (playerId: string): Promise<PlayerProfile | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) return null;
  const src = await getSource();
  const [players, list, handicaps, history] = await Promise.all([getPlayerRows(), getPlayers(), src.handicaps(playerId), getLeagueHistory()]);
  const row = players.find((p) => p.id === playerId);
  const summary = list.find((p) => p.id === playerId);
  if (!row || !summary) return null;

  const start = new Map(history.seasons.map((s) => [s.id, s.startDate]));
  const name = new Map(history.seasons.map((s) => [s.id, s.name]));
  const myTeams = history.teams
    .filter((t) => t.players.some((p) => p.id === playerId))
    .map((t) => ({ team: t, seasonId: history.seasonOf.get(t.id) as string }))
    .sort((a, b) => (start.get(b.seasonId) ?? "").localeCompare(start.get(a.seasonId) ?? ""));
  const seasons = myTeams.map(({ team, seasonId }) => ({
    seasonId,
    seasonName: name.get(seasonId) ?? "Season",
    team: { id: team.id, name: team.name, slug: team.slug },
    line: statLine(history.roundsFor(team.id)),
  }));
  return {
    ...summary,
    previousHandicapIndex: row.previous_handicap_index === null ? null : Number(row.previous_handicap_index),
    handicapHistory: handicaps.map((h) => ({ index: Number(h.handicap_index), effectiveDate: h.effective_date, source: h.source, reference: h.source_reference })),
    seasons,
    career: myTeams.length ? statLine(myTeams.flatMap(({ team }) => history.roundsFor(team.id))) : EMPTY_LINE,
  };
});

export const getTeamProfile = cache(async (teamId: string): Promise<TeamProfile | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) return null;
  const [history, players] = await Promise.all([getLeagueHistory(), getPlayers()]);
  const team = history.teams.find((t) => t.id === teamId);
  if (!team) return null;
  const seasonId = history.seasonOf.get(team.id) as string;
  const season = history.seasons.find((s) => s.id === seasonId) as Season;
  const { standings, matches, teams: seasonTeams } = await getSeasonData(seasonId);
  const standingIndex = standings.findIndex((s) => s.team.id === team.id);
  const standing = standingIndex >= 0 ? standings[standingIndex] : null;
  const played = standings.some((s) => s.matchesPlayed > 0);

  const key = history.keyOf.get(team.id) as string;
  const sameTeams = history.teams.filter((t) => history.keyOf.get(t.id) === key);
  const allRounds = sameTeams.flatMap((t) => history.roundsFor(t.id));
  const nameByKey = new Map<string, Team>();
  // Prefer this season's team for each opponent partnership, else the latest.
  for (const t of history.teams) {
    const k = history.keyOf.get(t.id) as string;
    if (!nameByKey.has(k) || history.seasonOf.get(t.id) === seasonId) nameByKey.set(k, t);
  }
  const h2h = headToHead(allRounds, (id) => history.keyOf.get(id))
    .map((h) => {
      const opp = nameByKey.get(h.opponentKey);
      return {
        opponentName: opp?.name ?? "Former team",
        opponentTeamId: opp && seasonTeams.some((t) => t.id === opp.id) ? opp.id : null,
        wins: h.wins, losses: h.losses, ties: h.ties,
      };
    })
    .sort((a, b) => a.opponentName.localeCompare(b.opponentName));

  const seasonName = new Map(history.seasons.map((s) => [s.id, s.name]));
  const championships = history.playoffs
    .filter((p) => p.advancement_status === "champion" && history.keyOf.get(p.team_id) === key)
    .map((p) => ({ seasonId: p.season_id, seasonName: seasonName.get(p.season_id) ?? "Season" }));

  const teamPlayers = team.players.map((p) => players.find((x) => x.id === p.id)).filter((p): p is PlayerSummary => Boolean(p));
  const hcps = teamPlayers.map((p) => p.currentHandicapIndex);
  return {
    team,
    season,
    standing,
    rankLabel: standing && played ? `${standing.rank ?? standingIndex + 1} of ${standings.length}` : null,
    players: teamPlayers,
    combinedHandicapIndex: hcps.length === 2 && hcps.every((h) => h !== null) ? Math.round(((hcps[0] as number) + (hcps[1] as number)) * 10) / 10 : null,
    line: statLine(history.roundsFor(team.id)),
    matches: matches.filter((m) => m.teamA.id === team.id || m.teamB.id === team.id),
    headToHead: h2h,
    championships,
    pastSeasons: sameTeams
      .filter((t) => t.id !== team.id)
      .map((t) => {
        const sid = history.seasonOf.get(t.id) as string;
        return { seasonId: sid, seasonName: seasonName.get(sid) ?? "Season", teamId: t.id, teamName: t.name, line: statLine(history.roundsFor(t.id)) };
      }),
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

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const getAdminPlayers = cache(async (): Promise<AdminPlayer[]> => {
  const [rows, list] = await Promise.all([getPlayerRows(), getPlayers()]);
  const byId = new Map(list.map((p) => [p.id, p]));
  return rows
    .map((r) => ({
      ...(byId.get(r.id) as PlayerSummary),
      email: r.email,
      account: r.user_id ? ("linked" as const) : r.invited_at ? ("invited" as const) : ("none" as const),
      invitedAt: r.invited_at,
    }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
});

export const getAdminPlayer = cache(async (playerId: string): Promise<AdminPlayerDetail | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) return null;
  const src = await getSource();
  const [list, rows, handicaps, teams, viewer] = await Promise.all([
    getAdminPlayers(), getPlayerRows(), src.handicaps(playerId), src.allTeams(), getViewer(),
  ]);
  const p = list.find((x) => x.id === playerId);
  const row = rows.find((x) => x.id === playerId);
  if (!p || !row) return null;
  return {
    ...p,
    handicapHistory: handicaps.map((h) => ({ index: Number(h.handicap_index), effectiveDate: h.effective_date, source: h.source, reference: h.source_reference })),
    hasHistory: Boolean(row.user_id) || handicaps.length > 0 || teams.some((t) => t.player_1_id === playerId || t.player_2_id === playerId),
    isViewer: Boolean(viewer?.playerId && viewer.playerId === playerId),
  };
});

export const getAdminSeason = cache(async (seasonId: string): Promise<AdminSeason | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return null;
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) return null;
  const src = await getSource();
  const [{ teams }, matches, players] = await Promise.all([getSeasonData(seasonId), src.matches(seasonId), getPlayerRows()]);
  const finals = matches.filter((m) => m.status === "final");
  const taken = new Set(teams.flatMap((t) => t.players.map((p) => p.id)));
  return {
    season,
    teams: teams
      .map((t) => ({ ...t, finalMatches: finals.filter((m) => m.team_a_id === t.id || m.team_b_id === t.id).length }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    available: players
      .filter((p) => p.is_active && !taken.has(p.id))
      .map((p) => ({ id: p.id, firstName: p.first_name, lastName: p.last_name }))
      .sort((a, b) => a.lastName.localeCompare(b.lastName)),
    matches: matches.length,
  };
});

export const getCourses = cache(async (): Promise<CourseInfo[]> => {
  const src = await getSource();
  const [courses, holes, tees, matches] = await Promise.all([getCourseRows(), src.allHoles(), src.tees(), src.allMatches()]);
  return courses.map((c) => ({
    id: c.id,
    name: c.name,
    facility: c.facility,
    city: c.city,
    isActive: c.is_active,
    dataSource: c.data_source,
    notes: c.notes,
    holes: holes
      .filter((h) => h.course_id === c.id)
      .sort((a, b) => a.hole_number - b.hole_number)
      .map((h) => ({ number: h.hole_number, par: h.par, strokeIndex: h.stroke_index, yardage: h.yardage })),
    tees: tees
      .filter((t) => t.course_id === c.id)
      .map((t) => ({
        id: t.id, courseId: t.course_id, name: t.name,
        courseRating: t.course_rating === null ? null : Number(t.course_rating),
        slopeRating: t.slope_rating, dataSource: t.data_source, verifiedAt: t.verified_at,
        front: t.front_course_rating !== null && t.front_slope_rating !== null ? { courseRating: Number(t.front_course_rating), slopeRating: t.front_slope_rating } : null,
        back: t.back_course_rating !== null && t.back_slope_rating !== null ? { courseRating: Number(t.back_course_rating), slopeRating: t.back_slope_rating } : null,
      })),
    matches: matches.filter((m) => m.course_id === c.id).length,
  }));
});

export const getAdminSchedule = cache(async (seasonId: string): Promise<AdminSchedule | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return null;
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) return null;
  const [{ teams, matches }, courses] = await Promise.all([getSeasonData(seasonId), getCourses()]);
  return { season, teams: [...teams].sort((a, b) => a.name.localeCompare(b.name)), matches, courses };
});

export const getMatchEvents = cache(async (matchId: string): Promise<MatchEvent[]> => {
  const src = await getSource();
  const [events, viewer] = await Promise.all([src.matchEvents(matchId), getViewer()]);
  const profiles = viewer?.isAdmin ? await src.profiles() : [];
  const name = new Map(profiles.map((p) => [p.id, p.full_name || p.email]));
  return events.map((e) => ({
    id: e.id, kind: e.kind, side: e.side, reason: e.reason, details: e.details,
    actorName: e.actor_id ? name.get(e.actor_id) ?? null : null, at: e.created_at,
  }));
});

export const getHandicapScores = cache(async (playerId: string): Promise<HandicapScore[]> => {
  return (await (await getSource()).handicapScores(playerId)).map((s) => ({
    id: s.id, playedOn: s.played_on, courseName: s.course_name, teeName: s.tee_name, adjustedGross: s.adjusted_gross_score,
    courseRating: Number(s.course_rating), slopeRating: s.slope_rating, pcc: s.pcc, differential: Number(s.score_differential), source: s.source,
  }));
});

export const isSampleData = () => sampleMode() !== null;

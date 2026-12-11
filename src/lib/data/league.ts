import "server-only";
import { cache } from "react";
import { pickCurrentSeason } from "@/lib/league/dashboard";
import { handicapSettings, type HandicapSettings } from "@/lib/league/handicap";
import { strokesOnHole } from "@/lib/league/match-play";
import { EMPTY_LINE, headToHead, partnershipKey, resultFor, statLine, type Round } from "@/lib/league/stats";
import {
  handicapLeaderboards, individualLeaderboards, individualLine, matchLeaderboards, winPercentage, type IndexPoint, type IndividualRound,
} from "@/lib/league/leaderboards";
import type {
  AdminOverview, AdminPlayer, BracketData, IndividualRoundView, StatisticsView, AdminPlayerDetail, AdminSchedule, AdminSeason, CourseInfo, HandicapScore, MatchDetail, MatchEvent, MatchHandicapSnapshot, PlayerProfile, PlayerSummary, PlayoffEntry, Season, Team, TeamProfile, Viewer,
} from "@/lib/league/types";
import { buildBracket, seedsFromStandings, TEAMS_IN_BRACKET, type Slot } from "@/lib/league/playoffs";
import { computeStandings, standingsProgression, standingsRules, type StandingsRules } from "@/lib/league/standings";
import { toMatchSummaries, toSeason, toStandingRows, toStandingsMatches, toTeams } from "./mappers";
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

/** True once the season's handicap rules have been saved (not just defaults). */
export const getHandicapSaved = cache(async (seasonId: string): Promise<boolean> => {
  const row = (await getSeasonRows()).find((s) => s.id === seasonId);
  const c = (row?.config ?? {}) as Record<string, unknown>;
  return Boolean(c.handicap && typeof c.handicap === "object") || typeof c.handicap_mode === "string";
});

export const getCurrentSeason = cache(async (): Promise<Season | null> => pickCurrentSeason(await getSeasons()));

const getPlayerRows = cache(async () => (await getSource()).players());
const getCourseRows = cache(async () => (await getSource()).courses());

export const getStandingsRules = cache(async (seasonId: string): Promise<StandingsRules> => {
  const row = (await getSeasonRows()).find((s) => s.id === seasonId);
  return standingsRules(row?.config);
});

/**
 * A season's teams, matches and standings. Standings are worked out from the
 * final regular-season matches on every request, so they change the moment a
 * result is confirmed.
 */
export const getSeasonData = cache(async (seasonId: string) => {
  const src = await getSource();
  const [teamRows, players, courses, matchRows, rules] = await Promise.all([
    src.teams(seasonId),
    getPlayerRows(),
    getCourseRows(),
    src.matches(seasonId),
    getStandingsRules(seasonId),
  ]);
  const teams = toTeams(teamRows, players);
  // Team photos are stored paths; turn them into short-lived links.
  const stored = teams.map((t) => t.logoUrl).filter((u): u is string => Boolean(u) && !/^https?:/i.test(u as string));
  if (stored.length) {
    const signed = await src.photoUrls(stored);
    for (const t of teams) if (t.logoUrl && !/^https?:/i.test(t.logoUrl)) t.logoUrl = signed.get(t.logoUrl) ?? null;
  }
  const finals = matchRows.filter((m) => m.stage === "regular" && m.status === "final");
  const cards = await src.scorecardsFor(finals.map((m) => m.id));
  const results = toStandingsMatches(finals, cards);
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const ids = teams.map((t) => t.id);
  const { lines, unresolved } = computeStandings(ids, results, rules, nameOf);
  return {
    teams,
    matches: toMatchSummaries(matchRows, teams, courses),
    standings: toStandingRows(lines, teams),
    standingsInfo: {
      rules,
      unresolved,
      progression: standingsProgression(ids, results, rules, nameOf),
    },
  };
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
          matchId: m.id, seasonId: m.season_id, date: m.match_date, courseId: m.course_id, teamId,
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
  const [players, list, handicaps, history, allRounds, holes] = await Promise.all([
    getPlayerRows(), getPlayers(), src.handicaps(playerId), getLeagueHistory(), getIndividualRounds(), src.allHoles(),
  ]);
  const row = players.find((p) => p.id === playerId);
  const summary = list.find((p) => p.id === playerId);
  if (!row || !summary) return null;

  const start = new Map(history.seasons.map((s) => [s.id, s.startDate]));
  const name = new Map(history.seasons.map((s) => [s.id, s.name]));
  const myTeams = history.teams
    .filter((t) => t.players.some((p) => p.id === playerId))
    .map((t) => ({ team: t, seasonId: history.seasonOf.get(t.id) as string }))
    .sort((a, b) => (start.get(b.seasonId) ?? "").localeCompare(start.get(a.seasonId) ?? ""));
  const own = allRounds.filter((r) => r.playerId === playerId);
  const par = new Map(holes.map((h) => [`${h.course_id}:${h.hole_number}`, h.par]));
  const asInd = (r: IndividualRoundView): IndividualRound => ({
    id: r.id, playerId: r.playerId, date: r.date, courseId: r.courseId, gross: r.gross, net: r.net, holes: roundHoles(r, par),
  });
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
    individual: {
      seasons: history.seasons
        .map((s) => ({ seasonId: s.id, seasonName: s.name, line: individualLine(own.filter((r) => r.date >= s.startDate && r.date <= s.endDate).map(asInd)) }))
        .filter((s) => s.line.rounds > 0),
      career: individualLine(own.map(asInd)),
      rounds: own,
    },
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
    rankLabel: standing && played ? `${standing.tied ? "T" : ""}${standing.rank} of ${standings.length}` : null,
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
  const [rows, list, emails] = await Promise.all([getPlayerRows(), getPlayers(), (await getSource()).playerEmails()]);
  const byId = new Map(list.map((p) => [p.id, p]));
  return rows
    .map((r) => ({
      ...(byId.get(r.id) as PlayerSummary),
      email: emails.get(r.id) ?? "",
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

// ---------------------------------------------------------------------------
// Individual rounds and statistics
// ---------------------------------------------------------------------------

export const getIndividualRounds = cache(async (): Promise<IndividualRoundView[]> => {
  const src = await getSource();
  const [rows, players, courses] = await Promise.all([src.playerRounds(), getPlayerRows(), getCourseRows()]);
  const player = new Map(players.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const course = new Map(courses.map((c) => [c.id, c.name]));
  return rows
    .map((r) => ({
      id: r.id, playerId: r.player_id, playerName: player.get(r.player_id) ?? "Unknown player", date: r.played_on,
      courseId: r.course_id, courseName: course.get(r.course_id) ?? "Course", startHole: r.start_hole,
      gross: r.gross_score, net: r.net_score, courseHandicap: r.course_handicap, holeScores: r.hole_scores, notes: r.notes,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
});

/** Par for each hole of an individual round, in playing order (wrapping 18 to 1). */
export function roundHoles(r: IndividualRoundView, par: Map<string, number>): IndividualRound["holes"] {
  if (!r.holeScores) return null;
  return r.holeScores.map((gross, i) => ({ gross, par: par.get(`${r.courseId}:${((r.startHole - 1 + i) % 18) + 1}`) ?? null }));
}

export interface StatisticsQuery { season?: string; player?: string; team?: string; course?: string }

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Everything the statistics page shows, for the chosen filters. Team results
 * come from final scramble matches; individual scoring only from individual
 * rounds; handicaps from the index history.
 */
export const getStatistics = cache(async (q: StatisticsQuery): Promise<StatisticsView> => {
  const src = await getSource();
  const [history, current, playerRows, courses, rounds, handicapRows, holes] = await Promise.all([
    getLeagueHistory(), getCurrentSeason(), getPlayerRows(), getCourseRows(), getIndividualRounds(), src.allHandicaps(), src.allHoles(),
  ]);
  const seasons = history.seasons;
  const season = q.season === "all" ? null : seasons.find((s) => s.id === q.season) ?? current ?? seasons[0] ?? null;
  const courseId = q.course && courses.some((c) => c.id === q.course) ? q.course : null;
  const today = new Date().toISOString().slice(0, 10);
  const period = season ? { start: season.startDate, end: season.endDate < today || today < season.startDate ? season.endDate : today } : { start: "1900-01-01", end: [today, ...seasons.map((x) => x.endDate)].sort().at(-1) as string };
  const playerName = new Map(playerRows.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const nameOf = (id: string) => playerName.get(id) ?? "";

  // Teams in scope: this season's teams, or every partnership across seasons.
  const start = new Map(seasons.map((s) => [s.id, s.startDate]));
  const inSeason = season ? history.teams.filter((t) => history.seasonOf.get(t.id) === season.id) : history.teams;
  const groups = new Map<string, Team[]>();
  for (const t of inSeason) {
    const k = history.keyOf.get(t.id) as string;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const latest = (ts: Team[]) => [...ts].sort((a, b) => (start.get(history.seasonOf.get(b.id) as string) ?? "").localeCompare(start.get(history.seasonOf.get(a.id) as string) ?? ""))[0];
  const teamGroups = [...groups.values()].map((ts) => ({ team: latest(ts), ids: ts.map((t) => t.id) })).sort((a, b) => a.team.name.localeCompare(b.team.name));

  const roundsIn = (teamIds: string[]): Round[] =>
    teamIds.flatMap((id) => history.roundsFor(id)).filter((r) => !courseId || r.courseId === courseId);

  const teamResults = teamGroups.map(({ team, ids }) => {
    const line = statLine(roundsIn(ids));
    return { teamId: team.id, name: team.name, line, winPct: winPercentage(line) };
  });

  // Players in scope and their team scramble records.
  const scopePlayers = season
    ? [...new Set(inSeason.flatMap((t) => t.players.map((p) => p.id)))]
    : playerRows.filter((p) => p.is_active || history.teams.some((t) => t.players.some((x) => x.id === p.id))).map((p) => p.id);
  const teamsOf = (playerId: string) => inSeason.filter((t) => t.players.some((p) => p.id === playerId)).map((t) => t.id);
  const playerTeamLine = (playerId: string) => statLine(roundsIn(teamsOf(playerId)));
  const records = scopePlayers.map((playerId) => {
    const l = playerTeamLine(playerId);
    return { playerId, wins: l.wins, losses: l.losses, ties: l.ties };
  });

  // Individual rounds in scope.
  const par = new Map(holes.map((h) => [`${h.course_id}:${h.hole_number}`, h.par]));
  const scopedRounds = rounds.filter((r) => r.date >= period.start && r.date <= period.end && (!courseId || r.courseId === courseId));
  const asIndividual = (r: IndividualRoundView): IndividualRound => ({
    id: r.id, playerId: r.playerId, date: r.date, courseId: r.courseId, gross: r.gross, net: r.net, holes: roundHoles(r, par),
  });

  // Handicap histories.
  const histories = new Map<string, IndexPoint[]>();
  for (const h of handicapRows) {
    if (!scopePlayers.includes(h.player_id)) continue;
    histories.set(h.player_id, [...(histories.get(h.player_id) ?? []), { index: Number(h.handicap_index), date: h.effective_date }]);
  }

  // Focus: one player, or one team's two players.
  const focusTeam = q.team && UUID.test(q.team) ? history.teams.find((t) => t.id === q.team) ?? null : null;
  const focusTeamIds = focusTeam ? teamGroups.find((g) => g.ids.includes(focusTeam.id) || history.keyOf.get(g.team.id) === history.keyOf.get(focusTeam.id))?.ids ?? [] : [];
  const focusPlayerId = q.player && playerName.has(q.player) ? q.player : null;
  const focusIds = focusPlayerId ? [focusPlayerId] : focusTeam ? focusTeam.players.map((p) => p.id) : [];
  const focus = focusIds.length
    ? {
        title: focusPlayerId ? nameOf(focusPlayerId) : (focusTeam as Team).name,
        players: focusIds.map((playerId) => ({
          playerId,
          name: nameOf(playerId),
          individual: individualLine(scopedRounds.filter((r) => r.playerId === playerId).map(asIndividual)),
          team: playerTeamLine(playerId),
        })),
        team: focusTeam && !focusPlayerId ? statLine(roundsIn(focusTeamIds)) : null,
      }
    : null;

  const handicapSeries = focusIds.map((playerId) => {
    const all = (histories.get(playerId) ?? []).sort((a, b) => a.date.localeCompare(b.date));
    const before = all.filter((h) => h.date <= period.start).at(-1);
    const during = all.filter((h) => h.date > period.start && h.date <= period.end);
    return { playerId, name: nameOf(playerId), points: [...(before ? [before] : []), ...during] };
  });

  let progression: StatisticsView["progression"] = null;
  if (season) {
    const { standingsInfo, teams } = await getSeasonData(season.id);
    if (standingsInfo.progression.length) {
      progression = {
        rounds: standingsInfo.progression.map((p) => p.round),
        teams: [...teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({
          teamId: t.id, name: t.name, ranks: standingsInfo.progression.map((p) => p.ranks.get(t.id) as number),
        })),
      };
    }
  }

  const optionPlayers = scopePlayers
    .map((id) => playerRows.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({ id: p.id, firstName: p.first_name, lastName: p.last_name }))
    .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));

  return {
    scope: { seasonId: season?.id ?? null, playerId: focusPlayerId, teamId: focusTeam && !focusPlayerId ? focusTeam.id : null, courseId },
    seasons,
    season,
    options: {
      players: optionPlayers,
      teams: teamGroups.map((g) => ({ id: g.team.id, name: g.team.name, playerIds: g.team.players.map((p) => p.id) })),
      courses: courses.map((c) => ({ id: c.id, name: c.name })),
    },
    period,
    teamResults,
    progression,
    individualBoards: individualLeaderboards(scopedRounds.map(asIndividual), nameOf),
    matchBoards: matchLeaderboards(records, nameOf),
    handicapBoards: handicapLeaderboards(histories, period, nameOf),
    handicapSeries,
    focus,
    rounds: focusIds.length ? scopedRounds.filter((r) => focusIds.includes(r.playerId)) : scopedRounds.slice(0, 12),
    playerNames: Object.fromEntries(scopePlayers.map((id) => [id, nameOf(id)])),
  };
});

// ---------------------------------------------------------------------------
// Championship bracket
// ---------------------------------------------------------------------------

export const getBracket = cache(async (seasonId: string): Promise<BracketData | null> => {
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) return null;
  const src = await getSource();
  const [{ teams, matches, standings }, bracketRow, seedRows, eventRows, courses, viewer] = await Promise.all([
    getSeasonData(seasonId), src.playoffBracket(seasonId), src.playoffSeeds(seasonId), src.playoffEvents(seasonId), getCourseRows(), getViewer(),
  ]);
  const confirmed = bracketRow?.status === "confirmed" && seedRows.length === TEAMS_IN_BRACKET;
  const regularMatches = matches.filter((m) => m.stage === "regular");
  const regular = {
    total: regularMatches.length,
    unfinished: regularMatches.filter((m) => m.status !== "final" && m.status !== "cancelled").length,
    lastDate: regularMatches.filter((m) => m.status === "final").map((m) => m.date).sort().at(-1) ?? null,
  };
  const projected = seedsFromStandings(
    standings.map((r) => ({ teamId: r.team.id, rank: r.rank, tied: r.tied, matchesPlayed: r.matchesPlayed })),
    regular,
  );
  const seeds = confirmed ? seedRows.map((r) => ({ seed: r.seed, teamId: r.team_id })) : teams.length === TEAMS_IN_BRACKET ? projected.seeds : [];
  const playoff = matches.filter((m) => m.stage === "playoff" && m.bracketSlot);
  const view = buildBracket(
    seeds,
    playoff.map((m) => ({
      id: m.id, slot: m.bracketSlot as Slot, teamA: m.teamA.id, teamB: m.teamB.id, status: m.status, winner: m.winnerTeamId,
      aHolesWon: m.teamAHolesWon, bHolesWon: m.teamBHolesWon, margin: m.margin, date: m.date, teeTime: m.teeTime,
    })),
  );
  const byId = new Map(playoff.map((m) => [m.id, m]));
  const standingOf = new Map(standings.map((r) => [r.team.id, r]));
  const course = new Map(courses.map((c) => [c.id, c.name]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const profiles = viewer?.isAdmin ? await src.profiles() : [];
  const actor = new Map(profiles.map((p) => [p.id, p.full_name || p.email]));
  const nine = (start: number) => (start === 1 ? "Front 9" : start === 10 ? "Back 9" : `From hole ${start}`);

  return {
    season,
    state: confirmed ? "confirmed" : "projected",
    reopened: bracketRow?.status === "reopened" && bracketRow.reopened_at ? { at: bracketRow.reopened_at, reason: bracketRow.reopen_reason } : null,
    confirmedAt: confirmed ? bracketRow?.confirmed_at ?? null : null,
    seeds,
    teams: Object.fromEntries(teams.map((t) => {
      const st = standingOf.get(t.id);
      return [t.id, {
        id: t.id, name: t.name, slug: t.slug,
        players: `${t.players[0].firstName} ${t.players[0].lastName} & ${t.players[1].firstName} ${t.players[1].lastName}`,
        record: st ? `${st.wins}-${st.losses}-${st.ties}` : "0-0-0",
        points: st?.points ?? 0,
      }];
    })),
    slots: Object.fromEntries(Object.entries(view.slots).map(([k, v]) => {
      const m = v.matchId ? byId.get(v.matchId) : undefined;
      return [k, { ...v, courseName: m?.courseName ?? null, nine: m ? nine(m.startHole) : null }];
    })),
    champion: view.champion,
    runnerUp: view.runnerUp,
    third: view.third,
    fourth: view.fourth,
    problems: projected.problems,
    regular,
    schedule: bracketRow?.schedule
      ? (Object.fromEntries((["1", "2"] as const).map((r) => {
          const c = bracketRow.schedule[r];
          return [r, { date: c?.date ?? "", courseId: c?.course_id ?? "", courseName: course.get(c?.course_id ?? "") ?? "Course", startHole: Number(c?.start_hole ?? 1), teeTimes: c?.tee_times ?? [] }];
        })) as BracketData["schedule"])
      : null,
    events: eventRows.map((e) => ({
      id: e.id, kind: e.kind, at: e.created_at,
      teamName: e.team_id ? teamName.get(e.team_id) ?? null : null,
      slot: typeof e.details?.slot === "string" ? e.details.slot : null,
      reason: e.reason,
      actorName: e.actor_id ? actor.get(e.actor_id) ?? null : null,
      margin: typeof e.details?.margin === "string" ? e.details.margin : null,
    })).reverse(),
    started: playoff.some((m) => m.status === "final" || m.status === "submitted" || m.status === "in_progress"),
  };
});

export const isSampleData = () => sampleMode() !== null;

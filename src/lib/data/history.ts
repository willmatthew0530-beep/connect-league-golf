import "server-only";
import { cache } from "react";
import { indexAt, individualLine, type IndexPoint, type IndividualRound } from "@/lib/league/leaderboards";
import { SLOT_INFO, type Slot } from "@/lib/league/playoffs";
import {
  allTimeRecords, playerOfWeekCandidates, suggestAward, POTW_SCORING,
  type AwardMetric, type AwardSuggestion, type Names, type RecMatch, type RecPlacement, type RecTeam, type RecordBoard, type WeekCandidate,
} from "@/lib/league/records";
import { statLine } from "@/lib/league/stats";
import type {
  ArchivedPlayer, ArchivedStanding, AwardWinner, MatchSummary, Placement, Season, SeasonHistory, SeasonSnapshot, Team, WeeklyAward,
} from "@/lib/league/types";
import { getBracket, getIndividualRounds, getLeagueHistory, getSeasonData, getSeasons, getSource, roundHoles } from "./league";
import type { AwardTypeRow, MatchRow, PlayoffRow } from "./rows";

// Season history, all-time records, awards and Player of the Week.

const PLACES: Placement[] = ["champion", "runner_up", "third_place", "fourth_place"];
export const PLACE_LABEL: Record<Placement, string> = { champion: "Champion", runner_up: "Runner-up", third_place: "Third place", fourth_place: "Fourth place" };

const playersLabel = (t: Team) => `${t.players[0].firstName} ${t.players[0].lastName} & ${t.players[1].firstName} ${t.players[1].lastName}`;

/** Shared lookups across every season. */
const getHistoryBase = cache(async () => {
  const src = await getSource();
  const [history, playerRows, matchRows, rounds, holes, handicapRows, archives, awardTypes, awardRows, potwRows] = await Promise.all([
    getLeagueHistory(), src.players(), src.allMatches(), getIndividualRounds(), src.allHoles(), src.allHandicaps(),
    src.seasonArchives(), src.awardTypes(), src.seasonAwards(), src.playersOfWeek(),
  ]);
  const playerName = new Map(playerRows.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const teamById = new Map(history.teams.map((t) => [t.id, t]));
  const seasonName = new Map(history.seasons.map((s) => [s.id, s.name]));
  const names: Names = {
    player: (id) => playerName.get(id) ?? "Former player",
    team: (id) => teamById.get(id)?.name ?? "Former team",
    season: (id) => seasonName.get(id) ?? "Season",
  };
  const recTeams: RecTeam[] = history.teams.map((t) => ({
    id: t.id, seasonId: history.seasonOf.get(t.id) as string, name: t.name, playerIds: [t.players[0].id, t.players[1].id],
  }));
  const recMatches: RecMatch[] = matchRows.filter((m) => m.status === "final").map(toRecMatch);
  const placements: RecPlacement[] = history.playoffs
    .filter((p) => p.advancement_status !== "pending")
    .map((p) => ({ seasonId: p.season_id, teamId: p.team_id, status: p.advancement_status }));
  const par = new Map(holes.map((h) => [`${h.course_id}:${h.hole_number}`, h.par]));
  const individual: IndividualRound[] = rounds.map((r) => ({
    id: r.id, playerId: r.playerId, date: r.date, courseId: r.courseId, gross: r.gross, net: r.net, holes: roundHoles(r, par),
  }));
  const handicaps = new Map<string, IndexPoint[]>();
  for (const h of handicapRows) handicaps.set(h.player_id, [...(handicaps.get(h.player_id) ?? []), { index: Number(h.handicap_index), date: h.effective_date }]);

  const typeById = new Map(awardTypes.map((t) => [t.id, t]));
  const awards: AwardWinner[] = awardRows.map((a) => {
    const team = a.team_id ? teamById.get(a.team_id) : a.player_id ? history.teams.find((t) => history.seasonOf.get(t.id) === a.season_id && t.players.some((p) => p.id === a.player_id)) : undefined;
    return {
      id: a.id, seasonId: a.season_id, seasonName: names.season(a.season_id), awardTypeId: a.award_type_id, awardName: a.award_name,
      subject: (a.team_id ? "team" : "player") as "team" | "player",
      winnerId: (a.player_id ?? a.team_id) as string,
      winnerName: a.player_id ? names.player(a.player_id) : names.team(a.team_id as string),
      detail: a.player_id ? team?.name ?? null : team ? playersLabel(team) : null,
      citation: a.citation, method: a.method, at: a.awarded_at,
    };
  }).sort((x, y) => (typeById.get(x.awardTypeId)?.sort_order ?? 999) - (typeById.get(y.awardTypeId)?.sort_order ?? 999) || x.awardName.localeCompare(y.awardName));

  const regularWeeks = new Map<string, number>();
  for (const m of matchRows) if (m.stage === "regular") regularWeeks.set(m.season_id, Math.max(regularWeeks.get(m.season_id) ?? 0, m.week_number));
  const weekLabel = (seasonId: string, week: number) => {
    const last = regularWeeks.get(seasonId) ?? 0;
    if (last && week > last) return ["Quarterfinals", "Semifinals", "Finals"][week - last - 1] ?? `Week ${week}`;
    return `Week ${week}`;
  };
  const weekly: WeeklyAward[] = potwRows.map((w) => ({
    id: w.id, seasonId: w.season_id, seasonName: names.season(w.season_id), week: w.week_number, label: weekLabel(w.season_id, w.week_number),
    playerId: w.player_id, name: names.player(w.player_id),
    teamName: history.teams.find((t) => history.seasonOf.get(t.id) === w.season_id && t.players.some((p) => p.id === w.player_id))?.name ?? null,
    citation: w.citation, method: w.method,
  })).sort((a, b) => a.week - b.week);

  return { history, names, recTeams, recMatches, placements, individual, handicaps, archives, awardTypes, awards, weekly, weekLabel, matchRows };
});

function toRecMatch(m: MatchRow): RecMatch {
  return {
    id: m.id, seasonId: m.season_id, stage: m.stage, slot: m.bracket_slot ?? null, weekNumber: m.week_number, date: m.match_date,
    teamA: m.team_a_id, teamB: m.team_b_id, winner: m.winner_team_id, aHoles: m.team_a_holes_won ?? 0, bHoles: m.team_b_holes_won ?? 0,
  };
}

const placementOf = (rows: PlayoffRow[], teamId: string): string | null => {
  const statuses = rows.filter((r) => r.team_id === teamId).map((r) => r.advancement_status);
  for (const p of PLACES) if (statuses.includes(p)) return PLACE_LABEL[p];
  if (statuses.includes("eliminated")) {
    const round = Math.max(...rows.filter((r) => r.team_id === teamId && r.advancement_status === "eliminated").map((r) => r.round));
    return round === 1 ? "Quarterfinalist" : "Semifinalist";
  }
  return null;
};

// ---------------------------------------------------------------------------
// One season
// ---------------------------------------------------------------------------

/** The season's record, worked out from the live tables. Archiving stores exactly this. */
export const buildSeasonSnapshot = cache(async (seasonId: string): Promise<SeasonSnapshot> => {
  const base = await getHistoryBase();
  const season = base.history.seasons.find((s) => s.id === seasonId) as Season;
  const [{ teams, standings, matches }, src] = await Promise.all([getSeasonData(seasonId), getSource()]);
  const [seeds, playoffRows] = await Promise.all([src.playoffSeeds(seasonId), src.playoffs(seasonId)]);

  const archivedStandings: ArchivedStanding[] = standings.map((r) => ({
    teamId: r.team.id, teamName: r.team.name, players: playersLabel(r.team), rank: r.rank, tied: r.tied,
    played: r.matchesPlayed, wins: r.wins, losses: r.losses, ties: r.ties, points: r.points, holesWon: r.holesWon, holesLost: r.holesLost, holeDifferential: r.holeDifferential,
  }));

  const inSeason = base.individual.filter((r) => r.date >= season.startDate && r.date <= season.endDate);
  const players: ArchivedPlayer[] = teams.flatMap((t) => t.players.map((p) => {
    const line = statLine(base.history.roundsFor(t.id));
    const ind = individualLine(inSeason.filter((r) => r.playerId === p.id));
    const h = base.handicaps.get(p.id) ?? [];
    const during = h.filter((x) => x.date > season.startDate && x.date <= season.endDate).sort((a, b) => a.date.localeCompare(b.date));
    return {
      playerId: p.id, name: `${p.firstName} ${p.lastName}`, teamId: t.id, teamName: t.name,
      team: { played: line.matchesPlayed, wins: line.wins, losses: line.losses, ties: line.ties, averageScore: line.averageScore },
      individual: { rounds: ind.rounds, averageGross: ind.averageGross, lowGross: ind.lowGross, birdies: ind.birdies },
      handicapStart: indexAt(h, season.startDate) ?? during[0]?.index ?? null,
      handicapEnd: indexAt(h, season.endDate),
    };
  })).sort((a, b) => a.name.localeCompare(b.name));

  const nameOf = new Map(teams.map((t) => [t.id, t.name]));
  const bracket = matches
    .filter((m) => m.stage === "playoff" && m.bracketSlot)
    .map((m) => ({
      slot: m.bracketSlot as string, label: SLOT_INFO[m.bracketSlot as Slot]?.label ?? m.bracketSlot as string,
      teamA: m.teamA.name, teamB: m.teamB.name, winner: m.winnerTeamId ? nameOf.get(m.winnerTeamId) ?? null : null, margin: m.margin, date: m.date,
    }))
    .sort((a, b) => Object.keys(SLOT_INFO).indexOf(a.slot) - Object.keys(SLOT_INFO).indexOf(b.slot));

  return {
    standings: archivedStandings,
    players,
    teams: teams.map((t) => ({
      id: t.id, name: t.name, players: playersLabel(t),
      seed: seeds.find((s) => s.team_id === t.id)?.seed ?? null,
      placement: placementOf(playoffRows, t.id),
    })).sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99) || a.name.localeCompare(b.name)),
    bracket,
    counts: {
      regular: matches.filter((m) => m.stage === "regular" && m.status === "final").length,
      playoff: matches.filter((m) => m.stage === "playoff" && m.status === "final").length,
    },
  };
});

function storedSnapshot(row: { standings: unknown; snapshot: unknown }): SeasonSnapshot | null {
  const standings = row.standings as ArchivedStanding[];
  const rest = row.snapshot as Partial<SeasonSnapshot>;
  if (!Array.isArray(standings) || standings.length === 0 || !rest || !Array.isArray(rest.players)) return null;
  return { standings, players: rest.players, teams: rest.teams ?? [], bracket: rest.bracket ?? [], counts: rest.counts ?? { regular: 0, playoff: 0 } };
}

export const getSeasonHistory = cache(async (seasonId: string): Promise<SeasonHistory | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return null;
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) return null;
  const [base, { teams, matches }, src] = await Promise.all([getHistoryBase(), getSeasonData(seasonId), getSource()]);
  const archive = base.archives.find((a) => a.season_id === seasonId) ?? null;
  const stored = archive ? storedSnapshot(archive) : null;
  const snapshot = stored ?? (await buildSeasonSnapshot(seasonId));
  const playoffRows = await src.playoffs(seasonId);

  const placed = (place: Placement): string | null => {
    if (archive) {
      const key = { champion: "champion_team_id", runner_up: "runner_up_team_id", third_place: "third_place_team_id", fourth_place: "fourth_place_team_id" }[place] as keyof typeof archive;
      return (archive[key] as string | null) ?? null;
    }
    return playoffRows.find((p) => p.advancement_status === place)?.team_id ?? null;
  };
  const podium = PLACES.flatMap((place) => {
    const id = placed(place);
    const t = id ? teams.find((x) => x.id === id) : null;
    return t ? [{ place, teamId: t.id, name: snapshot.teams.find((x) => x.id === t.id)?.name ?? t.name, players: playersLabel(t) }] : [];
  });

  return {
    season,
    archivedAt: archive?.archived_at ?? null,
    podium,
    snapshot,
    fromArchive: Boolean(stored),
    awards: base.awards.filter((a) => a.seasonId === seasonId),
    weekly: base.weekly.filter((w) => w.seasonId === seasonId),
    results: matches.filter((m) => m.status === "final").reverse(),
    hasBracket: matches.some((m) => m.stage === "playoff"),
  };
});

// ---------------------------------------------------------------------------
// Across seasons
// ---------------------------------------------------------------------------

export interface ChampionsRollEntry {
  season: Season;
  archivedAt: string | null;
  places: Partial<Record<Placement, { teamId: string; name: string; players: string }>>;
  regularLeader: { teamId: string; name: string } | null;
  matches: number;
}

export const getChampionsRoll = cache(async (): Promise<ChampionsRollEntry[]> => {
  const base = await getHistoryBase();
  const seasons = base.history.seasons.filter((s) => s.status === "completed" || s.status === "playoffs");
  return Promise.all(seasons.map(async (season) => {
    const h = (await getSeasonHistory(season.id)) as SeasonHistory;
    const leader = h.snapshot.standings.find((r) => r.rank === 1 && r.played > 0);
    return {
      season,
      archivedAt: h.archivedAt,
      places: Object.fromEntries(h.podium.map((p) => [p.place, { teamId: p.teamId, name: p.name, players: p.players }])),
      regularLeader: leader ? { teamId: leader.teamId, name: leader.teamName } : null,
      matches: h.snapshot.counts.regular + h.snapshot.counts.playoff,
    };
  }));
});

export const getAllTimeRecords = cache(async (): Promise<{ boards: RecordBoard[]; seasons: number; matches: number; rounds: number }> => {
  const base = await getHistoryBase();
  return {
    boards: allTimeRecords({
      seasons: base.history.seasons, teams: base.recTeams, matches: base.recMatches, placements: base.placements, rounds: base.individual, names: base.names,
    }),
    seasons: base.history.seasons.filter((s) => s.status !== "draft").length,
    matches: base.recMatches.length,
    rounds: base.individual.length,
  };
});

export const getAwardsHistory = cache(async () => {
  const base = await getHistoryBase();
  const seasons = base.history.seasons.filter((s) => base.awards.some((a) => a.seasonId === s.id) || base.weekly.some((w) => w.seasonId === s.id));
  return {
    seasons: seasons.map((season) => ({
      season,
      awards: base.awards.filter((a) => a.seasonId === season.id),
      weekly: base.weekly.filter((w) => w.seasonId === season.id),
    })),
    types: base.awardTypes.filter((t) => t.is_active),
  };
});

/** Awards a player has won, newest first, for their profile. */
export const getPlayerHonours = cache(async (playerId: string) => {
  const base = await getHistoryBase();
  const start = new Map(base.history.seasons.map((s) => [s.id, s.startDate]));
  const bySeason = (a: { seasonId: string }, b: { seasonId: string }) => (start.get(b.seasonId) ?? "").localeCompare(start.get(a.seasonId) ?? "");
  const teamIds = new Set(base.recTeams.filter((t) => t.playerIds.includes(playerId)).map((t) => t.id));
  return {
    awards: base.awards.filter((a) => a.winnerId === playerId || teamIds.has(a.winnerId)).sort(bySeason),
    weekly: base.weekly.filter((w) => w.playerId === playerId).sort(bySeason),
    titles: base.placements.filter((p) => teamIds.has(p.teamId) && p.status === "champion").map((p) => ({ seasonId: p.seasonId, seasonName: base.names.season(p.seasonId) })),
  };
});

// ---------------------------------------------------------------------------
// Admin: awards, Player of the Week and archiving
// ---------------------------------------------------------------------------

export interface AdminAwardType {
  type: AwardTypeRow;
  suggestions: AwardSuggestion[];
  note: string;
  winners: AwardWinner[];
}

export interface AdminWeek {
  week: number;
  label: string;
  dates: string[];
  finals: number;
  open: number;
  candidates: WeekCandidate[];
  approved: WeeklyAward | null;
}

export const getAdminAwards = cache(async (seasonId: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return null;
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) return null;
  const [base, { teams, standings, matches }] = await Promise.all([getHistoryBase(), getSeasonData(seasonId)]);
  const recTeams = base.recTeams.filter((t) => t.seasonId === seasonId);
  const seasonMatches = base.recMatches.filter((m) => m.seasonId === seasonId);
  const weekly = base.weekly.filter((w) => w.seasonId === seasonId);
  const potwCounts = new Map<string, number>();
  for (const w of weekly) potwCounts.set(w.playerId, (potwCounts.get(w.playerId) ?? 0) + 1);
  const ctx = {
    season, teams: recTeams, matches: seasonMatches,
    standings: standings.filter((s) => s.matchesPlayed > 0).map((s) => ({ teamId: s.team.id, rank: s.rank, wins: s.wins, losses: s.losses, ties: s.ties, points: s.points, holeDifferential: s.holeDifferential })),
    placements: base.placements.filter((p) => p.seasonId === seasonId),
    rounds: base.individual.filter((r) => r.date >= season.startDate && r.date <= season.endDate),
    handicaps: base.handicaps, potwCounts, names: base.names,
  };
  const awards = base.awards.filter((a) => a.seasonId === seasonId);
  const types: AdminAwardType[] = base.awardTypes
    .filter((t) => t.is_active || awards.some((a) => a.awardTypeId === t.id))
    .map((type) => ({ type, ...suggestAward(type.metric as AwardMetric, ctx), winners: awards.filter((a) => a.awardTypeId === type.id) }));

  const byWeek = new Map<number, MatchSummary[]>();
  for (const m of matches) if (m.status !== "cancelled") byWeek.set(m.weekNumber, [...(byWeek.get(m.weekNumber) ?? []), m]);
  const weeks: AdminWeek[] = [...byWeek].sort((a, b) => a[0] - b[0]).map(([week, list]) => {
    const finals = seasonMatches.filter((m) => m.weekNumber === week);
    return {
      week, label: base.weekLabel(seasonId, week), dates: [...new Set(list.map((m) => m.date))].sort(),
      finals: finals.length, open: list.filter((m) => m.status !== "final").length,
      candidates: playerOfWeekCandidates(finals, recTeams, ctx.rounds, base.names),
      approved: weekly.find((w) => w.week === week) ?? null,
    };
  });

  return {
    season,
    archived: base.archives.some((a) => a.season_id === seasonId),
    types,
    weeks,
    scoring: POTW_SCORING,
    players: teams.flatMap((t) => t.players.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`, teamName: t.name }))).sort((a, b) => a.name.localeCompare(b.name)),
    teams: teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
});

export const getArchiveReadiness = cache(async (seasonId: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return null;
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) return null;
  const [base, { matches }, bracket, history, awards] = await Promise.all([
    getHistoryBase(), getSeasonData(seasonId), getBracket(seasonId), getSeasonHistory(seasonId), getAdminAwards(seasonId),
  ]);
  const archive = base.archives.find((a) => a.season_id === seasonId) ?? null;
  const final = matches.find((m) => m.bracketSlot === "F");
  const third = matches.find((m) => m.bracketSlot === "3P");
  const scoring = matches.filter((m) => m.status === "in_progress" || m.status === "submitted").length;
  const activeTypes = awards?.types.filter((t) => t.type.is_active) ?? [];
  const given = activeTypes.filter((t) => t.winners.length > 0).length;
  const weeksWithGolf = awards?.weeks.filter((w) => w.finals > 0) ?? [];
  const approved = weeksWithGolf.filter((w) => w.approved).length;

  const required = [
    { label: "Season in the playoffs", ok: season.status === "playoffs", detail: season.status === "playoffs" ? "The championship tournament is under way." : "A season is archived after its championship tournament." },
    { label: "Championship match final", ok: final?.status === "final", detail: final ? (final.status === "final" ? `${bracket?.champion ? bracket.teams[bracket.champion]?.name : "Champion"} won ${final.margin ?? ""}`.trim() : "Not played yet.") : "Not created yet." },
    { label: "Third-place match final", ok: third?.status === "final", detail: third ? (third.status === "final" ? "Done." : "Not played yet.") : "Not created yet." },
    { label: "No match still being scored", ok: scoring === 0, detail: scoring ? `${scoring} match${scoring === 1 ? " is" : "es are"} in progress or waiting for confirmation.` : "Every scorecard is closed." },
  ];
  const optional = [
    { label: "Awards decided", ok: given === activeTypes.length, detail: `${given} of ${activeTypes.length} awards given. Awards can still be given after archiving.` },
    { label: "Player of the Week", ok: approved === weeksWithGolf.length, detail: `${approved} of ${weeksWithGolf.length} weeks approved. These can still be approved after archiving.` },
  ];
  return {
    season,
    archivedAt: archive?.archived_at ?? null,
    required,
    optional,
    canArchive: !archive && required.every((c) => c.ok),
    history,
  };
});

export const getAwardTypes = cache(async () => {
  const base = await getHistoryBase();
  return base.awardTypes.map((type) => ({ type, winners: base.awards.filter((a) => a.awardTypeId === type.id).length }));
});

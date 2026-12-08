import "server-only";
import { cache } from "react";
import { roundLabel } from "@/components/league";
import { buildRecap, type RecapIndividual, type RecapMatch, type WeekRecap } from "@/lib/league/recap";
import type { Season } from "@/lib/league/types";
import { getCurrentSeason, getIndividualRounds, getSeasonData, getSeasons, getSource, roundHoles } from "./league";

export interface RecapPage {
  season: Season;
  recap: WeekRecap;
  label: string;
  weeks: { week: number; label: string; complete: boolean }[];
}

const weekName = (stage: "regular" | "playoff", week: number, round: number | null) =>
  stage === "playoff" ? (["Quarterfinals", "Semifinals", "Finals"][(round ?? 1) - 1] ?? `Week ${week}`) : `Week ${week}`;

/** The recap for a week; with no week, the latest week that has a result. */
export const getWeekRecap = cache(async (seasonId?: string, week?: number): Promise<RecapPage | null> => {
  const seasons = await getSeasons();
  const season = (seasonId && seasons.find((s) => s.id === seasonId)) || (await getCurrentSeason());
  if (!season) return null;
  const src = await getSource();
  const [{ teams, matches, standingsInfo }, holes, seeds, rounds, players] = await Promise.all([
    getSeasonData(season.id), src.allHoles(), src.playoffSeeds(season.id), getIndividualRounds(), src.players(),
  ]);
  const finals = matches.filter((m) => m.status === "final");
  const cards = await src.scorecardsFor(finals.map((m) => m.id));
  const par = new Map(holes.map((h) => [`${h.course_id}:${h.hole_number}`, h.par]));

  const recapMatches: RecapMatch[] = matches.map((m) => {
    const card = cards.filter((c) => c.match_id === m.id && c.hole_sequence <= 9).sort((a, b) => a.hole_sequence - b.hole_sequence);
    const complete = card.length === 9;
    const pars = card.map((c) => par.get(`${m.courseId}:${c.course_hole_number}`) ?? null);
    const side = (k: "team_a_gross" | "team_b_gross") => {
      const g = card.map((c) => c[k]);
      const gross = complete && g.every((x) => x !== null) ? (g as number[]).reduce((a, b) => a + b, 0) : null;
      const birdies = g.filter((x, i) => x !== null && pars[i] !== null && x === (pars[i] as number) - 1).length;
      return { gross, birdies };
    };
    const a = side("team_a_gross"), b = side("team_b_gross");
    return {
      id: m.id, week: m.weekNumber, stage: m.stage, label: m.stage === "playoff" ? roundLabel(m) : `Week ${m.weekNumber}`, date: m.date, teeTime: m.teeTime, courseName: m.courseName, status: m.status,
      teamA: { id: m.teamA.id, name: m.teamA.name }, teamB: { id: m.teamB.id, name: m.teamB.name }, winner: m.winnerTeamId,
      aHoles: m.teamAHolesWon, bHoles: m.teamBHolesWon, margin: m.margin,
      aGross: a.gross, bGross: b.gross, aPar: complete && pars.every((p) => p !== null) ? (pars as number[]).reduce((x, y) => x + y, 0) : null,
      aBirdies: a.birdies, bBirdies: b.birdies,
    };
  });

  const weekNumbers = [...new Set(matches.map((m) => m.weekNumber))].sort((x, y) => x - y);
  const weeks = weekNumbers.map((w) => {
    const list = matches.filter((m) => m.weekNumber === w && m.status !== "cancelled");
    const first = list[0] ?? matches.find((m) => m.weekNumber === w)!;
    return { week: w, label: weekName(first.stage, w, first.playoffRound), complete: list.length > 0 && list.every((m) => m.status === "final"), played: list.some((m) => m.status === "final") };
  });
  const played = weeks.filter((w) => w.played);
  const chosen = week && weeks.some((w) => w.week === week) ? week : played.at(-1)?.week;
  if (chosen === undefined) return null;

  const rosterIds = new Set(teams.flatMap((t) => t.players.map((p) => p.id)));
  const playerName = new Map(players.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const individual: RecapIndividual[] = rounds
    .filter((r) => rosterIds.has(r.playerId) && r.date >= season.startDate && r.date <= season.endDate)
    .map((r) => {
      const h = roundHoles(r, par);
      const known = h?.every((x) => x.par !== null) ? h.reduce((s, x) => s + (x.par as number), 0) : null;
      return {
        playerId: r.playerId, name: playerName.get(r.playerId) ?? r.playerName, date: r.date, gross: r.gross,
        par: known, birdies: h ? h.filter((x) => x.par !== null && x.gross === (x.par as number) - 1).length : null,
      };
    });

  const recap = buildRecap({
    week: chosen,
    matches: recapMatches,
    ranksAfter: new Map(standingsInfo.progression.map((p) => [p.round, p.ranks])),
    seeds: new Map(seeds.map((s) => [s.team_id, s.seed])),
    teamNames: new Map(teams.map((t) => [t.id, t.name])),
    individual,
  });
  return {
    season,
    recap,
    label: weeks.find((w) => w.week === chosen)?.label ?? `Week ${chosen}`,
    weeks: played.map(({ week: w, label, complete }) => ({ week: w, label, complete })),
  };
});

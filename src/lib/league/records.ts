// All-time records, award suggestions and Player of the Week candidates.
//
// Everything here is worked out from stored results only:
//   - Match records (wins, win %, streaks, playoff wins, championships) are
//     team scramble results. Both partners share them.
//   - Individual scoring records (birdies, low round, scoring average) come
//     only from individual rounds, never from a scramble score.
//   - Handicap awards come from the Handicap Index history.
// Suggestions are a starting point for the commissioner, never automatic.

import { indexAt, individualLine, qualifyingMinimum, winPercentage, type IndexPoint, type IndividualRound } from "./leaderboards";

export type Placement = "champion" | "runner_up" | "third_place" | "fourth_place" | "advanced" | "eliminated" | "pending";

export interface RecSeason { id: string; name: string; startDate: string; endDate: string; status: string }
export interface RecTeam { id: string; seasonId: string; name: string; playerIds: [string, string] }
export interface RecMatch {
  id: string; seasonId: string; stage: "regular" | "playoff"; slot: string | null; weekNumber: number; date: string;
  teamA: string; teamB: string; winner: string | null; aHoles: number; bHoles: number;
}
export interface RecPlacement { seasonId: string; teamId: string; status: Placement }

export interface Names {
  player: (id: string) => string;
  team: (id: string) => string;
  season: (id: string) => string;
}

export interface RecordEntry {
  /** Player id, or team id for team-season records. */
  id: string;
  kind: "player" | "team";
  name: string;
  value: number;
  display: string;
  detail: string;
  rank: number;
}

export interface RecordBoard {
  key: string;
  title: string;
  description: string;
  basis: "team_scramble" | "individual" | "championship";
  entries: RecordEntry[];
  minimum: number | null;
  emptyNote: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const recordLine = (w: number, l: number, t: number) => `${w}-${l}-${t}`;

type Raw = Omit<RecordEntry, "rank"> & { tiebreak?: number };

/** Best first; equal values (and tiebreaks) share a rank. */
function ranked(entries: Raw[], lowerIsBetter: boolean, limit = 10): RecordEntry[] {
  const sorted = [...entries].sort(
    (a, b) => (lowerIsBetter ? a.value - b.value : b.value - a.value) || (b.tiebreak ?? 0) - (a.tiebreak ?? 0) || a.name.localeCompare(b.name),
  );
  const out: RecordEntry[] = [];
  sorted.forEach((e, i) => {
    const prev = sorted[i - 1];
    const same = prev && prev.value === e.value && (prev.tiebreak ?? 0) === (e.tiebreak ?? 0);
    const { tiebreak: _t, ...rest } = e;
    void _t;
    out.push({ ...rest, rank: same ? out[i - 1].rank : i + 1 });
  });
  return out.filter((e) => e.rank <= limit);
}

function resultOf(m: RecMatch, teamId: string): "W" | "L" | "T" {
  return m.winner === null ? "T" : m.winner === teamId ? "W" : "L";
}

function shortDate(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export interface RecordsInput {
  seasons: RecSeason[];
  teams: RecTeam[];
  /** Final matches only. */
  matches: RecMatch[];
  placements: RecPlacement[];
  rounds: IndividualRound[];
  names: Names;
}

/** Each player's final matches, from their team's side, oldest first. */
function playerMatches(input: RecordsInput) {
  const teamById = new Map(input.teams.map((t) => [t.id, t]));
  const map = new Map<string, { m: RecMatch; teamId: string; r: "W" | "L" | "T" }[]>();
  const sorted = [...input.matches].sort((a, b) => a.date.localeCompare(b.date) || a.weekNumber - b.weekNumber || a.id.localeCompare(b.id));
  for (const m of sorted) {
    for (const teamId of [m.teamA, m.teamB]) {
      const team = teamById.get(teamId);
      if (!team) continue;
      for (const p of team.playerIds) map.set(p, [...(map.get(p) ?? []), { m, teamId, r: resultOf(m, teamId) }]);
    }
  }
  return map;
}

export function allTimeRecords(input: RecordsInput): RecordBoard[] {
  const { names } = input;
  const teamById = new Map(input.teams.map((t) => [t.id, t]));
  const games = playerMatches(input);
  const playerIds = [...new Set(input.teams.flatMap((t) => t.playerIds))];

  // Championships and championship-match appearances.
  const titles: Raw[] = [];
  const finals: Raw[] = [];
  for (const p of playerIds) {
    const mine = input.placements.filter((x) => teamById.get(x.teamId)?.playerIds.includes(p));
    const won = mine.filter((x) => x.status === "champion");
    const inFinal = mine.filter((x) => x.status === "champion" || x.status === "runner_up");
    if (won.length) titles.push({ id: p, kind: "player", name: names.player(p), value: won.length, display: String(won.length), detail: won.map((x) => names.season(x.seasonId)).join(", ") });
    if (inFinal.length) finals.push({ id: p, kind: "player", name: names.player(p), value: inFinal.length, display: String(inFinal.length), detail: `${plural(won.length, "title")} from ${plural(inFinal.length, "final")}`, tiebreak: won.length });
  }

  // Match records.
  const regularWins: Raw[] = [];
  const winPct: Raw[] = [];
  const playoffWins: Raw[] = [];
  const streaks: Raw[] = [];
  const counts = playerIds.map((p) => games.get(p)?.length ?? 0).filter((n) => n > 0);
  const minMatches = qualifyingMinimum(counts);
  for (const p of playerIds) {
    const list = games.get(p) ?? [];
    if (!list.length) continue;
    const regular = list.filter((g) => g.m.stage === "regular");
    const rw = regular.filter((g) => g.r === "W").length;
    if (rw) regularWins.push({ id: p, kind: "player", name: names.player(p), value: rw, display: String(rw), detail: `${recordLine(rw, regular.filter((g) => g.r === "L").length, regular.filter((g) => g.r === "T").length)} in the regular season` });

    const w = list.filter((g) => g.r === "W").length, l = list.filter((g) => g.r === "L").length, t = list.filter((g) => g.r === "T").length;
    const pct = winPercentage({ wins: w, losses: l, ties: t });
    if (pct !== null && list.length >= minMatches) winPct.push({ id: p, kind: "player", name: names.player(p), value: pct, display: `${pct.toFixed(1)}%`, detail: `${recordLine(w, l, t)} in ${plural(list.length, "match", "matches")}`, tiebreak: list.length });

    const po = list.filter((g) => g.m.stage === "playoff");
    const pw = po.filter((g) => g.r === "W").length;
    if (pw) playoffWins.push({ id: p, kind: "player", name: names.player(p), value: pw, display: String(pw), detail: `${recordLine(pw, po.length - pw, 0)} in the playoffs` });

    let best = 0, bestFrom = "", bestTo = "", run = 0, from = "";
    for (const g of list) {
      if (g.r === "W") {
        if (run === 0) from = g.m.date;
        run++;
        if (run > best) { best = run; bestFrom = from; bestTo = g.m.date; }
      } else run = 0;
    }
    if (best >= 2) streaks.push({ id: p, kind: "player", name: names.player(p), value: best, display: String(best), detail: bestFrom === bestTo ? shortDate(bestFrom) : `${shortDate(bestFrom)} to ${shortDate(bestTo)}` });
  }

  // Individual scoring.
  const byPlayer = new Map<string, IndividualRound[]>();
  for (const r of input.rounds) byPlayer.set(r.playerId, [...(byPlayer.get(r.playerId) ?? []), r]);
  const minRounds = qualifyingMinimum([...byPlayer.values()].map((r) => r.length));
  const birdies: Raw[] = [];
  const lowRound: Raw[] = [];
  const average: Raw[] = [];
  for (const [p, list] of byPlayer) {
    const line = individualLine(list);
    if (line.birdies) birdies.push({ id: p, kind: "player", name: names.player(p), value: line.birdies, display: String(line.birdies), detail: `in ${plural(line.holeByHoleRounds, "round")} entered hole by hole` });
    const low = [...list].sort((a, b) => a.gross - b.gross || a.date.localeCompare(b.date))[0];
    lowRound.push({ id: p, kind: "player", name: names.player(p), value: low.gross, display: String(low.gross), detail: shortDate(low.date) });
    if (line.averageGross !== null && list.length >= minRounds) average.push({ id: p, kind: "player", name: names.player(p), value: line.averageGross, display: line.averageGross.toFixed(2), detail: `over ${plural(list.length, "round")}`, tiebreak: list.length });
  }

  // Best team season: regular-season win %, then hole differential.
  const teamSeasons: Raw[] = [];
  for (const t of input.teams) {
    const regular = input.matches.filter((m) => m.stage === "regular" && (m.teamA === t.id || m.teamB === t.id));
    if (!regular.length) continue;
    let w = 0, l = 0, tie = 0, diff = 0;
    for (const m of regular) {
      const r = resultOf(m, t.id);
      if (r === "W") w++; else if (r === "L") l++; else tie++;
      diff += m.teamA === t.id ? m.aHoles - m.bHoles : m.bHoles - m.aHoles;
    }
    const pct = winPercentage({ wins: w, losses: l, ties: tie }) as number;
    const title = input.placements.some((x) => x.teamId === t.id && x.status === "champion");
    teamSeasons.push({
      id: t.id, kind: "team", name: t.name, value: pct, display: `${pct.toFixed(1)}%`, tiebreak: diff,
      detail: `${names.season(t.seasonId)} · ${recordLine(w, l, tie)} · ${diff > 0 ? "+" : ""}${diff} holes${title ? " · Champions" : ""}`,
    });
  }

  const noMatches = "No final matches yet.";
  const noRounds = "No individual rounds entered yet.";
  return [
    { key: "championships", title: "Most championships", description: "Championship match wins. Both partners share the title.", basis: "championship", entries: ranked(titles, false), minimum: null, emptyNote: "No champion has been crowned yet." },
    { key: "appearances", title: "Most championship appearances", description: "Seasons playing in the championship match.", basis: "championship", entries: ranked(finals, false), minimum: null, emptyNote: "No championship match has been played yet." },
    { key: "regular_wins", title: "Most regular-season wins", description: "Team scramble wins in regular-season matches.", basis: "team_scramble", entries: ranked(regularWins, false), minimum: null, emptyNote: noMatches },
    { key: "win_pct", title: "Highest career match win %", description: "Every final match, regular season and playoffs. A halved match counts as half a win.", basis: "team_scramble", entries: ranked(winPct, false), minimum: minMatches || null, emptyNote: noMatches },
    { key: "birdies", title: "Most individual birdies", description: "From individual rounds entered hole by hole. Scramble scores don't count.", basis: "individual", entries: ranked(birdies, false), minimum: null, emptyNote: "Birdies count only from individual rounds entered hole by hole." },
    { key: "low_round", title: "Lowest recorded individual round", description: "Each player's best 9-hole gross score.", basis: "individual", entries: ranked(lowRound, true), minimum: null, emptyNote: noRounds },
    { key: "scoring_average", title: "Lowest career scoring average", description: "Average 9-hole gross score in individual rounds.", basis: "individual", entries: ranked(average, true), minimum: minRounds || null, emptyNote: noRounds },
    { key: "playoff_wins", title: "Most playoff victories", description: "Wins in championship tournament matches.", basis: "team_scramble", entries: ranked(playoffWins, false), minimum: null, emptyNote: "No playoff matches have been played yet." },
    { key: "win_streak", title: "Longest winning streak", description: "Consecutive match wins across seasons, playoffs included. A halved match ends a streak.", basis: "team_scramble", entries: ranked(streaks, false), minimum: null, emptyNote: "No one has won two matches in a row yet." },
    { key: "team_season", title: "Best team season", description: "Regular-season win %, then hole differential.", basis: "team_scramble", entries: ranked(teamSeasons, false), minimum: null, emptyNote: noMatches },
  ];
}

// ---------------------------------------------------------------------------
// Award suggestions
// ---------------------------------------------------------------------------

export type AwardMetric =
  | "manual" | "mvp" | "regular_season_leader" | "most_improved" | "lowest_handicap"
  | "best_scoring_average" | "most_birdies" | "playoff_performance" | "most_consistent";

export const AWARD_METRICS: { value: AwardMetric; label: string; subject: "player" | "team" | "any" }[] = [
  { value: "manual", label: "No suggestion (commissioner's pick)", subject: "any" },
  { value: "mvp", label: "MVP shortlist: team record, Player of the Week picks", subject: "player" },
  { value: "regular_season_leader", label: "First in the regular-season standings", subject: "team" },
  { value: "most_improved", label: "Largest drop in Handicap Index", subject: "player" },
  { value: "lowest_handicap", label: "Lowest Handicap Index at season end", subject: "player" },
  { value: "best_scoring_average", label: "Lowest individual scoring average", subject: "player" },
  { value: "most_birdies", label: "Most individual birdies", subject: "player" },
  { value: "playoff_performance", label: "Best playoff record", subject: "player" },
  { value: "most_consistent", label: "Smallest spread of individual scores", subject: "player" },
];

export interface AwardSuggestion { id: string; kind: "player" | "team"; name: string; display: string; detail: string; rank: number }

export interface AwardContext {
  season: { startDate: string; endDate: string };
  /** Teams this season. */
  teams: RecTeam[];
  /** Final standings, best first. */
  standings: { teamId: string; rank: number; wins: number; losses: number; ties: number; points: number; holeDifferential: number }[];
  /** This season's final matches. */
  matches: RecMatch[];
  placements: RecPlacement[];
  /** Individual rounds dated in the season. */
  rounds: IndividualRound[];
  handicaps: Map<string, IndexPoint[]>;
  potwCounts: Map<string, number>;
  names: Names;
}

const PLACE_LABEL: Partial<Record<Placement, string>> = { champion: "Champion", runner_up: "Runner-up", third_place: "Third", fourth_place: "Fourth" };
const PLACE_ORDER: Placement[] = ["champion", "runner_up", "third_place", "fourth_place", "eliminated", "advanced", "pending"];

function stdDev(xs: number[]) {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
}

/** Up to three suggestions for an award, best first, with a note on how they were chosen. */
export function suggestAward(metric: AwardMetric, ctx: AwardContext): { suggestions: AwardSuggestion[]; note: string } {
  const { names } = ctx;
  const playerIds = ctx.teams.flatMap((t) => t.playerIds);
  const teamOf = new Map(ctx.teams.flatMap((t) => t.playerIds.map((p) => [p, t] as const)));
  const P = (id: string, value: number, display: string, detail: string, tiebreak = 0): Raw => ({ id, kind: "player", name: names.player(id), value, display, detail, tiebreak });
  const top = (raw: Raw[], lower: boolean) => ranked(raw, lower, 3).slice(0, 5).map(({ value: _v, ...s }) => { void _v; return s; });
  const byPlayer = new Map<string, IndividualRound[]>();
  for (const r of ctx.rounds) if (teamOf.has(r.playerId)) byPlayer.set(r.playerId, [...(byPlayer.get(r.playerId) ?? []), r]);

  switch (metric) {
    case "manual":
      return { suggestions: [], note: "Pick the winner." };
    case "regular_season_leader":
      return {
        suggestions: ctx.standings.slice(0, 3).map((s) => ({
          id: s.teamId, kind: "team" as const, name: names.team(s.teamId), rank: s.rank,
          display: `${s.rank === 1 ? "1st" : s.rank === 2 ? "2nd" : s.rank === 3 ? "3rd" : `${s.rank}th`}`,
          detail: `${recordLine(s.wins, s.losses, s.ties)} · ${s.points} pts · ${s.holeDifferential > 0 ? "+" : ""}${s.holeDifferential} holes`,
        })),
        note: "From the final regular-season standings, tiebreakers applied.",
      };
    case "mvp": {
      const standing = new Map(ctx.standings.map((s) => [s.teamId, s]));
      const raw = playerIds.map((p) => {
        const s = standing.get(teamOf.get(p)!.id);
        const pct = s ? winPercentage(s) ?? 0 : 0;
        const potw = ctx.potwCounts.get(p) ?? 0;
        return P(p, pct, s ? recordLine(s.wins, s.losses, s.ties) : "–", `Team record${potw ? ` · ${plural(potw, "Player of the Week")}` : ""}`, potw);
      });
      return { suggestions: top(raw, false), note: "A shortlist only, from team record and Player of the Week picks. MVP is the commissioner's call." };
    }
    case "most_improved": {
      const raw: Raw[] = [];
      for (const p of playerIds) {
        const h = [...(ctx.handicaps.get(p) ?? [])].sort((a, b) => a.date.localeCompare(b.date));
        const during = h.filter((x) => x.date > ctx.season.startDate && x.date <= ctx.season.endDate);
        if (!during.length) continue;
        const start = indexAt(h, ctx.season.startDate) ?? (during.length > 1 ? during[0].index : null);
        const end = indexAt(h, ctx.season.endDate);
        if (start === null || end === null) continue;
        const change = round1(start - end);
        if (change > 0) raw.push(P(p, change, `−${change.toFixed(1)}`, `${start.toFixed(1)} to ${end.toFixed(1)}`));
      }
      return { suggestions: top(raw, false), note: "Handicap Index at the start of the season minus the index at the end." };
    }
    case "lowest_handicap": {
      const raw: Raw[] = [];
      for (const p of playerIds) {
        const end = indexAt(ctx.handicaps.get(p) ?? [], ctx.season.endDate);
        if (end !== null) raw.push(P(p, end, end.toFixed(1), "Index at season end"));
      }
      return { suggestions: top(raw, true), note: "The Handicap Index in effect on the last day of the season." };
    }
    case "best_scoring_average": {
      const min = qualifyingMinimum([...byPlayer.values()].map((r) => r.length));
      const raw = [...byPlayer].filter(([, r]) => r.length >= min).map(([p, r]) => {
        const avg = round2(r.reduce((s, x) => s + x.gross, 0) / r.length);
        return P(p, avg, avg.toFixed(2), `over ${plural(r.length, "round")}`, r.length);
      });
      return { suggestions: top(raw, true), note: `Individual 9-hole gross average${min > 1 ? `, at least ${min} rounds` : ""}.` };
    }
    case "most_birdies": {
      const raw = [...byPlayer].map(([p, r]) => ({ p, line: individualLine(r) })).filter((x) => x.line.birdies > 0)
        .map(({ p, line }) => P(p, line.birdies, String(line.birdies), `in ${plural(line.holeByHoleRounds, "round")}`));
      return { suggestions: top(raw, false), note: "Birdies from individual rounds entered hole by hole." };
    }
    case "playoff_performance": {
      const po = ctx.matches.filter((m) => m.stage === "playoff");
      const raw: Raw[] = [];
      for (const t of ctx.teams) {
        const mine = po.filter((m) => m.teamA === t.id || m.teamB === t.id);
        if (!mine.length) continue;
        const w = mine.filter((m) => m.winner === t.id).length;
        const diff = mine.reduce((s, m) => s + (m.teamA === t.id ? m.aHoles - m.bHoles : m.bHoles - m.aHoles), 0);
        const place = ctx.placements.filter((x) => x.teamId === t.id).map((x) => x.status).sort((a, b) => PLACE_ORDER.indexOf(a) - PLACE_ORDER.indexOf(b))[0];
        for (const p of t.playerIds) raw.push(P(p, w, recordLine(w, mine.length - w, 0), `${place && PLACE_LABEL[place] ? `${PLACE_LABEL[place]} · ` : ""}${diff > 0 ? "+" : ""}${diff} holes`, diff));
      }
      return { suggestions: top(raw, false), note: "Playoff wins, then holes won minus lost in the playoffs. Partners share the record, so pick one." };
    }
    case "most_consistent": {
      const min = Math.max(3, qualifyingMinimum([...byPlayer.values()].map((r) => r.length)));
      const raw = [...byPlayer].filter(([, r]) => r.length >= min).map(([p, r]) => {
        const sd = round2(stdDev(r.map((x) => x.gross)));
        return P(p, sd, `±${sd.toFixed(2)}`, `over ${plural(r.length, "round")}`, r.length);
      });
      return { suggestions: top(raw, true), note: `Smallest standard deviation of individual 9-hole gross scores, at least ${min} rounds.` };
    }
  }
}

// ---------------------------------------------------------------------------
// Player of the Week
// ---------------------------------------------------------------------------

export interface WeekCandidate { playerId: string; name: string; teamId: string; matchId: string; score: number; reasons: string[] }

/**
 * Candidates for one week, best first. Points: a win 3, a halve 1, plus each
 * hole of winning margin, each birdie in an individual round that week, and
 * 2 for the week's lowest individual gross.
 */
export function playerOfWeekCandidates(
  weekMatches: RecMatch[],
  teams: RecTeam[],
  rounds: IndividualRound[],
  names: Names,
): WeekCandidate[] {
  const finals = weekMatches;
  const dates = new Set(finals.map((m) => m.date));
  const weekRounds = rounds.filter((r) => dates.has(r.date));
  const lowest = weekRounds.length ? Math.min(...weekRounds.map((r) => r.gross)) : null;
  const out: WeekCandidate[] = [];
  for (const m of finals) {
    for (const teamId of [m.teamA, m.teamB]) {
      const team = teams.find((t) => t.id === teamId);
      if (!team) continue;
      const margin = teamId === m.teamA ? m.aHoles - m.bHoles : m.bHoles - m.aHoles;
      const r = resultOf(m, teamId);
      const opp = names.team(teamId === m.teamA ? m.teamB : m.teamA);
      for (const p of team.playerIds) {
        const reasons: string[] = [];
        let score = r === "W" ? 3 : r === "T" ? 1 : 0;
        if (r === "W") { reasons.push(`Won ${margin} UP vs ${opp}`); score += margin; }
        else if (r === "T") reasons.push(`Halved vs ${opp}`);
        else reasons.push(`Lost ${-margin} DN vs ${opp}`);
        for (const round of weekRounds.filter((x) => x.playerId === p)) {
          const b = (round.holes ?? []).filter((h) => h.par !== null && h.gross === h.par - 1).length;
          reasons.push(`Individual ${round.gross}${b ? `, ${plural(b, "birdie")}` : ""}`);
          score += b;
          if (round.gross === lowest) { score += 2; reasons.push("Low individual round of the week"); }
        }
        out.push({ playerId: p, name: names.player(p), teamId, matchId: m.id, score, reasons });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export const POTW_SCORING = "Win 3 · halve 1 · +1 per hole of margin · +1 per individual birdie · +2 for the week's low individual round";

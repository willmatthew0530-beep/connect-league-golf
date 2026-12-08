import "server-only";
import { computeStandings, standingsRules } from "@/lib/league/standings";
import type {
  CourseRow, HandicapRow, HoleRow, LeagueSource, MatchRow, PlayerRoundRow, PlayerRow, PlayoffBracketRow, PlayoffEventRow, PlayoffRow, PlayoffSeedRow, ScorecardRow, SeasonRow,
  StandingDbRow, StatsRow, TeamRow,
} from "./rows";

// SAMPLE DATA FOR LOCAL LAYOUT PREVIEWS ONLY.
// Enabled with LOCAL_SAMPLE_DATA=season or LOCAL_SAMPLE_DATA=empty, and never
// on Vercel. Every page shows a banner while it is on. Names, scores and
// course numbers here are invented and are not league or course data.

export type SampleMode = "season" | "empty" | "playoffs" | "champion";

export function sampleMode(): SampleMode | null {
  if (process.env.VERCEL) return null;
  const mode = process.env.LOCAL_SAMPLE_DATA;
  return mode === "season" || mode === "empty" || mode === "playoffs" || mode === "champion" ? mode : null;
}

const id = (prefix: string, n: number) => `00000000-0000-4000-8000-${prefix}${String(n).padStart(12 - prefix.length, "0")}`;

// Deterministic pseudo-random numbers so screenshots are stable.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

function build(sampleMode: SampleMode) {
  // The playoff modes are a full season plus a bracket.
  const mode: "season" | "empty" = sampleMode === "empty" ? "empty" : "season";
  const playoffDepth = sampleMode === "playoffs" ? 2 : sampleMode === "champion" ? 3 : 0;
  const firstNames = ["Avery", "Blake", "Casey", "Drew", "Emerson", "Finley", "Gray", "Harper", "Indy", "Jordan", "Kai", "Logan", "Morgan", "Noel", "Oakley", "Parker"];
  const lastNames = ["Sample", "Example", "Preview", "Demo", "Mockup", "Draft", "Placeholder", "Specimen", "Trial", "Model", "Pattern", "Sketch", "Outline", "Proof", "Study", "Test"];
  const players: PlayerRow[] = firstNames.map((f, i) => ({
    id: id("a", i + 1),
    user_id: null,
    first_name: f,
    last_name: lastNames[i],
    email: `sample${i + 1}@example.com`,
    current_handicap_index: null,
    previous_handicap_index: null,
    is_active: true,
    photo_path: null,
    invited_at: null,
  }));

  const season: SeasonRow = {
    id: id("5", 1),
    name: "2027 Season (sample)",
    start_date: "2027-05-06",
    end_date: "2027-09-02",
    status: playoffDepth ? "playoffs" : mode === "season" ? "active" : "scheduled",
  };
  const past: SeasonRow = { id: id("5", 2), name: "2026 Season (sample)", start_date: "2026-05-07", end_date: "2026-09-03", status: "completed" };
  const seasons = mode === "season" ? [season, past] : [season];

  const teamNames = ["Birch", "Cedar", "Elm", "Fir", "Maple", "Oak", "Pine", "Willow"];
  const teams: TeamRow[] = teamNames.map((name, i) => ({
    id: id("f", i + 1),
    season_id: season.id,
    name: `Team ${name}`,
    slug: `team-${name.toLowerCase()}`,
    player_1_id: players[i * 2].id,
    player_2_id: players[i * 2 + 1].id,
    logo_url: null,
  }));
  const pastTeams: TeamRow[] = mode === "season"
    ? teamNames.map((name, i) => ({ ...teams[i], id: id("e", i + 1), season_id: past.id, slug: `team-${name.toLowerCase()}` }))
    : [];

  const courses: CourseRow[] = [
    { id: id("c", 1), name: "Course A (sample)", facility: "Hidden Lake Golf Club", city: "Burlington, Ontario", is_active: true, data_source: null, notes: null },
    { id: id("c", 2), name: "Course B (sample)", facility: "Hidden Lake Golf Club", city: "Burlington, Ontario", is_active: true, data_source: null, notes: null },
  ];
  const siOrder = [7, 15, 3, 11, 1, 17, 9, 5, 13, 8, 16, 4, 12, 2, 18, 10, 6, 14];
  const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
  const holes: HoleRow[] = courses.flatMap((c) =>
    pars.map((par, i) => ({ course_id: c.id, hole_number: i + 1, par, stroke_index: siOrder[i], yardage: null })),
  );

  // Single round robin by the circle method: 7 weeks, 4 matches a week.
  const matches: MatchRow[] = [];
  const scorecards: ScorecardRow[] = [];
  const rand = rng(42);
  const order = teams.map((t) => t.id);
  const playedWeeks = playoffDepth ? 7 : mode === "season" ? 5 : 0;
  for (let week = 1; week <= 7; week++) {
    const date = new Date(Date.UTC(2027, 4, 6 + (week - 1) * 7)).toISOString().slice(0, 10);
    for (let k = 0; k < 4; k++) {
      const a = order[k];
      const b = order[7 - k];
      const course = courses[(week - 1) % 2];
      const nine = week % 4 < 2 ? "front" : "back";
      const mid = id("b", week * 10 + k);
      const final = week <= playedWeeks;
      let aWon = 0, bWon = 0;
      const first = nine === "front" ? 1 : 10;
      for (let h = 0; h < 9; h++) {
        const par = pars[first + h - 1];
        const ga = final ? par + Math.floor(rand() * 3) - 1 : null;
        const gb = final ? par + Math.floor(rand() * 3) - 1 : null;
        const winner = ga === null || gb === null ? null : ga < gb ? "team_a" : gb < ga ? "team_b" : "halved";
        if (winner === "team_a") aWon++;
        if (winner === "team_b") bWon++;
        scorecards.push({ match_id: mid, hole_sequence: h + 1, course_hole_number: first + h, team_a_gross: ga, team_b_gross: gb, team_a_net: ga, team_b_net: gb, hole_winner: winner });
      }
      const diff = aWon - bWon;
      matches.push({
        id: mid, season_id: season.id, stage: "regular", week_number: week, playoff_round: null,
        team_a_id: a, team_b_id: b, course_id: course.id, nine, start_hole: first, tee_id: null, match_date: date,
        tee_time: `${17 + Math.floor(k / 2)}:${k % 2 === 0 ? "00" : "10"}:00`,
        status: final ? "final" : "scheduled", team_a_strokes: 0, team_b_strokes: 0,
        winner_team_id: final && diff !== 0 ? (diff > 0 ? a : b) : null,
        team_a_holes_won: final ? aWon : null, team_b_holes_won: final ? bWon : null,
        result_margin: final ? (diff === 0 ? "Halved" : `${Math.abs(diff)} up`) : null,
      });
    }
    order.splice(1, 0, order.pop() as string); // rotate all but the first team
  }

  // Playoff bracket (sample playoff modes only).
  const bracket: PlayoffBracketRow | null = playoffDepth
    ? {
        season_id: season.id, status: "confirmed", confirmed_at: "2027-06-18T22:00:00Z", confirmed_by: "sample-viewer", reopened_at: null, reopen_reason: null,
        schedule: {
          "1": { date: "2027-06-24", course_id: courses[0].id, start_hole: 1, tee_times: ["17:00", "17:10", "17:20", "17:30"] },
          "2": { date: "2027-07-01", course_id: courses[1].id, start_hole: 10, tee_times: ["17:00", "17:10"] },
          "3": { date: "2027-07-08", course_id: courses[0].id, start_hole: 1, tee_times: ["16:30", "16:40"] },
        },
      }
    : null;
  const seedRows: PlayoffSeedRow[] = [];
  const playoffRows: PlayoffRow[] = [];
  const playoffEvents: PlayoffEventRow[] = [];
  if (playoffDepth) {
    const finals = matches.filter((m) => m.status === "final").map((m) => ({
      id: m.id, round: m.week_number, teamA: m.team_a_id, teamB: m.team_b_id, winner: m.winner_team_id,
      aHolesWon: m.team_a_holes_won ?? 0, bHolesWon: m.team_b_holes_won ?? 0, aPoints: null, bPoints: null, aNet: null, bNet: null,
    }));
    const order = computeStandings(teams.map((t) => t.id), finals, { ...standingsRules({}), manualOrder: teams.map((t) => t.id) }, (i) => teams.find((t) => t.id === i)?.name ?? "").lines;
    order.forEach((l, i) => seedRows.push({ season_id: season.id, seed: i + 1, team_id: l.teamId }));
    const seedOf = (teamId: string) => seedRows.find((r) => r.team_id === teamId)!.seed;
    const team = (seed: number) => seedRows[seed - 1].team_id;
    const winners = new Map<string, { w: string; l: string }>();
    const play = (slot: string, round: number, x: string, y: string, final: boolean, k: number) => {
      const [a, b] = seedOf(x) < seedOf(y) ? [x, y] : [y, x];
      const cfg = bracket!.schedule[String(round)];
      const mid = id("9", round * 10 + k);
      let aWon = 0, bWon = 0;
      for (let h = 0; h < 9; h++) {
        const par = pars[cfg.start_hole + h - 1];
        let ga = final ? par + Math.floor(rand() * 3) - 1 : null;
        const gb = final ? par + Math.floor(rand() * 3) - 1 : null;
        if (final && h === 8 && aWon + (ga! < gb! ? 1 : 0) === bWon + (gb! < ga! ? 1 : 0)) ga = gb! - 1; // no all-square finish
        const winner = ga === null || gb === null ? null : ga < gb ? "team_a" : gb < ga ? "team_b" : "halved";
        if (winner === "team_a") aWon++;
        if (winner === "team_b") bWon++;
        scorecards.push({ match_id: mid, hole_sequence: h + 1, course_hole_number: cfg.start_hole + h, team_a_gross: ga, team_b_gross: gb, team_a_net: ga, team_b_net: gb, hole_winner: winner });
      }
      const w = final ? (aWon > bWon ? a : b) : null;
      matches.push({
        id: mid, season_id: season.id, stage: "playoff", week_number: 7 + round, playoff_round: round, bracket_slot: slot,
        team_a_id: a, team_b_id: b, course_id: cfg.course_id, nine: cfg.start_hole === 1 ? "front" : "back", start_hole: cfg.start_hole, tee_id: null,
        match_date: cfg.date, tee_time: `${cfg.tee_times[k]}:00`, status: final ? "final" : "scheduled", team_a_strokes: 0, team_b_strokes: 0,
        winner_team_id: w, team_a_holes_won: final ? aWon : null, team_b_holes_won: final ? bWon : null,
        result_margin: final ? `${Math.abs(aWon - bWon)} UP` : null,
      });
      if (w) winners.set(slot, { w, l: w === a ? b : a });
      const status = (t: string): PlayoffRow["advancement_status"] => {
        if (!w) return "pending";
        if (slot === "F") return t === w ? "champion" : "runner_up";
        if (slot === "3P") return t === w ? "third_place" : "fourth_place";
        return t === w ? "advanced" : "eliminated";
      };
      for (const t of [a, b]) playoffRows.push({ season_id: season.id, team_id: t, seed: seedOf(t), round, match_id: mid, advancement_status: status(t) });
      if (w) playoffEvents.push({ id: playoffEvents.length + 2, season_id: season.id, kind: slot === "F" ? "champion" : "advanced", match_id: mid, team_id: w, details: { slot }, reason: null, actor_id: null, created_at: `${cfg.date}T23:${String(10 + k).padStart(2, "0")}:00Z` });
    };
    playoffEvents.push({ id: 1, season_id: season.id, kind: "bracket_confirmed", match_id: null, team_id: null, details: null, reason: null, actor_id: "sample-viewer", created_at: "2027-06-18T22:00:00Z" });
    play("QF1", 1, team(1), team(8), true, 0);
    play("QF3", 1, team(2), team(7), true, 1);
    play("QF4", 1, team(3), team(6), true, 2);
    play("QF2", 1, team(4), team(5), true, 3);
    const sf = [
      { slot: "SF1", x: winners.get("QF1")!.w, y: winners.get("QF2")!.w },
      { slot: "SF2", x: winners.get("QF3")!.w, y: winners.get("QF4")!.w },
    ].sort((p, q) => Math.min(seedOf(p.x), seedOf(p.y)) - Math.min(seedOf(q.x), seedOf(q.y)));
    sf.forEach((m, k) => play(m.slot, 2, m.x, m.y, true, k));
    const fin = playoffDepth >= 3;
    play("F", 3, winners.get("SF1")!.w, winners.get("SF2")!.w, fin, 0);
    play("3P", 3, winners.get("SF1")!.l, winners.get("SF2")!.l, fin, 1);
  }

  const standings: StandingDbRow[] = teams.map((t) => {
    const mine = matches.filter((m) => m.status === "final" && (m.team_a_id === t.id || m.team_b_id === t.id));
    let w = 0, l = 0, tie = 0, won = 0, lost = 0;
    for (const m of mine) {
      const isA = m.team_a_id === t.id;
      const my = (isA ? m.team_a_holes_won : m.team_b_holes_won) ?? 0;
      const their = (isA ? m.team_b_holes_won : m.team_a_holes_won) ?? 0;
      won += my; lost += their;
      if (m.winner_team_id === t.id) w++; else if (m.winner_team_id) l++; else tie++;
    }
    return { season_id: season.id, team_id: t.id, matches_played: mine.length, wins: w, losses: l, ties: tie, points: w * 2 + tie, match_differential: won - lost, holes_won: won, current_rank: null, current_seed: null };
  });

  const stats: StatsRow[] = mode === "season"
    ? players.map((p, i) => {
        const team = teams[Math.floor(i / 2)];
        const s = standings.find((x) => x.team_id === team.id)!;
        const teamMatches = matches.filter((m) => m.status === "final" && (m.team_a_id === team.id || m.team_b_id === team.id));
        const totals = teamMatches.map((m) => scorecards.filter((c) => c.match_id === m.id).reduce((sum, c) => sum + ((m.team_a_id === team.id ? c.team_a_gross : c.team_b_gross) ?? 0), 0));
        return {
          player_id: p.id, season_id: season.id, rounds_played: totals.length,
          average_score: totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 100) / 100 : null,
          lowest_score: totals.length ? Math.min(...totals) : null,
          birdies: Math.floor(rand() * 5), pars: 10 + Math.floor(rand() * 8), wins: s.wins, losses: s.losses, ties: s.ties,
        };
      })
    : [];

  // Invented handicap history and individual rounds, for previews only.
  const handicaps: HandicapRow[] = mode === "season"
    ? players.flatMap((p, i) => {
        const start = 6 + ((i * 7) % 19) + (i % 3) * 0.4;
        const drift = [-1.8, -0.6, 0.4, -1.1, 0, -2.4, 0.7, -0.3][i % 8];
        return [
          { player_id: p.id, handicap_index: Math.round(start * 10) / 10, effective_date: "2027-04-15", source: "golf_canada" as const, source_reference: null },
          { player_id: p.id, handicap_index: Math.round((start + drift / 2) * 10) / 10, effective_date: "2027-05-20", source: "golf_canada" as const, source_reference: null },
          { player_id: p.id, handicap_index: Math.round((start + drift) * 10) / 10, effective_date: "2027-06-03", source: "golf_canada" as const, source_reference: null },
        ];
      })
    : [];
  for (const p of players) {
    const last = handicaps.filter((h) => h.player_id === p.id).at(-1);
    if (last) p.current_handicap_index = Number(last.handicap_index);
  }
  const playerRounds: PlayerRoundRow[] = [];
  if (mode === "season") {
    players.slice(0, 12).forEach((p, i) => {
      const count = 1 + (i % 4);
      for (let r = 0; r < count; r++) {
        const course = courses[r % 2];
        const first = r % 2 === 0 ? 1 : 10;
        const holeScores = pars.slice(first - 1, first + 8).map((par) => par + Math.max(-1, Math.floor(rand() * 4) - 1 + (i % 3 === 0 ? 0 : 1)));
        const byHole = i % 2 === 0;
        const gross = holeScores.reduce((a, b) => a + b, 0);
        const ch = i % 3 === 2 ? null : Math.round((Number(handicaps.find((h) => h.player_id === p.id)?.handicap_index ?? 10)) / 2);
        playerRounds.push({
          id: id("d", i * 10 + r), player_id: p.id, played_on: matches[r * 4]?.match_date ?? season.start_date, course_id: course.id, tee_id: null,
          start_hole: first, match_id: null, gross_score: gross, hole_scores: byHole ? holeScores : null,
          course_handicap: ch, net_score: ch === null ? null : gross - ch, notes: null,
        });
      }
    });
  }
  const playoffs: PlayoffRow[] = mode === "season" ? [{ season_id: past.id, team_id: id("e", 6), seed: 2, round: 3, match_id: null, advancement_status: "champion" }] : [];
  return { players, seasons, teams: [...teams, ...pastTeams], courses, holes, matches, scorecards, standings, stats, handicaps, playoffs: [...playoffs, ...playoffRows], playerRounds, bracket, seedRows, playoffEvents };
}

export function sampleSource(mode: SampleMode): LeagueSource {
  const d = build(mode);
  return {
    kind: "sample",
    async viewer() {
      return {
        profile: { id: "sample-viewer", full_name: "Sample Admin", email: "admin@example.com", role: "admin", is_active: true },
        playerId: d.players[0].id,
      };
    },
    seasons: async () => d.seasons,
    players: async () => d.players,
    teams: async (seasonId) => d.teams.filter((t) => t.season_id === seasonId),
    courses: async () => d.courses,
    holes: async (courseId) => d.holes.filter((h) => h.course_id === courseId),
    tees: async () => [],
    allHandicaps: async () => d.handicaps,
    handicapScores: async () => [],
    matchEvents: async () => [],
    playerRounds: async () => d.playerRounds,
    matches: async (seasonId) => d.matches.filter((m) => m.season_id === seasonId),
    match: async (matchId) => d.matches.find((m) => m.id === matchId) ?? null,
    scorecards: async (matchId) => d.scorecards.filter((s) => s.match_id === matchId),
    standings: async (seasonId) => d.standings.filter((s) => s.season_id === seasonId),
    stats: async ({ seasonId, playerId }) =>
      d.stats.filter((s) => (!seasonId || s.season_id === seasonId) && (!playerId || s.player_id === playerId)),
    handicaps: async (playerId) => d.handicaps.filter((h) => h.player_id === playerId),
    playoffs: async (seasonId) => d.playoffs.filter((p) => p.season_id === seasonId),
    playoffBracket: async (seasonId) => (d.bracket?.season_id === seasonId ? d.bracket : null),
    playoffSeeds: async (seasonId) => d.seedRows.filter((r) => r.season_id === seasonId),
    playoffEvents: async (seasonId) => d.playoffEvents.filter((e) => e.season_id === seasonId),
    memberCounts: async () => ({ members: 1, admins: 1 }),
    coursesWithHoles: async () => d.courses.length,
    allTeams: async () => d.teams,
    allMatches: async () => d.matches,
    allHoles: async () => d.holes,
    allPlayoffs: async () => d.playoffs,
    scorecardsFor: async (ids) => d.scorecards.filter((c) => ids.includes(c.match_id)),
    photoUrls: async () => new Map(),
    profiles: async () => [{ id: "sample-viewer", full_name: "Sample Admin", email: "admin@example.com", role: "admin" as const, is_active: true }],
  };
}

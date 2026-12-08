import "server-only";
import type {
  CourseRow, HandicapRow, HoleRow, LeagueSource, MatchRow, PlayerRoundRow, PlayerRow, PlayoffRow, ScorecardRow, SeasonRow,
  StandingDbRow, StatsRow, TeamRow,
} from "./rows";

// SAMPLE DATA FOR LOCAL LAYOUT PREVIEWS ONLY.
// Enabled with LOCAL_SAMPLE_DATA=season or LOCAL_SAMPLE_DATA=empty, and never
// on Vercel. Every page shows a banner while it is on. Names, scores and
// course numbers here are invented and are not league or course data.

export type SampleMode = "season" | "empty";

export function sampleMode(): SampleMode | null {
  if (process.env.VERCEL) return null;
  const mode = process.env.LOCAL_SAMPLE_DATA;
  return mode === "season" || mode === "empty" ? mode : null;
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

function build(mode: SampleMode) {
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
    status: mode === "season" ? "active" : "scheduled",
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
  const playedWeeks = mode === "season" ? 5 : 0;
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
  return { players, seasons, teams: [...teams, ...pastTeams], courses, holes, matches, scorecards, standings, stats, handicaps, playoffs, playerRounds };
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

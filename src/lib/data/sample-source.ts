import "server-only";
import { computeStandings, standingsRules } from "@/lib/league/standings";
import type {
  AnnouncementRow, AuditRow, ClubhouseLikeRow, CommentRow, LeaguePhotoRow, NotificationRow, AwardTypeRow, PlayerOfWeekRow, SeasonArchiveRow, SeasonAwardRow, CourseRow, HandicapRow, HoleRow, LeagueSource, MatchRow, PlayerRoundRow, PlayerRow, PlayoffBracketRow, PlayoffEventRow, PlayoffRow, PlayoffSeedRow, ScorecardRow, SeasonRow,
  StandingDbRow, StatsRow, TeamRow,
} from "./rows";

// SAMPLE DATA FOR LOCAL LAYOUT PREVIEWS ONLY.
// Enabled with LOCAL_SAMPLE_DATA=season or LOCAL_SAMPLE_DATA=empty, and never
// on Vercel. Every page shows a banner while it is on. Names, scores and
// course numbers here are invented and are not league or course data.

export type SampleMode = "season" | "empty" | "playoffs" | "champion" | "history" | "live";

export function sampleMode(): SampleMode | null {
  if (process.env.VERCEL) return null;
  const mode = process.env.LOCAL_SAMPLE_DATA;
  return mode === "season" || mode === "empty" || mode === "playoffs" || mode === "champion" || mode === "history" || mode === "live" ? mode : null;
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

const svg = (body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">${body}</svg>`)}`;
/** Drawn stand-ins for photos in the sample league. */
const SAMPLE_ART: Record<string, string> = {
  "sample/sunset.svg": svg(`<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6c36b"/><stop offset=".55" stop-color="#e8875a"/><stop offset="1" stop-color="#8a4b5c"/></linearGradient></defs><rect width="800" height="600" fill="url(#s)"/><circle cx="520" cy="330" r="70" fill="#ffe2a3"/><path d="M0 360 C200 320 380 380 800 330 L800 600 L0 600Z" fill="#2c5a3a"/><path d="M0 420 C260 380 520 450 800 410 L800 600 L0 600Z" fill="#1d4a2f"/><path d="M60 600 C260 470 520 470 760 600Z" fill="#3f7a4a"/><g fill="#0f2a1b"><path d="M70 360 l30 -110 l30 110z"/><path d="M120 365 l25 -90 l25 90z"/><path d="M660 340 l35 -120 l35 120z"/><path d="M715 345 l25 -85 l25 85z"/></g><line x1="430" y1="470" x2="430" y2="360" stroke="#f3f3f3" stroke-width="5"/><path d="M432 362 l55 18 l-55 18z" fill="#c8a24a"/><ellipse cx="430" cy="472" rx="14" ry="5" fill="#0f2a1b"/>`),
  "sample/flag.svg": svg(`<rect width="800" height="600" fill="#bfe0f2"/><path d="M0 330 C220 290 520 340 800 300 L800 600 L0 600Z" fill="#4c8a4f"/><ellipse cx="400" cy="440" rx="260" ry="80" fill="#6fb36a"/><g fill="#24502d"><circle cx="90" cy="300" r="60"/><circle cx="160" cy="285" r="70"/><circle cx="690" cy="280" r="75"/><circle cx="620" cy="300" r="55"/></g><line x1="420" y1="450" x2="420" y2="170" stroke="#ffffff" stroke-width="8"/><path d="M424 175 l130 40 l-130 40z" fill="#d23b3b"/><ellipse cx="420" cy="452" rx="20" ry="7" fill="#1d3d22"/><circle cx="330" cy="455" r="10" fill="#ffffff"/>`),
};

function build(sampleMode: SampleMode) {
  // The playoff modes are a full season plus a bracket.
  const mode: "season" | "empty" = sampleMode === "empty" ? "empty" : "season";
  const playoffDepth = sampleMode === "playoffs" ? 1 : sampleMode === "champion" || sampleMode === "history" ? 2 : 0;
  const firstNames = ["Avery", "Blake", "Casey", "Drew", "Emerson", "Finley", "Gray", "Harper"];
  const lastNames = ["Sample", "Example", "Preview", "Demo", "Mockup", "Draft", "Placeholder", "Specimen"];
  const players: PlayerRow[] = firstNames.map((f, i) => ({
    id: id("a", i + 1),
    user_id: null,
    first_name: f,
    last_name: lastNames[i],
    current_handicap_index: null,
    previous_handicap_index: null,
    is_active: true,
    photo_path: null,
    invited_at: null,
  }));

  players[0].user_id = "sample-viewer";
  players[2].user_id = "sample-player-2";
  players[4].user_id = "sample-player-3";
  players[7].user_id = "sample-player-4";

  const season: SeasonRow = {
    id: id("5", 1),
    name: "2027 Season (sample)",
    start_date: "2027-05-06",
    end_date: "2027-09-02",
    status: sampleMode === "history" ? "completed" : playoffDepth ? "playoffs" : mode === "season" ? "active" : "scheduled",
  };
  const past: SeasonRow = { id: id("5", 2), name: "2026 Season (sample)", start_date: "2026-05-07", end_date: "2026-09-03", status: "completed" };
  const next: SeasonRow = { id: id("5", 3), name: "2028 Season (sample)", start_date: "2028-05-04", end_date: "2028-08-31", status: "draft" };
  const seasons = sampleMode === "history" ? [next, season, past] : mode === "season" ? [season, past] : [season];

  const teamNames = ["Birch", "Cedar", "Maple", "Pine"];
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

  // Each pair meets three times: 9 weeks, 2 matches a week, front nine only.
  const matches: MatchRow[] = [];
  const scorecards: ScorecardRow[] = [];
  const rand = rng(42);
  // Plays a season: a 9-week round robin, then (optionally) the bracket.
  function playSeason(sn: SeasonRow, sTeams: TeamRow[], prefix: string, year: number, firstDay: number, playedWeeks: number, playoffDepth: number) {
  const order = sTeams.map((t) => t.id);
  
  for (let week = 1; week <= 9; week++) {
    const date = new Date(Date.UTC(year, 4, firstDay + (week - 1) * 7)).toISOString().slice(0, 10);
    const swap = Math.floor((week - 1) / 3) % 2 === 1;
    for (let k = 0; k < 2; k++) {
      const [a, b] = swap ? [order[3 - k], order[k]] : [order[k], order[3 - k]];
      const course = courses[(week + k) % 2];
      const nine = "front";
      const mid = id(prefix + "b", week * 10 + k);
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
        id: mid, season_id: sn.id, stage: "regular", week_number: week, playoff_round: null,
        team_a_id: a, team_b_id: b, course_id: course.id, nine, start_hole: first, tee_id: null, match_date: date,
        tee_time: "17:00:00",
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
        season_id: sn.id, status: "confirmed", confirmed_at: `${year}-07-02T22:00:00Z`, confirmed_by: "sample-viewer", reopened_at: null, reopen_reason: null,
        schedule: {
          "1": { date: `${year}-07-08`, course_id: courses[0].id, start_hole: 1, tee_times: ["17:00", "17:10"] },
          "2": { date: `${year}-07-15`, course_id: courses[1].id, start_hole: 1, tee_times: ["16:30", "16:40"] },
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
    const order = computeStandings(sTeams.map((t) => t.id), finals, { ...standingsRules({}), manualOrder: sTeams.map((t) => t.id) }, (i) => sTeams.find((t) => t.id === i)?.name ?? "").lines;
    order.forEach((l, i) => seedRows.push({ season_id: sn.id, seed: i + 1, team_id: l.teamId }));
    const seedOf = (teamId: string) => seedRows.find((r) => r.team_id === teamId)!.seed;
    const team = (seed: number) => seedRows[seed - 1].team_id;
    const winners = new Map<string, { w: string; l: string }>();
    const play = (slot: string, round: number, x: string, y: string, final: boolean, k: number) => {
      const [a, b] = seedOf(x) < seedOf(y) ? [x, y] : [y, x];
      const cfg = bracket!.schedule[String(round)];
      const mid = id(prefix + "9", round * 10 + k);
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
        id: mid, season_id: sn.id, stage: "playoff", week_number: 9 + round, playoff_round: round, bracket_slot: slot,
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
      for (const t of [a, b]) playoffRows.push({ season_id: sn.id, team_id: t, seed: seedOf(t), round, match_id: mid, advancement_status: status(t) });
      if (w) playoffEvents.push({ id: playoffEvents.length + 2, season_id: sn.id, kind: slot === "F" ? "champion" : "advanced", match_id: mid, team_id: w, details: { slot }, reason: null, actor_id: null, created_at: `${cfg.date}T23:${String(10 + k).padStart(2, "0")}:00Z` });
    };
    playoffEvents.push({ id: 1, season_id: sn.id, kind: "bracket_confirmed", match_id: null, team_id: null, details: null, reason: null, actor_id: "sample-viewer", created_at: `${year}-07-02T22:00:00Z` });
    play("SF1", 1, team(1), team(4), true, 0);
    play("SF2", 1, team(2), team(3), true, 1);
    const fin = playoffDepth >= 2;
    play("3P", 2, winners.get("SF1")!.l, winners.get("SF2")!.l, fin, 0);
    play("F", 2, winners.get("SF1")!.w, winners.get("SF2")!.w, fin, 1);
  }
    return { bracket, seedRows, playoffRows, playoffEvents };
  }

  const playedWeeks = playoffDepth ? 9 : mode === "season" ? 5 : 0;
  const pastPlay = mode === "season" ? playSeason(past, pastTeams, "7", 2026, 7, 9, 2) : null;
  const { bracket, seedRows, playoffRows, playoffEvents } = playSeason(season, teams, "", 2027, 6, playedWeeks, playoffDepth);
  // "live": the viewer's week-6 match is under way, five holes in.
  if (sampleMode === "live") {
    const live = matches.find((m) => m.season_id === season.id && m.week_number === 6 && (m.team_a_id === teams[0].id || m.team_b_id === teams[0].id));
    if (live) {
      live.status = "in_progress";
      // LOCAL_SAMPLE_HOLES_A / _B (local previews only) set how many holes each side has entered.
      const upTo = (v: string | undefined) => Math.min(9, Math.max(0, Number(v ?? 5) || 0));
      const doneA = upTo(process.env.LOCAL_SAMPLE_HOLES_A), doneB = upTo(process.env.LOCAL_SAMPLE_HOLES_B);
      const grossA = [4, 5, 3, 4, 4, 5, 4, 3, 5], grossB = [5, 4, 3, 5, 4, 4, 4, 3, 4];
      for (const c of scorecards.filter((x) => x.match_id === live.id && x.hole_sequence <= 9)) {
        const i = c.hole_sequence - 1;
        if (i < doneA) c.team_a_gross = c.team_a_net = grossA[i];
        if (i < doneB) c.team_b_gross = c.team_b_net = grossB[i];
        if (i < doneA && i < doneB) c.hole_winner = grossA[i] < grossB[i] ? "team_a" : grossB[i] < grossA[i] ? "team_b" : "halved";
      }
    }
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
          { player_id: p.id, handicap_index: Math.round((start + 1.2 - drift / 2) * 10) / 10, effective_date: "2026-04-20", source: "golf_canada" as const, source_reference: null },
          { player_id: p.id, handicap_index: Math.round((start + 0.4) * 10) / 10, effective_date: "2026-07-15", source: "golf_canada" as const, source_reference: null },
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
    [past, season].forEach((sn, si) => {
      const dates = matches.filter((m) => m.season_id === sn.id && m.stage === "regular" && m.status === "final").map((m) => m.match_date);
      players.forEach((p, i) => {
        const count = 1 + ((i + si) % 4);
        for (let r = 0; r < count; r++) {
          const course = courses[r % 2];
          const first = r % 2 === 0 ? 1 : 10;
          const holeScores = pars.slice(first - 1, first + 8).map((par) => par + Math.max(-1, Math.floor(rand() * 4) - 1 + (i % 3 === 0 ? 0 : 1)));
          const byHole = i % 2 === 0;
          const gross = holeScores.reduce((a, b) => a + b, 0);
          const ch = i % 3 === 2 ? null : Math.round((Number(handicaps.find((h) => h.player_id === p.id)?.handicap_index ?? 10)) / 2);
          playerRounds.push({
            id: id(si ? "d" : "7d", i * 10 + r), player_id: p.id, played_on: dates[(r * 2) % Math.max(1, dates.length)] ?? sn.start_date, course_id: course.id, tee_id: null,
            start_hole: first, match_id: null, gross_score: gross, hole_scores: byHole ? holeScores : null,
            course_handicap: ch, net_score: ch === null ? null : gross - ch, notes: null,
          });
        }
      });
    });
  }

  // Archives, awards and Player of the Week (invented).
  const awardTypes: AwardTypeRow[] = [
    ["League MVP", "The most valuable player of the season, chosen by the commissioner.", "player", "mvp"],
    ["Best Team", "First place in the final regular-season standings.", "team", "regular_season_leader"],
    ["Most Improved Golfer", "Largest drop in Handicap Index from the start of the season to the end.", "player", "most_improved"],
    ["Lowest Handicap", "Lowest Handicap Index at the end of the season.", "player", "lowest_handicap"],
    ["Best Individual Scoring Average", "Lowest average 9-hole gross score in individual rounds.", "player", "best_scoring_average"],
    ["Most Birdies", "Most birdies in individual rounds entered hole by hole.", "player", "most_birdies"],
    ["Best Playoff Performance", "The standout player of the championship tournament.", "player", "playoff_performance"],
    ["Most Consistent Player", "Smallest spread of individual 9-hole gross scores.", "player", "most_consistent"],
  ].map(([name, description, subject, metric], i) => ({ id: id("aa", i + 1), name, description, subject: subject as "player" | "team", metric, is_active: true, sort_order: (i + 1) * 10 }));
  const archives: SeasonArchiveRow[] = [];
  const awards: SeasonAwardRow[] = [];
  const potw: PlayerOfWeekRow[] = [];
  const archive = (sn: SeasonRow, placements: PlayoffRow[], sTeams: TeamRow[], awardCount: number, at: string) => {
    const place = (st: PlayoffRow["advancement_status"]) => placements.find((p) => p.advancement_status === st)?.team_id ?? null;
    archives.push({ season_id: sn.id, champion_team_id: place("champion"), runner_up_team_id: place("runner_up"), third_place_team_id: place("third_place"), fourth_place_team_id: place("fourth_place"), standings: [], snapshot: {}, archived_at: at, archived_by: "sample-viewer" });
    const champ = sTeams.find((t) => t.id === place("champion"))!;
    const picks: [number, string | null, string | null, string][] = [
      [0, champ.player_1_id, null, "Anchored the championship run"],
      [1, null, sTeams[2].id, "First in the regular season"],
      [3, sTeams[3].player_2_id, null, "Index 6.1 at season end"],
      [6, champ.player_2_id, null, "2-0 in the playoffs"],
    ];
    picks.slice(0, awardCount).forEach(([t, player, team, citation], k) =>
      awards.push({ id: id(sn.id.slice(-1) + "ab", k + 1), season_id: sn.id, award_type_id: awardTypes[t].id, award_name: awardTypes[t].name, player_id: player, team_id: team, citation, method: k % 2 ? "manual" : "suggested", awarded_at: at }));
    for (let w = 1; w <= 7; w++) {
      const m = matches.find((x) => x.season_id === sn.id && x.week_number === w && x.winner_team_id);
      const t = sTeams.find((x) => x.id === m?.winner_team_id);
      if (m && t && w <= awardCount + 3) potw.push({ id: id(sn.id.slice(-1) + "ac", w), season_id: sn.id, week_number: w, player_id: w % 2 ? t.player_1_id : t.player_2_id, citation: `Won ${m.result_margin}`, method: "suggested", approved_at: at });
    }
  };
  if (pastPlay) archive(past, pastPlay.playoffRows, pastTeams, 4, "2026-09-10T00:00:00Z");
  if (sampleMode === "history") archive(season, playoffRows, teams, 3, "2027-07-12T00:00:00Z");

  // Social (invented).
  if (mode === "season") {
    teams[0].description = "Two early risers who never miss a fairway, or so they claim.";
    teams[3].description = "Back for another season after last year's title run.";
  }
  const announcements: AnnouncementRow[] = mode === "season" ? [
    { id: id("a1", 1), title: "Season dinner on the patio", body: "Join us after the final regular-season round for burgers on the clubhouse patio. Partners welcome. Let the commissioner know by Friday if you're coming.", pinned: true, author_id: "sample-viewer", created_at: "2027-06-10T14:00:00Z", updated_at: "2027-06-10T14:00:00Z" },
    { id: id("a1", 2), title: "Cart path only this week", body: "The course has asked for cart path only on Thursday after the weekend rain. Leave a little extra time between holes.", pinned: false, author_id: "sample-viewer", created_at: "2027-06-01T12:00:00Z", updated_at: "2027-06-01T12:00:00Z" },
  ] : [];
  const comments: CommentRow[] = [];
  const firstFinal = matches.find((m) => m.season_id === season.id && m.status === "final");
  if (firstFinal && mode === "season") {
    comments.push(
      { id: id("a2", 1), match_id: firstFinal.id, author_id: "sample-viewer", body: "What a finish on 9. Good match, everyone.", created_at: `${firstFinal.match_date}T23:30:00Z`, edited_at: null, removed_at: null },
      { id: id("a2", 2), match_id: firstFinal.id, author_id: "sample-player-2", body: "We'll get you next time. That chip-in was unreal.", created_at: `${firstFinal.match_date}T23:41:00Z`, edited_at: null, removed_at: null },
    );
  }
  // Clubhouse posts: drawn illustrations stand in for photos.
  const week5 = matches.find((m) => m.season_id === season.id && m.week_number === 5 && m.status === "final" && (m.team_a_id === teams[0].id || m.team_b_id === teams[0].id));
  const photos: LeaguePhotoRow[] = mode === "season" ? [
    { id: id("a3", 1), uploader_id: "sample-player-2", match_id: null, path: null, caption: "Cedar is coming for that top seed. Enjoy it while it lasts, Birch.", created_at: "2027-06-10T13:05:00Z" },
    { id: id("a3", 2), uploader_id: "sample-viewer", match_id: week5?.id ?? null, path: "sample/sunset.svg", caption: "Sunset walk up 9 after last week's match.", created_at: "2027-06-04T00:10:00Z" },
    { id: id("a3", 3), uploader_id: "sample-player-3", match_id: null, path: null, caption: "Chipped in from the fringe on 6 for birdie. Partner says it was luck. Partner is wrong.", created_at: "2027-06-03T23:55:00Z" },
    { id: id("a3", 4), uploader_id: "sample-player-4", match_id: null, path: "sample/flag.svg", caption: "Team Pine, ready for week 6.", created_at: "2027-06-02T21:30:00Z" },
  ] : [];
  const likes: ClubhouseLikeRow[] = mode === "season" ? [
    { photo_id: id("a3", 2), user_id: "sample-player-2" }, { photo_id: id("a3", 2), user_id: "sample-player-3" }, { photo_id: id("a3", 2), user_id: "sample-player-4" },
    { photo_id: id("a3", 3), user_id: "sample-viewer" }, { photo_id: id("a3", 3), user_id: "sample-player-2" },
    { photo_id: id("a3", 1), user_id: "sample-player-4" },
  ] : [];
  const notifications: NotificationRow[] = mode === "season" ? [
    { id: 5, kind: "match_reminder", title: "Tomorrow: Week 6: Team Birch vs Team Pine", body: "Thursday, June 10 at 5:00 PM at Course B (sample), starting on hole 1.", link: "/matches", read_at: null, created_at: "2027-06-09T13:00:00Z" },
    { id: 4, kind: "announcement", title: "Season dinner on the patio", body: "Join us after the final regular-season round for burgers on the clubhouse patio.", link: "/clubhouse", read_at: null, created_at: "2027-06-10T14:00:00Z" },
    { id: 3, kind: "weekly_recap", title: "Week 5 recap", body: "Results, the biggest upset, standings movement and next week's matchups.", link: `/clubhouse/recap?season=${season.id}&week=5`, read_at: "2027-06-04T12:00:00Z", created_at: "2027-06-03T23:50:00Z" },
    { id: 2, kind: "result_mine", title: "Final: Week 5: Team Birch vs Team Maple", body: "Team Birch won 3 up.", link: "/matches", read_at: "2027-06-04T12:00:00Z", created_at: "2027-06-03T23:20:00Z" },
    { id: 1, kind: "schedule_change", title: "Schedule change: Week 4: Team Birch vs Team Cedar", body: "Now Thursday, May 27 at 5:00 PM at Course B (sample).", link: "/matches", read_at: "2027-05-25T12:00:00Z", created_at: "2027-05-24T18:00:00Z" },
  ] : [];

  // A few audit entries shaped like the real log, so the page has something to show.
  const audit: AuditRow[] = [];
  if (mode === "season") {
    const finals = matches.filter((m) => m.season_id === season.id && m.status === "final").slice(-3);
    let n = 100;
    const t3 = teams[3];
    audit.push(
      { id: n++, table_name: "seasons", row_id: season.id, action: "UPDATE", actor_id: "sample-viewer", at: `${season.start_date}T12:00:00Z`,
        old_data: { name: season.name, config: { points: { win: 3, tie: 1, loss: 0 } } }, new_data: { name: season.name, config: { points: { win: 2, tie: 1, loss: 0 } } } },
      { id: n++, table_name: "teams", row_id: t3.id, action: "UPDATE", actor_id: "sample-viewer", at: `${season.start_date}T13:00:00Z`,
        old_data: { name: "Team Spruce", season_id: season.id }, new_data: { name: t3.name, season_id: season.id } },
    );
    for (const f of finals) {
      audit.push({ id: n++, table_name: "matches", row_id: f.id, action: "UPDATE", actor_id: "sample-viewer", at: `${f.match_date}T23:15:00Z`,
        old_data: { status: "submitted", winner_team_id: null, result_margin: null }, new_data: { status: "final", winner_team_id: f.winner_team_id, result_margin: f.result_margin } });
    }
    const last = finals.at(-1);
    if (last) {
      audit.push(
        { id: n++, table_name: "scorecards", row_id: `${last.id}:4`, action: "UPDATE", actor_id: "sample-viewer", at: `${last.match_date}T23:40:00Z`,
          old_data: { match_id: last.id, hole_sequence: 4, team_a_gross: 5 }, new_data: { match_id: last.id, hole_sequence: 4, team_a_gross: 4 } },
        { id: n++, table_name: "matches", row_id: last.id, action: "UPDATE", actor_id: "sample-viewer", at: `${last.match_date}T23:38:00Z`,
          old_data: { status: "final" }, new_data: { status: "in_progress" } },
      );
    }
    audit.push({ id: n++, table_name: "teams", row_id: "00000000-0000-4000-8000-ffffffffffff", action: "DELETE", actor_id: "sample-viewer", at: `${season.start_date}T11:00:00Z`,
      old_data: { name: "Team Test", season_id: season.id }, new_data: null });
    audit.sort((a, b) => b.at.localeCompare(a.at));
  }

  return {
    audit,
    announcements, comments, notifications, photos, likes,
    players, seasons, teams: [...teams, ...pastTeams], courses, holes, matches, scorecards, standings, stats, handicaps,
    playoffs: [...(pastPlay?.playoffRows ?? []), ...playoffRows], playerRounds,
    brackets: [bracket, pastPlay?.bracket ?? null].filter((b): b is PlayoffBracketRow => Boolean(b)),
    seedRows: [...seedRows, ...(pastPlay?.seedRows ?? [])],
    playoffEvents: [...playoffEvents, ...(pastPlay?.playoffEvents ?? [])],
    archives, awardTypes, awards, potw,
  };
}

export function sampleSource(mode: SampleMode): LeagueSource {
  const d = build(mode);
  return {
    kind: "sample",
    async viewer() {
      return {
        profile: { id: "sample-viewer", full_name: "Sample Admin", email: "admin@example.com", role: process.env.LOCAL_SAMPLE_ROLE === "player" ? "player" as const : "admin" as const, is_active: true },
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
    playoffBracket: async (seasonId) => d.brackets.find((b) => b.season_id === seasonId) ?? null,
    seasonArchives: async () => d.archives,
    awardTypes: async () => d.awardTypes,
    seasonAwards: async () => d.awards,
    playersOfWeek: async () => d.potw,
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
    notifications: async (limit) => d.notifications.slice(0, limit),
    unreadCount: async () => d.notifications.filter((n) => !n.read_at).length,
    notificationPreferences: async () => [{ kind: "result_league", in_app: true, email: false }],
    announcements: async (limit) => d.announcements.slice(0, limit),
    matchComments: async (matchId) => d.comments.filter((c) => c.match_id === matchId),
    leaguePhotos: async ({ matchId, limit }) => d.photos.filter((p) => !matchId || p.match_id === matchId).slice(0, limit),
    leaguePhotoUrls: async (paths) => new Map(paths.filter((p) => SAMPLE_ART[p]).map((p) => [p, SAMPLE_ART[p]])),
    clubhouseLikes: async (ids) => d.likes.filter((l) => ids.includes(l.photo_id)),
    playerEmails: async () => new Map(d.players.map((p, i) => [p.id, `sample${i + 1}@example.com`])),
    auditLog: async ({ limit, beforeId, tables }) =>
      d.audit.filter((a) => (!beforeId || a.id < beforeId) && (!tables?.length || tables.includes(a.table_name))).slice(0, limit),
    profiles: async () => [
      { id: "sample-viewer", full_name: "Sample Admin", email: "admin@example.com", role: "admin" as const, is_active: true },
      { id: "sample-player-2", full_name: "Casey Preview", email: "", role: "player" as const, is_active: true },
    ],
  };
}

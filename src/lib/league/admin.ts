// Commissioner tools that don't touch the database: the season at a glance,
// the scorecards that need attention, and the audit log in plain words.

import type { MatchStatus, MatchSummary } from "./types";

// ---------------------------------------------------------------------------
// Season at a glance
// ---------------------------------------------------------------------------

export interface MatchCounts { total: number; completed: number; remaining: number; upcoming: number; cancelled: number }

/** Completed = final; remaining = not final and not cancelled; upcoming = remaining and dated today or later. */
export function matchCounts(matches: Pick<MatchSummary, "status" | "date">[], today: string): MatchCounts {
  const live = matches.filter((m) => m.status !== "cancelled");
  const remaining = live.filter((m) => m.status !== "final");
  return {
    total: live.length,
    completed: live.length - remaining.length,
    remaining: remaining.length,
    upcoming: remaining.filter((m) => m.date >= today && m.status !== "postponed").length,
    cancelled: matches.length - live.length,
  };
}

// ---------------------------------------------------------------------------
// Scorecards that need attention
// ---------------------------------------------------------------------------

export type CardState = "ready" | "awaiting" | "in_progress" | "not_started" | "postponed";

export interface CardInput {
  match: Pick<MatchSummary, "id" | "status" | "date">;
  /** Holes with a gross score entered for each side (regulation nine only). */
  enteredA: number;
  enteredB: number;
  confirmedA: boolean;
  confirmedB: boolean;
}

export interface CardIssue<T extends CardInput = CardInput> { input: T; state: CardState; detail: string }

export const CARD_STATE: Record<CardState, { label: string; order: number }> = {
  ready: { label: "Ready to confirm", order: 0 },
  awaiting: { label: "Waiting on a team", order: 1 },
  in_progress: { label: "Scores missing", order: 2 },
  not_started: { label: "No scores entered", order: 3 },
  postponed: { label: "Postponed, needs a date", order: 4 },
};

/**
 * Every non-final match whose card needs something: a complete card waiting
 * for the result to be made official, a card one team hasn't confirmed, a
 * card with holes missing, a match whose date has passed with no scores, and
 * postponed matches with no new date. Future matches with no scores are fine.
 */
export function scorecardIssues<T extends CardInput>(cards: T[], today: string, holes = 9): CardIssue<T>[] {
  const out: CardIssue<T>[] = [];
  for (const c of cards) {
    const s: MatchStatus = c.match.status;
    if (s === "final" || s === "cancelled") continue;
    if (s === "postponed") { out.push({ input: c, state: "postponed", detail: "Pick a new date from the match's admin page." }); continue; }
    const complete = c.enteredA === holes && c.enteredB === holes;
    const started = c.enteredA + c.enteredB > 0;
    if (complete && (s === "submitted" || (c.confirmedA && c.confirmedB))) {
      out.push({ input: c, state: "ready", detail: c.confirmedA && c.confirmedB ? "Both teams confirmed." : "Card submitted." });
    } else if (complete) {
      const who = c.confirmedA ? "Team B" : c.confirmedB ? "Team A" : "Both teams";
      out.push({ input: c, state: "awaiting", detail: `All ${holes} holes entered. ${who} still to confirm.` });
    } else if (started) {
      out.push({ input: c, state: "in_progress", detail: `${Math.min(c.enteredA, c.enteredB)} of ${holes} holes complete (A ${c.enteredA}, B ${c.enteredB}).` });
    } else if (c.match.date < today) {
      out.push({ input: c, state: "not_started", detail: "The date has passed and no scores are in." });
    }
  }
  return out.sort((a, b) => CARD_STATE[a.state].order - CARD_STATE[b.state].order || a.input.match.date.localeCompare(b.input.match.date));
}

// ---------------------------------------------------------------------------
// Audit log in plain words
// ---------------------------------------------------------------------------

export interface AuditEntryInput {
  id: number;
  table: string;
  rowId: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  at: string;
  actorId: string | null;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
}

export interface AuditNames {
  team(id: string): string | undefined;
  player(id: string): string | undefined;
  season(id: string): string | undefined;
  course(id: string): string | undefined;
  match(id: string): string | undefined;
  member(id: string): string | undefined;
  /** The two team names in a match, to replace "Team A" and "Team B". */
  matchTeams?(id: string): [string, string] | undefined;
}

export interface AuditChange { field: string; from: string; to: string }
export interface AuditView { id: number; at: string; area: AuditArea; areaLabel: string; verb: string; subject: string; changes: AuditChange[]; important: boolean; link: string | null }

export type AuditArea = "seasons" | "teams" | "players" | "schedule" | "scorecards" | "courses" | "playoffs" | "awards" | "accounts" | "clubhouse" | "other";

export const AUDIT_AREAS: Record<AuditArea, { label: string; tables: string[] }> = {
  seasons: { label: "Seasons and rules", tables: ["seasons"] },
  teams: { label: "Teams", tables: ["teams", "team_rosters"] },
  players: { label: "Players and handicaps", tables: ["players", "handicaps", "handicap_scores", "player_rounds"] },
  schedule: { label: "Schedule and results", tables: ["matches"] },
  scorecards: { label: "Scorecards", tables: ["scorecards"] },
  courses: { label: "Courses", tables: ["courses", "tees", "holes"] },
  playoffs: { label: "Playoffs", tables: ["playoffs", "playoff_brackets", "playoff_seeds"] },
  awards: { label: "Awards and archive", tables: ["season_archives", "award_types", "season_awards", "player_of_week"] },
  accounts: { label: "Accounts and admins", tables: ["profiles"] },
  clubhouse: { label: "Clubhouse", tables: ["announcements", "match_comments", "league_photos"] },
  other: { label: "Other", tables: [] },
};

const AREA_OF = new Map(Object.entries(AUDIT_AREAS).flatMap(([area, a]) => a.tables.map((t) => [t, area as AuditArea])));
export const areaOf = (table: string): AuditArea => AREA_OF.get(table) ?? "other";

const NOUN: Record<string, string> = {
  seasons: "season", teams: "team", team_rosters: "team roster", players: "player", handicaps: "handicap index", handicap_scores: "handicap score",
  player_rounds: "individual round", matches: "match", scorecards: "score", courses: "course", tees: "tee", holes: "hole",
  playoffs: "playoff entry", playoff_brackets: "playoff bracket", playoff_seeds: "playoff seed", season_archives: "season archive",
  award_types: "award type", season_awards: "award", player_of_week: "Player of the Week", profiles: "account",
  announcements: "announcement", match_comments: "comment", league_photos: "photo",
};

const SKIP = new Set(["id", "updated_at", "created_at", "handicap_snapshot", "snapshot", "standings", "team_a_net", "team_b_net", "slug", "path", "dedupe_key"]);

const FIELD: Record<string, string> = {
  name: "Name", status: "Status", start_date: "Start date", end_date: "End date", match_date: "Date", tee_time: "Tee time", course_id: "Course",
  start_hole: "Starting hole", nine: "Nine", tee_id: "Tees", team_a_id: "Team A", team_b_id: "Team B", winner_team_id: "Winner",
  team_a_holes_won: "Team A holes", team_b_holes_won: "Team B holes", result_margin: "Result", team_a_strokes: "Team A strokes", team_b_strokes: "Team B strokes",
  team_a_gross: "Team A score", team_b_gross: "Team B score", hole_winner: "Hole won by", team_a_confirmed_at: "Team A confirmed", team_b_confirmed_at: "Team B confirmed",
  player_1_id: "Partner 1", player_2_id: "Partner 2", first_name: "First name", last_name: "Last name", is_active: "Active", current_handicap_index: "Handicap index",
  handicap_index: "Handicap index", effective_date: "Effective date", par: "Par", stroke_index: "Stroke index", yardage: "Yards", role: "Role", full_name: "Name",
  title: "Title", body: "Text", pinned: "Pinned", description: "Description", seed: "Seed", advancement_status: "Playoff status", week_number: "Week",
  course_rating: "Course rating", slope_rating: "Slope", award_name: "Award", team_a_points: "Team A points", team_b_points: "Team B points",
  removed_at: "Removed", caption: "Caption", photo_path: "Photo", logo_url: "Logo", reopen_reason: "Reason", note: "Note",
};

const CONFIG: Record<string, string> = {
  points: "points", tiebreakers: "tiebreakers", handicap: "handicap allowances", handicap_mode: "handicap mode", requireOpponentConfirmation: "scorecard confirmation",
  require_opponent_confirmation: "scorecard confirmation", playoffs: "playoff format", manualOrder: "commissioner's order", manualNote: "commissioner's note",
};

const IMPORTANT = new Set(["DELETE"]);
const IMPORTANT_FIELDS = new Set(["status", "winner_team_id", "team_a_gross", "team_b_gross", "role", "is_active", "player_1_id", "player_2_id", "start_date", "end_date", "config", "seed"]);

function shortDate(v: string) {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" }).format(d);
}

function format(field: string, v: unknown, names: AuditNames): string {
  if (v === null || v === undefined || v === "") return "empty";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "string") {
    if (field.endsWith("team_id") || field === "team_a_id" || field === "team_b_id") return names.team(v) ?? "a team";
    if (field.startsWith("player_") && field.endsWith("_id")) return names.player(v) ?? "a player";
    if (field === "course_id") return names.course(v) ?? "a course";
    if (field.endsWith("_at")) return shortDate(v);
    if (field === "tee_time") return v.slice(0, 5);
    if (field === "hole_winner") return v === "team_a" ? "Team A" : v === "team_b" ? "Team B" : v === "halved" ? "halved" : v;
    if (field === "status" || field === "advancement_status" || field === "role") return v.replace(/_/g, " ");
    return v.length > 80 ? `${v.slice(0, 77)}…` : v;
  }
  if (typeof v === "number") return String(v);
  return "changed";
}

function subject(e: AuditEntryInput, names: AuditNames): { text: string; link: string | null } {
  const d = (e.newData ?? e.oldData ?? {}) as Record<string, string | number | null>;
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
  const noun = NOUN[e.table] ?? e.table.replace(/_/g, " ");
  switch (e.table) {
    case "seasons": {
      const n = s("name") ?? "";
      return { text: /season/i.test(n) ? n : `Season ${n}`.trim(), link: `/admin/seasons/${e.rowId}` };
    }
    case "teams": return { text: `${s("name") ?? "Team"}${s("season_id") ? ` · ${names.season(s("season_id")!) ?? "season"}` : ""}`, link: s("season_id") ? `/admin/seasons/${s("season_id")}` : null };
    case "players": return { text: `${s("first_name") ?? ""} ${s("last_name") ?? ""}`.trim() || "Player", link: `/admin/players/${e.rowId}` };
    case "handicaps": case "handicap_scores": case "player_rounds": {
      const p = s("player_id");
      return { text: `${p ? names.player(p) ?? "Player" : "Player"}: ${noun}`, link: p ? `/admin/players/${p}` : null };
    }
    case "matches": return { text: names.match(e.rowId) ?? `Match on ${s("match_date") ?? "?"}`, link: `/admin/matches/${e.rowId}` };
    case "scorecards": {
      const m = s("match_id");
      return { text: `${m ? names.match(m) ?? "Match" : "Match"}, hole ${d.hole_sequence ?? "?"}`, link: m ? `/matches/${m}` : null };
    }
    case "courses": return { text: s("name") ?? "Course", link: `/admin/courses/${e.rowId}` };
    case "tees": case "holes": {
      const c = s("course_id");
      return { text: `${c ? names.course(c) ?? "Course" : "Course"}: ${e.table === "holes" ? `hole ${d.hole_number ?? "?"}` : `${s("name") ?? ""} tees`}`, link: c ? `/admin/courses/${c}` : null };
    }
    case "playoffs": case "playoff_seeds": {
      const t = s("team_id");
      return { text: `${t ? names.team(t) ?? "Team" : "Team"}: ${noun}`, link: s("season_id") ? `/admin/seasons/${s("season_id")}/playoffs` : null };
    }
    case "playoff_brackets": return { text: `Playoff bracket (${names.season(s("season_id") ?? "") ?? "season"})`, link: s("season_id") ? `/admin/seasons/${s("season_id")}/playoffs` : null };
    case "season_archives": return { text: `${names.season(s("season_id") ?? "") ?? "Season"} archive`, link: s("season_id") ? `/history/${s("season_id")}` : null };
    case "season_awards": return { text: `${s("award_name") ?? "Award"} (${names.season(s("season_id") ?? "") ?? "season"})`, link: s("season_id") ? `/admin/seasons/${s("season_id")}/awards` : null };
    case "award_types": return { text: `Award type ${s("name") ?? ""}`.trim(), link: "/admin/awards" };
    case "player_of_week": return { text: `Player of the Week, week ${d.week_number ?? "?"}`, link: s("season_id") ? `/admin/seasons/${s("season_id")}/awards` : null };
    case "profiles": return { text: `Account ${names.member(e.rowId) ?? s("full_name") ?? ""}`.trim(), link: "/admin/access" };
    case "announcements": return { text: `Announcement “${s("title") ?? ""}”`, link: "/clubhouse" };
    case "match_comments": case "league_photos": {
      const m = s("match_id");
      return { text: m ? `${noun[0].toUpperCase()}${noun.slice(1)} on ${names.match(m) ?? "a match"}` : `${noun[0].toUpperCase()}${noun.slice(1)}`, link: m ? `/matches/${m}` : "/clubhouse" };
    }
    default: return { text: noun[0].toUpperCase() + noun.slice(1), link: null };
  }
}

function configChanges(a: unknown, b: unknown): AuditChange[] {
  const o = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
  const n = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => JSON.stringify(o[k]) !== JSON.stringify(n[k]));
  if (keys.length === 0) return [];
  const simple = (v: unknown) => (v === undefined || v === null ? "empty" : typeof v === "object" ? (Array.isArray(v) ? v.join(", ") : Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k} ${typeof x === "object" ? "…" : x}`).join(", ")) : String(v));
  return keys.map((k) => ({ field: `Rules: ${CONFIG[k] ?? k}`, from: simple(o[k]), to: simple(n[k]) }));
}

export function describeAudit(e: AuditEntryInput, names: AuditNames): AuditView {
  const area = areaOf(e.table);
  const { text, link } = subject(e, names);
  const changes: AuditChange[] = [];
  let important = IMPORTANT.has(e.action);
  if (e.action === "UPDATE" && e.oldData && e.newData) {
    for (const k of Object.keys(e.newData)) {
      if (SKIP.has(k)) continue;
      const a = e.oldData[k], b = e.newData[k];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (IMPORTANT_FIELDS.has(k)) important = true;
      if (k === "config") { changes.push(...configChanges(a, b)); continue; }
      changes.push({ field: FIELD[k] ?? k.replace(/_/g, " "), from: format(k, a, names), to: format(k, b, names) });
    }
  }
  const d = (e.newData ?? e.oldData ?? {}) as Record<string, unknown>;
  const mid = e.table === "matches" ? e.rowId : e.table === "scorecards" && typeof d.match_id === "string" ? d.match_id : null;
  const pair = mid ? names.matchTeams?.(mid) : undefined;
  if (pair) {
    const swap = (t: string) => t.replace(/\bTeam A\b/g, pair[0]).replace(/\bTeam B\b/g, pair[1]);
    for (const c of changes) { c.field = swap(c.field); c.from = swap(c.from); c.to = swap(c.to); }
  }
  const verb = e.action === "INSERT" ? "Added" : e.action === "DELETE" ? "Deleted" : e.table === "scorecards" ? "Score changed" : "Changed";
  return { id: e.id, at: e.at, area, areaLabel: AUDIT_AREAS[area].label, verb, subject: text, changes, important, link: e.action === "DELETE" ? null : link };
}

/** Text an admin has to type to go ahead with a dangerous action. */
export function confirmPhrase(expected: string, typed: unknown): boolean {
  return typeof typed === "string" && typed.trim().toLowerCase() === expected.trim().toLowerCase();
}

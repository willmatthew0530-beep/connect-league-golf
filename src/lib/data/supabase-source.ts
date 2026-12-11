import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LeagueSource, ProfileRow, ScorecardRow, AuditRow } from "./rows";

const MATCH_COLS =
  "id, season_id, stage, week_number, playoff_round, team_a_id, team_b_id, course_id, nine, start_hole, tee_id, match_date, tee_time, status, team_a_strokes, team_b_strokes, winner_team_id, team_a_holes_won, team_b_holes_won, result_margin, bracket_slot, team_a_points, team_b_points, team_a_confirmed_at, team_b_confirmed_at, handicap_snapshot";
const HOLE_COLS = "course_id, hole_number, par, stroke_index, yardage";

// Reads league data as the signed-in user, so row-level security applies.
export async function supabaseSource(): Promise<LeagueSource> {
  const db = await createClient();

  async function rows<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  }

  return {
    kind: "supabase",
    async viewer() {
      const { data } = await db.auth.getUser();
      if (!data.user) return null;
      const { data: row } = await db
        .from("profiles")
        .select("id, full_name, role, is_active")
        .eq("id", data.user.id)
        .maybeSingle();
      if (!row) return null;
      // Email comes from the signed-in session; it is not readable from profiles.
      const profile = { ...row, email: data.user.email ?? "" };
      const { data: player } = await db.from("players").select("id").eq("user_id", data.user.id).maybeSingle();
      return { profile, playerId: player?.id ?? null };
    },
    seasons: () => rows(db.from("seasons").select("id, name, start_date, end_date, status, config").order("start_date", { ascending: false })),
    players: () =>
      rows(
        db
          .from("players")
          .select("id, user_id, first_name, last_name, current_handicap_index, previous_handicap_index, is_active, photo_path, invited_at")
          .order("last_name"),
      ),
    teams: (seasonId) =>
      rows(db.from("teams").select("id, season_id, name, slug, player_1_id, player_2_id, logo_url, description").eq("season_id", seasonId).order("name")),
    courses: () => rows(db.from("courses").select("id, name, facility, city, is_active, data_source, notes").order("name")),
    tees: () => rows(db.from("tees").select("id, course_id, name, course_rating, slope_rating, data_source, verified_at, front_course_rating, front_slope_rating, back_course_rating, back_slope_rating").order("name")),
    holes: (courseId) =>
      rows(db.from("holes").select(HOLE_COLS).eq("course_id", courseId).order("hole_number")),
    matches: (seasonId) =>
      rows(
        db
          .from("matches")
          .select(
            MATCH_COLS,
          )
          .eq("season_id", seasonId)
          .order("match_date")
          .order("tee_time"),
      ),
    async match(id) {
      const { data, error } = await db
        .from("matches")
        .select(
          MATCH_COLS,
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
    scorecards: (matchId) =>
      rows(
        db
          .from("scorecards")
          .select("match_id, hole_sequence, course_hole_number, team_a_gross, team_b_gross, team_a_net, team_b_net, hole_winner")
          .eq("match_id", matchId)
          .order("hole_sequence"),
      ),
    standings: (seasonId) =>
      rows(
        db
          .from("standings")
          .select("season_id, team_id, matches_played, wins, losses, ties, points, match_differential, holes_won, current_rank, current_seed")
          .eq("season_id", seasonId),
      ),
    stats: ({ seasonId, playerId }) => {
      let q = db
        .from("player_statistics")
        .select("player_id, season_id, rounds_played, average_score, lowest_score, birdies, pars, wins, losses, ties");
      if (seasonId) q = q.eq("season_id", seasonId);
      if (playerId) q = q.eq("player_id", playerId);
      return rows(q);
    },
    handicaps: (playerId) =>
      rows(
        db
          .from("handicaps")
          .select("player_id, handicap_index, effective_date, source, source_reference")
          .eq("player_id", playerId)
          .order("effective_date", { ascending: false }),
      ),
    allHandicaps: () => rows(db.from("handicaps").select("player_id, handicap_index, effective_date, source, source_reference")),
    handicapScores: (playerId) =>
      rows(
        db
          .from("handicap_scores")
          .select("id, player_id, played_on, course_name, tee_name, adjusted_gross_score, course_rating, slope_rating, pcc, score_differential, source")
          .eq("player_id", playerId)
          .order("played_on", { ascending: false }),
      ),
    matchEvents: (matchId) =>
      rows(db.from("match_events").select("id, match_id, kind, side, reason, details, actor_id, created_at").eq("match_id", matchId).order("created_at")),
    playerRounds: () =>
      rows(
        db
          .from("player_rounds")
          .select("id, player_id, played_on, course_id, tee_id, start_hole, match_id, gross_score, hole_scores, course_handicap, net_score, notes")
          .order("played_on", { ascending: false }),
      ),
    playoffs: (seasonId) =>
      rows(db.from("playoffs").select("season_id, team_id, seed, round, match_id, advancement_status").eq("season_id", seasonId)),
    async playoffBracket(seasonId) {
      const { data, error } = await db
        .from("playoff_brackets")
        .select("season_id, status, schedule, confirmed_at, confirmed_by, reopened_at, reopen_reason")
        .eq("season_id", seasonId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
    playoffSeeds: (seasonId) => rows(db.from("playoff_seeds").select("season_id, seed, team_id").eq("season_id", seasonId).order("seed")),
    playoffEvents: (seasonId) =>
      rows(db.from("playoff_events").select("id, season_id, kind, match_id, team_id, details, reason, actor_id, created_at").eq("season_id", seasonId).order("created_at")),
    seasonArchives: () =>
      rows(db.from("season_archives").select("season_id, champion_team_id, runner_up_team_id, third_place_team_id, fourth_place_team_id, standings, snapshot, archived_at, archived_by")),
    awardTypes: () => rows(db.from("award_types").select("id, name, description, subject, metric, is_active, sort_order").order("sort_order").order("name")),
    seasonAwards: () =>
      rows(db.from("season_awards").select("id, season_id, award_type_id, award_name, player_id, team_id, citation, method, awarded_at").order("awarded_at")),
    playersOfWeek: () =>
      rows(db.from("player_of_week").select("id, season_id, week_number, player_id, citation, method, approved_at").order("week_number")),
    async notifications(limit) {
      const { data } = await db.auth.getUser();
      if (!data.user) return [];
      return rows(db.from("notifications").select("id, kind, title, body, link, read_at, created_at").eq("profile_id", data.user.id).eq("in_app", true).order("created_at", { ascending: false }).limit(limit));
    },
    async unreadCount() {
      const { data } = await db.auth.getUser();
      if (!data.user) return 0;
      const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("profile_id", data.user.id).eq("in_app", true).is("read_at", null);
      return count ?? 0;
    },
    async notificationPreferences() {
      const { data } = await db.auth.getUser();
      if (!data.user) return [];
      return rows(db.from("notification_preferences").select("kind, in_app, email").eq("profile_id", data.user.id));
    },
    announcements: (limit) =>
      rows(db.from("announcements").select("id, title, body, pinned, author_id, created_at, updated_at").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(limit)),
    matchComments: (matchId) =>
      rows(db.from("match_comments").select("id, match_id, author_id, body, created_at, edited_at, removed_at").eq("match_id", matchId).order("created_at")),
    leaguePhotos: ({ matchId, limit }) => {
      let q = db.from("league_photos").select("id, uploader_id, match_id, path, caption, created_at").order("created_at", { ascending: false }).limit(limit);
      if (matchId) q = q.eq("match_id", matchId);
      return rows(q);
    },
    clubhouseLikes: (photoIds) =>
      photoIds.length ? rows(db.from("clubhouse_likes").select("photo_id, user_id").in("photo_id", photoIds)) : Promise.resolve([]),
    async leaguePhotoUrls(paths) {
      const unique = [...new Set(paths.filter(Boolean))];
      if (unique.length === 0) return new Map();
      const { data } = await db.storage.from("league-photos").createSignedUrls(unique, 60 * 60);
      return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]));
    },
    async memberCounts() {
      const all = await db.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", true);
      const admins = await db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("is_active", true);
      return { members: all.count ?? 0, admins: admins.count ?? 0 };
    },
    allTeams: () => rows(db.from("teams").select("id, season_id, name, slug, player_1_id, player_2_id, logo_url, description")),
    allMatches: () => rows(db.from("matches").select(MATCH_COLS).order("match_date")),
    allHoles: () => rows(db.from("holes").select(HOLE_COLS)),
    allPlayoffs: () => rows(db.from("playoffs").select("season_id, team_id, seed, round, match_id, advancement_status")),
    async scorecardsFor(matchIds) {
      if (matchIds.length === 0) return [];
      const out = [];
      for (let i = 0; i < matchIds.length; i += 100) {
        out.push(
          ...(await rows<ScorecardRow>(
            db
              .from("scorecards")
              .select("match_id, hole_sequence, course_hole_number, team_a_gross, team_b_gross, team_a_net, team_b_net, hole_winner")
              .in("match_id", matchIds.slice(i, i + 100)),
          )),
        );
      }
      return out;
    },
    async photoUrls(paths) {
      const unique = [...new Set(paths.filter(Boolean))];
      if (unique.length === 0) return new Map();
      const { data } = await db.storage.from("player-photos").createSignedUrls(unique, 60 * 60);
      return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]));
    },
    async profiles() {
      const list = await rows<Omit<ProfileRow, "email">>(db.from("profiles").select("id, full_name, role, is_active").order("full_name"));
      const { data: emails } = await db.rpc("admin_profile_emails");
      const byId = new Map(((emails ?? []) as { profile_id: string; email: string }[]).map((e) => [e.profile_id, e.email]));
      return list.map((p) => ({ ...p, email: byId.get(p.id) ?? "" }));
    },
    async auditLog({ limit, beforeId, tables }) {
      let q = db.from("audit_log").select("id, table_name, row_id, action, actor_id, old_data, new_data, at").order("id", { ascending: false }).limit(limit);
      if (beforeId) q = q.lt("id", beforeId);
      if (tables?.length) q = q.in("table_name", tables);
      return rows<AuditRow>(q);
    },
    async playerEmails() {
      const { data, error } = await db.rpc("admin_player_emails");
      if (error) return new Map();
      return new Map(((data ?? []) as { player_id: string; email: string }[]).map((e) => [e.player_id, e.email]));
    },
    async coursesWithHoles() {
      const data = await rows<{ course_id: string }>(db.from("holes").select("course_id"));
      return new Set(data.map((h) => h.course_id)).size;
    },
  };
}

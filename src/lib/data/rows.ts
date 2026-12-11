// Row shapes as stored in Supabase (snake_case), limited to the columns the
// app reads.

import type { MatchStatus, SeasonStatus } from "@/lib/league/types";

export interface SeasonRow { id: string; name: string; start_date: string; end_date: string; status: SeasonStatus; config?: unknown }
export interface PlayerRow {
  id: string; user_id: string | null; first_name: string; last_name: string;
  current_handicap_index: number | null; previous_handicap_index: number | null; is_active: boolean;
  photo_path: string | null; invited_at: string | null;
}
export interface TeamRow { id: string; season_id: string; name: string; slug: string; player_1_id: string; player_2_id: string; logo_url: string | null; description?: string | null }
export interface CourseRow { id: string; name: string; facility: string; city: string; is_active: boolean; data_source: string | null; notes: string | null }
export interface TeeRow { id: string; course_id: string; name: string; course_rating: number | string | null; slope_rating: number | null; data_source: string | null; verified_at: string | null;
  front_course_rating: number | string | null; front_slope_rating: number | null; back_course_rating: number | string | null; back_slope_rating: number | null }
export interface HoleRow { course_id: string; hole_number: number; par: number; stroke_index: number; yardage: number | null }
export interface MatchRow {
  id: string; season_id: string; stage: "regular" | "playoff"; week_number: number; playoff_round: number | null;
  team_a_id: string; team_b_id: string; course_id: string; nine: "front" | "back" | null; start_hole: number; tee_id: string | null; match_date: string; tee_time: string | null;
  status: MatchStatus; team_a_strokes: number; team_b_strokes: number; winner_team_id: string | null;
  team_a_holes_won: number | null; team_b_holes_won: number | null; result_margin: string | null;
  bracket_slot?: string | null;
  team_a_points?: number | string | null; team_b_points?: number | string | null;
  team_a_confirmed_at?: string | null; team_b_confirmed_at?: string | null; handicap_snapshot?: unknown;
}
export interface ScorecardRow {
  match_id: string; hole_sequence: number; course_hole_number: number;
  team_a_gross: number | null; team_b_gross: number | null; team_a_net: number | null; team_b_net: number | null;
  hole_winner: "team_a" | "team_b" | "halved" | null;
}
export interface StandingDbRow {
  season_id: string; team_id: string; matches_played: number; wins: number; losses: number; ties: number;
  points: number | string; match_differential: number; holes_won: number; current_rank: number | null; current_seed: number | null;
}
export interface StatsRow {
  player_id: string; season_id: string; rounds_played: number; average_score: number | string | null; lowest_score: number | null;
  birdies: number; pars: number; wins: number; losses: number; ties: number;
}
export interface HandicapScoreRow {
  id: string; player_id: string; played_on: string; course_name: string; tee_name: string | null; adjusted_gross_score: number;
  course_rating: number | string; slope_rating: number; pcc: number; score_differential: number | string; source: string;
}
export interface PlayerRoundRow {
  id: string; player_id: string; played_on: string; course_id: string; tee_id: string | null; start_hole: number; match_id: string | null;
  gross_score: number; hole_scores: number[] | null; course_handicap: number | null; net_score: number | null; notes: string | null;
}
export interface MatchEventRow { id: number; match_id: string; kind: string; side: "team_a" | "team_b" | null; reason: string | null; details: Record<string, unknown> | null; actor_id: string | null; created_at: string }
export interface HandicapRow { player_id: string; handicap_index: number | string; effective_date: string; source: "golf_canada" | "commissioner" | "other"; source_reference: string | null }
export type PlayoffStatus = "pending" | "advanced" | "eliminated" | "champion" | "runner_up" | "third_place" | "fourth_place";
export interface PlayoffRow { season_id: string; team_id: string; seed: number; round: number; match_id: string | null; advancement_status: PlayoffStatus }
export interface PlayoffBracketRow {
  season_id: string; status: "confirmed" | "reopened"; schedule: Record<string, { date: string; course_id: string; start_hole: number; tee_times: string[] }>;
  confirmed_at: string | null; confirmed_by: string | null; reopened_at: string | null; reopen_reason: string | null;
}
export interface PlayoffSeedRow { season_id: string; seed: number; team_id: string }
export interface PlayoffEventRow { id: number; season_id: string; kind: string; match_id: string | null; team_id: string | null; details: Record<string, unknown> | null; reason: string | null; actor_id: string | null; created_at: string }
export interface SeasonArchiveRow {
  season_id: string; champion_team_id: string | null; runner_up_team_id: string | null; third_place_team_id: string | null; fourth_place_team_id: string | null;
  standings: unknown; snapshot: unknown; archived_at: string; archived_by: string | null;
}
export interface AwardTypeRow { id: string; name: string; description: string | null; subject: "player" | "team"; metric: string; is_active: boolean; sort_order: number }
export interface SeasonAwardRow {
  id: string; season_id: string; award_type_id: string; award_name: string; player_id: string | null; team_id: string | null;
  citation: string | null; method: "suggested" | "manual"; awarded_at: string;
}
export interface PlayerOfWeekRow { id: string; season_id: string; week_number: number; player_id: string; citation: string | null; method: "suggested" | "manual"; approved_at: string }
export interface NotificationRow { id: number; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }
export interface PreferenceRow { kind: string; in_app: boolean; email: boolean }
export interface AnnouncementRow { id: string; title: string; body: string; pinned: boolean; author_id: string | null; created_at: string; updated_at: string }
export interface CommentRow { id: string; match_id: string; author_id: string; body: string; created_at: string; edited_at: string | null; removed_at: string | null }
export interface LeaguePhotoRow { id: string; uploader_id: string; match_id: string | null; path: string | null; caption: string | null; created_at: string }
export interface ClubhouseLikeRow { photo_id: string; user_id: string }
export interface AuditRow {
  id: number; table_name: string; row_id: string; action: "INSERT" | "UPDATE" | "DELETE"; actor_id: string | null;
  old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; at: string;
}
export interface ProfileRow { id: string; full_name: string; email: string; role: "admin" | "player"; is_active: boolean }

/** Everything the app reads, behind one interface so pages don't care where it comes from. */
export interface LeagueSource {
  kind: "supabase" | "sample";
  viewer(): Promise<{ profile: ProfileRow; playerId: string | null } | null>;
  seasons(): Promise<SeasonRow[]>;
  players(): Promise<PlayerRow[]>;
  teams(seasonId: string): Promise<TeamRow[]>;
  courses(): Promise<CourseRow[]>;
  holes(courseId: string): Promise<HoleRow[]>;
  tees(): Promise<TeeRow[]>;
  matches(seasonId: string): Promise<MatchRow[]>;
  match(id: string): Promise<MatchRow | null>;
  scorecards(matchId: string): Promise<ScorecardRow[]>;
  standings(seasonId: string): Promise<StandingDbRow[]>;
  stats(filter: { seasonId?: string; playerId?: string }): Promise<StatsRow[]>;
  handicaps(playerId: string): Promise<HandicapRow[]>;
  allHandicaps(): Promise<HandicapRow[]>;
  handicapScores(playerId: string): Promise<HandicapScoreRow[]>;
  matchEvents(matchId: string): Promise<MatchEventRow[]>;
  /** Individual 9-hole rounds (a player's own ball, never a scramble score). */
  playerRounds(): Promise<PlayerRoundRow[]>;
  playoffs(seasonId: string): Promise<PlayoffRow[]>;
  playoffBracket(seasonId: string): Promise<PlayoffBracketRow | null>;
  playoffSeeds(seasonId: string): Promise<PlayoffSeedRow[]>;
  playoffEvents(seasonId: string): Promise<PlayoffEventRow[]>;
  seasonArchives(): Promise<SeasonArchiveRow[]>;
  awardTypes(): Promise<AwardTypeRow[]>;
  seasonAwards(): Promise<SeasonAwardRow[]>;
  playersOfWeek(): Promise<PlayerOfWeekRow[]>;
  /** The signed-in member's own notifications (newest first). */
  notifications(limit: number): Promise<NotificationRow[]>;
  unreadCount(): Promise<number>;
  notificationPreferences(): Promise<PreferenceRow[]>;
  announcements(limit: number): Promise<AnnouncementRow[]>;
  matchComments(matchId: string): Promise<CommentRow[]>;
  leaguePhotos(filter: { matchId?: string; limit: number }): Promise<LeaguePhotoRow[]>;
  leaguePhotoUrls(paths: string[]): Promise<Map<string, string>>;
  clubhouseLikes(photoIds: string[]): Promise<ClubhouseLikeRow[]>;
  memberCounts(): Promise<{ members: number; admins: number }>;
  allTeams(): Promise<TeamRow[]>;
  allMatches(): Promise<MatchRow[]>;
  allHoles(): Promise<HoleRow[]>;
  allPlayoffs(): Promise<PlayoffRow[]>;
  scorecardsFor(matchIds: string[]): Promise<ScorecardRow[]>;
  /** Short-lived URLs for player photos, keyed by storage path. */
  photoUrls(paths: string[]): Promise<Map<string, string>>;
  /** Players' email addresses (admins only; empty for everyone else). */
  playerEmails(): Promise<Map<string, string>>;
  /** All accounts. Email addresses are filled in for admins only. */
  profiles(): Promise<ProfileRow[]>;
  /** Admins only (row-level security): newest first, before an id, optionally only some tables. */
  auditLog(q: { limit: number; beforeId?: number; tables?: string[] }): Promise<AuditRow[]>;
  coursesWithHoles(): Promise<number>;
}

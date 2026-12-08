import type { StatLine } from "./stats";
import type { TiebreakerKey } from "./standings";
import type { IndividualLine, Leaderboard } from "./leaderboards";

// View models used by pages. They are shaped for display, not for storage.

export type SeasonStatus = "draft" | "scheduled" | "active" | "playoffs" | "completed";
export type MatchStatus = "scheduled" | "in_progress" | "submitted" | "final" | "postponed" | "cancelled";

export interface Season {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  status: SeasonStatus;
}

export interface PlayerRef {
  id: string;
  firstName: string;
  lastName: string;
}

export interface Team {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  players: [PlayerRef, PlayerRef];
}

export interface MatchSummary {
  id: string;
  seasonId: string;
  stage: "regular" | "playoff";
  weekNumber: number;
  playoffRound: number | null;
  date: string; // YYYY-MM-DD
  teeTime: string | null; // HH:MM:SS
  courseId: string;
  courseName: string;
  /** First and last course hole of the nine played (e.g. 10 and 18). */
  startHole: number;
  finishHole: number;
  teeId: string | null;
  status: MatchStatus;
  teamA: Pick<Team, "id" | "name" | "slug">;
  teamB: Pick<Team, "id" | "name" | "slug">;
  winnerTeamId: string | null;
  teamAHolesWon: number | null;
  teamBHolesWon: number | null;
  margin: string | null;
}

export interface ScorecardHole {
  sequence: number;
  courseHoleNumber: number;
  par: number | null;
  strokeIndex: number | null;
  teamAGross: number | null;
  teamBGross: number | null;
  teamANet: number | null;
  teamBNet: number | null;
  winner: "team_a" | "team_b" | "halved" | null;
}

export interface MatchDetail extends MatchSummary {
  teamAStrokes: number;
  teamBStrokes: number;
  holes: ScorecardHole[];
  /** Strokes each team receives on each hole (same order as holes). */
  strokesA: number[];
  strokesB: number[];
  teamAConfirmedAt: string | null;
  teamBConfirmedAt: string | null;
  handicapSnapshot: MatchHandicapSnapshot | null;
}

export interface MatchHandicapSnapshot {
  calculatedAt: string;
  tee: { id: string; name: string; nine: "front" | "back"; courseRating: number; slopeRating: number; par: number; source: string | null };
  allowances: { low: number; high: number };
  strokesMethod: "difference" | "full";
  maxStrokes: number | null;
  teams: {
    side: "team_a" | "team_b";
    teamId: string;
    teamHandicap: number;
    unrounded: number;
    players: { playerId: string; name: string; index: number; indexDate: string; courseHandicap: number; courseHandicapRounded: number; allowance: number; contribution: number }[];
  }[];
  strokes: { a: number; b: number };
}

export interface MatchEvent {
  id: number;
  kind: string;
  side: "team_a" | "team_b" | null;
  reason: string | null;
  details: Record<string, unknown> | null;
  actorName: string | null;
  at: string;
}

export interface HandicapScore {
  id: string;
  playedOn: string;
  courseName: string;
  teeName: string | null;
  adjustedGross: number;
  courseRating: number;
  slopeRating: number;
  pcc: number;
  differential: number;
  source: string;
}

export interface StandingRow {
  team: Team;
  matchesPlayed: number;
  wins: number;
  losses: number;
  ties: number;
  points: number;
  holesWon: number;
  holesLost: number;
  /** Holes won minus holes lost. */
  holeDifferential: number;
  /** Matches won minus matches lost. */
  matchDifferential: number;
  /** Average 9-hole team net score over complete cards. */
  netAverage: number | null;
  rank: number;
  /** Still level with another team after every tiebreaker. */
  tied: boolean;
  /** What put this team above the next team on the same points. */
  decidedBy: TiebreakerKey | "commissioner" | null;
}

export interface PlayerSeasonStats {
  playerId: string;
  seasonId: string;
  roundsPlayed: number;
  averageScore: number | null;
  lowestScore: number | null;
  birdies: number;
  pars: number;
  wins: number;
  losses: number;
  ties: number;
}

export interface PlayerSummary extends PlayerRef {
  isActive: boolean;
  photoUrl: string | null;
  currentHandicapIndex: number | null;
  team: Pick<Team, "id" | "name" | "slug"> | null; // team in the current season
}

export interface HandicapEntry {
  index: number;
  effectiveDate: string;
  source: "golf_canada" | "commissioner" | "other";
  reference: string | null;
}

export interface PlayerProfile extends PlayerSummary {
  previousHandicapIndex: number | null;
  handicapHistory: HandicapEntry[];
  /** One entry per season the player was on a team, newest first. */
  seasons: { seasonId: string; seasonName: string; team: Pick<Team, "id" | "name" | "slug">; line: StatLine }[];
  career: StatLine;
  /** The player's own scores from individual rounds; never scramble scores. */
  individual: {
    seasons: { seasonId: string; seasonName: string; line: IndividualLine }[];
    career: IndividualLine;
    rounds: IndividualRoundView[];
  };
}

export interface TeamProfile {
  team: Team;
  season: Season;
  standing: StandingRow | null;
  rankLabel: string | null;
  players: PlayerSummary[];
  /** Sum of both handicap indexes, only when both are recorded. */
  combinedHandicapIndex: number | null;
  line: StatLine;
  matches: MatchSummary[];
  headToHead: { opponentName: string; opponentTeamId: string | null; wins: number; losses: number; ties: number }[];
  championships: { seasonId: string; seasonName: string }[];
  pastSeasons: { seasonId: string; seasonName: string; teamId: string; teamName: string; line: StatLine }[];
}

export interface PlayoffEntry {
  teamId: string;
  seed: number;
  round: number;
  matchId: string | null;
  status: "pending" | "advanced" | "eliminated" | "champion";
}

export interface Viewer {
  userId: string;
  name: string;
  email: string;
  isAdmin: boolean;
  playerId: string | null;
}

export interface AdminOverview {
  seasons: number;
  players: number;
  activePlayers: number;
  courses: number;
  coursesWithHoles: number;
  teamsInCurrentSeason: number;
  matchesInCurrentSeason: number;
  members: number;
  admins: number;
}

/** A player as the admin sees them, including account status. */
export interface AdminPlayer extends PlayerSummary {
  email: string;
  account: "linked" | "invited" | "none";
  invitedAt: string | null;
}

export interface AdminPlayerDetail extends AdminPlayer {
  handicapHistory: HandicapEntry[];
  /** True when the player has a team, handicap record or account, so removal must be a deactivation. */
  hasHistory: boolean;
  isViewer: boolean;
}

export interface AdminTeam extends Team {
  /** Final matches already played; partners are fixed once there are any. */
  finalMatches: number;
}

export interface AdminSeason {
  season: Season;
  teams: AdminTeam[];
  /** Active players not yet on a team this season. */
  available: PlayerRef[];
  matches: number;
}

export interface CourseHole { number: number; par: number; strokeIndex: number; yardage: number | null }
export interface CourseTee {
  id: string; courseId: string; name: string; courseRating: number | null; slopeRating: number | null; dataSource: string | null; verifiedAt: string | null;
  front: { courseRating: number; slopeRating: number } | null;
  back: { courseRating: number; slopeRating: number } | null;
}

export interface CourseInfo {
  id: string;
  name: string;
  facility: string;
  city: string;
  isActive: boolean;
  dataSource: string | null;
  notes: string | null;
  holes: CourseHole[];
  tees: CourseTee[];
  /** Matches (any season) played or scheduled on this course. */
  matches: number;
}

export interface AdminSchedule {
  season: Season;
  teams: Team[];
  matches: MatchSummary[];
  courses: CourseInfo[];
}

/** An individual 9-hole round (a player's own ball, never a scramble score). */
export interface IndividualRoundView {
  id: string;
  playerId: string;
  playerName: string;
  date: string;
  courseId: string;
  courseName: string;
  startHole: number;
  gross: number;
  net: number | null;
  courseHandicap: number | null;
  holeScores: number[] | null;
  notes: string | null;
}

export interface StatisticsView {
  scope: { seasonId: string | null; playerId: string | null; teamId: string | null; courseId: string | null };
  seasons: Season[];
  season: Season | null;
  options: {
    players: PlayerRef[];
    teams: { id: string; name: string; playerIds: string[] }[];
    courses: { id: string; name: string }[];
  };
  period: { start: string; end: string };
  /** Team scramble results for each team in scope. */
  teamResults: { teamId: string; name: string; line: StatLine; winPct: number | null }[];
  /** Standings after each round (single season only). */
  progression: { rounds: number[]; teams: { teamId: string; name: string; ranks: number[] }[] } | null;
  individualBoards: Leaderboard[];
  matchBoards: Leaderboard[];
  handicapBoards: Leaderboard[];
  handicapSeries: { playerId: string; name: string; points: { date: string; index: number }[] }[];
  /** Selected player or team members: their own lines. */
  focus: {
    title: string;
    players: { playerId: string; name: string; individual: IndividualLine; team: StatLine }[];
    team: StatLine | null;
  } | null;
  rounds: IndividualRoundView[];
  playerNames: Record<string, string>;
}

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
  courseName: string;
  nine: "front" | "back";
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
}

export interface StandingRow {
  team: Team;
  matchesPlayed: number;
  wins: number;
  losses: number;
  ties: number;
  points: number;
  differential: number;
  holesWon: number;
  rank: number | null;
  seed: number | null;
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
  currentHandicapIndex: number | null;
  team: Pick<Team, "id" | "name" | "slug"> | null; // team in the current season
}

export interface HandicapEntry {
  index: number;
  effectiveDate: string;
  source: "golf_canada" | "commissioner" | "other";
  reference: string | null;
}

export interface PlayerDetail extends PlayerSummary {
  previousHandicapIndex: number | null;
  handicapHistory: HandicapEntry[];
  seasons: (PlayerSeasonStats & { seasonName: string })[];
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

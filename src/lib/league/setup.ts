// The commissioner's launch checklist: what is done, what is next, and where
// to do it. Pure so it can be tested; the data comes from getSetupProgress.

import type { SeasonStatus } from "./types";

export const LEAGUE_PLAYERS = 8;
export const LEAGUE_TEAMS = 4;
/** Every pair of teams, once. A season plays this one to four times. */
export const LEAGUE_PAIRS = (LEAGUE_TEAMS * (LEAGUE_TEAMS - 1)) / 2;

export type StepState = "done" | "todo" | "optional" | "blocked";

export interface SetupStep {
  key: string;
  title: string;
  state: StepState;
  detail: string;
  href: string;
  action: string;
}

export interface SetupInput {
  season: { id: string; name: string; startDate: string; endDate: string; status: SeasonStatus } | null;
  /** True when the season's handicap rules were saved at least once. */
  handicapSaved: boolean;
  players: { active: boolean; hasIndex: boolean; account: "linked" | "invited" | "none" }[];
  /** Teams in the setup season with both partners. */
  teams: number;
  courses: { name: string; active: boolean; frontHoles: number; backHoles: number; tees: { front: boolean; back: boolean; full: boolean }[] }[];
  /** Regular-season match dates in the setup season. */
  matchDates: string[];
  /** Nine used by the schedule, when there is one. */
  nines: ("front" | "back" | "other")[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** "Weekly", "Every two weeks" or "Custom dates", from the gaps between rounds. */
export function describeFrequency(dates: string[]): string | null {
  const unique = [...new Set(dates)].sort();
  if (unique.length < 2) return null;
  const gaps = unique.slice(1).map((d, i) => daysBetween(unique[i], d));
  if (gaps.every((g) => g === 7)) return "Weekly";
  if (gaps.every((g) => g === 14)) return "Every two weeks";
  const usual = gaps.filter((g) => g === 7).length >= gaps.length / 2 ? "Mostly weekly" : gaps.filter((g) => g === 14).length >= gaps.length / 2 ? "Mostly every two weeks" : "Custom dates";
  return usual;
}

export function setupSteps(input: SetupInput): SetupStep[] {
  const s = input.season;
  const base = s ? `/admin/seasons/${s.id}` : "/admin/seasons";
  const published = s !== null && s.status !== "draft";
  const started = s !== null && (s.status === "active" || s.status === "playoffs" || s.status === "completed");
  const active = input.players.filter((p) => p.active);
  const withIndex = active.filter((p) => p.hasIndex).length;
  const reached = active.filter((p) => p.account !== "none").length;
  const joined = active.filter((p) => p.account === "linked").length;

  const courses = input.courses.filter((c) => c.active);
  // The league plays nine holes; which nine decides which ratings are needed.
  const usesBack = input.nines.includes("back");
  const usesFront = input.nines.length === 0 || input.nines.includes("front");
  const scorecardReady = courses.filter((c) => (usesFront ? c.frontHoles === 9 : true) && (usesBack ? c.backHoles === 9 : true));
  const rated = courses.filter((c) => c.tees.some((t) => (usesFront ? t.front : true) && (usesBack ? t.back : true)));
  const anyFullRating = courses.some((c) => c.tees.some((t) => t.full));

  const regularMatches = input.matchDates.length;
  const meetings = Math.floor(regularMatches / LEAGUE_PAIRS);
  const scheduled = regularMatches >= LEAGUE_PAIRS && regularMatches % LEAGUE_PAIRS === 0;
  const rounds = new Set(input.matchDates).size;
  const frequency = describeFrequency(input.matchDates);

  const steps: SetupStep[] = [
    {
      key: "season", title: "Create the first season",
      state: s ? "done" : "todo",
      detail: s ? `${s.name} is set up.` : "Give the season a name, such as 2027 Summer League.",
      href: "/admin/seasons", action: s ? "View seasons" : "Create season",
    },
    {
      key: "dates", title: "Enter the season dates",
      state: !s ? "blocked" : s.endDate > s.startDate ? "done" : "todo",
      detail: s ? `${s.startDate} to ${s.endDate}. Every round must fall between these dates.` : "Create the season first.",
      href: base, action: "Edit dates",
    },
    {
      key: "players", title: `Register the ${LEAGUE_PLAYERS} players`,
      state: active.length >= LEAGUE_PLAYERS ? "done" : "todo",
      detail: `${active.length} of ${LEAGUE_PLAYERS} added. A name and the email their invitation goes to are enough.`,
      href: "/admin/players", action: "Add players",
    },
    {
      key: "teams", title: `Assign the ${LEAGUE_TEAMS} permanent teams`,
      state: !s ? "blocked" : input.teams >= LEAGUE_TEAMS ? "done" : "todo",
      detail: s ? `${input.teams} of ${LEAGUE_TEAMS} teams have both partners. Partners lock when you publish.` : "Create the season first.",
      href: base, action: "Set teams",
    },
    {
      key: "handicaps", title: "Enter verified handicap indexes",
      state: active.length > 0 && withIndex >= active.length ? "done" : "todo",
      detail: `${withIndex} of ${active.length || LEAGUE_PLAYERS} players have an index. Use each player's current Golf Canada index.`,
      href: "/admin/players", action: "Enter indexes",
    },
    {
      key: "courses", title: "Set up the two Hidden Lake courses",
      state: scorecardReady.length >= 2 ? "done" : "todo",
      detail: courses.length === 0
        ? "Add the Old and New courses with par and stroke index from the scorecard."
        : `${scorecardReady.length} of ${Math.max(2, courses.length)} courses have a complete ${usesBack && !usesFront ? "back" : usesBack ? "18-hole" : "front-nine"} scorecard.`,
      href: "/admin/courses", action: "Open courses",
    },
    {
      key: "ratings", title: "Enter course and slope ratings",
      state: rated.length >= Math.max(1, courses.length) && courses.length > 0 ? "done" : "optional",
      detail: rated.length >= Math.max(1, courses.length) && courses.length > 0
        ? "Every course has the 9-hole ratings it needs. Strokes can be calculated automatically."
        : `${rated.length} of ${courses.length || 2} courses have ${usesBack && !usesFront ? "back" : "front"}-nine Course Rating and Slope.${anyFullRating ? " 18-hole ratings alone aren't enough for nine-hole matches." : ""} Until they're in, enter strokes by hand on each match.`,
      href: "/admin/courses", action: "Add ratings",
    },
    {
      key: "allowances", title: "Set scramble handicap allowances",
      state: !s ? "blocked" : input.handicapSaved ? "done" : "todo",
      detail: !s ? "Create the season first." : input.handicapSaved ? "Saved. You can still change them until matches are played." : "Pick the allowance for the lower and higher handicap, and the stroke method. Save once even if the defaults suit you.",
      href: `${base}/handicaps`, action: "Set allowances",
    },
    {
      key: "frequency", title: "Choose weekly or every two weeks",
      state: !s ? "blocked" : frequency ? "done" : "todo",
      detail: frequency ? `${frequency}, ${plural(new Set(input.matchDates).size, "round date")}.` : "Chosen on the schedule page, with the first match date. You can move any single date for holidays.",
      href: `${base}/schedule`, action: "Pick dates",
    },
    {
      key: "schedule", title: "Generate the regular-season schedule",
      state: !s ? "blocked" : input.teams < LEAGUE_TEAMS ? "blocked" : scheduled ? "done" : "todo",
      detail: !s || input.teams < LEAGUE_TEAMS ? `Needs all ${LEAGUE_TEAMS} teams first.` : scheduled
        ? `${regularMatches} matches over ${plural(rounds, "round")}: each pair of teams meets ${meetings === 1 ? "once" : `${meetings} times`}.`
        : regularMatches
          ? `${regularMatches} matches scheduled, which doesn't give every pair the same number of games. Regenerate the schedule.`
          : `Not generated yet. With ${LEAGUE_TEAMS} teams, each time through is 3 rounds of 2 matches; 3 times through is 9 weeks.`,
      href: `${base}/schedule`, action: regularMatches ? "Review schedule" : "Generate",
    },
    {
      key: "publish", title: "Review and publish the schedule",
      state: published ? "done" : scheduled ? "todo" : "blocked",
      detail: published ? "Published. Players can see the schedule and partners are locked." : "Check dates, courses and tee times, then publish. This locks partners and rules for the season.",
      href: base, action: "Publish",
    },
    {
      key: "invite", title: "Invite all the players",
      state: active.length >= LEAGUE_PLAYERS && reached >= active.length ? "done" : active.length === 0 ? "blocked" : "todo",
      detail: `${joined} signed up, ${reached - joined} invited and waiting, ${active.length - reached} not invited yet.`,
      href: "/admin/players", action: "Send invitations",
    },
    {
      key: "start", title: "Start the season",
      state: started ? "done" : published ? "todo" : "blocked",
      detail: started ? "The season is in play." : "Marks the season as in play so scores can be entered.",
      href: base, action: "Start season",
    },
  ];
  return steps;
}

/** The first step still to do, ignoring optional ones. */
export function nextStep(steps: SetupStep[]): SetupStep | null {
  return steps.find((s) => s.state === "todo") ?? null;
}

// Regular-season schedule generation. Pure functions, no I/O, so the rules
// are unit tested and the server action only has to save the result.

/** How many times each pair meets: "single" (1), "double" (2), or a number of times (1-4). */
export type ScheduleFormat = "single" | "double" | number;

/** Times through the round robin for a format. */
export function cyclesOf(format: ScheduleFormat): number {
  const n = format === "single" ? 1 : format === "double" ? 2 : format;
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new Error("Each pair can meet 1 to 4 times.");
  return n;
}
export type Frequency = "weekly" | "biweekly";
/** How the two courses are used: whole rounds alternate, or each round is split. */
export type CourseMode = "alternate" | "split";
/** Which holes: front (1-9), back (10-18), alternate front/back by round, or a fixed start hole. */
export type HolesRule = "front" | "back" | "alternate" | number;

export interface ScheduleOptions {
  teamIds: string[];
  format: ScheduleFormat;
  /** One date (YYYY-MM-DD) per round, in order. */
  roundDates: string[];
  /** One or two course ids. With two, the first is used first. */
  courseIds: string[];
  courseMode: CourseMode;
  holes: HolesRule;
  /** First tee time, HH:MM (24-hour). */
  firstTeeTime: string;
  /** Minutes between tee times on the same course. */
  teeInterval: number;
}

export interface PlannedMatch {
  round: number;
  date: string;
  teamA: string;
  teamB: string;
  courseId: string;
  startHole: number;
  teeTime: string; // HH:MM
}

/** Rounds needed: n-1 per cycle for an even number of teams, n for odd (one bye each round). */
export function roundsNeeded(teamCount: number, format: ScheduleFormat): number {
  if (teamCount < 2) return 0;
  const perCycle = teamCount % 2 === 0 ? teamCount - 1 : teamCount;
  return perCycle * cyclesOf(format);
}

/**
 * Round-robin pairings by the circle method: the first team stays put and
 * the rest rotate, so every team meets every other exactly once per cycle.
 * Sides (team A/B) alternate so no team is always listed first. Repeating
 * the round robin (2 to 4 times) plays the cycle again with sides swapped on
 * every second pass, so rematches are as far apart as possible (a full cycle).
 */
export function roundRobin(teamIds: string[], format: ScheduleFormat): [string, string][][] {
  if (new Set(teamIds).size !== teamIds.length) throw new Error("Each team can only appear once.");
  if (teamIds.length < 2) return [];
  const slots: (string | null)[] = teamIds.length % 2 === 0 ? [...teamIds] : [...teamIds, null];
  const n = slots.length;
  const cycle: [string, string][][] = [];
  let ring = slots.slice(1);

  for (let r = 0; r < n - 1; r++) {
    const order = [slots[0], ...ring];
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const x = order[i];
      const y = order[n - 1 - i];
      if (x === null || y === null) continue;
      // Alternate sides: by round for the fixed team, by position for the rest.
      const flip = i === 0 ? r % 2 === 1 : i % 2 === 1;
      pairs.push(flip ? [y, x] : [x, y]);
    }
    cycle.push(pairs);
    ring = [ring[ring.length - 1], ...ring.slice(0, -1)];
  }

  const swapped = cycle.map((round) => round.map(([a, b]) => [b, a] as [string, string]));
  return Array.from({ length: cyclesOf(format) }, (_, i) => (i % 2 === 0 ? cycle : swapped)).flat();
}

/** Round dates from the first date, every week or every second week. */
export function roundDates(firstDate: string, frequency: Frequency, count: number): string[] {
  const [y, m, d] = firstDate.split("-").map(Number);
  const step = frequency === "weekly" ? 7 : 14;
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(y, m - 1, d + i * step));
    return date.toISOString().slice(0, 10);
  });
}

export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function startHoleFor(rule: HolesRule, roundIndex: number): number {
  if (typeof rule === "number") return rule;
  if (rule === "front") return 1;
  if (rule === "back") return 10;
  return roundIndex % 2 === 0 ? 1 : 10;
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/** Every way to pick `k` of the indexes 0..n-1. */
function combinations(n: number, k: number): number[][] {
  if (k === 0) return [[]];
  if (n < k) return [];
  return [...combinations(n - 1, k - 1).map((c) => [...c, n - 1]), ...combinations(n - 1, k)];
}


/**
 * Which course each match uses, round by round. With two courses split each
 * round, every team should play each course as evenly as possible over the
 * season. Small leagues are solved exactly (every assignment is tried);
 * larger ones choose round by round, which is close enough there.
 */
function assignCourses(rounds: [string, string][][], opts: ScheduleOptions): [string, string][][][] {
  if (opts.courseIds.length === 1) return rounds.map((pairs) => [pairs, []]);
  if (opts.courseMode === "alternate") return rounds.map((pairs, r) => (r % 2 === 0 ? [pairs, []] : [[], pairs]));

  const choices = rounds.map((pairs) => combinations(pairs.length, Math.ceil(pairs.length / 2)));
  const split = (pairs: [string, string][], pick: number[]): [string, string][][] =>
    [pairs.filter((_, i) => pick.includes(i)), pairs.filter((_, i) => !pick.includes(i))];
  const teams = [...new Set(rounds.flat(2))];
  const imbalance = (counts: Map<string, number>) => teams.reduce((sum, t) => sum + (counts.get(t) ?? 0) ** 2, 0);
  const apply = (counts: Map<string, number>, pairs: [string, string][], pick: number[], sign: number) => {
    pairs.forEach(([a, b], i) => {
      const d = pick.includes(i) ? 1 : -1; // +1 first course, -1 second
      for (const t of [a, b]) counts.set(t, (counts.get(t) ?? 0) + d * sign);
    });
  };

  const total = choices.reduce((n, c) => n * c.length, 1);
  const counts = new Map<string, number>();
  if (total <= 50_000) {
    let best: number[][] = [];
    let bestCost = Infinity;
    const path: number[][] = [];
    const walk = (r: number) => {
      if (r === rounds.length) {
        const cost = imbalance(counts);
        if (cost < bestCost) { bestCost = cost; best = [...path]; }
        return;
      }
      for (const pick of choices[r]) {
        apply(counts, rounds[r], pick, 1);
        path.push(pick);
        walk(r + 1);
        path.pop();
        apply(counts, rounds[r], pick, -1);
      }
    };
    walk(0);
    return rounds.map((pairs, r) => split(pairs, best[r]));
  }

  return rounds.map((pairs, r) => {
    let best = choices[r][0];
    let bestCost = Infinity;
    for (const pick of choices[r]) {
      apply(counts, pairs, pick, 1);
      const cost = imbalance(counts);
      apply(counts, pairs, pick, -1);
      if (cost < bestCost) { bestCost = cost; best = pick; }
    }
    apply(counts, pairs, best, 1);
    return split(pairs, best);
  });
}

/**
 * Builds a full schedule: pairings by round robin, each round on its date,
 * courses balanced so every team plays each course as evenly as possible,
 * and tee-time order rotated so no team always goes off first or last.
 */
export function buildSchedule(opts: ScheduleOptions): PlannedMatch[] {
  const rounds = roundRobin(opts.teamIds, opts.format);
  if (opts.courseIds.length < 1 || opts.courseIds.length > 2) throw new Error("Choose one or two courses.");
  if (opts.roundDates.length < rounds.length) {
    throw new Error(`This schedule needs ${rounds.length} match dates; ${opts.roundDates.length} were given.`);
  }
  const dates = opts.roundDates.slice(0, rounds.length);
  if (new Set(dates).size !== dates.length) throw new Error("Each round needs its own date.");
  if (!/^\d{2}:\d{2}$/.test(opts.firstTeeTime)) throw new Error("Enter the first tee time as HH:MM.");
  const startRule = opts.holes;
  if (typeof startRule === "number" && !(Number.isInteger(startRule) && startRule >= 1 && startRule <= 18)) {
    throw new Error("The starting hole must be between 1 and 18.");
  }

  const slotSum = new Map<string, number>(opts.teamIds.map((t) => [t, 0]));
  const out: PlannedMatch[] = [];
  const allGroups = assignCourses(rounds, opts);

  rounds.forEach((_pairs, r) => {
    const groups = allGroups[r];

    // 2. Tee-time order on each course: earliest slots to teams that have had late ones.
    groups.forEach((group, c) => {
      if (group.length === 0) return;
      let bestOrder = group;
      let bestCost = Infinity;
      for (const order of permutations(group)) {
        let cost = 0;
        order.forEach(([a, b], slot) => {
          for (const t of [a, b]) cost += ((slotSum.get(t) as number) + slot) ** 2;
        });
        if (cost < bestCost) {
          bestCost = cost;
          bestOrder = order;
        }
      }
      bestOrder.forEach(([a, b], slot) => {
        for (const t of [a, b]) slotSum.set(t, (slotSum.get(t) as number) + slot);
        out.push({
          round: r + 1,
          date: dates[r],
          teamA: a,
          teamB: b,
          courseId: opts.courseIds[c],
          startHole: startHoleFor(startRule, r),
          teeTime: addMinutes(opts.firstTeeTime, slot * opts.teeInterval),
        });
      });
    });
  });

  return out;
}

export interface TeamScheduleLine {
  teamId: string;
  matches: number;
  /** Times this team meets each opponent. */
  opponents: Map<string, number>;
  /** Matches on each course id. */
  courses: Map<string, number>;
}

/** Per-team totals for checking a schedule's balance. Cancelled matches should be left out by the caller. */
export function scheduleBalance(teamIds: string[], matches: { teamA: string; teamB: string; courseId: string }[]): TeamScheduleLine[] {
  return teamIds.map((teamId) => {
    const mine = matches.filter((m) => m.teamA === teamId || m.teamB === teamId);
    const opponents = new Map<string, number>();
    const courses = new Map<string, number>();
    for (const m of mine) {
      const opp = m.teamA === teamId ? m.teamB : m.teamA;
      opponents.set(opp, (opponents.get(opp) ?? 0) + 1);
      courses.set(m.courseId, (courses.get(m.courseId) ?? 0) + 1);
    }
    return { teamId, matches: mine.length, opponents, courses };
  });
}

/** Problems with a set of matches: double bookings in a round or on a date, and unequal match counts. */
export function scheduleProblems(
  teamIds: string[],
  matches: { round: number; date: string; teamA: string; teamB: string }[],
  name: (teamId: string) => string = (t) => t,
): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const m of matches) {
    for (const t of [m.teamA, m.teamB]) {
      for (const key of [`round ${m.round}`, m.date]) {
        const k = `${t}|${key}`;
        if (seen.has(k)) problems.push(`${name(t)} has two matches ${key.startsWith("round") ? `in ${key}` : `on ${key}`}.`);
        seen.set(k, key);
      }
    }
  }
  const counts = scheduleBalance(teamIds, matches.map((m) => ({ ...m, courseId: "" }))).map((l) => l.matches);
  if (counts.length && Math.min(...counts) !== Math.max(...counts)) {
    problems.push(`Teams have between ${Math.min(...counts)} and ${Math.max(...counts)} matches; every team needs the same number.`);
  }
  return [...new Set(problems)];
}

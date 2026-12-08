// The weekly recap: worked out from final results only, never invented.
//
//   - Biggest result: the largest winning margin in holes.
//   - Biggest upset: in the regular season, the winner that was furthest
//     below its opponent in the standings going into the week; in the
//     playoffs, the lower seed beating the higher seed by the widest gap.
//   - Standings changes: each team's rank before and after the week.
//   - Top performances: team scramble scores and holes won from the match
//     cards, and individual scoring from individual rounds that week.
//   - Upcoming: the next week's matches.

export interface RecapMatch {
  id: string;
  week: number;
  stage: "regular" | "playoff";
  label: string;
  date: string;
  teeTime: string | null;
  courseName: string;
  status: string;
  teamA: { id: string; name: string };
  teamB: { id: string; name: string };
  winner: string | null;
  aHoles: number | null;
  bHoles: number | null;
  margin: string | null;
  /** Team scramble cards: 9-hole gross and birdies, when every hole is entered. */
  aGross: number | null;
  bGross: number | null;
  aPar: number | null;
  aBirdies: number;
  bBirdies: number;
}

export interface RecapIndividual { playerId: string; name: string; date: string; gross: number; par: number | null; birdies: number | null }

export interface RecapInput {
  week: number;
  matches: RecapMatch[];
  /** Rank of each team after each regular-season week that has results. */
  ranksAfter: Map<number, Map<string, number>>;
  seeds: Map<string, number>;
  teamNames: Map<string, string>;
  individual: RecapIndividual[];
}

export interface Highlight { title: string; headline: string; detail: string; matchId?: string; playerId?: string; teamId?: string }

export interface WeekRecap {
  week: number;
  stage: "regular" | "playoff";
  dates: string[];
  finals: RecapMatch[];
  unfinished: number;
  biggest: Highlight | null;
  upset: Highlight | null;
  movers: { teamId: string; name: string; before: number | null; after: number; change: number }[];
  performances: Highlight[];
  upcoming: RecapMatch[];
  upcomingWeek: number | null;
}

const toPar = (gross: number, par: number | null) => (par === null ? "" : gross === par ? " (even)" : ` (${gross > par ? "+" : "−"}${Math.abs(gross - par)})`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

export function buildRecap(input: RecapInput): WeekRecap {
  const inWeek = input.matches.filter((m) => m.week === input.week && m.status !== "cancelled");
  const finals = inWeek.filter((m) => m.status === "final");
  const stage = inWeek[0]?.stage ?? "regular";
  const diff = (m: RecapMatch) => Math.abs((m.aHoles ?? 0) - (m.bHoles ?? 0));
  const names = (m: RecapMatch) => {
    const w = m.winner === m.teamA.id ? m.teamA : m.teamB;
    const l = m.winner === m.teamA.id ? m.teamB : m.teamA;
    return { w, l };
  };

  // Biggest result.
  const decided = finals.filter((m) => m.winner);
  const top = [...decided].sort((a, b) => diff(b) - diff(a) || a.date.localeCompare(b.date))[0];
  const biggest: Highlight | null = top
    ? { title: "Biggest result", headline: `${names(top).w.name} beat ${names(top).l.name} ${top.margin ?? `${diff(top)} up`}`, detail: `${top.label} · ${plural(Math.max(top.aHoles ?? 0, top.bHoles ?? 0), "hole")} won`, matchId: top.id, teamId: names(top).w.id }
    : null;

  // Biggest upset.
  let upset: Highlight | null = null;
  if (stage === "regular") {
    const before = input.ranksAfter.get(input.week - 1) ?? [...input.ranksAfter].filter(([w]) => w < input.week).sort((a, b) => b[0] - a[0])[0]?.[1];
    if (before) {
      const gaps = decided.map((m) => {
        const { w, l } = names(m);
        return { m, w, l, wr: before.get(w.id) ?? 0, lr: before.get(l.id) ?? 0 };
      }).filter((x) => x.wr && x.lr && x.wr > x.lr).sort((a, b) => (b.wr - b.lr) - (a.wr - a.lr));
      const u = gaps[0];
      if (u) upset = { title: "Biggest upset", headline: `${u.w.name} (${ordinal(u.wr)}) beat ${u.l.name} (${ordinal(u.lr)})`, detail: `${u.m.margin ?? ""} · ${u.m.label}`.replace(/^ · /, ""), matchId: u.m.id, teamId: u.w.id };
    }
  } else {
    const gaps = decided.map((m) => {
      const { w, l } = names(m);
      return { m, w, l, ws: input.seeds.get(w.id) ?? 0, ls: input.seeds.get(l.id) ?? 0 };
    }).filter((x) => x.ws && x.ls && x.ws > x.ls).sort((a, b) => (b.ws - b.ls) - (a.ws - a.ls));
    const u = gaps[0];
    if (u) upset = { title: "Biggest upset", headline: `Seed ${u.ws} ${u.w.name} beat seed ${u.ls} ${u.l.name}`, detail: `${u.m.margin ?? ""} · ${u.m.label}`.replace(/^ · /, ""), matchId: u.m.id, teamId: u.w.id };
  }

  // Standings changes.
  const after = input.ranksAfter.get(input.week);
  const prior = [...input.ranksAfter].filter(([w]) => w < input.week).sort((a, b) => b[0] - a[0])[0]?.[1] ?? null;
  const movers = stage === "regular" && after
    ? [...after].map(([teamId, rank]) => {
        const was = prior?.get(teamId) ?? null;
        return { teamId, name: input.teamNames.get(teamId) ?? "Team", before: was, after: rank, change: was === null ? 0 : was - rank };
      }).sort((a, b) => a.after - b.after || a.name.localeCompare(b.name))
    : [];

  // Top performances.
  const performances: Highlight[] = [];
  const cards = finals.flatMap((m) => [
    { m, team: m.teamA, gross: m.aGross, birdies: m.aBirdies, holes: m.aHoles ?? 0 },
    { m, team: m.teamB, gross: m.bGross, birdies: m.bBirdies, holes: m.bHoles ?? 0 },
  ]);
  const low = cards.filter((c) => c.gross !== null).sort((a, b) => (a.gross as number) - (b.gross as number))[0];
  if (low) performances.push({ title: "Low team round", headline: `${low.team.name}: ${low.gross}${toPar(low.gross as number, low.m.aPar)}`, detail: `Scramble, ${low.m.label}`, matchId: low.m.id, teamId: low.team.id });
  const birdieCard = cards.filter((c) => c.birdies > 0).sort((a, b) => b.birdies - a.birdies)[0];
  if (birdieCard) performances.push({ title: "Most team birdies", headline: `${birdieCard.team.name}: ${birdieCard.birdies}`, detail: `Scramble, ${birdieCard.m.label}`, matchId: birdieCard.m.id, teamId: birdieCard.team.id });
  const holesCard = [...cards].sort((a, b) => b.holes - a.holes)[0];
  if (holesCard && holesCard.holes > 0) performances.push({ title: "Most holes won", headline: `${holesCard.team.name}: ${plural(holesCard.holes, "hole")}`, detail: holesCard.m.label, matchId: holesCard.m.id, teamId: holesCard.team.id });
  const dates = [...new Set(inWeek.map((m) => m.date))].sort();
  const ind = input.individual.filter((r) => dates.includes(r.date));
  const lowInd = [...ind].sort((a, b) => a.gross - b.gross)[0];
  if (lowInd) performances.push({ title: "Low individual round", headline: `${lowInd.name}: ${lowInd.gross}${toPar(lowInd.gross, lowInd.par)}`, detail: "Own ball, 9 holes", playerId: lowInd.playerId });
  const byPlayer = new Map<string, { name: string; birdies: number }>();
  for (const r of ind) if (r.birdies) byPlayer.set(r.playerId, { name: r.name, birdies: (byPlayer.get(r.playerId)?.birdies ?? 0) + r.birdies });
  const topBirdies = [...byPlayer].sort((a, b) => b[1].birdies - a[1].birdies)[0];
  if (topBirdies) performances.push({ title: "Most individual birdies", headline: `${topBirdies[1].name}: ${topBirdies[1].birdies}`, detail: "Individual rounds entered hole by hole", playerId: topBirdies[0] });

  // Upcoming.
  const nextWeek = [...new Set(input.matches.filter((m) => m.week > input.week && m.status !== "cancelled").map((m) => m.week))].sort((a, b) => a - b)[0] ?? null;
  const upcoming = nextWeek === null ? [] : input.matches.filter((m) => m.week === nextWeek && m.status !== "cancelled" && m.status !== "final")
    .sort((a, b) => a.date.localeCompare(b.date) || (a.teeTime ?? "").localeCompare(b.teeTime ?? ""));

  return { week: input.week, stage, dates, finals, unfinished: inWeek.length - finals.length, biggest, upset, movers, performances, upcoming, upcomingWeek: nextWeek };
}

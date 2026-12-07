import Link from "next/link";
import { Network, Trophy } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader, TeamMark } from "@/components/ui";
import { getCurrentSeason, getPlayoffs, getSeasonData } from "@/lib/data/league";
import { quarterfinalPairs } from "@/lib/league/dashboard";
import type { MatchSummary, Team } from "@/lib/league/types";

export const metadata = { title: "Playoffs" };

const ROUND_NAMES = ["Quarterfinals", "Semifinals", "Championship"];

function Slot({ seed, team, result, winner }: { seed?: number; team?: Pick<Team, "name"> | null; result?: number | null; winner?: boolean }) {
  return (
    <div className={`flex min-h-11 items-center gap-2 px-3 py-2 ${winner ? "bg-forest-50" : ""}`}>
      <span className="tabular w-5 text-xs font-semibold text-gold-600">{seed ?? ""}</span>
      {team ? <TeamMark name={team.name} size="sm" /> : <span className="size-7 rounded-full border border-dashed border-line" />}
      <span className={`min-w-0 flex-1 truncate text-sm ${team ? (winner ? "font-semibold text-forest-900" : "text-ink") : "text-muted"}`}>{team?.name ?? "To be decided"}</span>
      {result != null && <span className="tabular text-sm font-semibold">{result}</span>}
    </div>
  );
}

export default async function PlayoffsPage() {
  const season = await getCurrentSeason();
  if (!season) {
    return (
      <>
        <PageHeader title="Playoffs" />
        <Card><EmptyState icon={<Network className="size-5" />} title="No season yet" /></Card>
      </>
    );
  }
  const [{ teams, standings, matches }, entries] = await Promise.all([getSeasonData(season.id), getPlayoffs(season.id)]);
  const playoffMatches = matches.filter((m) => m.stage === "playoff");
  const seeded = entries.length > 0;
  const anyPlayed = standings.some((s) => s.matchesPlayed > 0);

  // Seeds: confirmed seeds if set, otherwise the current standings order.
  const seedOrder = seeded
    ? [...new Map(entries.map((e) => [e.seed, teams.find((t) => t.id === e.teamId)])).entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t)
    : standings.map((s) => s.team);
  const pairs = quarterfinalPairs(seedOrder);
  const champion = entries.find((e) => e.status === "champion");
  const championTeam = champion ? teams.find((t) => t.id === champion.teamId) : null;

  const byRound = (round: number) => playoffMatches.filter((m) => m.playoffRound === round);
  const findMatch = (round: number, a?: Team | null, b?: Team | null): MatchSummary | undefined =>
    byRound(round).find((m) => [m.teamA.id, m.teamB.id].includes(a?.id ?? "") || [m.teamA.id, m.teamB.id].includes(b?.id ?? ""));

  return (
    <>
      <PageHeader
        eyebrow={season.name}
        title="Playoffs"
        description="All eight teams qualify. Seeds come from final regular-season standings."
      />

      {championTeam && (
        <Card className="mb-6 overflow-hidden">
          <div className="flex items-center gap-4 bg-gradient-to-r from-forest-900 to-forest-700 px-5 py-5 text-white">
            <Trophy className="size-10 text-gold-500" aria-hidden />
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-gold-500">Champions</p>
              <p className="font-display text-2xl">{championTeam.name}</p>
            </div>
          </div>
        </Card>
      )}

      {teams.length < 8 ? (
        <Card><EmptyState icon={<Network className="size-5" />} title="Bracket appears once all eight teams are set">Quarterfinals pair 1 v 8, 4 v 5, 2 v 7 and 3 v 6.</EmptyState></Card>
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">
            {seeded
              ? "Seeds are confirmed."
              : anyPlayed
                ? "Projected bracket: if the regular season ended today."
                : "No matches played yet. Seeds will follow the standings once the season starts."}
          </p>
          <div className="-mx-4 overflow-x-auto px-4 pb-2">
            <div className="grid min-w-[720px] grid-cols-3 gap-6">
              {ROUND_NAMES.map((name, ri) => {
                const round = ri + 1;
                const count = 4 >> ri;
                return (
                  <div key={name} className="flex flex-col">
                    <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-forest-900">{name}</h2>
                    <div className="flex flex-1 flex-col justify-around gap-4">
                      {Array.from({ length: count }, (_, i) => {
                        const pair = round === 1 ? pairs[i] : null;
                        const a = pair?.[0];
                        const b = pair?.[1];
                        const m = round === 1 ? findMatch(1, a?.team, b?.team) : byRound(round)[i];
                        const showProjected = round === 1 && (seeded || anyPlayed);
                        const aTeam = m ? m.teamA : showProjected ? a?.team : null;
                        const bTeam = m ? m.teamB : showProjected ? b?.team : null;
                        const final = m?.status === "final";
                        return (
                          <Card key={i} className="divide-y divide-line overflow-hidden">
                            <Slot seed={round === 1 ? a?.seed : undefined} team={aTeam} result={final ? m?.teamAHolesWon : null} winner={final && m?.winnerTeamId === m?.teamA.id} />
                            <Slot seed={round === 1 ? b?.seed : undefined} team={bTeam} result={final ? m?.teamBHolesWon : null} winner={final && m?.winnerTeamId === m?.teamB.id} />
                            {m && (
                              <Link href={`/matches/${m.id}`} className="block bg-surface px-3 py-1.5 text-xs font-medium text-forest-700 hover:text-forest-900">Match details →</Link>
                            )}
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      <Card className="mt-6">
        <CardHeader title="Format" />
        <ul className="space-y-1.5 px-4 py-4 text-sm text-muted sm:px-5">
          <li>Single elimination over three rounds: quarterfinals, semifinals and the championship.</li>
          <li>Matches are 9-hole 2v2 scramble match play, like the regular season.</li>
          <li>The commissioner confirms seeds after the last regular-season match, using the league&apos;s tiebreakers.</li>
        </ul>
      </Card>
    </>
  );
}

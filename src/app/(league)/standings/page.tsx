import { ListOrdered } from "lucide-react";
import { MatchCard, StandingsTable } from "@/components/league";
import { ProgressionCard, TiebreakNotes, TiebreakRules, UnresolvedTies } from "@/components/standings";
import { Card, CardHeader, EmptyState, PageHeader, TeamMark } from "@/components/ui";
import { getBracket, getCurrentSeason, getSeasonData, getViewer } from "@/lib/data/league";
import { PlayoffsCard } from "@/components/playoffs-card";
import { playerName, recentResults } from "@/lib/league/dashboard";
import Link from "next/link";

export const metadata = { title: "Standings" };

export default async function StandingsPage() {
  const [viewer, season] = await Promise.all([getViewer(), getCurrentSeason()]);
  if (!season) {
    return (
      <>
        <PageHeader title="Standings" />
        <Card><EmptyState icon={<ListOrdered className="size-5" />} title="No season yet">Standings appear once a season is set up.</EmptyState></Card>
      </>
    );
  }
  const [{ teams, standings, matches, standingsInfo }, bracket] = await Promise.all([getSeasonData(season.id), getBracket(season.id)]);
  const myTeam = viewer?.playerId ? teams.find((t) => t.players.some((p) => p.id === viewer.playerId)) : undefined;
  const played = standings.some((s) => s.matchesPlayed > 0);

  return (
    <>
      <PageHeader
        eyebrow={season.name}
        title="Standings"
        description="All four teams make the playoffs. Final regular-season position sets the seeds: 1 v 4 and 2 v 3 in the semifinals."
      />
      <UnresolvedTies groups={standingsInfo.unresolved} rows={standings} isAdmin={Boolean(viewer?.isAdmin)} seasonId={season.id} />
      <Card>
        <CardHeader title="Regular season" icon={<ListOrdered className="size-4" />} />
        {standings.length > 0 ? (
          <>
            <StandingsTable rows={standings} highlightTeamId={myTeam?.id} />
            <TiebreakNotes rows={standings} rules={standingsInfo.rules} />
            <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
              MP matches played · W wins · L losses · T ties · Pts points · HW holes won · HL holes lost · Hole +/- holes won minus holes lost · Match +/- wins minus losses.
              {!played && " No matches played yet, so teams are listed alphabetically."}
            </p>
          </>
        ) : (
          <EmptyState icon={<ListOrdered className="size-5" />} title="Teams not set yet">Standings appear once the teams are entered.</EmptyState>
        )}
      </Card>

      {bracket && bracket.seeds.length === 4 && <div className="mt-6"><PlayoffsCard data={bracket} /></div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        {played ? <ProgressionCard progression={standingsInfo.progression} rows={standings} highlightTeamId={myTeam?.id} /> : <div className="hidden lg:block" />}
        <TiebreakRules rules={standingsInfo.rules} />
      </div>

      {teams.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">Teams</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {standings.map((row) => {
              const last = recentResults(matches.filter((m) => m.teamA.id === row.team.id || m.teamB.id === row.team.id), 3);
              return (
                <Card key={row.team.id} className="scroll-mt-24 p-4">
                  <div id={row.team.slug} className="flex items-center gap-3">
                    <TeamMark name={row.team.name} />
                    <div className="min-w-0">
                      <Link href={`/teams/${row.team.id}`} className="block truncate font-semibold text-forest-900 hover:text-forest-700">{row.team.name}</Link>
                      <p className="tabular text-xs text-muted">{row.wins}-{row.losses}-{row.ties} · {row.points} pts</p>
                    </div>
                  </div>
                  <ul className="mt-3 space-y-1 text-sm">
                    {row.team.players.map((p) => (
                      <li key={p.id}><Link href={`/players/${p.id}`} className="py-2.5 text-ink hover:text-forest-700">{playerName(p)}</Link></li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center gap-1" aria-label="Last three results">
                    {last.length === 0 && <span className="text-xs text-muted">No results yet</span>}
                    {last.map((m) => {
                      const r = m.winnerTeamId === null ? "T" : m.winnerTeamId === row.team.id ? "W" : "L";
                      return (
                        <span key={m.id} title={`Round ${m.weekNumber}`} className={`inline-flex size-6 items-center justify-center rounded text-[11px] font-bold ${r === "W" ? "bg-win text-white" : r === "L" ? "bg-loss/15 text-loss" : "bg-surface text-muted"}`}>{r}</span>
                      );
                    })}
                  </div>
                  <Link href={`/matches?team=${row.team.slug}`} className="mt-1 inline-flex min-h-11 items-center text-xs font-medium text-forest-700 hover:text-forest-900">Team schedule →</Link>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {played && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">Latest results</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentResults(matches, 4).map((m) => <MatchCard key={m.id} match={m} highlightTeamId={myTeam?.id} />)}
          </div>
        </section>
      )}
    </>
  );
}

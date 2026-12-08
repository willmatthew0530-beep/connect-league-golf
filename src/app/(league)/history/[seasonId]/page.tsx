import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, CalendarCheck, ChevronLeft, Lock, Network, Users } from "lucide-react";
import { Bracket } from "@/components/bracket";
import { AwardList, Podium, WeeklyList } from "@/components/history";
import { MatchCard } from "@/components/league";
import { Card, CardHeader, EmptyState, PageHeader, formatHandicap } from "@/components/ui";
import { getSeasonHistory } from "@/lib/data/history";
import { getBracket } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Season history" };

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

export default async function SeasonHistoryPage({ params }: PageProps<"/history/[seasonId]">) {
  const { seasonId } = await params;
  const h = await getSeasonHistory(seasonId);
  if (!h) notFound();
  const bracket = h.hasBracket ? await getBracket(seasonId) : null;
  const { season, snapshot } = h;

  return (
    <>
      <Link href="/history" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
        <ChevronLeft className="size-4" aria-hidden />All seasons
      </Link>
      <PageHeader
        eyebrow={`${formatMatchDate(season.startDate, { weekday: false, year: true })} – ${formatMatchDate(season.endDate, { weekday: false, year: true })}`}
        title={season.name}
        description={h.archivedAt
          ? <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" aria-hidden />Archived {formatMatchDate(h.archivedAt.slice(0, 10), { weekday: false, year: true })}. These records are permanent.</span>
          : "This season isn't archived yet, so these numbers are live."}
      />

      {h.podium.length > 0 && <div className="mb-6"><Podium places={h.podium} /></div>}

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Final regular-season standings" />
            {snapshot.standings.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-4 py-2 sm:px-5">#</th><th className="px-2 py-2">Team</th>
                      <th className="px-2 py-2 text-right">P</th><th className="px-2 py-2 text-right">W-L-T</th><th className="px-2 py-2 text-right">Pts</th>
                      <th className="px-2 py-2 text-right">Holes</th><th className="px-4 py-2 sm:px-5">Playoffs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {snapshot.standings.map((r) => {
                      const t = snapshot.teams.find((x) => x.id === r.teamId);
                      return (
                        <tr key={r.teamId}>
                          <td className="px-4 py-2.5 tabular font-semibold sm:px-5">{r.tied ? "T" : ""}{r.rank}</td>
                          <td className="px-2 py-2.5">
                            <Link href={`/teams/${r.teamId}`} className="font-medium text-ink hover:text-forest-700 hover:underline">{r.teamName}</Link>
                            <span className="block text-xs text-muted">{r.players}</span>
                          </td>
                          <td className="px-2 py-2.5 text-right tabular">{r.played}</td>
                          <td className="px-2 py-2.5 text-right tabular">{r.wins}-{r.losses}-{r.ties}</td>
                          <td className="px-2 py-2.5 text-right tabular font-semibold">{r.points}</td>
                          <td className="px-2 py-2.5 text-right tabular">{signed(r.holeDifferential)}</td>
                          <td className="px-4 py-2.5 text-xs text-muted sm:px-5">{t?.seed ? `Seed ${t.seed}` : ""}{t?.placement ? ` · ${t.placement}` : ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No standings recorded" />}
          </Card>

        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Season awards" icon={<Award className="size-4" />} />
            {h.awards.length ? <AwardList awards={h.awards} /> : <p className="px-4 py-6 text-sm text-muted sm:px-5">Not announced yet.</p>}
          </Card>
          <Card>
            <CardHeader title="Player of the Week" icon={<CalendarCheck className="size-4" />} />
            {h.weekly.length ? <WeeklyList weekly={h.weekly} /> : <p className="px-4 py-6 text-sm text-muted sm:px-5">No weekly picks.</p>}
          </Card>
          <Card className="px-4 py-4 text-sm sm:px-5">
            <p className="font-medium text-ink">{snapshot.counts.regular} regular-season and {snapshot.counts.playoff} playoff matches</p>
            <p className="text-muted">Every result is listed below.</p>
          </Card>
        </div>
      </div>

      <div className="mt-8 space-y-8">
          {bracket && (
          <section aria-labelledby="bracket-heading">
            <h2 id="bracket-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900"><Network className="size-4 text-gold-500" aria-hidden />Championship bracket</h2>
            <Bracket data={bracket} />
          </section>
        )}

          <Card>
            <CardHeader title="Player statistics" icon={<Users className="size-4" />} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-2 sm:px-5">Player</th>
                    <th className="px-2 py-2 text-right" title="Team scramble record, playoffs included">Team W-L-T</th>
                    <th className="px-2 py-2 text-right" title="Individual rounds">Rounds</th>
                    <th className="px-2 py-2 text-right">Avg</th>
                    <th className="px-2 py-2 text-right">Low</th>
                    <th className="px-2 py-2 text-right">Birdies</th>
                    <th className="px-4 py-2 text-right sm:px-5">Handicap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {snapshot.players.map((p) => (
                    <tr key={p.playerId}>
                      <td className="px-4 py-2 sm:px-5">
                        <Link href={`/players/${p.playerId}`} className="font-medium text-ink hover:text-forest-700 hover:underline">{p.name}</Link>
                        <span className="block text-xs text-muted">{p.teamName}</span>
                      </td>
                      <td className="px-2 py-2 text-right tabular">{p.team.wins}-{p.team.losses}-{p.team.ties}</td>
                      <td className="px-2 py-2 text-right tabular">{p.individual.rounds || "–"}</td>
                      <td className="px-2 py-2 text-right tabular">{p.individual.averageGross?.toFixed(1) ?? "–"}</td>
                      <td className="px-2 py-2 text-right tabular">{p.individual.lowGross ?? "–"}</td>
                      <td className="px-2 py-2 text-right tabular">{p.individual.rounds ? p.individual.birdies : "–"}</td>
                      <td className="px-4 py-2 text-right tabular sm:px-5">
                        {p.handicapStart === null && p.handicapEnd === null ? "–" : `${formatHandicap(p.handicapStart)} → ${formatHandicap(p.handicapEnd)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-4 py-3 text-xs text-muted sm:px-5">Team record is the scramble result both partners share. Scoring columns come only from individual rounds. Handicap shows the index at the start and end of the season.</p>
          </Card>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">All results</h2>
        {h.results.length === 0 ? (
          <Card><EmptyState title="No results recorded" /></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {h.results.map((m) => <MatchCard key={m.id} match={m} />)}
          </div>
        )}
      </section>
    </>
  );
}

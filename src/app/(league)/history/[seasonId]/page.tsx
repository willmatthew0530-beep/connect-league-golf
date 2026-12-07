import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Trophy } from "lucide-react";
import { MatchCard, StandingsTable } from "@/components/league";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getPlayoffs, getSeasonData, getSeasons } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Season history" };

export default async function SeasonHistoryPage({ params }: PageProps<"/history/[seasonId]">) {
  const { seasonId } = await params;
  const season = (await getSeasons()).find((s) => s.id === seasonId);
  if (!season) notFound();
  const [{ teams, standings, matches }, playoffs] = await Promise.all([getSeasonData(season.id), getPlayoffs(season.id)]);
  const champ = playoffs.find((p) => p.status === "champion");
  const champion = champ ? teams.find((t) => t.id === champ.teamId) : null;
  const results = matches.filter((m) => m.status === "final").reverse();

  return (
    <>
      <Link href="/history" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
        <ChevronLeft className="size-4" aria-hidden />All seasons
      </Link>
      <PageHeader
        eyebrow={`${formatMatchDate(season.startDate, { weekday: false, year: true })} – ${formatMatchDate(season.endDate, { weekday: false, year: true })}`}
        title={season.name}
      />
      {champion && (
        <Card className="mb-6 flex items-center gap-3 px-5 py-4">
          <Trophy className="size-7 text-gold-500" aria-hidden />
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">Champions</p>
            <p className="font-display text-xl text-forest-900">{champion.name}</p>
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Final regular-season standings" />
        {standings.length > 0 ? <StandingsTable rows={standings} /> : <EmptyState title="No standings recorded" />}
      </Card>
      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">Results</h2>
        {results.length === 0 ? (
          <Card><EmptyState title="No results recorded" /></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {results.map((m) => <MatchCard key={m.id} match={m} />)}
          </div>
        )}
      </section>
    </>
  );
}

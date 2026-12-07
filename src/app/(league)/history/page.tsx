import Link from "next/link";
import { History, Trophy } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getPlayoffs, getSeasonData, getSeasons } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "History" };

export default async function HistoryPage() {
  const seasons = (await getSeasons()).filter((s) => s.status === "completed");
  const rows = await Promise.all(
    seasons.map(async (s) => {
      const [{ teams, standings, matches }, playoffs] = await Promise.all([getSeasonData(s.id), getPlayoffs(s.id)]);
      const champ = playoffs.find((p) => p.status === "champion");
      return {
        season: s,
        champion: champ ? teams.find((t) => t.id === champ.teamId) ?? null : null,
        regularLeader: standings.some((r) => r.matchesPlayed > 0) ? standings[0]?.team ?? null : null,
        matchesPlayed: matches.filter((m) => m.status === "final").length,
      };
    }),
  );

  return (
    <>
      <PageHeader title="History" description="Every completed season, kept permanently: champions, standings and results." />
      {rows.length === 0 ? (
        <Card><EmptyState icon={<History className="size-5" />} title="No completed seasons yet">Seasons are archived here when they finish.</EmptyState></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ season, champion, regularLeader, matchesPlayed }) => (
            <Link key={season.id} href={`/history/${season.id}`} className="group">
              <Card className="h-full p-5 transition-colors group-hover:border-forest-600">
                <p className="text-xs uppercase tracking-[0.18em] text-gold-600">{formatMatchDate(season.startDate, { weekday: false, year: true })} – {formatMatchDate(season.endDate, { weekday: false, year: true })}</p>
                <p className="mt-1 font-display text-2xl text-forest-900">{season.name}</p>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5 text-muted"><Trophy className="size-4 text-gold-500" aria-hidden />Champion</dt>
                    <dd className="font-medium">{champion?.name ?? "Not recorded"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">Regular-season leader</dt>
                    <dd className="font-medium">{regularLeader?.name ?? "–"}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">Matches played</dt>
                    <dd className="tabular font-medium">{matchesPlayed}</dd>
                  </div>
                </dl>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

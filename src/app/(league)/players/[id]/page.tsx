import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Card, CardHeader, EmptyState, StatTile, TeamMark } from "@/components/ui";
import { getPlayerDetail } from "@/lib/data/league";
import { formatMatchDate, formatNumber } from "@/lib/league/dashboard";

export const metadata = { title: "Player" };

const SOURCE: Record<string, string> = { golf_canada: "Golf Canada", commissioner: "Commissioner", other: "Other" };
const hcp = (n: number | null) => (n === null ? "–" : n < 0 ? `+${Math.abs(n).toFixed(1)}` : n.toFixed(1));

export default async function PlayerPage({ params }: PageProps<"/players/[id]">) {
  const { id } = await params;
  const p = await getPlayerDetail(id);
  if (!p) notFound();
  const current = p.seasons[0];

  return (
    <div className="space-y-5">
      <Link href="/players" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
        <ChevronLeft className="size-4" aria-hidden />All players
      </Link>
      <section className="flex items-center gap-4 rounded-2xl bg-forest-900 px-5 py-6 text-white sm:px-8">
        <span className="flex size-16 shrink-0 items-center justify-center rounded-full border border-gold-500/60 font-display text-2xl text-gold-500">{p.firstName[0]}{p.lastName[0]}</span>
        <div className="min-w-0">
          <h1 className="font-display text-3xl">{p.firstName} {p.lastName}</h1>
          {p.team ? (
            <Link href={`/standings#${p.team.slug}`} className="mt-1 inline-flex items-center gap-2 text-sm text-forest-100/80 hover:text-white">
              <TeamMark name={p.team.name} size="sm" />{p.team.name}
            </Link>
          ) : (
            <p className="mt-1 text-sm text-forest-100/70">Not on a team this season</p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Handicap index" value={hcp(p.currentHandicapIndex)} hint={p.previousHandicapIndex !== null ? `Previously ${hcp(p.previousHandicapIndex)}` : undefined} />
        <StatTile label="Rounds" value={current?.roundsPlayed ?? 0} hint={current?.seasonName} />
        <StatTile label="Record" value={current ? `${current.wins}-${current.losses}-${current.ties}` : "0-0-0"} hint="W-L-H" />
        <StatTile label="Low round" value={current?.lowestScore ?? "–"} hint="Team scramble, 9 holes" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Season by season" />
          {p.seasons.length === 0 ? (
            <EmptyState title="No rounds yet">Statistics build up as matches are finalized.</EmptyState>
          ) : (
            <table className="tabular w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                  <th className="py-2 pl-4 font-semibold sm:pl-5">Season</th>
                  <th className="px-2 py-2 text-center font-semibold">Rds</th>
                  <th className="px-2 py-2 text-center font-semibold">Avg</th>
                  <th className="px-2 py-2 text-center font-semibold">Birdies</th>
                  <th className="py-2 pr-4 text-right font-semibold sm:pr-5">W-L-H</th>
                </tr>
              </thead>
              <tbody>
                {p.seasons.map((s) => (
                  <tr key={s.seasonId} className="border-b border-line last:border-0">
                    <td className="py-2.5 pl-4 font-medium sm:pl-5">{s.seasonName}</td>
                    <td className="px-2 py-2.5 text-center">{s.roundsPlayed}</td>
                    <td className="px-2 py-2.5 text-center">{s.averageScore != null ? formatNumber(s.averageScore) : "–"}</td>
                    <td className="px-2 py-2.5 text-center">{s.birdies}</td>
                    <td className="py-2.5 pr-4 text-right sm:pr-5">{s.wins}-{s.losses}-{s.ties}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card>
          <CardHeader title="Handicap history" />
          {p.handicapHistory.length === 0 ? (
            <EmptyState title="No handicap recorded">The commissioner records each index with its source and effective date.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {p.handicapHistory.map((h) => (
                <li key={h.effectiveDate} className="flex items-center justify-between px-4 py-2.5 text-sm sm:px-5">
                  <span>
                    <span className="block font-medium">{formatMatchDate(h.effectiveDate, { year: true })}</span>
                    <span className="block text-xs text-muted">{SOURCE[h.source]}{h.reference ? ` · ${h.reference}` : ""}</span>
                  </span>
                  <span className="tabular font-display text-xl text-forest-900">{hcp(h.index)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

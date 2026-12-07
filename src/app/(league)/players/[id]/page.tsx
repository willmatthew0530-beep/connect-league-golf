import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { StatLineTable } from "@/components/stats";
import { Avatar, Card, CardHeader, EmptyState, formatHandicap, StatTile, TeamMark } from "@/components/ui";
import { getPlayerProfile } from "@/lib/data/league";
import { formatMatchDate, formatNumber } from "@/lib/league/dashboard";
import { EMPTY_LINE } from "@/lib/league/stats";

export const metadata = { title: "Player" };

const SOURCE: Record<string, string> = { golf_canada: "Golf Canada", commissioner: "Commissioner", other: "Other" };

export default async function PlayerPage({ params }: PageProps<"/players/[id]">) {
  const { id } = await params;
  const p = await getPlayerProfile(id);
  if (!p) notFound();
  const current = p.seasons[0];
  const line = current?.line ?? EMPTY_LINE;

  return (
    <div className="space-y-5">
      <Link href="/players" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
        <ChevronLeft className="size-4" aria-hidden />All players
      </Link>

      <section className="flex items-center gap-5 rounded-2xl bg-forest-900 px-5 py-6 text-white sm:px-8">
        <Avatar name={p} url={p.photoUrl} size="xl" />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-500">{p.isActive ? "Player" : "Former player"}</p>
          <h1 className="font-display text-3xl sm:text-4xl">{p.firstName} {p.lastName}</h1>
          {p.team ? (
            <Link href={`/teams/${p.team.id}`} className="mt-2 inline-flex min-h-9 items-center gap-2 text-sm text-forest-100/85 hover:text-white">
              <TeamMark name={p.team.name} size="sm" />{p.team.name}
            </Link>
          ) : (
            <p className="mt-1 text-sm text-forest-100/70">Not on a team this season</p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Handicap index" value={formatHandicap(p.currentHandicapIndex)} hint={p.previousHandicapIndex !== null ? `Previously ${formatHandicap(p.previousHandicapIndex)}` : "As recorded by the commissioner"} />
        <StatTile label="Record" value={`${line.wins}-${line.losses}-${line.ties}`} hint={`${line.matchesPlayed} matches · W-L-T`} />
        <StatTile label="9-hole average" value={line.averageScore === null ? "–" : formatNumber(line.averageScore)} hint={`Low ${line.lowestScore ?? "–"}`} />
        <StatTile label="Birdies · Pars" value={`${line.birdies} · ${line.pars}`} hint={current?.seasonName ?? "This season"} />
      </div>

      <Card>
        <CardHeader title="Season and career statistics" />
        {p.seasons.length === 0 ? (
          <EmptyState title="No seasons yet">Statistics start with this player&apos;s first match.</EmptyState>
        ) : (
          <StatLineTable
            rows={[
              ...p.seasons.map((s) => ({
                key: s.seasonId,
                label: <span>{s.seasonName}<Link href={`/teams/${s.team.id}`} className="block text-xs font-normal text-muted hover:text-forest-700">{s.team.name}</Link></span>,
                line: s.line,
              })),
              { key: "career", label: "Career", line: p.career, emphasis: true },
            ]}
          />
        )}
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
          Scramble scores are team scores, so these are the team&apos;s results in the matches this player played. Averages use complete 9-hole cards only.
        </p>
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
                <span className="tabular font-display text-xl text-forest-900">{formatHandicap(h.index)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

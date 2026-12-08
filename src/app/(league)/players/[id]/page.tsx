import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, ChevronLeft, Medal, Trophy } from "lucide-react";
import { IndividualLineTable, StatLineTable } from "@/components/stats";
import { Avatar, Card, CardHeader, EmptyState, formatHandicap, StatTile, TeamMark } from "@/components/ui";
import { getPlayerHonours } from "@/lib/data/history";
import { getPlayerProfile } from "@/lib/data/league";
import { formatMatchDate, formatNumber } from "@/lib/league/dashboard";
import { EMPTY_LINE } from "@/lib/league/stats";

export const metadata = { title: "Player" };

const SOURCE: Record<string, string> = { golf_canada: "Golf Canada", commissioner: "Commissioner", other: "Other" };

export default async function PlayerPage({ params }: PageProps<"/players/[id]">) {
  const { id } = await params;
  const p = await getPlayerProfile(id);
  if (!p) notFound();
  const honours = await getPlayerHonours(id);
  const hasHonours = honours.titles.length + honours.awards.length + honours.weekly.length > 0;
  const current = p.seasons[0];
  const line = current?.line ?? EMPTY_LINE;
  const ind = p.individual.career;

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
        <StatTile label="Team record" value={`${line.wins}-${line.losses}-${line.ties}`} hint={`${current?.seasonName ?? "This season"} · scramble`} />
        <StatTile label="Individual average" value={ind.averageGross === null ? "–" : formatNumber(ind.averageGross)} hint={ind.rounds ? `${ind.rounds} rounds · own ball, 9 holes` : "No individual scores yet"} />
        <StatTile label="Individual low" value={ind.lowGross ?? "–"} hint={ind.averageNet !== null ? `Avg net ${formatNumber(ind.averageNet)}` : "9-hole gross"} />
      </div>

      {hasHonours && (
        <Card>
          <CardHeader title="Honours" icon={<Award className="size-4" />} href="/history/awards" linkLabel="All awards" />
          <ul className="divide-y divide-line">
            {honours.titles.map((t) => (
              <li key={`t-${t.seasonId}`} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Trophy className="size-5 shrink-0 text-gold-500" aria-hidden />
                <span className="flex-1 font-semibold text-forest-900">League champion</span>
                <Link href={`/history/${t.seasonId}`} className="text-sm text-muted hover:underline">{t.seasonName}</Link>
              </li>
            ))}
            {honours.awards.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Award className="size-5 shrink-0 text-gold-600" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{a.awardName}{a.subject === "team" ? ` (with ${a.winnerName})` : ""}</span>
                  {a.citation && <span className="block text-xs text-muted">{a.citation}</span>}
                </span>
                <Link href={`/history/${a.seasonId}`} className="text-sm text-muted hover:underline">{a.seasonName}</Link>
              </li>
            ))}
            {honours.weekly.length > 0 && (
              <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Medal className="size-5 shrink-0 text-forest-700" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">Player of the Week × {honours.weekly.length}</span>
                  <span className="block text-xs text-muted">{honours.weekly.map((w) => `${w.label}, ${w.seasonName}`).join(" · ")}</span>
                </span>
              </li>
            )}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="Team scramble results" />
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
          These are team results: in a 2-player scramble every score belongs to the team, so both partners share them. They are never counted as this player&apos;s own scores. Averages use complete 9-hole cards only.
        </p>
      </Card>

      <Card>
        <CardHeader title="Individual scoring" href={`/stats?player=${p.id}`} linkLabel="More stats" />
        {p.individual.rounds.length === 0 ? (
          <EmptyState title="No individual scores yet">Individual statistics come only from {p.firstName}&apos;s own 9-hole scores, entered by the commissioner. Scramble scores are never used.</EmptyState>
        ) : (
          <>
            <IndividualLineTable
              rows={[
                ...p.individual.seasons.map((s) => ({ key: s.seasonId, label: s.seasonName, line: s.line })),
                { key: "career", label: "Career", line: p.individual.career, emphasis: true },
              ]}
            />
            <ul className="divide-y divide-line border-t border-line">
              {p.individual.rounds.slice(0, 5).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  <span className="min-w-0">
                    <span className="block font-medium">{formatMatchDate(r.date, { year: true })}</span>
                    <span className="block truncate text-xs text-muted">{r.courseName} · {r.startHole === 1 ? "Front 9" : r.startHole === 10 ? "Back 9" : `From hole ${r.startHole}`}</span>
                  </span>
                  <span className="tabular text-right">
                    <span className="block font-display text-xl text-forest-900">{r.gross}</span>
                    {r.net !== null && <span className="block text-xs text-muted">net {r.net}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">Birdies and pars count only from rounds entered hole by hole.</p>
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

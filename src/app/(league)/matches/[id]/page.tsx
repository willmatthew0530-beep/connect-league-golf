import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Clock, MapPin, Pencil } from "lucide-react";
import { nineLabel } from "@/components/league";
import { Card, CardHeader, formatHandicap, StatusBadge, TeamMark } from "@/components/ui";
import { getCourses, getMatchDetail, getPlayers, getSeasonData, getViewer } from "@/lib/data/league";
import { formatMatchDate, formatTeeTime, teamPlayersLabel } from "@/lib/league/dashboard";

export const metadata = { title: "Match" };

export default async function MatchPage({ params }: PageProps<"/matches/[id]">) {
  const { id } = await params;
  const match = await getMatchDetail(id);
  if (!match) notFound();
  const [{ teams }, viewer, players, courses] = await Promise.all([getSeasonData(match.seasonId), getViewer(), getPlayers(), getCourses()]);
  const tee = courses.flatMap((c) => c.tees).find((t) => t.id === match.teeId) ?? null;
  const combined = (teamId: string) => {
    const idx = (teams.find((t) => t.id === teamId)?.players ?? []).map((p) => players.find((x) => x.id === p.id)?.currentHandicapIndex ?? null);
    return idx.length === 2 && idx.every((v) => v !== null) ? Math.round(((idx[0] as number) + (idx[1] as number)) * 10) / 10 : null;
  };
  const teamA = teams.find((t) => t.id === match.teamA.id);
  const teamB = teams.find((t) => t.id === match.teamB.id);
  const final = match.status === "final";
  const usesStrokes = match.teamAStrokes > 0 || match.teamBStrokes > 0;
  const holesA = match.holes.filter((h) => h.winner === "team_a").length;
  const holesB = match.holes.filter((h) => h.winner === "team_b").length;
  const played = match.holes.filter((h) => h.winner !== null).length;
  const totalA = match.holes.reduce((s, h) => s + (h.teamAGross ?? 0), 0);
  const totalB = match.holes.reduce((s, h) => s + (h.teamBGross ?? 0), 0);
  const parTotal = match.holes.every((h) => h.par !== null) ? match.holes.reduce((s, h) => s + (h.par ?? 0), 0) : null;
  const inMatch = Boolean(viewer?.playerId && [teamA, teamB].some((t) => t?.players.some((p) => p.id === viewer.playerId)));

  const status = played === 0
    ? "Not started"
    : holesA === holesB
      ? `All square after ${played}`
      : `${holesA > holesB ? match.teamA.name : match.teamB.name} ${Math.abs(holesA - holesB)} up after ${played}`;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/matches" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
          <ChevronLeft className="size-4" aria-hidden />All matches
        </Link>
        {viewer?.isAdmin && (
          <Link href={`/admin/matches/${match.id}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-forest-900">
            <Pencil className="size-4" aria-hidden />Edit match
          </Link>
        )}
      </div>

      <section className="rounded-2xl bg-forest-900 px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-forest-100/70">
          <span className="font-semibold uppercase tracking-[0.18em] text-gold-500">
            {match.stage === "playoff" ? `Playoff round ${match.playoffRound}` : `Round ${match.weekNumber}`}
          </span>
          <StatusBadge status={match.status} />
        </div>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          {[{ t: match.teamA, full: teamA, holes: holesA }, null, { t: match.teamB, full: teamB, holes: holesB }].map((side) =>
            side === null ? (
              <div key="vs" className="tabular font-display text-3xl text-gold-500 sm:text-4xl">
                {played > 0 ? `${holesA}–${holesB}` : "vs"}
              </div>
            ) : (
              <div key={side.t.id} className="flex flex-col items-center gap-2">
                <TeamMark name={side.t.name} size="lg" />
                <span className={`font-display text-lg sm:text-xl ${final && match.winnerTeamId === side.t.id ? "text-gold-500" : ""}`}>{side.t.name}</span>
                {side.full && <span className="text-xs text-forest-100/60">{teamPlayersLabel(side.full)}</span>}
              </div>
            ),
          )}
        </div>
        <p className="mt-4 text-center text-sm font-medium">{final && match.margin ? `Final: ${match.margin}` : status}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-forest-100/70">
          <span>{formatMatchDate(match.date, { weekday: true, year: true })}</span>
          <span className="flex items-center gap-1"><MapPin className="size-4" aria-hidden />{match.courseName} · {nineLabel(match)}</span>
          {match.teeTime && <span className="flex items-center gap-1"><Clock className="size-4" aria-hidden />{formatTeeTime(match.teeTime)}</span>}
        </div>
      </section>

      <Card>
        <CardHeader title="Scorecard" />
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-[560px] text-center text-sm">
            <thead>
              <tr className="bg-forest-50 text-[11px] uppercase tracking-wider text-muted">
                <th scope="col" className="sticky left-0 bg-forest-50 px-3 py-2 text-left font-semibold">Hole</th>
                {match.holes.map((h) => <th key={h.sequence} scope="col" className="px-1.5 py-2 font-semibold text-forest-900">{h.courseHoleNumber}</th>)}
                <th scope="col" className="px-3 py-2 font-semibold">Tot</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line text-xs text-muted">
                <th scope="row" className="sticky left-0 bg-white px-3 py-1.5 text-left font-medium">Par</th>
                {match.holes.map((h) => <td key={h.sequence} className="px-1.5 py-1.5">{h.par ?? "–"}</td>)}
                <td className="px-3 py-1.5">{parTotal ?? "–"}</td>
              </tr>
              {[
                { name: match.teamA.name, key: "A" as const, total: totalA },
                { name: match.teamB.name, key: "B" as const, total: totalB },
              ].map((row) => (
                <tr key={row.key} className="border-b border-line last:border-0">
                  <th scope="row" className="sticky left-0 max-w-32 truncate bg-white px-3 py-2.5 text-left font-medium text-ink">{row.name}</th>
                  {match.holes.map((h) => {
                    const gross = row.key === "A" ? h.teamAGross : h.teamBGross;
                    const won = h.winner === (row.key === "A" ? "team_a" : "team_b");
                    const net = row.key === "A" ? h.teamANet : h.teamBNet;
                    return (
                      <td key={h.sequence} className="px-1 py-2">
                        <span className={`inline-flex size-8 items-center justify-center rounded-full ${won ? "bg-forest-900 font-semibold text-white" : h.winner === "halved" ? "bg-forest-50" : ""}`}>
                          {gross ?? <span className="text-line">·</span>}
                        </span>
                        {usesStrokes && gross !== null && net !== gross && <span className="block text-[10px] text-muted">net {net}</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 font-semibold text-forest-900">{row.total || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
          <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full bg-forest-900" />Hole won</span>
          <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full bg-forest-50 ring-1 ring-line" />Halved</span>
          {usesStrokes && <span>Strokes received: {match.teamA.name} {match.teamAStrokes}, {match.teamB.name} {match.teamBStrokes}</span>}
          {match.holes.some((h) => h.par === null) && <span>Par shows once the course scorecard is entered.</span>}
        </div>
      </Card>

      <Card>
        <CardHeader title="Match details" />
        <dl className="grid gap-x-6 gap-y-3 px-4 py-4 text-sm sm:grid-cols-2 sm:px-5">
          {[
            ["Course", match.courseName],
            ["Holes", `${nineLabel(match)} · start on ${match.startHole}, finish on ${match.finishHole}`],
            ["Tees", tee ? `${tee.name}${tee.courseRating !== null ? ` · rating ${tee.courseRating}` : ""}${tee.slopeRating !== null ? ` · slope ${tee.slopeRating}` : ""}` : "Not set"],
            ["Tee time", match.teeTime ? formatTeeTime(match.teeTime) : "To be confirmed"],
            [`${match.teamA.name} handicap`, `Combined index ${formatHandicap(combined(match.teamA.id))} · ${match.teamAStrokes} stroke${match.teamAStrokes === 1 ? "" : "s"} received`],
            [`${match.teamB.name} handicap`, `Combined index ${formatHandicap(combined(match.teamB.id))} · ${match.teamBStrokes} stroke${match.teamBStrokes === 1 ? "" : "s"} received`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted">{k}</dt>
              <dd className="mt-0.5 text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {inMatch && !final && (
        <p className="rounded-lg border border-gold-500/40 bg-gold-100/60 px-4 py-3 text-sm text-forest-900">
          You&apos;re playing in this match. Score entry from your phone is the next feature being built.
        </p>
      )}
    </div>
  );
}

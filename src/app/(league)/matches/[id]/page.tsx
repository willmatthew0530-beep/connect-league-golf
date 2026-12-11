import { SLOT_INFO, type Slot } from "@/lib/league/playoffs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Clock, MapPin, Pencil } from "lucide-react";
import { nineLabel, roundLabel } from "@/components/league";
import { Card, CardHeader, formatHandicap, StatusBadge, TeamMark } from "@/components/ui";
import { getCourses, getMatchDetail, getMatchEvents, getPlayers, getSeasonData, getSeasonRules, getViewer, isSampleData } from "@/lib/data/league";
import { formatMatchDate, formatTeeTime, leagueToday, matchPhase, teamPlayersLabel } from "@/lib/league/dashboard";
import { BeginMatch } from "./begin-match";
import { formatStatus, matchPosition } from "@/lib/league/match-play";
import { getLeaguePhotos, getMatchComments } from "@/lib/data/social";
import { MatchComments, MatchPhotos } from "@/components/match-social";
import { LiveScorecard } from "./live-scorecard";

export const metadata = { title: "Match" };

export default async function MatchPage({ params, searchParams }: PageProps<"/matches/[id]">) {
  const { id } = await params;
  const play = (await searchParams).play === "1";
  const match = await getMatchDetail(id);
  if (!match) notFound();
  const [{ teams }, viewer, players, courses, rules, events, comments, photos] = await Promise.all([
    getSeasonData(match.seasonId), getViewer(), getPlayers(), getCourses(), getSeasonRules(match.seasonId), getMatchEvents(id),
    getMatchComments(id), getLeaguePhotos(id, 24),
  ]);
  const tee = courses.flatMap((c) => c.tees).find((t) => t.id === match.teeId) ?? null;
  const combined = (teamId: string) => {
    const idx = (teams.find((t) => t.id === teamId)?.players ?? []).map((p) => players.find((x) => x.id === p.id)?.currentHandicapIndex ?? null);
    return idx.length === 2 && idx.every((v) => v !== null) ? Math.round(((idx[0] as number) + (idx[1] as number)) * 10) / 10 : null;
  };
  const teamA = teams.find((t) => t.id === match.teamA.id);
  const teamB = teams.find((t) => t.id === match.teamB.id);
  const final = match.status === "final";
  const position = matchPosition(match.holes.filter((h) => h.sequence <= 9).map((h) => h.winner));
  const holesA = position.holesWonA;
  const holesB = position.holesWonB;
  const played = position.played;
  const onA = Boolean(viewer?.playerId && teamA?.players.some((p) => p.id === viewer.playerId));
  const onB = Boolean(viewer?.playerId && teamB?.players.some((p) => p.id === viewer.playerId));
  const status = played === 0
    ? "Not started"
    : position.lead === 0
      ? `ALL SQUARE thru ${played}`
      : `${position.lead > 0 ? match.teamA.name : match.teamB.name} ${formatStatus(Math.abs(position.lead))} thru ${played}`;
  const snap = match.handicapSnapshot;
  const sideName = (side: string | null) => (side === "team_a" ? match.teamA.name : side === "team_b" ? match.teamB.name : "");
  const eventText = (e: (typeof events)[number]) => {
    const d = e.details ?? {};
    switch (e.kind) {
      case "confirmed": return `${sideName(e.side)} confirmed the scorecard`;
      case "confirmation_cleared": return `A score changed on hole ${d.hole}, so confirmations were cleared`;
      case "finalized": return `Result made official (${d.team_a_holes}–${d.team_b_holes}, ${d.halved} halved)`;
      case "reopened": return `Reopened by an admin: ${e.reason}`;
      case "score_corrected": return `${sideName(e.side)} score on hole ${d.hole} corrected from ${d.old} to ${d.new}`;
      case "strokes_set": return `Strokes set: ${match.teamA.name} ${d.team_a}, ${match.teamB.name} ${d.team_b}`;
      case "playoff_hole_added": return `All square: sudden-death hole added (hole ${d.hole})`;
      default: return e.kind;
    }
  };

  // On a phone, someone keeping score wants the hole in view straight away,
  // so the header drops the logos and player names until the match is final.
  const today = leagueToday();
  const anyScore = match.holes.some((h) => h.teamAGross !== null || h.teamBGross !== null);
  const phase = matchPhase(match, today, anyScore ? 1 : 0);
  const participant = onA || onB;
  const isAdmin = Boolean(viewer?.isAdmin);
  // The scorecard shows once a match is under way or final. Before that, the
  // players see a Begin match button on match day; after they tap it, the
  // scorecard opens. The commissioner can open it any day.
  const canBegin = (participant && phase === "ready") || (isAdmin && (phase === "ready" || phase === "upcoming"));
  const showCard = phase === "live" || phase === "final" || (play && canBegin);
  const scoring = showCard && Boolean(isAdmin || participant) && (match.status === "scheduled" || match.status === "in_progress" || match.status === "submitted");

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

      <section className={`rounded-2xl bg-forest-900 px-5 text-white sm:px-8 sm:py-6 ${scoring ? "py-4" : "py-6"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-forest-100/70">
          <span className="font-semibold uppercase tracking-[0.18em] text-gold-500">
            {roundLabel(match)}
          </span>
          <StatusBadge status={match.status} />
        </div>
        <div className={`grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center sm:mt-5 ${scoring ? "mt-3" : "mt-5"}`}>
          {[{ t: match.teamA, full: teamA, holes: holesA }, null, { t: match.teamB, full: teamB, holes: holesB }].map((side) =>
            side === null ? (
              <div key="vs" className="tabular font-display text-3xl text-gold-500 sm:text-4xl">
                {played > 0 ? `${holesA}–${holesB}` : "vs"}
              </div>
            ) : (
              <div key={side.t.id} className="flex flex-col items-center gap-2">
                <span className={scoring ? "hidden sm:contents" : "contents"}><TeamMark name={side.t.name} size="lg" /></span>
                <span className={`font-display text-lg sm:text-xl ${final && match.winnerTeamId === side.t.id ? "text-gold-500" : ""}`}>{side.t.name}</span>
                {side.full && <span className={`text-xs text-forest-100/60 ${scoring ? "hidden sm:inline" : ""}`}>{teamPlayersLabel(side.full)}</span>}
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

      {!showCard && (
        <BeginMatch
          matchId={match.id}
          phase={phase}
          dateLabel={formatMatchDate(match.date, { weekday: true })}
          participant={participant}
          isAdmin={isAdmin}
          opponent={onA ? match.teamB.name : onB ? match.teamA.name : null}
        />
      )}

      {showCard && <LiveScorecard
        matchId={match.id}
        status={match.status}
        nameA={match.teamA.name}
        nameB={match.teamB.name}
        holes={match.holes.map((h) => ({ sequence: h.sequence, courseHoleNumber: h.courseHoleNumber, par: h.par, strokeIndex: h.strokeIndex, grossA: h.teamAGross, grossB: h.teamBGross }))}
        strokesA={match.strokesA}
        strokesB={match.strokesB}
        canEditA={Boolean(viewer?.isAdmin || onA)}
        canEditB={Boolean(viewer?.isAdmin || onB)}
        isAdmin={Boolean(viewer?.isAdmin)}
        viewerSide={onA ? "team_a" : onB ? "team_b" : null}
        confirmedA={match.teamAConfirmedAt !== null}
        confirmedB={match.teamBConfirmedAt !== null}
        requireConfirmation={rules.requireConfirmation}
        live={!isSampleData()}
        playoff={match.stage === "playoff"}
      />}

      <Card>
        <CardHeader title="Match details" />
        <dl className="grid gap-x-6 gap-y-3 px-4 py-4 text-sm sm:grid-cols-2 sm:px-5">
          {[
            ["Course", match.courseName],
            ["Holes", `${nineLabel(match)} · start on ${match.startHole}, finish on ${match.finishHole}`],
            ["Tees", tee ? `${tee.name}${tee.courseRating !== null ? ` · rating ${tee.courseRating}` : ""}${tee.slopeRating !== null ? ` · slope ${tee.slopeRating}` : ""}` : "Not set"],
            ["Tee time", match.teeTime ? formatTeeTime(match.teeTime) : "To be confirmed"],
            ...(match.stage === "playoff" ? [["Playoff", `${match.bracketSlot ? SLOT_INFO[match.bracketSlot as Slot]?.label ?? "Playoff match" : "Playoff match"} · ${match.teamA.name} is the higher seed (home). Seeds give no strokes; handicaps follow the league's normal rules.`]] : []),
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

      {snap && (
        <Card>
          <CardHeader title="How the strokes were worked out" />
          <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
            <p className="text-muted">
              {snap.tee.name} tees, {snap.tee.nine} nine: Course Rating {snap.tee.courseRating}, Slope {snap.tee.slopeRating}, par {snap.tee.par}.
              Team handicap = {snap.allowances.low}% of the lower Course Handicap + {snap.allowances.high}% of the higher.
              {snap.strokesMethod === "difference" ? " The higher team receives the difference." : " Each team receives its full team handicap."}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {snap.teams.map((t) => (
                <div key={t.side} className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-xs">
                    <caption className="px-3 pt-2 text-left text-sm font-semibold text-forest-900">{sideName(t.side)}</caption>
                    <thead className="text-muted">
                      <tr><th scope="col" className="px-3 py-1 text-left font-medium">Player</th><th scope="col" className="px-2 py-1 text-right font-medium">Index</th><th scope="col" className="px-2 py-1 text-right font-medium">Course hcp (9)</th><th scope="col" className="px-3 py-1 text-right font-medium">Share</th></tr>
                    </thead>
                    <tbody>
                      {t.players.map((pl) => (
                        <tr key={pl.playerId} className="border-t border-line">
                          <td className="px-3 py-1.5">{pl.name}</td>
                          <td className="tabular px-2 py-1.5 text-right">{formatHandicap(pl.index)}</td>
                          <td className="tabular px-2 py-1.5 text-right">{pl.courseHandicap.toFixed(1)}</td>
                          <td className="tabular px-3 py-1.5 text-right">{pl.allowance}% = {pl.contribution.toFixed(2)}</td>
                        </tr>
                      ))}
                      <tr className="border-t border-line font-semibold text-forest-900">
                        <td className="px-3 py-1.5" colSpan={3}>Team scramble handicap</td>
                        <td className="tabular px-3 py-1.5 text-right">{t.unrounded.toFixed(2)} → {t.teamHandicap}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
            <p className="font-medium text-ink">Strokes received: {match.teamA.name} {snap.strokes.a}, {match.teamB.name} {snap.strokes.b}</p>
          </div>
        </Card>
      )}

      {events.length > 0 && (
        <Card>
          <CardHeader title="Scorecard history" />
          <ol className="divide-y divide-line text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 sm:px-5">
                <span className="text-ink">{eventText(e)}</span>
                <span className="text-xs text-muted">
                  {new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" }).format(new Date(e.at))}
                  {e.actorName ? ` · ${e.actorName}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <MatchPhotos matchId={match.id} photos={photos} canPost={Boolean(viewer)} />
      <MatchComments matchId={match.id} comments={comments} canPost={Boolean(viewer)} />
    </div>
  );
}

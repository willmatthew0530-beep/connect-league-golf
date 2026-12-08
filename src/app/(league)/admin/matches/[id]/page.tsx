import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, CalendarClock, Lock, PauseCircle, Pencil, Scale, Trash2 } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { nineLabel } from "@/components/league";
import { MatchFields } from "@/components/match-fields";
import { Card, CardHeader, formatHandicap, PageHeader, StatusBadge } from "@/components/ui";
import { calculateMatchStrokes } from "@/lib/admin/handicap-actions";
import { cancelMatch, deleteMatch, postponeMatch, rescheduleMatch, updateMatch } from "@/lib/admin/schedule-actions";
import { getAdminSchedule, getMatchDetail, getPlayers, getSeasonRules } from "@/lib/data/league";
import { formatMatchDate, formatTeeTime } from "@/lib/league/dashboard";

export const metadata = { title: "Edit match" };

export default async function AdminMatchPage({ params }: PageProps<"/admin/matches/[id]">) {
  const { id } = await params;
  const match = await getMatchDetail(id);
  if (!match) notFound();
  const [schedule, players, rules] = await Promise.all([getAdminSchedule(match.seasonId), getPlayers(), getSeasonRules(match.seasonId)]);
  if (!schedule) notFound();
  const { season, teams, courses } = schedule;
  const hasScores = match.holes.some((h) => h.teamAGross !== null || h.teamBGross !== null);
  const final = match.status === "final";
  const beforeStart = season.status === "draft" || season.status === "scheduled";
  const hidden = { id: match.id };
  const sides = [match.teamA, match.teamB].map((ref) => {
    const team = teams.find((t) => t.id === ref.id);
    const ps = (team?.players ?? []).map((p) => players.find((x) => x.id === p.id)).filter((p) => p !== undefined);
    const idx = ps.map((p) => p.currentHandicapIndex);
    return { ref, players: ps, combined: idx.length === 2 && idx.every((v) => v !== null) ? Math.round(((idx[0] as number) + (idx[1] as number)) * 10) / 10 : null };
  });

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}/schedule`}>Schedule</BackLink>
      <PageHeader
        eyebrow={`Round ${match.weekNumber} · ${season.name}`}
        title={`${match.teamA.name} vs ${match.teamB.name}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge status={match.status} />
            <span>{formatMatchDate(match.date, { weekday: true, year: true })}{match.teeTime ? ` · ${formatTeeTime(match.teeTime)}` : ""} · {match.courseName} · {nineLabel(match)}</span>
            <Link href={`/matches/${match.id}`} className="font-medium text-forest-700 hover:underline">Scorecard</Link>
          </span>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Match details" icon={<Pencil className="size-4" />} />
            <div className="px-4 py-4 sm:px-5">
              {final ? (
                <p className="flex items-start gap-2 text-sm text-muted">
                  <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  This match is final, so its teams, date, course and result are part of league history and can&apos;t be changed here.
                </p>
              ) : (
                <ActionForm action={updateMatch} hidden={hidden} submitLabel="Save match">
                  {hasScores && <p className="text-sm text-muted"><Lock className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />Scores have been entered, so the teams, course and holes are locked.</p>}
                  <MatchFields
                    teams={teams}
                    courses={courses}
                    lockTeams={hasScores || match.stage === "playoff"}
                    lockHoles={hasScores}
                    d={{ weekNumber: match.weekNumber, teamAId: match.teamA.id, teamBId: match.teamB.id, courseId: match.courseId, startHole: match.startHole, date: match.date, teeTime: match.teeTime, teeId: match.teeId }}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={`${match.teamA.name} strokes`} name="team_a_strokes" type="number" defaultValue={String(match.teamAStrokes)} hint="Handicap strokes received (0 for gross)." />
                    <Field label={`${match.teamB.name} strokes`} name="team_b_strokes" type="number" defaultValue={String(match.teamBStrokes)} />
                  </div>
                </ActionForm>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Handicap information" icon={<Scale className="size-4" />} />
            <div className="grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5">
              {sides.map((s, i) => (
                <div key={s.ref.id} className="rounded-lg border border-line p-3 text-sm">
                  <p className="font-semibold text-forest-900">{s.ref.name}</p>
                  <ul className="mt-1 space-y-0.5 text-muted">
                    {s.players.map((p) => <li key={p.id} className="flex justify-between"><span>{p.firstName} {p.lastName}</span><span className="tabular">{formatHandicap(p.currentHandicapIndex)}</span></li>)}
                  </ul>
                  <p className="mt-2 flex justify-between border-t border-line pt-2"><span>Combined index</span><span className="tabular font-medium text-ink">{formatHandicap(s.combined)}</span></p>
                  <p className="flex justify-between"><span>Strokes received</span><span className="tabular font-medium text-ink">{i === 0 ? match.teamAStrokes : match.teamBStrokes}</span></p>
                </div>
              ))}
              <div className="space-y-2 text-xs text-muted sm:col-span-2">
                <p>
                  {rules.handicap.mode === "calculated"
                    ? `Strokes come from each team's scramble handicap (${rules.handicap.lowAllowance}% low / ${rules.handicap.highAllowance}% high) and go on the hardest holes of the nine being played, by stroke index.`
                    : rules.handicap.mode === "manual"
                      ? "This season's strokes are entered by the commissioner in the form above."
                      : "This season is played gross (no strokes). Change it in the season's handicap settings."}
                </p>
                {match.handicapSnapshot && <p>Last calculated {new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" }).format(new Date(match.handicapSnapshot.calculatedAt))}. <Link href={`/matches/${match.id}`} className="font-medium text-forest-700 hover:underline">See the working</Link></p>}
                {rules.handicap.mode === "calculated" && !final && (
                  <ActionForm action={calculateMatchStrokes} hidden={hidden} submitLabel="Calculate strokes now" variant="gold" pendingLabel="Calculating…" />
                )}
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          {(match.status === "postponed" || match.status === "cancelled" || match.status === "scheduled") && (
            <Card>
              <CardHeader title={match.status === "cancelled" ? "Restore match" : "Reschedule"} icon={<CalendarClock className="size-4" />} />
              <div className="px-4 py-4 sm:px-5">
                <ActionForm action={rescheduleMatch} hidden={hidden} submitLabel={match.status === "cancelled" ? "Restore on this date" : "Reschedule"}>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="New date" name="match_date" type="date" defaultValue={match.date} required />
                    <Field label="Tee time" name="tee_time" type="time" defaultValue={match.teeTime?.slice(0, 5) ?? ""} />
                  </div>
                </ActionForm>
              </div>
            </Card>
          )}

          {!final && match.status !== "cancelled" && (
            <Card>
              <CardHeader title="Postpone or cancel" />
              <div className="space-y-4 px-4 py-4 text-sm sm:px-5">
                {(match.status === "scheduled" || match.status === "in_progress") && (
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 font-medium text-ink"><PauseCircle className="size-4" aria-hidden />Postpone</p>
                    <p className="text-muted">For weather or a course closure. Scores entered so far are kept; pick a new date when you know it.</p>
                    <ActionForm action={postponeMatch} hidden={hidden} submitLabel="Postpone match" variant="secondary" />
                  </div>
                )}
                {match.stage !== "playoff" && <div className="space-y-2">
                  <p className="flex items-center gap-1.5 font-medium text-ink"><Ban className="size-4" aria-hidden />Cancel</p>
                  <p className="text-muted">The match stays on the schedule marked cancelled and counts for nothing. It can be restored later.</p>
                  <ActionForm action={cancelMatch} hidden={hidden} submitLabel="Cancel match" variant="danger" confirm="Cancel this match?" />
                </div>}
                {match.stage === "playoff" && <p className="text-muted">Playoff matches can&apos;t be cancelled. Postpone or reschedule instead.</p>}
              </div>
            </Card>
          )}

          {beforeStart && !hasScores && !final && match.stage !== "playoff" && (
            <Card>
              <CardHeader title="Remove" icon={<Trash2 className="size-4" />} />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                <p className="text-muted">Unplayed matches can be deleted until the season starts. After that, cancel instead so the record stays.</p>
                <ActionForm action={deleteMatch} hidden={hidden} submitLabel="Remove match" variant="danger" typeToConfirm="DELETE" warning="Permanently removes this match from the schedule. To keep a record, cancel it instead." />
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

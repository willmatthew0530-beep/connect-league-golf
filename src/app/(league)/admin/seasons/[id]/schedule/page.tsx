import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CalendarDays, CheckCircle2, Pencil, Plus, Scale } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { BackLink, Notice } from "@/components/admin-nav";
import { nineLabel } from "@/components/league";
import { MatchFields } from "@/components/match-fields";
import { Card, CardHeader, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { addMatch } from "@/lib/admin/schedule-actions";
import { getAdminSchedule } from "@/lib/data/league";
import { formatMatchDate, formatTeeTime } from "@/lib/league/dashboard";
import { scheduleBalance, scheduleProblems } from "@/lib/league/schedule";
import type { MatchSummary } from "@/lib/league/types";
import { ScheduleGenerator } from "./schedule-generator";

export const metadata = { title: "Schedule" };

export default async function AdminSchedulePage({ params, searchParams }: PageProps<"/admin/seasons/[id]/schedule">) {
  const [{ id }, { removed }] = await Promise.all([params, searchParams]);
  const data = await getAdminSchedule(id);
  if (!data) notFound();
  const { season, teams, matches, courses } = data;
  const canGenerate = season.status === "draft" || season.status === "scheduled";
  const regular = matches.filter((m) => m.stage === "regular");
  const counted = regular.filter((m) => m.status !== "cancelled");
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const problems = scheduleProblems(
    teams.map((t) => t.id),
    counted.filter((m) => m.status !== "postponed").map((m) => ({ round: m.weekNumber, date: m.date, teamA: m.teamA.id, teamB: m.teamB.id })),
    (tid) => teamName.get(tid) ?? "A team",
  );
  const balance = scheduleBalance(teams.map((t) => t.id), counted.map((m) => ({ teamA: m.teamA.id, teamB: m.teamB.id, courseId: m.courseId })));
  const usedCourses = courses.filter((c) => counted.some((m) => m.courseId === c.id));
  const rounds = new Map<number, MatchSummary[]>();
  for (const m of regular) rounds.set(m.weekNumber, [...(rounds.get(m.weekNumber) ?? []), m]);
  const nextRound = Math.max(0, ...regular.map((m) => m.weekNumber)) + 1;
  const activeCourses = courses.filter((c) => c.isActive);

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title="Regular-season schedule"
        description={`${counted.length} matches over ${rounds.size} rounds. Every match can be edited, postponed or cancelled; final results are never changed by schedule edits.`}
        action={<Link href="/matches?layout=calendar" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-forest-900 hover:bg-forest-50"><CalendarDays className="size-4" aria-hidden />Season calendar</Link>}
      />
      {removed && <Notice>Match removed.</Notice>}

      {courses.length === 0 && (
        <Notice tone="warn">Add the Hidden Lake courses first. <Link href="/admin/courses" className="font-semibold underline">Go to courses</Link></Notice>
      )}
      {teams.length < 8 && (
        <Notice tone="warn">This season has {teams.length} of 4 teams. <Link href={`/admin/seasons/${season.id}`} className="font-semibold underline">Add teams</Link> before generating the schedule.</Notice>
      )}

      <div className="space-y-5">
        {canGenerate && courses.length > 0 && teams.length >= 2 && (
          <Card>
            <CardHeader title={regular.length ? "Regenerate the schedule" : "Generate the schedule"} icon={<CalendarDays className="size-4" />} />
            <div className="px-4 py-4 sm:px-5">
              {regular.length > 0 && <p className="mb-4 text-sm text-muted">Generating again replaces all unplayed regular-season matches. It isn&apos;t possible once any match has scores.</p>}
              <ScheduleGenerator
                seasonId={season.id}
                seasonStart={season.startDate}
                seasonEnd={season.endDate}
                teamCount={teams.length}
                courses={activeCourses.map((c) => ({ id: c.id, name: c.name, ready: c.holes.length === 18 }))}
                existingMatches={regular.length}
              />
            </div>
          </Card>
        )}

        {regular.length > 0 && (
          <Card>
            <CardHeader title="Balance check" icon={<Scale className="size-4" />} />
            <div className="px-4 py-3 sm:px-5">
              {problems.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-win"><CheckCircle2 className="size-4" aria-hidden />Balanced: every team has the same number of matches and no team is double-booked.</p>
              ) : (
                <ul className="space-y-1 text-sm text-loss">
                  {problems.map((p) => <li key={p} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{p}</li>)}
                </ul>
              )}
            </div>
            <div className="overflow-x-auto border-t border-line">
              <table className="w-full text-sm">
                <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 text-left font-medium sm:px-5">Team</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Matches</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Opponents</th>
                    {usedCourses.map((c) => <th key={c.id} scope="col" className="px-3 py-2 text-right font-medium">{c.name}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {balance.map((b) => {
                    const meetings = [...b.opponents.values()];
                    return (
                      <tr key={b.teamId}>
                        <th scope="row" className="px-4 py-2 text-left font-medium text-ink sm:px-5">{teamName.get(b.teamId)}</th>
                        <td className="tabular px-3 py-2 text-right">{b.matches}</td>
                        <td className="tabular px-3 py-2 text-right">
                          {b.opponents.size} of {teams.length - 1}
                          {meetings.length > 0 && Math.max(...meetings) > 1 && <span className="text-muted"> (×{Math.min(...meetings)}–{Math.max(...meetings)})</span>}
                        </td>
                        {usedCourses.map((c) => <td key={c.id} className="tabular px-3 py-2 text-right">{b.courses.get(c.id) ?? 0}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <Card>
          <CardHeader title="Matches by round" />
          {regular.length === 0 ? (
            <EmptyState icon={<CalendarDays className="size-5" />} title="No matches yet">Generate the schedule above, or add matches one at a time.</EmptyState>
          ) : (
            <div className="divide-y divide-line">
              {[...rounds.entries()].sort((a, b) => a[0] - b[0]).map(([round, ms]) => (
                <section key={round} className="px-4 py-4 sm:px-5">
                  <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900">
                    Round {round}
                    <span className="text-xs font-normal normal-case tracking-normal text-muted">{formatMatchDate(ms[0].date, { weekday: true, year: false })}</span>
                  </h3>
                  <ul className="space-y-2">
                    {ms.map((m) => (
                      <li key={m.id}>
                        <Link href={`/admin/matches/${m.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2.5 hover:border-forest-600">
                          <span className="tabular w-16 text-sm font-semibold text-forest-900">{m.teeTime ? formatTeeTime(m.teeTime) : "TBD"}</span>
                          <span className={`min-w-0 flex-1 text-sm ${m.status === "cancelled" ? "text-muted line-through" : "text-ink"}`}>
                            <span className="font-medium">{m.teamA.name}</span> <span className="text-muted">vs</span> <span className="font-medium">{m.teamB.name}</span>
                            <span className="block text-xs text-muted">{m.date !== ms[0].date ? `${formatMatchDate(m.date, { weekday: true })} · ` : ""}{m.courseName} · {nineLabel(m)}</span>
                          </span>
                          <StatusBadge status={m.status} />
                          <Pencil className="size-4 text-muted" aria-label="Edit" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        {courses.length > 0 && teams.length >= 2 && season.status !== "completed" && (
          <Card>
            <CardHeader title="Add a single match" icon={<Plus className="size-4" />} />
            <div className="px-4 py-4 sm:px-5">
              <ActionForm action={addMatch} hidden={{ season_id: season.id }} submitLabel="Add match" resetOnSuccess>
                <MatchFields teams={teams} courses={activeCourses} d={{ weekNumber: nextRound, date: season.startDate, teeTime: "17:00" }} />
              </ActionForm>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}

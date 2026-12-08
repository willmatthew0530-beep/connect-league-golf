import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CalendarDays, Calculator, History, ListOrdered, Lock, Network, RotateCcw } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { Card, CardHeader, PageHeader, StatusBadge } from "@/components/ui";
import { calculateSeasonStrokes } from "@/lib/admin/handicap-actions";
import { confirmBracket, reopenSeeds } from "@/lib/admin/playoff-actions";
import { getBracket, getCourses, getSeasonData, getSeasonRules } from "@/lib/data/league";
import { formatMatchDate, formatTeeTime, signed } from "@/lib/league/dashboard";
import { decidedByLabel } from "@/lib/league/standings";
import { QUARTERFINALS, SLOT_INFO, SLOTS, schedulingOrder, type Slot } from "@/lib/league/playoffs";
import type { MatchStatus } from "@/lib/league/types";

export const metadata = { title: "Playoffs" };

function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export default async function AdminPlayoffsPage({ params }: PageProps<"/admin/seasons/[id]/playoffs">) {
  const { id } = await params;
  const data = await getBracket(id);
  if (!data) notFound();
  const [{ standings, matches }, courses, rules] = await Promise.all([getSeasonData(id), getCourses(), getSeasonRules(id)]);
  const season = data.season;
  const confirmed = data.state === "confirmed";

  // Defaults for the schedule form: weekly after the last regular-season match, the league's usual tee times.
  const base = matches.filter((m) => m.stage === "regular" && m.status !== "cancelled").map((m) => m.date).sort().at(-1) ?? season.endDate;
  const counts = new Map<string, number>();
  for (const m of matches) if (m.stage === "regular" && m.teeTime) counts.set(m.teeTime.slice(0, 5), (counts.get(m.teeTime.slice(0, 5)) ?? 0) + 1);
  const usual = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t).sort();
  const times = usual.length >= 4 ? usual : ["17:00", "17:10", "17:20", "17:30"];
  const activeCourses = courses.filter((c) => c.isActive);
  const courseOptions = (activeCourses.length ? activeCourses : courses).map((c) => ({ value: c.id, label: c.name }));
  const qfOrder = schedulingOrder((["QF1", "QF2", "QF3", "QF4"] as const).map((slot) => ({ slot: slot as Slot, seeds: QUARTERFINALS[slot] })));

  const playoffMatches = SLOTS.map((slot) => ({ slot, view: data.slots[slot], match: matches.find((m) => m.bracketSlot === slot) ?? null }));
  const needStrokes = rules.handicap.mode === "calculated" && playoffMatches.some((p) => p.match && p.match.status === "scheduled");

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title="Playoffs"
        description="Preview the seeds, set the playoff schedule and confirm the bracket. Confirming locks the seeds; winners then advance automatically."
        action={<Link href="/playoffs" className="inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-forest-900 hover:bg-forest-50">View bracket</Link>}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="space-y-5">
          {!confirmed && (
            <Card>
              <CardHeader title="Confirm the bracket" icon={<CalendarDays className="size-4" />} />
              <div className="space-y-4 px-4 py-4 text-sm sm:px-5">
                {data.reopened && (
                  <p className="rounded-lg bg-surface px-3 py-2 text-muted">Seeds were reopened {formatMatchDate(data.reopened.at.slice(0, 10), { year: true })}{data.reopened.reason ? `: ${data.reopened.reason}` : ""}.</p>
                )}
                {data.problems.length > 0 ? (
                  <div className="flex gap-3 rounded-lg border border-gold-500/40 bg-gold-100 px-4 py-3">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold-600" aria-hidden />
                    <div>
                      <p className="font-medium text-ink">Not ready to confirm yet</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">{data.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                      <p className="mt-2 text-muted">You can set the schedule now; confirming waits until these are done.</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted">The regular season is complete and every tie is settled. Check the seeds, set the schedule, then confirm.</p>
                )}
                <ActionForm
                  action={confirmBracket}
                  hidden={{ season_id: season.id }}
                  submitLabel="Confirm bracket and lock seeds"
                  confirm="Lock these seeds and create the quarterfinals? Seeds can only be reopened (with a reason) before any playoff golf is played."
                >
                  {([1, 2, 3] as const).map((round) => {
                    const n = round === 1 ? 4 : 2;
                    const s = data.schedule?.[String(round) as "1" | "2" | "3"];
                    return (
                      <fieldset key={round} className="rounded-lg border border-line p-3">
                        <legend className="px-1 text-sm font-semibold text-ink">{round === 1 ? "Quarterfinals" : round === 2 ? "Semifinals" : "Championship and third place"}</legend>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field label="Date" name={`r${round}_date`} type="date" defaultValue={s?.date ?? addDays(base, 7 * round)} required />
                          <SelectField label="Course" name={`r${round}_course`} options={courseOptions} defaultValue={s?.courseId ?? courseOptions[0]?.value} required />
                          <SelectField label="Nine" name={`r${round}_nine`} options={[{ value: "1", label: "Front 9" }, { value: "10", label: "Back 9" }]} defaultValue={String(s?.startHole ?? 1)} required />
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {Array.from({ length: n }, (_, i) => (
                            <Field key={i} label={`Tee time ${i + 1}`} name={`r${round}_tee_${i + 1}`} type="time" defaultValue={s?.teeTimes[i] ?? times[i]} required />
                          ))}
                        </div>
                        <p className="mt-2 text-xs text-muted">
                          {round === 1
                            ? `Pick order by best seed: ${qfOrder.map((q) => `${SLOT_INFO[q.slot].short} (${q.seeds[0]} v ${q.seeds[1]})`).join(", ")}. Tee time 1 goes to the first.`
                            : round === 2
                              ? "The semifinal with the better seed in it takes tee time 1."
                              : "The match with the better seed in it takes tee time 1, usually the championship."}
                        </p>
                      </fieldset>
                    );
                  })}
                </ActionForm>
              </div>
            </Card>
          )}

          {confirmed && (
            <Card>
              <CardHeader title="Playoff matches" icon={<Network className="size-4" />} />
              <ul className="divide-y divide-line">
                {playoffMatches.map(({ slot, view, match }) => (
                  <li key={slot} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{SLOT_INFO[slot].label}</p>
                      <p className="font-medium text-ink">
                        {view.top.teamId ? `(${view.top.seed}) ${data.teams[view.top.teamId].name}` : view.top.placeholder}
                        <span className="text-muted"> v </span>
                        {view.bottom.teamId ? `(${view.bottom.seed}) ${data.teams[view.bottom.teamId].name}` : view.bottom.placeholder}
                      </p>
                      {match ? (
                        <p className="text-xs text-muted">
                          {formatMatchDate(match.date)}{match.teeTime ? ` · ${formatTeeTime(match.teeTime)}` : ""} · {match.courseName}
                          {match.status === "final" && match.margin ? ` · ${match.margin}` : ""}
                        </p>
                      ) : (
                        <p className="text-xs text-muted">Created automatically when both teams are known.</p>
                      )}
                    </div>
                    {match && (
                      <div className="flex items-center gap-2">
                        <StatusBadge status={match.status as MatchStatus} />
                        <Link href={`/matches/${match.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-xs font-semibold text-forest-900 hover:bg-forest-50">Scorecard</Link>
                        <Link href={`/admin/matches/${match.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-xs font-semibold text-forest-900 hover:bg-forest-50">Reschedule</Link>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
                Enter or fix results on the scorecard: you can enter both teams&apos; scores, finalize, or reopen a final match with a reason. Reopening takes back the advancement it caused, as long as the next match hasn&apos;t started.
              </p>
            </Card>
          )}

          {confirmed && needStrokes && (
            <Card>
              <CardHeader title="Strokes" icon={<Calculator className="size-4" />} />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                <p className="text-muted">Playoff matches use the league&apos;s normal handicap rules; seeds never add strokes. Update strokes for unplayed matches after each round is set.</p>
                <ActionForm action={calculateSeasonStrokes} hidden={{ season_id: season.id }} submitLabel="Update strokes for unplayed matches" variant="secondary" />
              </div>
            </Card>
          )}

          {confirmed && (
            <Card>
              <CardHeader title="Reopen the seeds" icon={<RotateCcw className="size-4" />} />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                {data.started ? (
                  <p className="text-muted">Playoff golf has been played, so the seeds stay locked. To fix a result, reopen that match from its scorecard.</p>
                ) : (
                  <>
                    <p className="text-muted">Only if the seeds are wrong. This removes the unplayed bracket and returns the season to the regular season so you can correct results or tiebreaks, then confirm again.</p>
                    <ActionForm action={reopenSeeds} hidden={{ season_id: season.id }} submitLabel="Reopen seeds" variant="danger" confirm="Reopen the seeds? The unplayed playoff matches will be removed.">
                      <Field label="Reason" name="reason" placeholder="Round 7 result corrected" required hint="Kept in the playoff record." />
                    </ActionForm>
                  </>
                )}
              </div>
            </Card>
          )}

          {data.events.length > 0 && (
            <Card>
              <CardHeader title="Playoff record" icon={<History className="size-4" />} />
              <ul className="divide-y divide-line">
                {data.events.map((e) => (
                  <li key={e.id} className="px-4 py-2.5 text-sm sm:px-5">
                    <span className="font-medium">{e.kind.replaceAll("_", " ")}</span>
                    {e.teamName && <span> · {e.teamName}</span>}
                    {e.slot && <span> · {SLOT_INFO[e.slot as Slot]?.label ?? e.slot}</span>}
                    {e.reason && <span className="text-muted"> · {e.reason}</span>}
                    <span className="block text-xs text-muted">{new Date(e.at).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })}{e.actorName ? ` · ${e.actorName}` : ""}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <Card>
          <CardHeader title={confirmed ? "Locked seeds" : "Seed preview"} icon={confirmed ? <Lock className="size-4" /> : <ListOrdered className="size-4" />} href={`/admin/seasons/${season.id}/standings`} linkLabel="Standings rules" />
          <ol className="divide-y divide-line">
            {data.seeds.map((s) => {
              const st = standings.find((r) => r.team.id === s.teamId);
              const t = data.teams[s.teamId];
              return (
                <li key={s.seed} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                  <span className="tabular inline-flex size-6 shrink-0 items-center justify-center rounded bg-forest-900 text-xs font-bold text-gold-500">{s.seed}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{t.name}</span>
                    {st && (
                      <span className="block text-xs text-muted">
                        {st.wins}-{st.losses}-{st.ties} · {st.points} pts · {signed(st.holeDifferential)} holes
                        {st.tied && st.matchesPlayed > 0 ? " · still tied" : st.decidedBy ? ` · ahead on ${decidedByLabel(st.decidedBy)}` : ""}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
            {confirmed ? "Locked when the bracket was confirmed." : "From the current standings and tiebreakers. Quarterfinals: 1 v 8, 4 v 5, 2 v 7, 3 v 6."}
          </p>
        </Card>
      </div>
    </>
  );
}

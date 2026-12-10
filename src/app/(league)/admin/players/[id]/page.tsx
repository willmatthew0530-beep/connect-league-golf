import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, Camera, ClipboardList, LineChart, Mail, Power, Trash2, UserRound } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { AccountBadge, BackLink, Notice } from "@/components/admin-nav";
import { Avatar, Card, CardHeader, formatHandicap, PageHeader } from "@/components/ui";
import {
  addHandicap, deletePlayer, invitePlayer, removePhoto, setPlayerActive, updatePlayer, uploadPhoto,
} from "@/lib/admin/actions";
import { addHandicapScore, deleteHandicapScore } from "@/lib/admin/handicap-actions";
import { addPlayerRound, deletePlayerRound } from "@/lib/admin/standings-actions";
import { getAdminPlayer, getCourses, getCurrentSeason, getHandicapScores, getIndividualRounds, getSeasonRules } from "@/lib/data/league";
import { calculateIndexHistory } from "@/lib/league/handicap";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Edit player" };

const SOURCE: Record<string, string> = { golf_canada: "Golf Canada", commissioner: "Commissioner", other: "Other", calculated: "Calculated (WHS method, unofficial)" };

function todayInToronto() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
}

export default async function AdminPlayerPage({ params, searchParams }: PageProps<"/admin/players/[id]">) {
  const [{ id }, { added }] = await Promise.all([params, searchParams]);
  const p = await getAdminPlayer(id);
  if (!p) notFound();
  const hidden = { id: p.id };
  const [scores, season, allRounds, courses] = await Promise.all([getHandicapScores(p.id), getCurrentSeason(), getIndividualRounds(), getCourses()]);
  const rounds = allRounds.filter((r) => r.playerId === p.id);
  const tees = courses.flatMap((c) => c.tees.map((t) => ({ value: t.id, label: `${c.name} · ${t.name}${t.front && t.back ? "" : " (no 9-hole ratings)"}` })));
  const rules = season ? await getSeasonRules(season.id) : null;
  const calculatedMode = rules?.handicap.indexSource === "calculated";
  const revisions = calculateIndexHistory(scores.map((s) => ({ id: s.id, date: s.playedOn, differential: s.differential })));
  const latest = revisions[revisions.length - 1] ?? null;
  const usedIds = new Set<string>();
  if (latest) {
    const recent = [...scores].sort((a, b) => b.playedOn.localeCompare(a.playedOn) || b.id.localeCompare(a.id)).slice(0, 20);
    recent.sort((a, b) => a.differential - b.differential).slice(0, latest.used).forEach((s) => usedIds.add(s.id));
  }

  return (
    <>
      <BackLink href="/admin/players">Players</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title={`${p.firstName} ${p.lastName}`}
        description={<span className="inline-flex flex-wrap items-center gap-2"><AccountBadge p={p} /><span>{p.team?.name ?? "No team this season"}</span><Link href={`/players/${p.id}`} className="font-medium text-forest-700 hover:underline">View public profile</Link></span>}
      />
      {added && <Notice>Player added. Next: send an invitation, add a photo and record their handicap index.</Notice>}

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader title="Details" icon={<UserRound className="size-4" />} />
          <div className="px-4 py-4 sm:px-5">
            <ActionForm action={updatePlayer} hidden={hidden} submitLabel="Save details">
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name" name="first_name" defaultValue={p.firstName} required />
                <Field label="Last name" name="last_name" defaultValue={p.lastName} required />
              </div>
              <Field label="Email" name="email" type="email" inputMode="email" defaultValue={p.email} required hint={p.account === "linked" ? "Changing this here does not change the email they sign in with." : undefined} />
            </ActionForm>
          </div>
        </Card>

        <Card>
          <CardHeader title="Account and invitation" icon={<Mail className="size-4" />} />
          <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
            {p.account === "linked" ? (
              <>
                <p className="text-muted">{p.firstName} has an account and can sign in. If their link expired or they never set a password, send a new one.</p>
                {p.isActive && <ActionForm action={invitePlayer} hidden={hidden} submitLabel="Send a new sign-in link" pendingLabel="Sending…" />}
              </>
            ) : (
              <>
                <p className="text-muted">
                  {p.account === "invited" && p.invitedAt
                    ? `Invitation sent ${formatMatchDate(p.invitedAt.slice(0, 10), { year: true })}. Send again if it expired or went missing.`
                    : `Send ${p.firstName} an email with a link to set a password and join the league.`}
                </p>
                {p.isActive ? (
                  <ActionForm action={invitePlayer} hidden={hidden} submitLabel={p.account === "invited" ? "Resend invitation" : `Invite ${p.email}`} pendingLabel="Sending…" variant="gold" />
                ) : (
                  <p className="text-muted">Activate the player before inviting them.</p>
                )}
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Profile photo" icon={<Camera className="size-4" />} />
          <div className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-start sm:px-5">
            <Avatar name={p} url={p.photoUrl} size="xl" />
            <div className="min-w-0 flex-1 space-y-3">
              <ActionForm action={uploadPhoto} hidden={hidden} submitLabel={p.photoUrl ? "Replace photo" : "Upload photo"} pendingLabel="Uploading…" resetOnSuccess>
                <Field label="Photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required hint="JPEG, PNG or WebP, under 4 MB. A square head-and-shoulders shot looks best." />
              </ActionForm>
              {p.photoUrl && <ActionForm action={removePhoto} hidden={hidden} submitLabel="Remove photo" variant="secondary" confirm="Remove this photo?" />}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Handicap index" icon={<LineChart className="size-4" />} />
          <div className="space-y-4 px-4 py-4 sm:px-5">
            <p className="text-sm">
              Current: <span className="tabular font-semibold text-forest-900">{formatHandicap(p.currentHandicapIndex)}</span>
              <span className="text-muted"> · each update is added to the history, nothing is overwritten</span>
            </p>
            <ActionForm action={addHandicap} hidden={{ player_id: p.id }} submitLabel="Record handicap" resetOnSuccess>
              <div className="grid grid-cols-2 gap-3">
                <Field label="New index" name="handicap_index" inputMode="decimal" placeholder="12.4" required hint="Use +2.1 for a plus index." />
                <Field label="Effective date" name="effective_date" type="date" defaultValue={todayInToronto()} required />
              </div>
              <SelectField label="Source" name="source" defaultValue="golf_canada" options={[
                { value: "golf_canada", label: "Golf Canada" },
                { value: "commissioner", label: "Commissioner" },
                { value: "other", label: "Other (describe below)" },
              ]} />
              <Field label="Reference (optional)" name="source_reference" placeholder="e.g. Golf Canada revision, 1 May" />
            </ActionForm>
            {p.handicapHistory.length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                {p.handicapHistory.map((h) => (
                  <li key={h.effectiveDate} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span>{formatMatchDate(h.effectiveDate, { year: true })}<span className="block text-xs text-muted">{SOURCE[h.source]}{h.reference ? ` · ${h.reference}` : ""}</span></span>
                    <span className="tabular font-semibold text-forest-900">{formatHandicap(h.index)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Scores for a calculated index" icon={<Calculator className="size-4" />} />
          <div className="space-y-4 px-4 py-4 text-sm sm:px-5">
            <p className="text-muted">
              {calculatedMode
                ? "The league calculates indexes in this app. Enter this player's individual 18-hole rounds (not league scrambles, which don't count for handicaps). The index follows WHS Rule 5 and is unofficial."
                : "The league uses entered official indexes, so these scores don't change the handicap above. You can still keep them here; switching the season to calculated indexes uses them."}
            </p>
            {latest && (
              <p className="rounded-lg bg-surface px-3 py-2">
                Calculated index: <span className="tabular font-semibold text-forest-900">{formatHandicap(latest.index)}</span>
                <span className="text-muted"> · average of the lowest {latest.used} of {latest.scoresInRecord}{latest.capped ? ` · ${latest.capped} cap applied (low index ${formatHandicap(latest.lowIndex)})` : ""}</span>
              </p>
            )}
            {scores.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead className="bg-surface text-xs text-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Date</th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Course</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Adj. gross</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">CR / Slope</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Differential</th>
                      <th scope="col" className="px-3 py-2"><span className="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {scores.map((s) => (
                      <tr key={s.id} className={usedIds.has(s.id) ? "bg-forest-50/60" : ""}>
                        <td className="px-3 py-2">{formatMatchDate(s.playedOn, { year: true })}</td>
                        <td className="px-3 py-2">{s.courseName}{s.teeName ? ` · ${s.teeName}` : ""}<span className="block text-xs text-muted">{s.source}</span></td>
                        <td className="tabular px-2 py-2 text-right">{s.adjustedGross}</td>
                        <td className="tabular px-2 py-2 text-right">{s.courseRating} / {s.slopeRating}{s.pcc ? ` · PCC ${s.pcc}` : ""}</td>
                        <td className="tabular px-2 py-2 text-right font-medium">{s.differential.toFixed(1)}{usedIds.has(s.id) && <span className="ml-1 text-xs text-win">used</span>}</td>
                        <td className="px-3 py-1 text-right">
                          <ActionForm action={deleteHandicapScore} hidden={{ id: s.id, player_id: p.id }} submitLabel="Remove" variant="secondary" confirm="Remove this score?" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <details className="rounded-lg border border-line">
              <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 font-medium text-forest-700">Add a score</summary>
              <div className="border-t border-line px-3 py-4">
                <ActionForm action={addHandicapScore} hidden={{ player_id: p.id }} submitLabel="Add score" resetOnSuccess>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Date played" name="played_on" type="date" required />
                    <Field label="Course" name="course_name" required />
                    <Field label="Tees (optional)" name="tee_name" />
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field label="Adjusted gross score" name="adjusted_gross_score" type="number" required hint="After net double bogey." />
                    <Field label="Course Rating" name="course_rating" inputMode="decimal" required />
                    <Field label="Slope Rating" name="slope_rating" type="number" required />
                    <Field label="PCC" name="pcc" type="number" defaultValue="0" hint="Playing conditions, −1 to +3." />
                  </div>
                  <Field label="Source" name="source" required placeholder="e.g. Golf Canada score history" />
                </ActionForm>
              </div>
            </details>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Individual rounds" icon={<ClipboardList className="size-4" />} />
          <div className="grid gap-6 px-4 py-4 text-sm sm:px-5 lg:grid-cols-2">
            <div>
              <p className="mb-3 text-muted">
                {p.firstName}&apos;s own 9-hole scores, playing their own ball. These, and only these, feed the individual leaderboards (average gross and net, low round, birdies, pars). Never enter a team scramble score here.
              </p>
              {courses.length === 0 ? (
                <p className="text-muted">Add a course first.</p>
              ) : (
                <ActionForm action={addPlayerRound} hidden={{ player_id: p.id }} submitLabel="Add round" resetOnSuccess>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Date played" name="played_on" type="date" defaultValue={todayInToronto()} required />
                    <SelectField label="Course" name="course_id" options={courses.map((c) => ({ value: c.id, label: c.name }))} defaultValue={courses[0].id} required />
                    <SelectField label="Nine" name="start_hole" options={[{ value: "1", label: "Front 9 (holes 1–9)" }, { value: "10", label: "Back 9 (holes 10–18)" }]} defaultValue="1" required />
                    <SelectField label="Tees (optional)" name="tee_id" options={[{ value: "", label: "Not recorded" }, ...tees]} defaultValue="" />
                  </div>
                  <fieldset>
                    <legend className="mb-1 text-sm font-medium text-ink">Hole by hole (optional)</legend>
                    <div className="grid grid-cols-9 gap-1">
                      {Array.from({ length: 9 }, (_, i) => (
                        <label key={i} className="flex flex-col items-center text-[11px] text-muted">
                          {i + 1}
                          <input name={`hole_${i + 1}`} inputMode="numeric" pattern="[0-9]*" maxLength={2} aria-label={`Hole ${i + 1} of the nine`} className="tabular mt-0.5 h-11 w-full rounded-md border border-line text-center text-sm text-ink focus:border-forest-600 focus:outline-none" />
                        </label>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-muted">Needed for birdies and pars. With all nine, the total is added up for you.</p>
                  </fieldset>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="9-hole gross" name="gross_score" type="number" hint="Leave empty if you entered every hole." />
                    <Field label="Course handicap (optional)" name="course_handicap" type="number" hint="For the net score. Empty: worked out from the index and the tees' 9-hole ratings when both are on file." />
                  </div>
                  <Field label="Notes (optional)" name="notes" placeholder="Played alongside round 4" />
                </ActionForm>
              )}
            </div>
            <div>
              {rounds.length ? (
                <div className="overflow-x-auto">
                  <table className="tabular w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                        <th className="py-2 pr-2 font-semibold">Date</th>
                        <th className="px-2 py-2 font-semibold">Course</th>
                        <th className="px-2 py-2 text-center font-semibold">Gross</th>
                        <th className="px-2 py-2 text-center font-semibold">Net</th>
                        <th className="py-2 pl-2"><span className="sr-only">Remove</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rounds.map((r) => (
                        <tr key={r.id} className="border-b border-line last:border-0 align-top">
                          <td className="py-2 pr-2">{formatMatchDate(r.date, { year: true })}</td>
                          <td className="px-2 py-2 text-muted">
                            {r.courseName} · {r.startHole === 1 ? "Front" : r.startHole === 10 ? "Back" : `From ${r.startHole}`}
                            {r.holeScores && <span className="block text-[11px]">{r.holeScores.join(" ")}</span>}
                            {r.notes && <span className="block text-[11px]">{r.notes}</span>}
                          </td>
                          <td className="px-2 py-2 text-center font-medium">{r.gross}</td>
                          <td className="px-2 py-2 text-center">{r.net ?? "–"}</td>
                          <td className="py-1 pl-2 text-right">
                            <ActionForm action={deletePlayerRound} hidden={{ id: r.id }} submitLabel="Remove" variant="secondary" confirm={`Remove the ${r.gross} on ${formatMatchDate(r.date)}?`} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-lg bg-surface px-3 py-6 text-center text-muted">No individual rounds yet.</p>
              )}
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Status" icon={<Power className="size-4" />} />
          <div className="grid gap-5 px-4 py-4 text-sm sm:px-5 md:grid-cols-2">
            <div className="space-y-3">
              <p className="font-medium text-ink">{p.isActive ? "Deactivate" : "Activate"}</p>
              <p className="text-muted">
                {p.isActive
                  ? "Deactivating hides the player from the active roster and blocks their sign-in. Every match, score and statistic stays in league history."
                  : "Reactivating restores their place in the directory and their sign-in."}
              </p>
              {p.isViewer && p.isActive ? (
                <p className="text-muted">You can&apos;t deactivate your own account.</p>
              ) : (
                <ActionForm
                  action={setPlayerActive}
                  hidden={{ id: p.id, active: String(!p.isActive) }}
                  submitLabel={p.isActive ? "Deactivate player" : "Activate player"}
                  variant={p.isActive ? "secondary" : "primary"}
                  confirm={p.isActive ? `Deactivate ${p.firstName} ${p.lastName}? Their history is kept.` : undefined}
                />
              )}
            </div>
            <div className="space-y-3">
              <p className="flex items-center gap-1.5 font-medium text-ink"><Trash2 className="size-4" aria-hidden />Remove</p>
              {p.hasHistory ? (
                <p className="text-muted">
                  {p.firstName} has league history (a team, handicap record or account), so they can&apos;t be deleted. Deactivate them instead.
                </p>
              ) : (
                <>
                  <p className="text-muted">Permanently removes this player. Only possible while they have no team, handicap record or account.</p>
                  <ActionForm action={deletePlayer} hidden={hidden} submitLabel="Remove player" variant="danger" typeToConfirm="DELETE" warning={<>This permanently removes {p.firstName} {p.lastName}. Players with league history can only be deactivated.</>} />
                </>
              )}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}

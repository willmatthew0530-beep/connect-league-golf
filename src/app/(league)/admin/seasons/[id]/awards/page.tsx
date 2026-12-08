import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, CalendarCheck, Medal, Sparkles, Trash2, Users } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { BackLink, Notice } from "@/components/admin-nav";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { approvePlayerOfWeek, giveAward, removeAward, removePlayerOfWeek } from "@/lib/admin/history-actions";
import { getAdminAwards } from "@/lib/data/history";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Season awards" };

export default async function AdminAwardsPage({ params }: PageProps<"/admin/seasons/[id]/awards">) {
  const { id } = await params;
  const data = await getAdminAwards(id);
  if (!data) notFound();
  const { season, types, weeks } = data;
  const playerOptions = data.players.map((p) => ({ value: `player:${p.id}`, label: `${p.name} (${p.teamName})` }));
  const teamOptions = data.teams.map((t) => ({ value: `team:${t.id}`, label: t.name }));
  const given = types.filter((t) => t.type.is_active && t.winners.length).length;
  const active = types.filter((t) => t.type.is_active).length;
  const played = weeks.filter((w) => w.finals > 0);

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title="Awards and Player of the Week"
        description={`${given} of ${active} awards given · ${played.filter((w) => w.approved).length} of ${played.length} weeks have a Player of the Week`}
        action={<Link href="/admin/awards" className="text-sm font-medium text-forest-700 hover:underline">Edit award types</Link>}
      />
      {data.archived && <Notice tone="info">This season is archived. Its results are locked, but awards and weekly picks can still be given or corrected. Every change is logged.</Notice>}
      {season.status === "draft" && <Notice tone="warn">Awards can be given once the season is published and under way.</Notice>}

      <div className="grid gap-6 xl:grid-cols-[1fr_26rem] xl:items-start">
        <section aria-labelledby="awards-heading" className="space-y-4">
          <h2 id="awards-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900"><Award className="size-4 text-gold-600" aria-hidden />Season awards</h2>
          {types.length === 0 && <Card><EmptyState title="No awards configured"><Link href="/admin/awards" className="font-medium text-forest-700 hover:underline">Add award types</Link> first.</EmptyState></Card>}
          {types.map(({ type, suggestions, note, winners }) => (
            <Card key={type.id}>
              <div className="flex items-start gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full ${winners.length ? "bg-gold-500 text-forest-950" : "bg-forest-50 text-forest-700"}`}>
                  {type.subject === "team" ? <Users className="size-4" aria-hidden /> : <Medal className="size-4" aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-forest-900">{type.name}{!type.is_active && <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Retired</span>}</p>
                  {type.description && <p className="text-sm text-muted">{type.description}</p>}
                </div>
              </div>
              <div className="space-y-4 px-4 py-4 sm:px-5">
                {winners.length > 0 && (
                  <ul className="space-y-2">
                    {winners.map((w) => (
                      <li key={w.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-gold-100/70 px-3 py-2.5">
                        <Award className="size-4 text-gold-600" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-forest-900">{w.winnerName}</span>
                          <span className="block text-xs text-muted">{[w.detail, w.citation, w.method === "suggested" ? "Accepted suggestion" : "Commissioner's pick"].filter(Boolean).join(" · ")}</span>
                        </span>
                        <ActionForm action={removeAward} hidden={{ id: w.id }} submitLabel="Remove" variant="danger" confirm={`Remove ${w.winnerName} as ${w.awardName}?`} />
                      </li>
                    ))}
                  </ul>
                )}

                {suggestions.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted"><Sparkles className="size-3.5" aria-hidden />Suggested</p>
                    <ol className="divide-y divide-line rounded-lg border border-line">
                      {suggestions.map((s) => {
                        const already = winners.some((w) => w.winnerId === s.id);
                        return (
                          <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                            <span className="w-5 text-center text-xs font-semibold text-muted tabular">{s.rank}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium text-ink">{s.name}</span>
                              <span className="block text-xs text-muted">{s.detail}</span>
                            </span>
                            <span className="tabular text-sm font-semibold text-forest-900">{s.display}</span>
                            {!already && season.status !== "draft" && (
                              <ActionForm
                                action={giveAward}
                                hidden={{ season_id: season.id, award_type_id: type.id, winner: `${s.kind}:${s.id}`, method: "suggested", citation: `${s.display} · ${s.detail}`.slice(0, 200) }}
                                submitLabel="Award"
                                variant="secondary"
                              />
                            )}
                          </li>
                        );
                      })}
                    </ol>
                    <p className="mt-1.5 text-xs text-muted">{note}</p>
                  </div>
                )}
                {suggestions.length === 0 && type.metric !== "manual" && <p className="text-sm text-muted">No suggestion yet: {note.charAt(0).toLowerCase() + note.slice(1)}</p>}

                {season.status !== "draft" && (
                  <details className="rounded-lg border border-line" open={type.metric === "manual" && winners.length === 0}>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium text-forest-700">Choose the winner yourself</summary>
                    <div className="border-t border-line px-3 py-3">
                      <ActionForm action={giveAward} hidden={{ season_id: season.id, award_type_id: type.id, method: "manual" }} submitLabel="Give award" resetOnSuccess>
                        <SelectField label="Winner" name="winner" placeholder={type.subject === "team" ? "Choose a team" : "Choose a player"} options={type.subject === "team" ? teamOptions : playerOptions} required />
                        <Field label="Note (optional)" name="citation" placeholder="Shown with the award" />
                      </ActionForm>
                    </div>
                  </details>
                )}
              </div>
            </Card>
          ))}
        </section>

        <section aria-labelledby="potw-heading" className="space-y-4">
          <h2 id="potw-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900"><CalendarCheck className="size-4 text-gold-600" aria-hidden />Player of the Week</h2>
          <Card>
            <p className="border-b border-line px-4 py-3 text-xs text-muted sm:px-5">Candidates are ranked from final results and individual rounds: {data.scoring}. Nothing is published until you approve it.</p>
            {weeks.length === 0 ? (
              <EmptyState title="No matches scheduled yet" />
            ) : (
              <ul className="divide-y divide-line">
                {weeks.map((w) => (
                  <li key={w.week} className="space-y-3 px-4 py-4 sm:px-5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-semibold text-forest-900">{w.label}</p>
                      <p className="text-xs text-muted">{w.dates.map((d) => formatMatchDate(d, { weekday: false })).join(", ")}</p>
                    </div>
                    {w.approved ? (
                      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-gold-100/70 px-3 py-2.5">
                        <Medal className="size-4 text-gold-600" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-forest-900">{w.approved.name}</span>
                          <span className="block text-xs text-muted">{[w.approved.teamName, w.approved.citation].filter(Boolean).join(" · ")}</span>
                        </span>
                        <ActionForm action={removePlayerOfWeek} hidden={{ id: w.approved.id }} submitLabel="Remove" variant="danger" confirm={`Remove ${w.approved.name} as Player of the Week?`} />
                      </div>
                    ) : w.finals === 0 ? (
                      <p className="text-sm text-muted">No final results yet.</p>
                    ) : (
                      <>
                        {w.open > 0 && <p className="text-xs text-muted">{w.open} match{w.open === 1 ? "" : "es"} this week not final yet.</p>}
                        <ol className="divide-y divide-line rounded-lg border border-line">
                          {w.candidates.slice(0, 3).map((c, i) => (
                            <li key={c.playerId} className="flex flex-wrap items-center gap-3 px-3 py-2">
                              <span className="w-5 text-center text-xs font-semibold text-muted tabular">{i + 1}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium text-ink">{c.name}</span>
                                <span className="block text-xs text-muted">{c.reasons.join(" · ")}</span>
                              </span>
                              <span className="tabular text-xs font-semibold text-forest-900">{c.score} pts</span>
                              <ActionForm
                                action={approvePlayerOfWeek}
                                hidden={{ season_id: season.id, week_number: String(w.week), player_id: c.playerId, method: "suggested", citation: c.reasons.join(" · ").slice(0, 200) }}
                                submitLabel="Approve"
                                variant="secondary"
                              />
                            </li>
                          ))}
                        </ol>
                      </>
                    )}
                    {w.finals > 0 && (
                      <details className="rounded-lg border border-line">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium text-forest-700">{w.approved ? "Change the pick" : "Pick someone else"}</summary>
                        <div className="border-t border-line px-3 py-3">
                          <ActionForm action={approvePlayerOfWeek} hidden={{ season_id: season.id, week_number: String(w.week), method: "manual" }} submitLabel="Approve" resetOnSuccess>
                            <SelectField label="Player" name="player_id" placeholder="Choose a player who played" options={[...new Map(w.candidates.map((c) => [c.playerId, { value: c.playerId, label: c.name }])).values()].sort((a, b) => a.label.localeCompare(b.label))} required />
                            <Field label="Note (optional)" name="citation" placeholder="Why they earned it" />
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <p className="flex items-center gap-1.5 text-xs text-muted"><Trash2 className="size-3.5" aria-hidden />Removing an award or weekly pick keeps a record of it in the audit log.</p>
        </section>
      </div>
    </>
  );
}

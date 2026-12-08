import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, CalendarPlus, CheckCircle2, Circle, Lock, Trophy, XCircle } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { BackLink, Notice } from "@/components/admin-nav";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { archiveSeason, createNextSeason } from "@/lib/admin/history-actions";
import { getArchiveReadiness, PLACE_LABEL } from "@/lib/data/history";
import { getSeasons } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Archive season" };

function plusYear(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function nextName(name: string) {
  const m = name.match(/(19|20)\d{2}/);
  return m ? name.replace(m[0], String(Number(m[0]) + 1)) : `${name} (next)`;
}

export default async function ArchiveSeasonPage({ params }: PageProps<"/admin/seasons/[id]/archive">) {
  const { id } = await params;
  const [data, seasons] = await Promise.all([getArchiveReadiness(id), getSeasons()]);
  if (!data) notFound();
  const { season, history } = data;
  const later = seasons.filter((s) => s.startDate > season.endDate);

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title={data.archivedAt ? "Season archived" : "Archive the season"}
        description={data.archivedAt
          ? `Archived ${formatMatchDate(data.archivedAt.slice(0, 10), { year: true })}. Every result, standing and statistic is locked permanently.`
          : "Archiving records the champion, keeps the final standings and statistics permanently and locks the season. It can't be undone."}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          {history && history.podium.length > 0 && (
            <Card>
              <CardHeader title="Final placings" icon={<Trophy className="size-4" />} />
              <ol className="divide-y divide-line">
                {history.podium.map((p) => (
                  <li key={p.place} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <span className={`w-24 shrink-0 text-xs font-semibold uppercase tracking-wider ${p.place === "champion" ? "text-gold-600" : "text-muted"}`}>{PLACE_LABEL[p.place]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-forest-900">{p.name}</span>
                      <span className="block text-sm text-muted">{p.players}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          {!data.archivedAt && (
            <Card>
              <CardHeader title="Before archiving" />
              <ul className="divide-y divide-line">
                {data.required.map((c) => (
                  <li key={c.label} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                    {c.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-win" aria-label="Ready" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-loss" aria-label="Not ready" />}
                    <span><span className="block font-medium text-ink">{c.label}</span><span className="block text-sm text-muted">{c.detail}</span></span>
                  </li>
                ))}
                {data.optional.map((c) => (
                  <li key={c.label} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                    {c.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-win" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-gold-500" aria-label="Optional" />}
                    <span>
                      <span className="block font-medium text-ink">{c.label} <span className="text-xs font-normal text-muted">(optional)</span></span>
                      <span className="block text-sm text-muted">{c.detail} <Link href={`/admin/seasons/${season.id}/awards`} className="font-medium text-forest-700 hover:underline">Open awards</Link></span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {history && (
            <Card>
              <CardHeader title="Final regular-season standings" />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted">
                    <tr><th className="px-4 py-2 sm:px-5">#</th><th className="px-2 py-2">Team</th><th className="px-2 py-2 text-right">W-L-T</th><th className="px-2 py-2 text-right">Pts</th><th className="px-4 py-2 text-right sm:px-5">Holes</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {history.snapshot.standings.map((r) => (
                      <tr key={r.teamId}>
                        <td className="px-4 py-2 tabular sm:px-5">{r.tied ? "T" : ""}{r.rank}</td>
                        <td className="px-2 py-2 font-medium text-ink">{r.teamName}</td>
                        <td className="px-2 py-2 text-right tabular">{r.wins}-{r.losses}-{r.ties}</td>
                        <td className="px-2 py-2 text-right tabular font-semibold">{r.points}</td>
                        <td className="px-4 py-2 text-right tabular sm:px-5">{r.holeDifferential > 0 ? "+" : ""}{r.holeDifferential}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
                {history.fromArchive ? "As stored on the day the season was archived." : "This is exactly what will be stored, with each player's season statistics, handicap movement and the bracket."}
              </p>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          {data.archivedAt ? (
            <>
              <Notice tone="ok"><Lock className="mr-1.5 inline size-4 align-[-3px]" aria-hidden />Locked. Nothing in this season can be changed. <Link href={`/history/${season.id}`} className="font-semibold underline">View it in History</Link>.</Notice>
              <Card>
                <CardHeader title="Start the next season" icon={<CalendarPlus className="size-4" />} />
                <div className="px-4 py-4 sm:px-5">
                  {later.length > 0 ? (
                    <p className="text-sm text-muted">
                      {later.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link href={`/admin/seasons/${s.id}`} className="font-medium text-forest-700 hover:underline">{s.name}</Link></span>)} already follows this season.
                    </p>
                  ) : (
                    <ActionForm action={createNextSeason} hidden={{ from: season.id }} submitLabel="Create next season">
                      <p className="text-sm text-muted">Starts as a draft with the same rules. {season.name} is never changed.</p>
                      <Field label="Name" name="name" defaultValue={nextName(season.name)} required />
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Start date" name="start_date" type="date" defaultValue={plusYear(season.startDate)} required />
                        <Field label="End date" name="end_date" type="date" defaultValue={plusYear(season.endDate)} required />
                      </div>
                      <label className="flex min-h-11 items-start gap-3 text-sm">
                        <input type="checkbox" name="copy_teams" defaultChecked className="mt-1 size-4 accent-forest-700" />
                        <span><span className="block font-medium text-ink">Bring the same teams back</span><span className="block text-muted">Copies each team and its partners. Teams with an inactive player are left out. Partners can still be changed while the new season is a draft.</span></span>
                      </label>
                    </ActionForm>
                  )}
                </div>
              </Card>
            </>
          ) : (
            <Card>
              <CardHeader title="Archive and lock" icon={<Archive className="size-4" />} />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                <p className="text-muted">Records the champion, runner-up and third place, stores the final standings and every player&apos;s statistics, and locks all of {season.name}&apos;s matches, scores and standings for good.</p>
                {data.canArchive ? (
                  <ActionForm action={archiveSeason} hidden={{ season_id: season.id }} submitLabel="Archive season" variant="gold" confirm={`Archive ${season.name}? This locks the season permanently.`}>
                    <Field label="Type ARCHIVE to confirm" name="confirm" required autoComplete="off" />
                  </ActionForm>
                ) : (
                  <p className="rounded-lg bg-surface px-3 py-2 text-muted">Finish the items marked with a cross first.</p>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Trophy } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { MatchCard } from "@/components/league";
import { StatLineTable } from "@/components/stats";
import { Avatar, Card, CardHeader, EmptyState, formatHandicap, StatTile, TeamMark } from "@/components/ui";
import { getSeasonData, getTeamProfile, getViewer } from "@/lib/data/league";
import { PhotoUploadForm } from "@/components/photo-upload";
import { formatNumber, signed } from "@/lib/league/dashboard";
import { removeTeamPhoto, saveTeamDescription, uploadTeamPhoto } from "@/lib/social-actions";

export const metadata = { title: "Team" };

export default async function TeamPage({ params }: PageProps<"/teams/[id]">) {
  const { id } = await params;
  const [t, viewer] = await Promise.all([getTeamProfile(id), getViewer()]);
  if (!t) notFound();
  const s = t.standing;
  const results = t.matches.filter((m) => m.status === "final").reverse();
  const upcoming = t.matches.filter((m) => m.status !== "final" && m.status !== "cancelled");
  const canEdit = Boolean(viewer?.isAdmin || (viewer?.playerId && t.players.some((p) => p.id === viewer.playerId)));
  const description = t.team.description?.trim() || null;
  const photo = (await getSeasonData(t.season.id)).teams.find((x) => x.id === t.team.id)?.logoUrl ?? null;

  return (
    <div className="space-y-5">
      <Link href="/standings" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
        <ChevronLeft className="size-4" aria-hidden />Standings
      </Link>

      <section className="course-lines overflow-hidden rounded-3xl bg-forest-900 text-white shadow-[0_12px_32px_-12px_rgba(7,29,21,0.55)]">
        {photo && (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
            <img src={photo} alt={`${t.team.name} team photo`} className="aspect-[16/9] max-h-96 w-full object-cover sm:aspect-[21/9]" />
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-forest-900 to-transparent" aria-hidden />
          </div>
        )}
        <div className="px-5 py-6 sm:px-8">
        <div className="flex items-center gap-4">
          <TeamMark name={t.team.name} size="lg" />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-500">{t.season.name}</p>
            <h1 className="font-display text-3xl sm:text-4xl">{t.team.name}</h1>
          </div>
        </div>
        {description && <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-forest-100/90">{description}</p>}
        {canEdit && (
          <details className="mt-3 max-w-2xl">
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center text-sm font-medium text-gold-500 hover:text-gold-100">{description ? "Edit team description" : "Add a team description"}</summary>
            <div className="mt-2 rounded-xl bg-white p-4 text-ink">
              <ActionForm action={saveTeamDescription} hidden={{ team_id: t.team.id }} submitLabel="Save description">
                <label htmlFor="team-description" className="mb-1 block text-sm font-medium">Team description</label>
                <textarea id="team-description" name="description" rows={3} maxLength={500} defaultValue={description ?? ""} placeholder="A line or two about your team. Please keep contact details off this page."
                  className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm" />
              </ActionForm>
            </div>
          </details>
        )}
        {t.championships.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {t.championships.map((c) => (
              <span key={c.seasonId} className="inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-xs font-semibold text-gold-500 ring-1 ring-gold-500/40">
                <Trophy className="size-3.5" aria-hidden />Champions · {c.seasonName}
              </span>
            ))}
          </div>
        )}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {t.players.map((p) => (
            <Link key={p.id} href={`/players/${p.id}`} className="flex items-center gap-3 rounded-xl bg-forest-800 px-4 py-3 hover:bg-forest-700">
              <Avatar name={p} url={p.photoUrl} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.firstName} {p.lastName}{viewer?.playerId === p.id ? " (you)" : ""}</span>
                <span className="block text-xs text-forest-100/70">Handicap {formatHandicap(p.currentHandicapIndex)}</span>
              </span>
            </Link>
          ))}
        </div>
        {canEdit && (
          <details className="mt-1 max-w-2xl">
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center text-sm font-medium text-gold-500 hover:text-gold-100">{photo ? "Change team photo" : "Add a team photo"}</summary>
            <div className="mt-2 space-y-3 rounded-xl bg-white p-4 text-ink">
              <PhotoUploadForm action={uploadTeamPhoto} hidden={{ id: t.team.id }} submitLabel={photo ? "Replace photo" : "Upload photo"} />
              {photo && <ActionForm action={removeTeamPhoto} hidden={{ id: t.team.id }} submitLabel="Remove photo" variant="secondary" />}
            </div>
          </details>
        )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Ranking" value={t.rankLabel ?? "–"} hint={t.rankLabel ? "Regular season" : "After the first results"} />
        <StatTile label="Points" value={s ? formatNumber(s.points) : 0} hint={s ? `${signed(s.holeDifferential)} hole differential` : undefined} />
        <StatTile label="Record" value={`${t.line.wins}-${t.line.losses}-${t.line.ties}`} hint="Wins-losses-ties" />
        <StatTile label="Combined handicap" value={t.combinedHandicapIndex === null ? "–" : formatHandicap(t.combinedHandicapIndex)} hint="Sum of both indexes" />
      </div>

      <Card>
        <CardHeader title="Team scramble scoring" />
        <StatLineTable
          rows={[
            { key: t.season.id, label: t.season.name, line: t.line },
            ...t.pastSeasons.map((p) => ({ key: p.seasonId, label: <span>{p.seasonName}{p.teamName !== t.team.name && <span className="block text-xs font-normal text-muted">as {p.teamName}</span>}</span>, line: p.line })),
          ]}
        />
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">Earlier seasons count when the same two players were partners.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Match history" href={`/matches?team=${t.team.slug}`} linkLabel="Full schedule" />
          {results.length === 0 && upcoming.length === 0 ? (
            <EmptyState title="No matches scheduled yet" />
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {[...results, ...upcoming.slice(0, 2)].map((m) => <MatchCard key={m.id} match={m} highlightTeamId={t.team.id} />)}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Head to head" />
          {t.headToHead.length === 0 ? (
            <EmptyState title="No results yet">Records against each team build up as matches are played.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {t.headToHead.map((h) => (
                <li key={h.opponentName} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  {h.opponentTeamId ? (
                    <Link href={`/teams/${h.opponentTeamId}`} className="flex min-w-0 items-center gap-2 hover:text-forest-700">
                      <TeamMark name={h.opponentName} size="sm" /><span className="truncate">{h.opponentName}</span>
                    </Link>
                  ) : (
                    <span className="flex min-w-0 items-center gap-2"><TeamMark name={h.opponentName} size="sm" /><span className="truncate">{h.opponentName}</span></span>
                  )}
                  <span className="tabular font-semibold">{h.wins}-{h.losses}-{h.ties}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, Award, CalendarDays, ChevronRight, Flag, ListOrdered, Lock, Network, Plus, Scale, Settings2 } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { BackLink, Notice, SEASON_STATUS } from "@/components/admin-nav";
import { Card, CardHeader, EmptyState, PageHeader, TeamMark } from "@/components/ui";
import { PhotoUploadForm } from "@/components/photo-upload";
import { removeTeamPhoto, uploadTeamPhoto } from "@/lib/social-actions";
import {
  changePartners, createTeam, deleteSeason, deleteTeam, renameTeam, setSeasonStatus, updateSeason,
} from "@/lib/admin/actions";
import { getAdminSeason } from "@/lib/data/league";
import type { PlayerRef } from "@/lib/league/types";

export const metadata = { title: "Season" };

const TEAMS_PER_SEASON = 8;

const NEXT_STEP: Record<string, { status: string; label: string; detail: string } | null> = {
  draft: { status: "scheduled", label: "Publish season", detail: "Needs all 4 teams. After publishing, partners are locked for the season and the rules are frozen." },
  scheduled: { status: "active", label: "Start the season", detail: "Marks the season as in play. Needs a complete, balanced regular-season schedule." },
  active: null,
  playoffs: null,
  completed: null,
};

const options = (players: PlayerRef[]) =>
  players.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName}` }));

export default async function AdminSeasonPage({ params }: PageProps<"/admin/seasons/[id]">) {
  const { id } = await params;
  const data = await getAdminSeason(id);
  if (!data) notFound();
  const { season, teams, available } = data;
  const isDraft = season.status === "draft";
  const next = NEXT_STEP[season.status];

  return (
    <>
      <BackLink href="/admin/seasons">Seasons</BackLink>
      <PageHeader eyebrow={SEASON_STATUS[season.status]} title={season.name} description={`${teams.length} of ${TEAMS_PER_SEASON} teams · ${data.matches} matches scheduled`} />

      {season.status === "completed" && (
        <Notice tone="warn">
          <Lock className="mr-1.5 inline size-4 align-[-3px]" aria-hidden />
          This season is archived. Its teams, matches, scores and standings are locked permanently.
        </Notice>
      )}
      {!isDraft && season.status !== "completed" && (
        <Notice tone="info">
          <Lock className="mr-1.5 inline size-4 align-[-3px]" aria-hidden />
          This season is published, so partners are permanent. Team names can still be edited; results always stay with the team.
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardHeader title={`Teams · ${teams.length} of ${TEAMS_PER_SEASON}`} icon={<Flag className="size-4" />} />
            {teams.length === 0 ? (
              <EmptyState title="No teams yet">Pair the 8 players into 4 teams using the form.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {teams.map((t) => {
                  const canChangePartners = isDraft && t.finalMatches === 0;
                  const partnerOptions = options([...t.players, ...available]);
                  return (
                    <li key={t.id} className="space-y-4 px-4 py-4 sm:px-5">
                      <div className="flex items-center gap-3">
                        <TeamMark name={t.name} />
                        <div className="min-w-0 flex-1">
                          <Link href={`/teams/${t.id}`} className="font-semibold text-forest-900 hover:underline">{t.name}</Link>
                          <p className="text-sm text-muted">{t.players[0].firstName} {t.players[0].lastName} &amp; {t.players[1].firstName} {t.players[1].lastName}</p>
                        </div>
                      </div>
                      {season.status !== "completed" && <details className="group rounded-lg border border-line">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-forest-700">
                          <Settings2 className="size-4" aria-hidden />Edit team
                        </summary>
                        <div className="space-y-5 border-t border-line px-3 py-4">
                          <ActionForm action={renameTeam} hidden={{ id: t.id }} submitLabel="Save name">
                            <Field label="Team name" name="name" defaultValue={t.name} required />
                          </ActionForm>
                          <div className="space-y-2">
                            <p className="text-sm font-medium text-ink">Team photo</p>
                            {t.logoUrl && (
                              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                              <img src={t.logoUrl} alt={`${t.name} team photo`} className="aspect-[3/2] w-full max-w-xs rounded-lg object-cover" />
                            )}
                            <PhotoUploadForm action={uploadTeamPhoto} hidden={{ id: t.id }} submitLabel={t.logoUrl ? "Replace photo" : "Upload photo"} maxSide={1600} />
                            {t.logoUrl && <ActionForm action={removeTeamPhoto} hidden={{ id: t.id }} submitLabel="Remove photo" variant="secondary" />}
                          </div>
                          {canChangePartners ? (
                            <ActionForm action={changePartners} hidden={{ id: t.id, season_id: season.id, name: t.name }} submitLabel="Save partners">
                              <div className="grid gap-3 sm:grid-cols-2">
                                <SelectField label="Player 1" name="player_1_id" defaultValue={t.players[0].id} options={partnerOptions} />
                                <SelectField label="Player 2" name="player_2_id" defaultValue={t.players[1].id} options={partnerOptions} />
                              </div>
                            </ActionForm>
                          ) : (
                            <p className="text-sm text-muted"><Lock className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />Partners are permanent for this season.</p>
                          )}
                          {isDraft && (
                            <ActionForm action={deleteTeam} hidden={{ id: t.id }} submitLabel="Remove team" variant="danger" typeToConfirm="DELETE" warning={<>Removes {t.name} from {season.name}.</>} />
                          )}
                        </div>
                      </details>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Link href={`/admin/seasons/${season.id}/schedule`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-4 hover:border-forest-600 sm:px-5">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest-900 text-gold-500"><CalendarDays className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">Schedule</span>
              <span className="block text-sm text-muted">{data.matches ? `${data.matches} matches · edit, postpone or cancel` : "Generate the regular season"}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Link>
          <Link href={`/admin/seasons/${season.id}/handicaps`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-4 hover:border-forest-600 sm:px-5">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest-900 text-gold-500"><Scale className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">Handicaps and scoring</span>
              <span className="block text-sm text-muted">Allowances, strokes and scorecard confirmation</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Link>
          <Link href={`/admin/seasons/${season.id}/playoffs`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-4 hover:border-forest-600 sm:px-5">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest-900 text-gold-500"><Network className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">Playoffs</span>
              <span className="block text-sm text-muted">Seed preview, playoff schedule and bracket</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Link>
          <Link href={`/admin/seasons/${season.id}/standings`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-4 hover:border-forest-600 sm:px-5">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest-900 text-gold-500"><ListOrdered className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">Standings rules</span>
              <span className="block text-sm text-muted">Points, tiebreaker order and tie decisions</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Link>
          <Link href={`/admin/seasons/${season.id}/awards`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-4 hover:border-forest-600 sm:px-5">
            <span className="flex size-10 items-center justify-center rounded-full bg-forest-900 text-gold-500"><Award className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">Awards and Player of the Week</span>
              <span className="block text-sm text-muted">Approve weekly picks and give the season awards</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Link>
          {(season.status === "playoffs" || season.status === "completed") && (
            <Link href={`/admin/seasons/${season.id}/archive`} className="flex items-center gap-3 rounded-xl border border-gold-500/60 bg-gold-100/60 px-4 py-4 hover:border-gold-600 sm:px-5">
              <span className="flex size-10 items-center justify-center rounded-full bg-forest-900 text-gold-500"><Archive className="size-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-forest-900">{season.status === "completed" ? "Archived · start the next season" : "Archive the season"}</span>
                <span className="block text-sm text-muted">{season.status === "completed" ? "Records are locked. Create next year's season from here." : "After the championship: lock the season and record the champion"}</span>
              </span>
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </Link>
          )}
          {isDraft && teams.length < TEAMS_PER_SEASON && (
            <Card>
              <CardHeader title="Add a team" icon={<Plus className="size-4" />} />
              <div className="px-4 py-4 sm:px-5">
                {available.length < 2 ? (
                  <p className="text-sm text-muted">
                    Every active player is already on a team. <Link href="/admin/players" className="font-medium text-forest-700 hover:underline">Add players</Link> first.
                  </p>
                ) : (
                  <ActionForm action={createTeam} hidden={{ season_id: season.id }} submitLabel="Add team" resetOnSuccess>
                    <Field label="Team name" name="name" required />
                    <SelectField label="Player 1" name="player_1_id" placeholder="Choose a player" options={options(available)} required />
                    <SelectField label="Player 2" name="player_2_id" placeholder="Choose a partner" options={options(available)} required />
                  </ActionForm>
                )}
              </div>
            </Card>
          )}

          {season.status === "active" && (
            <Card>
              <CardHeader title="Season status" />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                <p className="text-muted">The playoffs start when you confirm the bracket, which also locks the seeds.</p>
                <Link href={`/admin/seasons/${season.id}/playoffs`} className="inline-flex min-h-11 items-center rounded-lg bg-gold-500 px-4 text-sm font-semibold text-forest-950 hover:bg-gold-600 hover:text-white">Go to Playoffs</Link>
              </div>
            </Card>
          )}

          {next && (
            <Card>
              <CardHeader title="Season status" />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                <p className="text-muted">{next.detail}</p>
                <ActionForm
                  action={setSeasonStatus}
                  hidden={{ id: season.id, status: next.status }}
                  submitLabel={next.label}
                  variant="gold"
                  confirm={`${next.label}? This can't be undone.`}
                />
              </div>
            </Card>
          )}

          {season.status !== "completed" && <Card>
            <CardHeader title="Season details" />
            <div className="space-y-5 px-4 py-4 sm:px-5">
              <ActionForm action={updateSeason} hidden={{ id: season.id }} submitLabel="Save season">
                <Field label="Name" name="name" defaultValue={season.name} required />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Start date" name="start_date" type="date" defaultValue={season.startDate} required />
                  <Field label="End date" name="end_date" type="date" defaultValue={season.endDate} required />
                </div>
              </ActionForm>
              {isDraft && (
                <ActionForm action={deleteSeason} hidden={{ id: season.id }} submitLabel="Delete draft season" variant="danger" typeToConfirm="DELETE" warning={<>Deletes {season.name} and its teams. Only draft seasons can be deleted.</>} />
              )}
            </div>
          </Card>}
        </div>
      </div>
    </>
  );
}

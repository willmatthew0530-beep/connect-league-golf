import Link from "next/link";
import { notFound } from "next/navigation";
import { Camera, LineChart, Mail, Power, Trash2, UserRound } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { AccountBadge, BackLink, Notice } from "@/components/admin-nav";
import { Avatar, Card, CardHeader, formatHandicap, PageHeader } from "@/components/ui";
import {
  addHandicap, deletePlayer, invitePlayer, removePhoto, setPlayerActive, updatePlayer, uploadPhoto,
} from "@/lib/admin/actions";
import { getAdminPlayer } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Edit player" };

const SOURCE: Record<string, string> = { golf_canada: "Golf Canada", commissioner: "Commissioner", other: "Other" };

function todayInToronto() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
}

export default async function AdminPlayerPage({ params, searchParams }: PageProps<"/admin/players/[id]">) {
  const [{ id }, { added }] = await Promise.all([params, searchParams]);
  const p = await getAdminPlayer(id);
  if (!p) notFound();
  const hidden = { id: p.id };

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
              <p className="text-muted">{p.firstName} has an account and can sign in.</p>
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
                  <ActionForm action={deletePlayer} hidden={hidden} submitLabel="Remove player" variant="danger" confirm={`Permanently remove ${p.firstName} ${p.lastName}?`} />
                </>
              )}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}

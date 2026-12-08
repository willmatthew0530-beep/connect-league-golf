import Link from "next/link";
import { Bell, Camera, KeyRound, Lock } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { PhotoUploadForm } from "@/components/photo-upload";
import { Avatar, Card, CardHeader, PageHeader } from "@/components/ui";
import { getPlayers, getViewer } from "@/lib/data/league";
import { getPreferences } from "@/lib/data/social";
import { KIND_INFO, NOTIFICATION_KINDS } from "@/lib/notifications";
import { removeMyPhoto, savePreferences, uploadMyPhoto } from "@/lib/social-actions";

export const metadata = { title: "Settings" };

const GROUPS = ["Your matches", "Playoffs", "League"] as const;

export default async function SettingsPage() {
  const [viewer, players, { preferences, emailReady }] = await Promise.all([getViewer(), getPlayers(), getPreferences()]);
  const me = viewer?.playerId ? players.find((p) => p.id === viewer.playerId) ?? null : null;
  const pref = new Map(preferences.map((p) => [p.kind, p]));

  return (
    <>
      <PageHeader title="Settings" description={viewer ? <>Signed in as {viewer.name}. New here? Read <Link href="/welcome" className="font-medium text-forest-700 underline">how the league app works</Link>.</> : undefined} />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title="Notifications" icon={<Bell className="size-4" />} />
          <ActionForm action={savePreferences} submitLabel="Save notification settings" className="px-4 py-4 sm:px-5">
            {!emailReady && (
              <p className="rounded-lg bg-surface px-3 py-2 text-sm text-muted">Email notifications aren&apos;t switched on for the league yet. Your email choices are saved and take effect once the commissioner sets up email.</p>
            )}
            {GROUPS.map((g) => (
              <fieldset key={g} className="rounded-lg border border-line">
                <legend className="ml-3 px-1 text-xs font-semibold uppercase tracking-wider text-forest-900">{g}</legend>
                <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <span />
                  <span className="w-12 text-center">In app</span>
                  <span className="w-12 text-center">Email</span>
                </div>
                <ul className="divide-y divide-line">
                  {NOTIFICATION_KINDS.filter((k) => k.group === g).map((k) => {
                    const p = pref.get(k.kind);
                    return (
                      <li key={k.kind} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-3 py-2.5">
                        <span>
                          <span className="block text-sm font-medium text-ink">{KIND_INFO[k.kind].label}</span>
                          <span className="block text-xs text-muted">{k.description}</span>
                        </span>
                        <label className="flex size-12 cursor-pointer items-center justify-center"><span className="sr-only">{k.label} in the app</span>
                          <input type="checkbox" name={`in_app:${k.kind}`} defaultChecked={p?.inApp} className="size-6 accent-forest-700" />
                        </label>
                        <label className="flex size-12 cursor-pointer items-center justify-center"><span className="sr-only">{k.label} by email</span>
                          <input type="checkbox" name={`email:${k.kind}`} defaultChecked={p?.email} className="size-6 accent-forest-700" />
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            ))}
          </ActionForm>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Profile photo" icon={<Camera className="size-4" />} />
            <div className="space-y-4 px-4 py-4 sm:px-5">
              {me ? (
                <>
                  <div className="flex items-center gap-3">
                    <Avatar name={me} url={me.photoUrl} size="lg" />
                    <p className="text-sm text-muted">Shown on your profile, your team page and next to your comments. Only league members can see it.</p>
                  </div>
                  <PhotoUploadForm action={uploadMyPhoto} submitLabel={me.photoUrl ? "Replace photo" : "Upload photo"} maxSide={800} />
                  {me.photoUrl && <ActionForm action={removeMyPhoto} submitLabel="Remove photo" variant="danger" confirm="Remove your profile photo?" />}
                </>
              ) : (
                <p className="text-sm text-muted">Profile photos are for players. Your account isn&apos;t linked to a player.</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Privacy" icon={<Lock className="size-4" />} />
            <div className="space-y-2 px-4 py-4 text-sm text-muted sm:px-5">
              <p>Other members see your name, photo, team and golf results. Your email address is never shown to them, and the app never asks for a phone number.</p>
              <p>Notification emails go only to you.</p>
            </div>
          </Card>
          <Link href="/account/password" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-4 text-sm font-semibold text-forest-900 hover:border-forest-600 sm:px-5">
            <KeyRound className="size-4 text-gold-500" aria-hidden />Change password
          </Link>
        </div>
      </div>
    </>
  );
}

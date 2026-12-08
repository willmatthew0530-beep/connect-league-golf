import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { BackLink, Notice } from "@/components/admin-nav";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { setMemberActive, setMemberRole } from "@/lib/admin/access-actions";
import { getAccessList } from "@/lib/data/admin";

export const metadata = { title: "Administrators" };

export default async function AccessPage() {
  const { members, viewerId } = await getAccessList();
  const admins = members.filter((m) => m.role === "admin" && m.isActive);

  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader eyebrow="Commissioner" title="Administrators" description="Admins can change every part of the league. Everyone else can only enter their own team's scores, comment and manage their own profile." />
      <Notice tone="info">The league always keeps at least one active admin, and you can&apos;t turn off your own account. Every role change is recorded in the <Link href="/admin/audit?area=accounts" className="font-medium underline">audit log</Link>.</Notice>

      <Card>
        <CardHeader title={`Members · ${members.length} (${admins.length} admin${admins.length === 1 ? "" : "s"})`} icon={<ShieldCheck className="size-4" />} />
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const self = m.id === viewerId;
            const lastAdmin = m.role === "admin" && admins.length <= 1;
            return (
              <li key={m.id} className="px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="min-w-0 flex-1 font-medium text-ink">
                    {m.playerId ? <Link href={`/admin/players/${m.playerId}`} className="hover:text-forest-700 hover:underline">{m.name}</Link> : m.name}
                    {self && <span className="font-normal text-muted"> (you)</span>}
                  </p>
                  {m.role === "admin" && <span className="rounded-full bg-forest-900 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-gold-500">Admin</span>}
                  {!m.isActive && <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Turned off</span>}
                </div>
                {m.email && <p className="break-all text-xs text-muted">{m.email}</p>}
                <details className="mt-2">
                  <summary className="inline-flex min-h-10 cursor-pointer list-none items-center text-sm font-medium text-forest-700">Change access</summary>
                  <div className="mt-2 grid gap-4 rounded-lg border border-line p-3 sm:grid-cols-2">
                    {m.role === "admin" ? (
                      lastAdmin ? <p className="text-sm text-muted">This is the league&apos;s only admin. Make someone else an admin first.</p> : (
                        <ActionForm action={setMemberRole} hidden={{ id: m.id, role: "player" }} submitLabel="Remove admin access" variant="danger" typeToConfirm="REMOVE"
                          warning={self ? "You are removing your own admin access. You won't be able to come back to this page." : `${m.name} will no longer be able to manage the league.`}>
                          {self && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="self_ok" className="size-4 accent-forest-700" required />I understand I&apos;m removing my own access</label>}
                        </ActionForm>
                      )
                    ) : m.isActive ? (
                      <ActionForm action={setMemberRole} hidden={{ id: m.id, role: "admin" }} submitLabel="Make admin" variant="secondary" typeToConfirm="ADMIN"
                        warning={`${m.name} will be able to change seasons, scores, results and other members' access.`} />
                    ) : <p className="text-sm text-muted">Turn the account back on before making them an admin.</p>}
                    {self ? <p className="text-sm text-muted">You can&apos;t turn off your own account.</p> : m.isActive ? (
                      <ActionForm action={setMemberActive} hidden={{ id: m.id, active: "false" }} submitLabel="Turn off account" variant="danger" typeToConfirm="DISABLE"
                        warning="They won't be able to sign in. Their scores and history stay." />
                    ) : (
                      <ActionForm action={setMemberActive} hidden={{ id: m.id, active: "true" }} submitLabel="Turn account back on" variant="secondary" />
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}

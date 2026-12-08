import Link from "next/link";
import { ChevronRight, UserPlus } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { AccountBadge, BackLink, Notice } from "@/components/admin-nav";
import { InviteAllCard } from "@/components/invite-all";
import { Avatar, Card, CardHeader, EmptyState, formatHandicap, PageHeader } from "@/components/ui";
import { createPlayer } from "@/lib/admin/actions";
import { getAdminPlayers } from "@/lib/data/league";

export const metadata = { title: "Manage players" };

const MAX_PLAYERS = 16;

export default async function AdminPlayersPage({ searchParams }: PageProps<"/admin/players">) {
  const { removed } = await searchParams;
  const players = await getAdminPlayers();
  const active = players.filter((p) => p.isActive);

  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader eyebrow="Commissioner" title="Players" description={`${active.length} of ${MAX_PLAYERS} player positions filled. Open a player to invite them, add a photo, update their handicap or change their status.`} />
      {removed && <Notice>Player removed.</Notice>}

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title={`All players · ${players.length}`} />
          {players.length === 0 ? (
            <EmptyState title="No players yet">Add the league&apos;s 16 players using the form.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {players.map((p) => (
                <li key={p.id}>
                  <Link href={`/admin/players/${p.id}`} className={`flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-forest-50/60 sm:px-5 ${p.isActive ? "" : "opacity-70"}`}>
                    <Avatar name={p} url={p.photoUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{p.firstName} {p.lastName}</span>
                      <span className="block truncate text-xs text-muted">{p.team?.name ?? "No team this season"} · HCP {formatHandicap(p.currentHandicapIndex)}</span>
                    </span>
                    <AccountBadge p={p} />
                    <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
        <Card>
          <CardHeader title="Add a player" icon={<UserPlus className="size-4" />} />
          <div className="px-4 py-4 sm:px-5">
            {active.length >= MAX_PLAYERS ? (
              <p className="text-sm text-muted">All {MAX_PLAYERS} positions are filled. Deactivate a player to free a position.</p>
            ) : (
              <ActionForm action={createPlayer} submitLabel="Add player" pendingLabel="Adding…">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="First name" name="first_name" required autoComplete="off" />
                  <Field label="Last name" name="last_name" required />
                </div>
                <Field label="Email" name="email" type="email" inputMode="email" required hint="Used for their invitation and sign-in. If they already have an account, it links automatically." />
              </ActionForm>
            )}
          </div>
        </Card>
        {active.length > 0 && (
          <InviteAllCard
            uninvited={active.filter((p) => p.account === "none").length}
            waiting={active.filter((p) => p.account === "invited").length}
            joined={active.filter((p) => p.account === "linked").length}
          />
        )}
        </div>
      </div>
    </>
  );
}

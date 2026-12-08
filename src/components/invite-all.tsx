import { Mail } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { Card, CardHeader } from "@/components/ui";
import { inviteAllPlayers } from "@/lib/admin/actions";

/** Sends invitations to every active player who hasn't had one yet. */
export function InviteAllCard({ uninvited, waiting, joined }: { uninvited: number; waiting: number; joined: number }) {
  return (
    <Card>
      <CardHeader title="Invitations" icon={<Mail className="size-4" />} />
      <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
        <p className="text-ink">
          <span className="font-semibold">{joined}</span> signed up · <span className="font-semibold">{waiting}</span> invited, not yet signed up · <span className="font-semibold">{uninvited}</span> not invited
        </p>
        <p className="text-muted">
          Each player gets an email with a link to choose a password, then sees a short welcome guide. Their account links to their player by email.
          Supabase&apos;s built-in email sends only a few an hour; if it stops partway, press again later. Resend a lost invitation from the player&apos;s page.
        </p>
        {uninvited > 0 ? (
          <ActionForm action={inviteAllPlayers} submitLabel={`Invite ${uninvited} player${uninvited === 1 ? "" : "s"}`} pendingLabel="Sending…" confirm={`Send invitation emails to ${uninvited} player${uninvited === 1 ? "" : "s"}?`} />
        ) : (
          <p className="font-medium text-win">Everyone has been invited.</p>
        )}
      </div>
    </Card>
  );
}

import { AuthShell } from "@/components/auth-shell";
import { ConfirmInvite } from "./confirm-invite";

export const metadata = { title: "Joining the league" };

export default async function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  return (
    <AuthShell footer="Private league. Accounts are by invitation from the commissioner.">
      <ConfirmInvite tokenHash={str(sp.token_hash)} type={str(sp.type)} next={str(sp.next)} />
    </AuthShell>
  );
}

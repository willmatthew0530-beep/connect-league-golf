import { redirect } from "next/navigation";
import { safeRedirect } from "@/lib/safe-redirect";
import { getViewer } from "@/lib/data/league";
import { signOut } from "@/lib/auth-actions";
import { createClient } from "@/lib/supabase/server";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(safeRedirect(next));
  // Signed in, but the account isn't an active member (not invited, or turned off).
  let waiting = false;
  if (!process.env.LOCAL_SAMPLE_DATA) {
    try {
      const { data } = await (await createClient()).auth.getUser();
      waiting = Boolean(data.user);
    } catch {}
  }

  return (
    <div className="flex flex-1 flex-col bg-forest-900">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-8 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-gold-500/60 font-display text-2xl text-gold-500">C</span>
          <h1 className="mt-4 font-display text-3xl text-white">Connect League Golf</h1>
          <p className="mt-1 text-sm uppercase tracking-[0.2em] text-gold-500">Hidden Lake Golf Club</p>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          {waiting ? (
            <div className="space-y-4 text-sm text-ink">
              <p className="font-semibold text-forest-900">Your account isn&apos;t active</p>
              <p>You&apos;re signed in, but this account hasn&apos;t been added to the league, or the commissioner has turned it off. Ask the commissioner to add you as a player or turn your account on.</p>
              <form action={signOut}><button type="submit" className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 font-semibold text-forest-900 hover:bg-forest-50">Sign out</button></form>
            </div>
          ) : (
            <SignInForm next={typeof next === "string" ? next : undefined} />
          )}
        </div>
        <p className="mt-6 text-center text-sm text-forest-100/70">
          Private league. Accounts are by invitation from the commissioner.
        </p>
      </div>
    </div>
  );
}

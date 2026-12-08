"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, type SignInState } from "@/lib/auth-actions";

export function SignInForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium text-ink">Email</label>
        <input
          id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email}
          className="block min-h-12 w-full rounded-lg border border-line px-3 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium text-ink">Password</label>
        <input
          id="password" name="password" type="password" autoComplete="current-password" required
          className="block min-h-12 w-full rounded-lg border border-line px-3 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100"
        />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
      <button
        type="submit" disabled={pending}
        className="flex min-h-12 w-full items-center justify-center rounded-lg bg-forest-700 text-base font-semibold text-white transition-colors hover:bg-forest-900 disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <Link href="/sign-in/reset" className="flex min-h-11 items-center justify-center text-sm font-medium text-forest-700 hover:underline">Forgot your password?</Link>
    </form>
  );
}

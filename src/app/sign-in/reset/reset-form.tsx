"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, type ResetState } from "@/lib/auth-actions";

export function ResetForm() {
  const [state, action, pending] = useActionState<ResetState, FormData>(requestPasswordReset, {});
  if (state.sent) {
    return (
      <div role="status" className="space-y-3 text-sm text-ink">
        <p className="font-semibold text-forest-900">Check your email</p>
        <p>If {state.email} belongs to a league account, a link to choose a new password is on its way. It can take a few minutes; check your junk folder too.</p>
        <Link href="/sign-in" className="inline-flex min-h-11 items-center font-semibold text-forest-700 hover:underline">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <p className="text-sm text-muted">Enter the email your invitation went to and we&apos;ll send you a link to choose a new password.</p>
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium text-ink">Email</label>
        <input
          id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email}
          className="block min-h-12 w-full rounded-lg border border-line px-3 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100"
        />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
      <button
        type="submit" disabled={pending}
        className="flex min-h-12 w-full items-center justify-center rounded-lg bg-forest-700 text-base font-semibold text-white transition-colors hover:bg-forest-900 disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send reset link"}
      </button>
      <Link href="/sign-in" className="flex min-h-11 items-center justify-center text-sm font-medium text-forest-700 hover:underline">Back to sign in</Link>
    </form>
  );
}

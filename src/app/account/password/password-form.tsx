"use client";

import { useActionState } from "react";
import { setPassword, type PasswordState } from "@/lib/auth-actions";

const INPUT = "block min-h-12 w-full rounded-lg border border-line px-3 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100";

export function PasswordForm({ welcome = false }: { welcome?: boolean }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(setPassword, {});
  return (
    <form action={action} className="space-y-4">
      {welcome && <input type="hidden" name="welcome" value="1" />}
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium text-ink">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className={INPUT} />
        <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="mb-1 block text-sm font-medium text-ink">Confirm password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required className={INPUT} />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
      <button type="submit" disabled={pending} className="flex min-h-12 w-full items-center justify-center rounded-lg bg-forest-700 text-base font-semibold text-white transition-colors hover:bg-forest-900 disabled:opacity-60">
        {pending ? "Saving…" : "Save password and continue"}
      </button>
    </form>
  );
}

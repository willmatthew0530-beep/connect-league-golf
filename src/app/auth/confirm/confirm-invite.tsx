"use client";

import Link from "next/link";
import { safeRedirect } from "@/lib/safe-redirect";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

const OTP_TYPES = new Set(["invite", "magiclink", "recovery", "signup", "email", "email_change"]);

function safeNext(next: string | undefined) {
  return safeRedirect(next, "/account/password");
}

/**
 * Finishes an invitation or email link. Supabase sends people here either
 * with ?token_hash=… (custom email template) or with the session in the URL
 * fragment (#access_token=…, the default invite email). Both end with a
 * signed-in session and a redirect to `next`.
 */
export function ConfirmInvite({ tokenHash, type, next }: { tokenHash?: string; type?: string; next?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const hash = new URLSearchParams(window.location.hash.slice(1));
      let failure: string | null = null;

      if (hash.get("error_description")) {
        failure = hash.get("error_description");
      } else if (tokenHash && type && OTP_TYPES.has(type)) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
        if (error) failure = error.message;
      } else if (hash.get("access_token") && hash.get("refresh_token")) {
        const { error } = await supabase.auth.setSession({
          access_token: hash.get("access_token") as string,
          refresh_token: hash.get("refresh_token") as string,
        });
        if (error) failure = error.message;
      } else {
        const { data } = await supabase.auth.getSession();
        if (!data.session) failure = "This link is missing its sign-in details.";
      }

      if (cancelled) return;
      if (failure) {
        setError(failure);
        return;
      }
      window.history.replaceState(null, "", window.location.pathname);
      router.replace(safeNext(next));
      router.refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [tokenHash, type, next, router]);

  if (error) {
    return (
      <div className="space-y-3 text-sm">
        <p className="font-medium text-ink">This link didn&apos;t work</p>
        <p className="text-muted">It may have expired or already been used. Use &quot;Forgot your password?&quot; on the sign-in page for a new link, or ask the commissioner to send a new invitation. ({error})</p>
        <Link href="/sign-in" className="inline-flex min-h-11 items-center font-semibold text-forest-700 hover:underline">Go to sign in</Link>
      </div>
    );
  }
  return <p role="status" className="text-sm text-muted">Signing you in…</p>;
}

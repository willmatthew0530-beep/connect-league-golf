import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Email delivery for notifications. Optional: it runs only when an email
// service is configured (RESEND_API_KEY and NOTIFY_FROM_EMAIL in Vercel).
// Each email goes to one member only, never to a list, so no one sees anyone
// else's address. Notifications older than two days are never emailed late.

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.NOTIFY_FROM_EMAIL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim());
}

export function siteUrl(): string | null {
  const explicit = process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel}` : null;
}

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function emailHtml(n: { title: string; body: string | null; link: string | null }, origin: string | null) {
  const href = origin && n.link ? `${origin}${n.link}` : origin;
  return `<!doctype html><html><body style="margin:0;background:#f4f4f2;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c2b24">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #e3e6e1" cellpadding="0" cellspacing="0">
<tr><td style="background:#0b2a1f;color:#c8941c;padding:16px 24px;border-radius:12px 12px 0 0;font-size:13px;letter-spacing:2px;text-transform:uppercase">Connect League Golf</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 8px;font-size:20px;color:#0b2a1f">${escape(n.title)}</h1>
${n.body ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.5">${escape(n.body)}</p>` : ""}
${href ? `<a href="${escape(href)}" style="display:inline-block;background:#1d5c43;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:600;font-size:14px">Open in the app</a>` : ""}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e3e6e1;font-size:12px;color:#6b776f">You get this because of your notification settings in Connect League Golf.${origin ? ` <a href="${escape(origin)}/settings" style="color:#1d5c43">Change them</a>.` : ""}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Sends pending notification emails. Returns how many were sent. */
export async function deliverPendingEmails(limit = 50): Promise<{ sent: number; failed: number; expired: number }> {
  const result = { sent: 0, failed: 0, expired: 0 };
  const admin = createAdminClient();
  if (!admin || !emailConfigured()) return result;

  const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const { data: old } = await admin.from("notifications").update({ email_status: "expired" }).eq("email_status", "pending").lt("created_at", cutoff).select("id");
  result.expired = old?.length ?? 0;

  const { data: pending } = await admin
    .from("notifications")
    .select("id, profile_id, title, body, link")
    .eq("email_status", "pending")
    .order("created_at")
    .limit(limit);
  if (!pending?.length) return result;

  const ids = [...new Set(pending.map((n) => n.profile_id))];
  const { data: profiles } = await admin.from("profiles").select("id, email, is_active").in("id", ids);
  const to = new Map((profiles ?? []).filter((p) => p.is_active).map((p) => [p.id, p.email as string]));
  const origin = siteUrl();

  for (const n of pending) {
    const address = to.get(n.profile_id);
    let ok = false;
    if (address) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.NOTIFY_FROM_EMAIL?.trim(),
            to: [address],
            subject: n.title,
            html: emailHtml(n, origin),
            text: [n.title, n.body, origin && n.link ? `${origin}${n.link}` : null].filter(Boolean).join("\n\n"),
          }),
        });
        ok = res.ok;
      } catch {
        ok = false;
      }
    }
    await admin.from("notifications").update({ email_status: ok ? "sent" : "failed", emailed_at: ok ? new Date().toISOString() : null }).eq("id", n.id);
    if (ok) result.sent++;
    else result.failed++;
  }
  return result;
}

/** Sends any new notification emails after the response, when email is set up. */
export function sendEmailsSoon() {
  if (!emailConfigured()) return;
  try {
    after(() => deliverPendingEmails().catch(() => undefined));
  } catch {
    // Outside a request (tests, scripts): the daily job picks them up.
  }
}

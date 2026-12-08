import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { deliverPendingEmails } from "@/lib/email";
import { tomorrowInToronto } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/admin";

// Daily job, run by Vercel Cron (see vercel.json): queues reminders for
// tomorrow's matches, then sends any notification emails still waiting.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.

export const maxDuration = 60;

// Compare digests so the check takes the same time whatever the input.
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });

  const date = tomorrowInToronto();
  const { data: reminders, error } = await admin.rpc("queue_match_reminders", { p_date: date });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const email = await deliverPendingEmails(200);
  return NextResponse.json({ ok: true, date, reminders, email });
}

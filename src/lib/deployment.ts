import "server-only";
import { isSampleData } from "@/lib/data/league";
import { EXPECTED_SCHEMA_VERSION, interpretHealth } from "@/lib/health";
import { createClient } from "@/lib/supabase/server";

// What the commissioner needs to know about the live setup, without ever
// showing a key: each check says only whether something is set.

export interface DeploymentCheck { label: string; ok: boolean; required: boolean; detail: string }

const set = (name: string) => Boolean(process.env[name]?.trim());

export async function deploymentChecks(): Promise<DeploymentCheck[]> {
  let db: DeploymentCheck;
  try {
    const { data, error } = await (await createClient()).rpc("app_health");
    const h = interpretHealth(data, error);
    db = h.status === "connected"
      ? { label: "Database", ok: h.upToDate, required: true, detail: h.upToDate ? `Connected, schema ${h.health.schema_version}, ${h.health.tables} tables.` : `Connected, but at ${h.health.schema_version}. Run the migrations up to ${EXPECTED_SCHEMA_VERSION}.` }
      : { label: "Database", ok: false, required: true, detail: `Not connected: ${h.message}` };
  } catch (e) {
    db = { label: "Database", ok: false, required: true, detail: `Not connected: ${e instanceof Error ? e.message : String(e)}` };
  }
  const production = process.env.VERCEL_ENV === "production";
  return [
    db,
    { label: "Real league data", ok: !isSampleData(), required: true, detail: isSampleData() ? "Sample data is switched on. Remove LOCAL_SAMPLE_DATA." : "Sample data is off; everything shown is from the database." },
    { label: "Production deployment", ok: production, required: false, detail: production ? "Running as Vercel's production deployment." : process.env.VERCEL ? `This is a ${process.env.VERCEL_ENV ?? "preview"} deployment, not production.` : "Not running on Vercel (local copy)." },
    { label: "Invitations", ok: set("SUPABASE_SECRET_KEY"), required: true, detail: set("SUPABASE_SECRET_KEY") ? "The Supabase secret key is set, so invitations can be sent." : "Add SUPABASE_SECRET_KEY in Vercel (type Secret) and redeploy." },
    { label: "Email notifications", ok: set("RESEND_API_KEY") && set("NOTIFY_FROM_EMAIL"), required: false, detail: set("RESEND_API_KEY") && set("NOTIFY_FROM_EMAIL") ? "Email copies of notifications are on." : "Optional. Notifications show in the app; add RESEND_API_KEY and NOTIFY_FROM_EMAIL for email copies." },
    { label: "Daily reminders", ok: set("CRON_SECRET"), required: false, detail: set("CRON_SECRET") ? "The daily reminder job is protected and will run." : "Optional. Add CRON_SECRET in Vercel so the daily match reminders run." },
  ];
}

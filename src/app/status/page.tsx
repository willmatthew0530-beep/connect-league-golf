import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { EXPECTED_SCHEMA_VERSION, interpretHealth } from "@/lib/health";

export const metadata = { title: "System status · Connect League Golf" };

async function HealthCard() {
  await connection(); // always check live, never from a cached page

  let result;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("app_health");
    result = interpretHealth(data, error);
  } catch (e) {
    result = { status: "error" as const, message: e instanceof Error ? e.message : String(e) };
  }

  if (result.status === "error") {
    return (
      <div className="rounded-lg border border-loss/40 bg-white p-6">
        <p className="font-semibold text-loss">Not connected</p>
        <p className="mt-2 text-sm text-muted">{result.message}</p>
      </div>
    );
  }

  const { health, upToDate } = result;
  return (
    <div className="rounded-lg border border-forest-100 bg-white p-6">
      <p className="font-semibold text-win">Connected to Supabase</p>
      <dl className="tabular mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted">Schema version</dt>
        <dd>
          {health.schema_version}
          {!upToDate && (
            <span className="ml-2 text-loss">(app expects {EXPECTED_SCHEMA_VERSION}; run the latest migrations)</span>
          )}
        </dd>
        <dt className="text-muted">Tables</dt>
        <dd>{health.tables}</dd>
        <dt className="text-muted">Database time</dt>
        <dd>{new Date(health.server_time).toLocaleString("en-CA", { timeZone: "America/Toronto" })}</dd>
      </dl>
    </div>
  );
}

export default function StatusPage() {
  return (
    <section className="space-y-4">
      <h1 className="font-display text-3xl text-forest-900">System status</h1>
      <Suspense fallback={<p className="text-muted">Checking the database…</p>}>
        <HealthCard />
      </Suspense>
    </section>
  );
}

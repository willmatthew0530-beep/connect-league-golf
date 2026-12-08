#!/usr/bin/env node
// Checks a deployed copy of the app from the outside, the way a visitor sees
// it. Read-only: it signs nobody in and changes nothing.
//
// Usage: node scripts/check-production.mjs https://your-app.vercel.app

import { readFileSync } from "node:fs";

const base = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\/[^/]+$/.test(base)) {
  console.error("Usage: node scripts/check-production.mjs https://your-app.vercel.app");
  process.exit(2);
}

const expectedSchema = readFileSync(new URL("../src/lib/health.ts", import.meta.url), "utf8").match(/EXPECTED_SCHEMA_VERSION = "(\d+)"/)?.[1];
const results = [];
const check = (ok, label, detail = "") => results.push({ ok: Boolean(ok), label, detail });

async function get(path, init = {}) {
  const res = await fetch(base + path, { redirect: "manual", ...init });
  const text = res.status >= 300 && res.status < 400 ? "" : await res.text();
  return { res, text, location: res.headers.get("location") ?? "" };
}

const SAMPLE_BANNER = /Sample data for a local layout preview/i;

try {
  check(base.startsWith("https://") || /localhost|127\.0\.0\.1/.test(base), "Served over HTTPS", base);

  const status = await get("/status");
  check(status.res.status === 200, "Status page loads", `HTTP ${status.res.status}`);
  check(/Connected to Supabase/.test(status.text), "Connected to the Supabase database", /Not connected/.test(status.text) ? "the page says Not connected: check the Supabase URL and publishable key in Vercel" : "");
  const version = status.text.match(/Schema version<\/dt><dd>(?:<!-- -->)?(\d{14})/)?.[1] ?? status.text.match(/\b(20\d{12})\b/)?.[1];
  check(version === expectedSchema, "Database is up to date", `found ${version ?? "none"}, app expects ${expectedSchema}`);
  const tables = status.text.match(/Tables<\/dt><dd>(?:<!-- -->)?(\d+)/)?.[1];
  check(tables === "30", "All 30 tables exist", `found ${tables ?? "unknown"}`);

  const home = await get("/");
  check(home.res.status >= 300 && home.res.status < 400 && home.location.includes("/sign-in"), "Signed-out visitors are sent to sign in", `HTTP ${home.res.status} ${home.location}`);
  check(!SAMPLE_BANNER.test(home.text), "No sample data on the home page");

  for (const path of ["/admin", "/standings", "/welcome", "/admin/setup"]) {
    const r = await get(path);
    check(r.res.status >= 300 && r.res.status < 400 && r.location.includes("/sign-in"), `${path} needs sign-in`, `HTTP ${r.res.status}`);
  }

  const signIn = await get("/sign-in");
  check(signIn.res.status === 200, "Sign-in page loads", `HTTP ${signIn.res.status}`);
  check(/Forgot your password\?/.test(signIn.text), "Sign-in page offers password reset");
  check(!SAMPLE_BANNER.test(signIn.text), "No sample-data banner");
  const h = signIn.res.headers;
  check(h.get("x-frame-options") === "DENY", "Other sites can't frame the app");
  check(h.get("x-content-type-options") === "nosniff", "Content sniffing is off");
  check(!base.startsWith("https://") || /max-age=\d+/.test(h.get("strict-transport-security") ?? ""), "Browsers are told to always use HTTPS");
  check(!h.get("x-powered-by"), "Server software isn't advertised");

  const reset = await get("/sign-in/reset");
  check(reset.res.status === 200, "Password reset page loads", `HTTP ${reset.res.status}`);

  const cron = await get("/api/cron/daily");
  check(cron.res.status === 401, "Daily job refuses callers without the secret", `HTTP ${cron.res.status}`);
  const cronBad = await get("/api/cron/daily", { headers: { authorization: "Bearer wrong" } });
  check(cronBad.res.status === 401, "Daily job refuses a wrong secret", `HTTP ${cronBad.res.status}`);
} catch (e) {
  check(false, "Site reachable", e instanceof Error ? e.message : String(e));
}

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.label}${r.detail && !r.ok ? `  (${r.detail})` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} check${failed === 1 ? "" : "s"} failed.` : `\nAll ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);

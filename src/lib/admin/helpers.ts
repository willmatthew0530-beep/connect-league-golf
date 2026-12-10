import "server-only";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { sendEmailsSoon, siteUrl } from "@/lib/email";
import { confirmPhrase } from "@/lib/league/admin";
import { createClient } from "@/lib/supabase/server";

// Shared by the admin server actions.

export interface ActionState {
  ok?: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export async function adminDb() {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new Error("Please sign in again.");
  const { data: isAdmin } = await db.rpc("is_admin");
  if (!isAdmin) throw new Error("Only an admin can do that.");
  return { db, userId: data.user.id };
}

/** Runs an admin action and turns any failure into a message for the form. */
export async function run(fn: () => Promise<string | void>, paths: string[] = ["/admin"]): Promise<ActionState> {
  try {
    const ok = await fn();
    for (const p of paths) revalidatePath(p, "layout");
    sendEmailsSoon();
    return { ok: ok || "Saved." };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    return { error: friendly(e instanceof Error ? e.message : String(e)) };
  }
}

/** Server half of the type-to-confirm safeguard: the form must carry the word. */
export function requireTyped(formData: FormData, word: string) {
  if (!confirmPhrase(word, formData.get("confirm_text"))) throw new Error(`Type ${word} to confirm.`);
}

export function friendly(message: string): string {
  if (message.includes("players_email_key")) return "A player with that email already exists.";
  if (message.includes("teams_season_name_key")) return "Another team this season already has that name.";
  if (message.includes("teams_season_id_slug_key")) return "Another team this season already has a very similar name.";
  if (message.includes("handicaps_player_id_effective_date_key")) return "There is already a handicap entry for that date. Pick another date.";
  if (message.includes("seasons_name_key")) return "A season with that name already exists.";
  if (message.includes("seasons_one_running_idx")) return "Another season is already running. Complete it first.";
  if (message.includes("holes_course_id_stroke_index_key")) return "Two holes have the same stroke index. Each stroke index (1 to 18) can only be used once.";
  if (message.includes("courses_facility_name_key")) return "A course with that name already exists.";
  if (message.includes("tees_course_id_name_key")) return "This course already has a tee with that name.";
  if (message.includes("violates foreign key") || message.includes("still referenced")) return "This record has history attached, so it can't be deleted.";
  return message;
}

export function check<T>(schema: z.ZodType<T>, formData: FormData): T {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
  return parsed.data;
}

export const uuid = z.uuid("Something went wrong; reload the page.");
export const name = (label: string) => z.string().trim().min(1, `${label} is required.`).max(60, `${label} is too long.`);
export const optionalText = z.string().trim().max(500).optional().transform((v) => (v ? v : null));

export function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "team";
}

/**
 * Where email links (invites, password resets) should send people. In
 * production that is always the public site address, never the address the
 * admin happens to be using: a Vercel deployment URL sits behind Vercel's
 * login wall, so players can't open it.
 */
export async function siteOrigin() {
  if (process.env.VERCEL_ENV === "production") {
    const fixed = siteUrl();
    if (fixed) return fixed;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}


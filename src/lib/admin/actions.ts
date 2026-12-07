"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface ActionState {
  ok?: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function adminDb() {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new Error("Please sign in again.");
  const { data: isAdmin } = await db.rpc("is_admin");
  if (!isAdmin) throw new Error("Only an admin can do that.");
  return { db, userId: data.user.id };
}

/** Runs an admin action and turns any failure into a message for the form. */
async function run(fn: () => Promise<string | void>, paths: string[] = ["/admin"]): Promise<ActionState> {
  try {
    const ok = await fn();
    for (const p of paths) revalidatePath(p, "layout");
    return { ok: ok || "Saved." };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    return { error: friendly(e instanceof Error ? e.message : String(e)) };
  }
}

function friendly(message: string): string {
  if (message.includes("players_email_key")) return "A player with that email already exists.";
  if (message.includes("teams_season_name_key")) return "Another team this season already has that name.";
  if (message.includes("teams_season_id_slug_key")) return "Another team this season already has a very similar name.";
  if (message.includes("handicaps_player_id_effective_date_key")) return "There is already a handicap entry for that date. Pick another date.";
  if (message.includes("seasons_name_key")) return "A season with that name already exists.";
  if (message.includes("seasons_one_running_idx")) return "Another season is already running. Complete it first.";
  if (message.includes("violates foreign key") || message.includes("still referenced")) return "This record has history attached, so it can't be deleted.";
  return message;
}

function check<T>(schema: z.ZodType<T>, formData: FormData): T {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
  return parsed.data;
}

const uuid = z.uuid("Something went wrong; reload the page.");
const name = (label: string) => z.string().trim().min(1, `${label} is required.`).max(60, `${label} is too long.`);
const optionalText = z.string().trim().max(500).optional().transform((v) => (v ? v : null));

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "team";
}

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

const playerSchema = z.object({
  first_name: name("First name"),
  last_name: name("Last name"),
  email: z.email("Enter a valid email address.").transform((e) => e.toLowerCase()),
});

export async function createPlayer(_: ActionState, formData: FormData): Promise<ActionState> {
  let newId: string | null = null;
  const state = await run(async () => {
    const { db } = await adminDb();
    const values = check(playerSchema, formData);
    const { data, error } = await db.from("players").insert(values).select("id").single();
    if (error) throw new Error(error.message);
    newId = data.id;
    return `${values.first_name} ${values.last_name} added.`;
  }, ["/admin", "/players"]);
  if (newId) redirect(`/admin/players/${newId}?added=1`);
  return state;
}

export async function updatePlayer(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const values = check(playerSchema, formData);
    const { error } = await db.from("players").update(values).eq("id", id);
    if (error) throw new Error(error.message);
    return "Player details saved.";
  }, ["/admin", "/players"]);
}

export async function deletePlayer(_: ActionState, formData: FormData): Promise<ActionState> {
  let deleted = false;
  const state = await run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { data: player } = await db.from("players").select("photo_path").eq("id", id).maybeSingle();
    const { data, error } = await db.from("players").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) {
      throw new Error("This player has history (a team, a handicap record or an account), so they can't be deleted. Deactivate them instead; their records stay in league history.");
    }
    if (player?.photo_path) await db.storage.from("player-photos").remove([player.photo_path]);
    deleted = true;
  }, ["/admin", "/players"]);
  if (deleted) redirect("/admin/players?removed=1");
  return state;
}

export async function setPlayerActive(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const active = formData.get("active") === "true";
    const { error } = await db.rpc("set_player_active", { p_player_id: id, p_is_active: active });
    if (error) throw new Error(error.message);
    return active ? "Player and account activated." : "Player and account deactivated. Their history is kept.";
  }, ["/admin", "/players"]);
}

const handicapSchema = z.object({
  player_id: uuid,
  handicap_index: z
    .string()
    .trim()
    .regex(/^\+?-?\d{1,2}(\.\d)?$/, "Enter the index with one decimal, e.g. 12.4 (use +2.1 for a plus handicap).")
    .transform((v) => (v.startsWith("+") ? -Number(v.slice(1)) : Number(v)))
    .refine((v) => v >= -10 && v <= 54, "A handicap index is between +10.0 and 54.0."),
  effective_date: z.iso.date("Pick the date the index took effect."),
  source: z.enum(["golf_canada", "commissioner", "other"]),
  source_reference: optionalText,
});

export async function addHandicap(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const values = check(handicapSchema, formData);
    if (values.source === "other" && !values.source_reference) throw new Error("Describe where this index comes from.");
    const { error } = await db.from("handicaps").insert(values);
    if (error) throw new Error(error.message);
    return "Handicap recorded. The previous value stays in the history.";
  }, ["/admin", "/players"]);
}

const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function uploadPhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a photo to upload.");
    const ext = PHOTO_TYPES[file.type];
    if (!ext) throw new Error("Use a JPEG, PNG or WebP image.");
    if (file.size > 4 * 1024 * 1024) throw new Error("The photo must be under 4 MB.");

    const { data: player } = await db.from("players").select("photo_path").eq("id", id).maybeSingle();
    const path = `${id}/${Date.now()}.${ext}`;
    const { error: upErr } = await db.storage.from("player-photos").upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) throw new Error(upErr.message);
    const { error } = await db.from("players").update({ photo_path: path }).eq("id", id);
    if (error) throw new Error(error.message);
    if (player?.photo_path) await db.storage.from("player-photos").remove([player.photo_path]);
    return "Photo updated.";
  }, ["/admin", "/players", "/teams"]);
}

export async function removePhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { data: player } = await db.from("players").select("photo_path").eq("id", id).maybeSingle();
    if (!player?.photo_path) return "No photo to remove.";
    const { error } = await db.from("players").update({ photo_path: null }).eq("id", id);
    if (error) throw new Error(error.message);
    await db.storage.from("player-photos").remove([player.photo_path]);
    return "Photo removed.";
  }, ["/admin", "/players", "/teams"]);
}

export async function invitePlayer(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { data: player, error } = await db.from("players").select("id, first_name, last_name, email, user_id").eq("id", id).single();
    if (error) throw new Error(error.message);
    if (player.user_id) throw new Error("This player already has an account.");

    const admin = createAdminClient();
    if (!admin) {
      throw new Error("Invitations need the Supabase secret key. Add SUPABASE_SECRET_KEY in Vercel (see docs/supabase-setup.md), redeploy, and try again.");
    }
    const origin = await siteOrigin();
    const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(player.email, {
      redirectTo: `${origin}/auth/confirm?next=/account/password`,
      data: { full_name: `${player.first_name} ${player.last_name}` },
    });
    if (inviteError) {
      if (/already/i.test(inviteError.message)) throw new Error("That email already has an account. It will link to this player automatically.");
      throw new Error(`Supabase could not send the invitation: ${inviteError.message}`);
    }
    await db.from("players").update({ invited_at: new Date().toISOString() }).eq("id", id);
    return `Invitation sent to ${player.email}.`;
  });
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------

const seasonSchema = z
  .object({
    name: z.string().trim().min(1, "Season name is required.").max(80),
    start_date: z.iso.date("Pick a start date."),
    end_date: z.iso.date("Pick an end date."),
  })
  .refine((v) => v.end_date >= v.start_date, "The end date must be after the start date.");

export async function createSeason(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const values = check(seasonSchema, formData);
    const { error } = await db.from("seasons").insert(values);
    if (error) throw new Error(error.message);
    return `${values.name} created as a draft. Add its 8 teams next.`;
  }, ["/admin", "/"]);
}

export async function updateSeason(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const values = check(seasonSchema, formData);
    const { error } = await db.from("seasons").update(values).eq("id", id);
    if (error) throw new Error(error.message);
    return "Season saved.";
  }, ["/admin", "/"]);
}

const NEXT_STATUS = z.enum(["scheduled", "active", "playoffs", "completed"]);

export async function setSeasonStatus(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const status = NEXT_STATUS.parse(formData.get("status"));
    const { error } = await db.from("seasons").update({ status }).eq("id", id);
    if (error) throw new Error(error.message);
    return status === "scheduled" ? "Season published. Partners are now permanent for this season." : "Season status updated.";
  }, ["/admin", "/"]);
}

export async function deleteSeason(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    await db.from("teams").delete().eq("season_id", id);
    const { data, error } = await db.from("seasons").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Only draft seasons can be deleted.");
    return "Draft season deleted.";
  }, ["/admin", "/"]);
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

const teamSchema = z
  .object({
    season_id: uuid,
    name: name("Team name"),
    player_1_id: z.uuid("Choose the first player."),
    player_2_id: z.uuid("Choose the second player."),
  })
  .refine((v) => v.player_1_id !== v.player_2_id, "Choose two different players.");

export async function createTeam(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const values = check(teamSchema, formData);
    const { error } = await db.from("teams").insert({ ...values, slug: slugify(values.name) });
    if (error) throw new Error(error.message);
    return `${values.name} added.`;
  }, ["/admin", "/", "/standings", "/players"]);
}

export async function renameTeam(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const teamName = name("Team name").parse(formData.get("name"));
    const { error } = await db.from("teams").update({ name: teamName, slug: slugify(teamName) }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Team name saved. Results stay with the team.";
  }, ["/admin", "/", "/standings", "/players", "/teams"]);
}

export async function changePartners(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const values = check(teamSchema, formData);
    const { error } = await db.from("teams").update({ player_1_id: values.player_1_id, player_2_id: values.player_2_id }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Partners updated.";
  }, ["/admin", "/", "/standings", "/players", "/teams"]);
}

export async function deleteTeam(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { data, error } = await db.from("teams").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Teams can only be removed while the season is a draft.");
    return "Team removed.";
  }, ["/admin", "/", "/standings", "/players"]);
}

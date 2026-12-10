"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminDb, check, requireTyped, name, optionalText, run, siteOrigin, slugify, uuid, type ActionState } from "./helpers";

export type { ActionState };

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
    requireTyped(formData, "DELETE");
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

async function sendInvite(email: string, fullName: string) {
  const admin = createAdminClient();
  if (!admin) {
    throw new Error("Invitations need the Supabase secret key. Add SUPABASE_SECRET_KEY in Vercel (see docs/supabase-setup.md), redeploy, and try again.");
  }
  const origin = await siteOrigin();
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/account/password?welcome=1")}`,
    data: { full_name: fullName },
  });
  return error;
}

async function sendPasswordLink(email: string) {
  const admin = createAdminClient();
  if (!admin) throw new Error("Invitations need the Supabase secret key. Add SUPABASE_SECRET_KEY in Vercel (see docs/supabase-setup.md), redeploy, and try again.");
  const origin = await siteOrigin();
  const { error } = await admin.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/account/password?welcome=1")}`,
  });
  return error;
}

export async function invitePlayer(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { data: row, error } = await db.from("players").select("id, first_name, last_name, user_id").eq("id", id).single();
    if (error) throw new Error(error.message);
    const { data: emails } = await db.rpc("admin_player_emails");
    const email = ((emails ?? []) as { player_id: string; email: string }[]).find((e) => e.player_id === id)?.email;
    if (!email) throw new Error("This player has no email address on file.");
    // Someone who already has a login (say they clicked an earlier invite but
    // never set a password) gets a fresh link to set one instead.
    const inviteError = row.user_id ? { message: "already registered" } : await sendInvite(email, `${row.first_name} ${row.last_name}`);
    if (inviteError) {
      if (!/already/i.test(inviteError.message)) throw new Error(`Supabase could not send the invitation: ${inviteError.message}`);
      const linkError = await sendPasswordLink(email);
      if (linkError) throw new Error(`Supabase could not send the link: ${linkError.message}`);
      await db.from("players").update({ invited_at: new Date().toISOString() }).eq("id", id);
      return `${row.first_name} already has a login, so a new link to set a password was sent to ${email}.`;
    }
    await db.from("players").update({ invited_at: new Date().toISOString() }).eq("id", id);
    return `Invitation sent to ${email}.`;
  });
}

/**
 * Invites every active player who has no account and hasn't been invited yet.
 * Stops at the first rate-limit error so the rest can be sent later; players
 * already invited are skipped (resend those one at a time).
 */
export async function inviteAllPlayers(_: ActionState, _formData: FormData): Promise<ActionState> {
  void _formData;
  return run(async () => {
    const { db } = await adminDb();
    const { data: rows, error } = await db.from("players").select("id, first_name, last_name, user_id, invited_at, is_active").eq("is_active", true).is("user_id", null).is("invited_at", null);
    if (error) throw new Error(error.message);
    if (!rows?.length) return "Everyone active has already been invited or has an account.";
    const { data: emails } = await db.rpc("admin_player_emails");
    const emailOf = new Map(((emails ?? []) as { player_id: string; email: string }[]).map((e) => [e.player_id, e.email]));

    let sent = 0;
    const skipped: string[] = [];
    for (const p of rows) {
      const email = emailOf.get(p.id);
      const name = `${p.first_name} ${p.last_name}`;
      if (!email) { skipped.push(`${name} (no email)`); continue; }
      const err = await sendInvite(email, name);
      if (err) {
        if (/already/i.test(err.message)) { skipped.push(`${name} (already has an account; it links automatically)`); continue; }
        const left = rows.length - sent - skipped.length;
        const why = /rate|too many|limit/i.test(err.message)
          ? "Supabase's email limit was reached. Wait an hour, or set up custom SMTP in Supabase, then press the button again"
          : `Supabase said: ${err.message}`;
        throw new Error(`Sent ${sent}. ${why}; ${left} still to invite.${skipped.length ? ` Skipped: ${skipped.join(", ")}.` : ""}`);
      }
      await db.from("players").update({ invited_at: new Date().toISOString() }).eq("id", p.id);
      sent++;
    }
    return `Sent ${sent} invitation${sent === 1 ? "" : "s"}.${skipped.length ? ` Skipped: ${skipped.join(", ")}.` : ""}`;
  }, ["/admin", "/admin/players", "/admin/setup"]);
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
    return `${values.name} created as a draft. Add its 4 teams next.`;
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

// Playoffs start by confirming the bracket; a season is completed by archiving it.
const NEXT_STATUS = z.enum(["scheduled", "active"]);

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
    requireTyped(formData, "DELETE");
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
    requireTyped(formData, "DELETE");
    const id = uuid.parse(formData.get("id"));
    const { data, error } = await db.from("teams").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Teams can only be removed while the season is a draft.");
    return "Team removed.";
  }, ["/admin", "/", "/standings", "/players"]);
}

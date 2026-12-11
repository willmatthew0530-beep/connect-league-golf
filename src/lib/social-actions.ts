"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendly, type ActionState } from "@/lib/admin/helpers";
import { sendEmailsSoon } from "@/lib/email";
import { NOTIFICATION_KINDS } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Member actions: notifications, preferences, comments, photos, team
// descriptions, and the commissioner's announcements. The database enforces
// who may do what; these only validate input and report back.

async function member() {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new Error("Please sign in again.");
  return { db, userId: data.user.id };
}

async function attempt(fn: () => Promise<string>, paths: string[]): Promise<ActionState> {
  try {
    const ok = await fn();
    for (const p of paths) revalidatePath(p, "layout");
    sendEmailsSoon();
    return { ok };
  } catch (e) {
    return { error: friendly(e instanceof Error ? e.message : String(e)) };
  }
}

const uuid = z.uuid("Something went wrong; reload the page.");
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function photoFile(formData: FormData, maxMb: number) {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a photo to upload.");
  const ext = PHOTO_TYPES[file.type];
  if (!ext) throw new Error("Use a JPEG, PNG or WebP image.");
  if (file.size > maxMb * 1024 * 1024) throw new Error(`The photo must be under ${maxMb} MB.`);
  return { file, ext };
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export async function markAllRead(): Promise<ActionState> {
  return attempt(async () => {
    const { db, userId } = await member();
    const { error } = await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("profile_id", userId).is("read_at", null);
    if (error) throw new Error(error.message);
    return "All caught up.";
  }, ["/"]);
}

export async function markRead(id: number): Promise<void> {
  const { db, userId } = await member();
  await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("profile_id", userId).is("read_at", null);
  revalidatePath("/", "layout");
}

export async function savePreferences(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db, userId } = await member();
    const rows = NOTIFICATION_KINDS.map((k) => ({
      profile_id: userId, kind: k.kind,
      in_app: formData.get(`in_app:${k.kind}`) === "on",
      email: formData.get(`email:${k.kind}`) === "on",
      updated_at: new Date().toISOString(),
    }));
    const { error } = await db.from("notification_preferences").upsert(rows, { onConflict: "profile_id,kind" });
    if (error) throw new Error(error.message);
    return "Notification settings saved.";
  }, ["/settings"]);
}

// ---------------------------------------------------------------------------
// Announcements (admins; the database refuses everyone else)
// ---------------------------------------------------------------------------

const announcementSchema = z.object({
  title: z.string().trim().min(1, "Add a title.").max(120, "Keep the title under 120 characters."),
  body: z.string().trim().min(1, "Write the announcement.").max(4000, "Keep it under 4,000 characters."),
  pinned: z.string().optional().transform((v) => v === "on"),
});

export async function postAnnouncement(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await member();
    const v = announcementSchema.parse(Object.fromEntries(formData));
    const id = formData.get("id");
    const { error } = id
      ? await db.from("announcements").update(v).eq("id", uuid.parse(id))
      : await db.from("announcements").insert(v);
    if (error) throw new Error(error.message.includes("row-level security") ? "Only the commissioner can post announcements." : error.message);
    return id ? "Announcement updated." : "Announcement posted. Members are being notified.";
  }, ["/clubhouse", "/"]);
}

export async function deleteAnnouncement(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await member();
    const { error } = await db.from("announcements").delete().eq("id", uuid.parse(formData.get("id")));
    if (error) throw new Error(error.message);
    return "Announcement removed.";
  }, ["/clubhouse", "/"]);
}

// ---------------------------------------------------------------------------
// Match comments
// ---------------------------------------------------------------------------

const commentBody = z.string().trim().min(1, "Write a comment.").max(1000, "Keep comments under 1,000 characters.");

export async function addComment(_: ActionState, formData: FormData): Promise<ActionState> {
  const matchId = uuid.parse(formData.get("match_id"));
  return attempt(async () => {
    const { db, userId } = await member();
    const { error } = await db.from("match_comments").insert({ match_id: matchId, author_id: userId, body: commentBody.parse(formData.get("body")) });
    if (error) throw new Error(error.message.includes("row-level security") ? "Only league members can comment." : error.message);
    return "Comment posted.";
  }, [`/matches/${matchId}`]);
}

export async function editComment(_: ActionState, formData: FormData): Promise<ActionState> {
  const matchId = uuid.parse(formData.get("match_id"));
  return attempt(async () => {
    const { db } = await member();
    const { data, error } = await db.from("match_comments")
      .update({ body: commentBody.parse(formData.get("body")), edited_at: new Date().toISOString() })
      .eq("id", uuid.parse(formData.get("id"))).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("You can only edit your own comments.");
    return "Comment updated.";
  }, [`/matches/${matchId}`]);
}

export async function removeComment(_: ActionState, formData: FormData): Promise<ActionState> {
  const matchId = uuid.parse(formData.get("match_id"));
  return attempt(async () => {
    const { db } = await member();
    const { error } = await db.rpc("remove_match_comment", { p_comment_id: uuid.parse(formData.get("id")) });
    if (error) throw new Error(error.message);
    return "Comment removed.";
  }, [`/matches/${matchId}`]);
}

// ---------------------------------------------------------------------------
// Team descriptions
// ---------------------------------------------------------------------------

export async function saveTeamDescription(_: ActionState, formData: FormData): Promise<ActionState> {
  const teamId = uuid.parse(formData.get("team_id"));
  return attempt(async () => {
    const { db } = await member();
    const description = z.string().trim().max(500, "Keep it under 500 characters.").parse(formData.get("description") ?? "");
    const { error } = await db.rpc("set_team_description", { p_team_id: teamId, p_description: description });
    if (error) throw new Error(error.message);
    return "Team description saved.";
  }, [`/teams/${teamId}`]);
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

export async function uploadMyPhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await member();
    const { data: playerId } = await db.rpc("current_player_id");
    if (!playerId) throw new Error("Only players can set a profile photo.");
    const { file, ext } = photoFile(formData, 4);
    const path = `${playerId}/${Date.now()}.${ext}`;
    const { error: upErr } = await db.storage.from("player-photos").upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) throw new Error(upErr.message);
    const { data: old, error } = await db.rpc("set_my_photo", { p_path: path });
    if (error) {
      await db.storage.from("player-photos").remove([path]);
      throw new Error(error.message);
    }
    if (old) await db.storage.from("player-photos").remove([old as string]);
    return "Profile photo updated.";
  }, ["/settings", "/players", "/teams"]);
}

export async function removeMyPhoto(): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await member();
    const { data: old, error } = await db.rpc("set_my_photo", { p_path: null });
    if (error) throw new Error(error.message);
    if (old) await db.storage.from("player-photos").remove([old as string]);
    return "Profile photo removed.";
  }, ["/settings", "/players", "/teams"]);
}

export async function shareLeaguePhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  const matchId = formData.get("match_id") ? uuid.parse(formData.get("match_id")) : null;
  return attempt(async () => {
    const { db, userId } = await member();
    const caption = z.string().trim().max(500, "Keep it under 500 characters.").parse(formData.get("caption") ?? "") || null;
    const raw = formData.get("photo");
    const hasPhoto = raw instanceof File && raw.size > 0;
    if (!hasPhoto && !caption) throw new Error("Add a photo or write something about your round.");
    let path: string | null = null;
    if (hasPhoto) {
      const { file, ext } = photoFile(formData, 8);
      path = `${userId}/${Date.now()}.${ext}`;
      const { error: upErr } = await db.storage.from("league-photos").upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw new Error(upErr.message);
    }
    const { error } = await db.from("league_photos").insert({ uploader_id: userId, match_id: matchId, path, caption });
    if (error) {
      if (path) await db.storage.from("league-photos").remove([path]);
      throw new Error(error.message);
    }
    return "Posted to the Clubhouse.";
  }, matchId ? [`/matches/${matchId}`, "/clubhouse"] : ["/clubhouse"]);
}

/** Likes a Clubhouse post, or takes the like back if you already liked it. */
export async function toggleLike(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db, userId } = await member();
    const id = uuid.parse(formData.get("id"));
    const { data, error } = await db.from("clubhouse_likes").delete().eq("photo_id", id).eq("user_id", userId).select("photo_id");
    if (error) throw new Error(error.message);
    if (!data?.length) {
      const { error: insErr } = await db.from("clubhouse_likes").insert({ photo_id: id, user_id: userId });
      if (insErr) throw new Error(insErr.message);
    }
    return "";
  }, ["/clubhouse"]);
}

export async function removeLeaguePhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await member();
    const id = uuid.parse(formData.get("id"));
    const { data, error } = await db.from("league_photos").delete().eq("id", id).select("path, match_id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("You can only remove posts you shared.");
    if (data[0].path) await db.storage.from("league-photos").remove([data[0].path as string]);
    return "Post removed.";
  }, ["/clubhouse", "/matches"]);
}

// ---------------------------------------------------------------------------
// Team photos: the commissioner or either partner can set one. Stored in
// player-photos under teams/<team id>/ with the server key, after checking
// who is asking.
// ---------------------------------------------------------------------------

async function teamPhotoAccess(teamId: string) {
  const { db } = await member();
  const [{ data: team }, { data: isAdmin }, { data: playerId }] = await Promise.all([
    db.from("teams").select("id, player_1_id, player_2_id, logo_url").eq("id", teamId).maybeSingle(),
    db.rpc("is_admin"),
    db.rpc("current_player_id"),
  ]);
  if (!team) throw new Error("That team doesn't exist.");
  if (!isAdmin && playerId !== team.player_1_id && playerId !== team.player_2_id) throw new Error("Only the team's players or the commissioner can change its photo.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Team photos need the Supabase secret key in Vercel.");
  return { admin, old: (team.logo_url as string | null) ?? null };
}

async function dropTeamPhoto(admin: NonNullable<ReturnType<typeof createAdminClient>>, path: string | null) {
  if (!path || /^https?:/i.test(path)) return;
  // A team carried into a new season shares its photo; keep it while in use.
  const { count } = await admin.from("teams").select("id", { count: "exact", head: true }).eq("logo_url", path);
  if (!count) await admin.storage.from("player-photos").remove([path]);
}

const TEAM_PATHS = ["/", "/standings", "/teams", "/matches", "/admin"];

export async function uploadTeamPhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const teamId = uuid.parse(formData.get("id"));
    const { admin, old } = await teamPhotoAccess(teamId);
    const { file, ext } = photoFile(formData, 4);
    const path = `teams/${teamId}/${Date.now()}.${ext}`;
    const { error: upErr } = await admin.storage.from("player-photos").upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) throw new Error(upErr.message);
    const { error } = await admin.from("teams").update({ logo_url: path }).eq("id", teamId);
    if (error) throw new Error(error.message);
    await dropTeamPhoto(admin, old);
    return "Team photo updated.";
  }, TEAM_PATHS);
}

export async function removeTeamPhoto(_: ActionState, formData: FormData): Promise<ActionState> {
  return attempt(async () => {
    const teamId = uuid.parse(formData.get("id"));
    const { admin, old } = await teamPhotoAccess(teamId);
    if (!old) return "No photo to remove.";
    const { error } = await admin.from("teams").update({ logo_url: null }).eq("id", teamId);
    if (error) throw new Error(error.message);
    await dropTeamPhoto(admin, old);
    return "Team photo removed.";
  }, TEAM_PATHS);
}

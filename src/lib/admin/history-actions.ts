"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { buildSeasonSnapshot } from "@/lib/data/history";
import { adminDb, check, requireTyped, run, uuid, type ActionState } from "./helpers";

const HISTORY_PATHS = ["/admin", "/history", "/players"];

function friendlyHistory(message: string): string {
  if (message.includes("season_awards_winner_key")) return "That winner already has this award for the season.";
  if (message.includes("award_types_name_key")) return "There is already an award with that name.";
  if (message.includes("player_of_week_season_id_week_number_key")) return "That week already has a Player of the Week.";
  if (message.includes("season_awards_award_type_id_fkey")) return "This award has winners in league history, so it can't be deleted. Retire it instead.";
  return message;
}

async function guarded(fn: () => Promise<string | void>, paths = HISTORY_PATHS) {
  const result = await run(fn, paths);
  return result.error ? { error: friendlyHistory(result.error) } : result;
}

const citation = z.string().trim().max(200, "Keep the note under 200 characters.").optional().transform((v) => (v ? v : null));
const method = z.enum(["suggested", "manual"]).default("manual");

// ---------------------------------------------------------------------------
// Awards
// ---------------------------------------------------------------------------

const awardSchema = z.object({
  season_id: uuid,
  award_type_id: uuid,
  winner: z.string().regex(/^(player|team):[0-9a-f-]{36}$/i, "Choose a winner."),
  citation,
  method,
});

export async function giveAward(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const v = check(awardSchema, formData);
    const [kind, id] = v.winner.split(":");
    const { error } = await db.from("season_awards").insert({
      season_id: v.season_id, award_type_id: v.award_type_id, award_name: "-", citation: v.citation, method: v.method,
      player_id: kind === "player" ? id : null, team_id: kind === "team" ? id : null,
    });
    if (error) throw new Error(error.message);
    return "Award given.";
  });
}

export async function removeAward(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const { error } = await db.from("season_awards").delete().eq("id", uuid.parse(formData.get("id")));
    if (error) throw new Error(error.message);
    return "Award removed. The change is kept in the audit log.";
  });
}

const awardTypeSchema = z.object({
  name: z.string().trim().min(1, "Name the award.").max(60, "Keep the name under 60 characters."),
  description: z.string().trim().max(300).optional().transform((v) => (v ? v : null)),
  subject: z.enum(["player", "team"]),
  metric: z.enum(["manual", "mvp", "regular_season_leader", "most_improved", "lowest_handicap", "best_scoring_average", "most_birdies", "playoff_performance", "most_consistent"]),
  sort_order: z.coerce.number().int().min(0).max(999).default(100),
}).refine((v) => v.metric !== "regular_season_leader" || v.subject === "team", "That suggestion picks a team, so the award must go to a team.")
  .refine((v) => ["manual", "regular_season_leader"].includes(v.metric) || v.subject === "player", "That suggestion picks a player, so the award must go to a player.");

export async function saveAwardType(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const v = check(awardTypeSchema, formData);
    const id = formData.get("id");
    if (id) {
      const { error } = await db.from("award_types").update(v).eq("id", uuid.parse(id));
      if (error) throw new Error(error.message);
      return "Award saved. Winners from past seasons keep the name they were given.";
    }
    const { error } = await db.from("award_types").insert(v);
    if (error) throw new Error(error.message);
    return `${v.name} added.`;
  });
}

export async function setAwardTypeActive(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const active = formData.get("is_active") === "true";
    const { error } = await db.from("award_types").update({ is_active: active }).eq("id", uuid.parse(formData.get("id")));
    if (error) throw new Error(error.message);
    return active ? "Award brought back." : "Award retired. Past winners stay in history.";
  });
}

export async function deleteAwardType(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    requireTyped(formData, "DELETE");
    const { error } = await db.from("award_types").delete().eq("id", uuid.parse(formData.get("id")));
    if (error) throw new Error(error.message);
    return "Award deleted.";
  });
}

// ---------------------------------------------------------------------------
// Player of the Week
// ---------------------------------------------------------------------------

const weekSchema = z.object({
  season_id: uuid,
  week_number: z.coerce.number().int().min(1).max(52),
  player_id: z.uuid("Choose a player."),
  citation,
  method,
});

export async function approvePlayerOfWeek(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const v = check(weekSchema, formData);
    const { error } = await db.from("player_of_week").upsert(v, { onConflict: "season_id,week_number" });
    if (error) throw new Error(error.message);
    return "Player of the Week approved.";
  });
}

export async function removePlayerOfWeek(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const { error } = await db.from("player_of_week").delete().eq("id", uuid.parse(formData.get("id")));
    if (error) throw new Error(error.message);
    return "Player of the Week removed.";
  });
}

// ---------------------------------------------------------------------------
// Archiving and the next season
// ---------------------------------------------------------------------------

export async function archiveSeason(_: ActionState, formData: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { db } = await adminDb();
    const seasonId = uuid.parse(formData.get("season_id"));
    if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== "ARCHIVE") throw new Error("Type ARCHIVE to confirm.");
    // The snapshot is built on the server from the live tables, never taken from the form.
    const { standings, ...rest } = await buildSeasonSnapshot(seasonId);
    const { error } = await db.rpc("archive_season", {
      p_season_id: seasonId,
      p_standings: standings.map((s) => ({ ...s, team_id: s.teamId })),
      p_snapshot: rest,
    });
    if (error) throw new Error(error.message);
    return "Season archived. Its records are locked permanently.";
  }, [...HISTORY_PATHS, "/", "/standings", "/playoffs", "/matches", "/stats"]);
}

const nextSeasonSchema = z
  .object({
    from: uuid,
    name: z.string().trim().min(1, "Season name is required.").max(80),
    start_date: z.iso.date("Pick a start date."),
    end_date: z.iso.date("Pick an end date."),
    copy_teams: z.string().optional().transform((v) => v === "on"),
  })
  .refine((v) => v.end_date >= v.start_date, "The end date must be after the start date.");

export async function createNextSeason(_: ActionState, formData: FormData): Promise<ActionState> {
  let newId: string | null = null;
  const result = await guarded(async () => {
    const { db } = await adminDb();
    const v = check(nextSeasonSchema, formData);
    const { data, error } = await db.rpc("create_next_season", {
      p_from: v.from, p_name: v.name, p_start: v.start_date, p_end: v.end_date, p_copy_teams: v.copy_teams,
    });
    if (error) throw new Error(error.message.includes("seasons_name_key") ? "A season with that name already exists." : error.message);
    newId = data as string;
    return `${v.name} created as a draft.`;
  }, ["/admin", "/"]);
  if (newId && !result.error) redirect(`/admin/seasons/${newId}`);
  return result;
}

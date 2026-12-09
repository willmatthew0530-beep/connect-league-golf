"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { buildSchedule, roundsNeeded, type HolesRule } from "@/lib/league/schedule";
import { adminDb, check, requireTyped, run, uuid, type ActionState } from "./helpers";

const PATHS = ["/admin", "/matches", "/", "/standings", "/teams"];

const time = z.string().regex(/^\d{2}:\d{2}$/, "Enter times as HH:MM.");
const date = z.iso.date("Pick a date.");
const optionalUuid = z.string().optional().transform((v) => (v ? v : null)).pipe(z.uuid().nullable());
const optionalTime = z.string().optional().transform((v) => (v ? v : null)).pipe(time.nullable());

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const generateSchema = z.object({
  season_id: uuid,
  format: z.coerce.number().int().min(1, "Pick how many times each pair meets (1 to 4).").max(4, "Pick how many times each pair meets (1 to 4)."),
  course_1: z.uuid("Choose a course."),
  course_2: z.string().optional().transform((v) => (v ? v : null)),
  course_mode: z.enum(["alternate", "split"]),
  holes: z.enum(["front", "back", "alternate", "custom"]),
  start_hole: z.string().optional(),
  first_tee_time: time,
  tee_interval: z.coerce.number().int().min(5, "Tee times must be at least 5 minutes apart.").max(30),
});

/**
 * Creates the whole regular season in one go. Replaces any unplayed regular
 * matches; refuses if any match already has scores.
 */
export async function generateSchedule(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const v = check(generateSchema, formData);

    const { data: season, error: sErr } = await db.from("seasons").select("id, status, start_date, end_date").eq("id", v.season_id).single();
    if (sErr) throw new Error(sErr.message);
    if (!["draft", "scheduled"].includes(season.status)) throw new Error("The schedule can only be generated before the season starts. Edit individual matches instead.");

    const { data: teams, error: tErr } = await db.from("teams").select("id").eq("season_id", v.season_id);
    if (tErr) throw new Error(tErr.message);
    if (!teams || teams.length < 2) throw new Error("Add the season's teams first.");

    const count = roundsNeeded(teams.length, v.format);
    const dates: string[] = [];
    for (let r = 1; r <= count; r++) {
      const d = date.safeParse(formData.get(`round_${r}`));
      if (!d.success) throw new Error(`Pick a date for round ${r}.`);
      dates.push(d.data);
    }
    const outside = dates.findIndex((d) => d < season.start_date || d > season.end_date);
    if (outside >= 0) throw new Error(`Round ${outside + 1} (${dates[outside]}) is outside the season dates. Adjust the date or the season's start and end.`);
    if (dates.some((d, i) => i > 0 && d <= dates[i - 1])) throw new Error("Each round's date must be after the previous round's.");

    let holes: HolesRule = v.holes === "custom" ? Number(v.start_hole) : v.holes;
    if (v.holes === "custom" && !(Number.isInteger(holes) && (holes as number) >= 1 && (holes as number) <= 18)) {
      throw new Error("Pick a starting hole from 1 to 18.");
    }
    if (typeof holes === "number" && holes === 1) holes = "front";

    const courseIds = v.course_2 && v.course_2 !== v.course_1 ? [v.course_1, v.course_2] : [v.course_1];
    const planned = buildSchedule({
      teamIds: shuffle(teams.map((t) => t.id)),
      format: v.format,
      roundDates: dates,
      courseIds,
      courseMode: v.course_mode,
      holes,
      firstTeeTime: v.first_tee_time,
      teeInterval: v.tee_interval,
    });

    // Clear unplayed regular matches (the database refuses any with scores).
    const { data: existing, error: eErr } = await db.from("matches").select("id, status").eq("season_id", v.season_id).eq("stage", "regular");
    if (eErr) throw new Error(eErr.message);
    if (existing?.some((m) => !["scheduled", "postponed", "cancelled"].includes(m.status))) {
      throw new Error("Some matches have already been played, so the schedule can't be regenerated. Edit individual matches instead.");
    }
    if (existing?.length) {
      const { data: removed, error } = await db.from("matches").delete().in("id", existing.map((m) => m.id)).select("id");
      if (error) throw new Error(error.message);
      if ((removed?.length ?? 0) !== existing.length) throw new Error("Some existing matches have scores and can't be replaced.");
    }

    const { error } = await db.from("matches").insert(
      planned.map((m) => ({
        season_id: v.season_id,
        stage: "regular",
        week_number: m.round,
        team_a_id: m.teamA,
        team_b_id: m.teamB,
        course_id: m.courseId,
        start_hole: m.startHole,
        match_date: m.date,
        tee_time: m.teeTime,
      })),
    );
    if (error) throw new Error(error.message);
    return `Schedule created: ${planned.length} matches over ${count} rounds.`;
  }, PATHS);
}

const matchSchema = z
  .object({
    week_number: z.coerce.number().int().min(1, "Round must be 1 or more.").max(52),
    team_a_id: z.uuid("Choose the first team."),
    team_b_id: z.uuid("Choose the second team."),
    course_id: z.uuid("Choose a course."),
    start_hole: z.coerce.number().int().min(1, "Starting hole is 1 to 18.").max(18, "Starting hole is 1 to 18."),
    match_date: date,
    tee_time: optionalTime,
    tee_id: optionalUuid,
  })
  .refine((v) => v.team_a_id !== v.team_b_id, "Choose two different teams.");

export async function addMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const seasonId = uuid.parse(formData.get("season_id"));
    const values = check(matchSchema, formData);
    const { error } = await db.from("matches").insert({ ...values, season_id: seasonId, stage: "regular" });
    if (error) throw new Error(error.message);
    return "Match added.";
  }, PATHS);
}

const strokes = z.coerce.number().int().min(0, "Strokes are 0 to 36.").max(36, "Strokes are 0 to 36.");

export async function updateMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const values = check(matchSchema, formData);
    const team_a_strokes = strokes.parse(formData.get("team_a_strokes") ?? 0);
    const team_b_strokes = strokes.parse(formData.get("team_b_strokes") ?? 0);
    const { error } = await db.from("matches").update({ ...values, team_a_strokes, team_b_strokes }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Match saved.";
  }, PATHS);
}

async function hasScores(db: Awaited<ReturnType<typeof adminDb>>["db"], id: string) {
  const { count } = await db.from("scorecards").select("id", { count: "exact", head: true }).eq("match_id", id)
    .or("team_a_gross.not.is.null,team_b_gross.not.is.null");
  return (count ?? 0) > 0;
}

export async function postponeMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { error } = await db.from("matches").update({ status: "postponed" }).eq("id", id).in("status", ["scheduled", "in_progress"]);
    if (error) throw new Error(error.message);
    return "Match postponed. Pick a new date to reschedule it; any scores entered so far are kept.";
  }, PATHS);
}

export async function rescheduleMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const match_date = date.parse(formData.get("match_date"));
    const tee_time = optionalTime.parse(formData.get("tee_time") ?? "");
    const status = (await hasScores(db, id)) ? "in_progress" : "scheduled";
    const { error } = await db.from("matches").update({ match_date, tee_time, status }).eq("id", id).in("status", ["postponed", "scheduled", "cancelled"]);
    if (error) throw new Error(error.message);
    return "Match rescheduled.";
  }, PATHS);
}

export async function cancelMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { error } = await db.from("matches").update({ status: "cancelled" }).eq("id", id).neq("status", "final");
    if (error) throw new Error(error.message);
    return "Match cancelled. It stays on the schedule, marked cancelled, and counts for nothing.";
  }, PATHS);
}

export async function deleteMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  let seasonId: string | null = null;
  const state = await run(async () => {
    const { db } = await adminDb();
    requireTyped(formData, "DELETE");
    const id = uuid.parse(formData.get("id"));
    const { data, error } = await db.from("matches").delete().eq("id", id).select("id, season_id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Only unplayed matches can be removed, and only before the season starts. Cancel it instead.");
    seasonId = data[0].season_id;
    return "Match removed.";
  }, PATHS);
  if (seasonId) redirect(`/admin/seasons/${seasonId}/schedule?removed=1`);
  return state;
}

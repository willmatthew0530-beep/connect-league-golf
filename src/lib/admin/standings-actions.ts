"use server";

import { z } from "zod";
import { courseHandicap9, indexOn, roundWhole } from "@/lib/league/handicap";
import { TIEBREAKERS, type TiebreakerKey } from "@/lib/league/standings";
import { adminDb, check, run, uuid, type ActionState } from "./helpers";

const PATHS = ["/admin", "/standings", "/", "/stats", "/teams", "/players", "/history", "/playoffs"];

// ---------------------------------------------------------------------------
// Points and tiebreakers
// ---------------------------------------------------------------------------

const points = (label: string) =>
  z.coerce.number({ error: `${label} points must be a number.` }).min(0, `${label} points can't be negative.`).max(10, `${label} points must be 10 or less.`)
    .refine((v) => Number.isInteger(v * 2), `${label} points must be a whole or half number.`);

const rulesSchema = z.object({ season_id: uuid, win: points("Win"), tie: points("Tie"), loss: points("Loss") });

export async function saveStandingsRules(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const v = check(rulesSchema, formData);
    if (!(v.win >= v.tie && v.tie >= v.loss)) throw new Error("A win must be worth at least a tie, and a tie at least a loss.");
    const order: TiebreakerKey[] = [];
    for (let i = 1; i <= 6; i++) {
      const k = String(formData.get(`tiebreaker_${i}`) ?? "");
      if (!k) continue;
      if (!(k in TIEBREAKERS) || k === "points") throw new Error("Pick tiebreakers from the list.");
      if (order.includes(k as TiebreakerKey)) throw new Error(`${TIEBREAKERS[k as TiebreakerKey].label} is listed twice.`);
      order.push(k as TiebreakerKey);
    }
    const { data: season, error } = await db.from("seasons").select("config").eq("id", v.season_id).single();
    if (error) throw new Error(error.message);
    const config = { ...(season.config as Record<string, unknown>), points: { win: v.win, tie: v.tie, loss: v.loss }, tiebreakers: ["points", ...order] };
    const { error: upErr } = await db.from("seasons").update({ config }).eq("id", v.season_id);
    if (upErr) throw new Error(upErr.message);
    return "Standings rules saved. Tiebreakers apply right away; matches already final keep the points they were awarded.";
  }, PATHS);
}

// ---------------------------------------------------------------------------
// Commissioner's order for ties nothing else breaks
// ---------------------------------------------------------------------------

export async function saveCommissionerOrder(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const seasonId = check(z.object({ season_id: uuid }), formData).season_id;
    const note = String(formData.get("note") ?? "").trim().slice(0, 200);
    const groups = formData.getAll("group").map(String);
    const { data: season, error } = await db.from("seasons").select("config").eq("id", seasonId).single();
    if (error) throw new Error(error.message);
    const { data: teams } = await db.from("teams").select("id").eq("season_id", seasonId);
    const valid = new Set((teams ?? []).map((t) => t.id));
    const config = season.config as Record<string, unknown>;
    const current = ((config.standings ?? {}) as Record<string, unknown>).manual_order;
    const order = Array.isArray(current) ? current.filter((x): x is string => typeof x === "string" && valid.has(x)) : [];

    for (const g of groups) {
      const ids = g.split(",");
      const picked: string[] = [];
      for (let i = 0; i < ids.length; i++) {
        const id = String(formData.get(`${g}:${i}`) ?? "");
        if (!valid.has(id) || !ids.includes(id)) throw new Error("Pick a team for every place.");
        if (picked.includes(id)) throw new Error("Each team can only take one place.");
        picked.push(id);
      }
      // Replace these teams' places in the stored order, keeping other decisions.
      const rest = order.filter((id) => !ids.includes(id));
      order.splice(0, order.length, ...rest, ...picked);
    }
    if (!note) throw new Error("Say how the tie was settled, for example \"Playoff hole, Aug 30\".");
    const next = { ...config, standings: { ...((config.standings ?? {}) as Record<string, unknown>), manual_order: order, manual_note: note } };
    const { error: upErr } = await db.from("seasons").update({ config: next }).eq("id", seasonId);
    if (upErr) throw new Error(upErr.message);
    return "Commissioner's order saved. It is used only where every tiebreaker leaves teams level.";
  }, PATHS);
}

export async function clearCommissionerOrder(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const seasonId = check(z.object({ season_id: uuid }), formData).season_id;
    const { data: season, error } = await db.from("seasons").select("config").eq("id", seasonId).single();
    if (error) throw new Error(error.message);
    const config = season.config as Record<string, unknown>;
    const next = { ...config, standings: { ...((config.standings ?? {}) as Record<string, unknown>), manual_order: [], manual_note: null } };
    const { error: upErr } = await db.from("seasons").update({ config: next }).eq("id", seasonId);
    if (upErr) throw new Error(upErr.message);
    return "Commissioner's order cleared.";
  }, PATHS);
}

// ---------------------------------------------------------------------------
// Individual rounds
// ---------------------------------------------------------------------------

const optionalInt = (min: number, max: number, msg: string) =>
  z.string().optional().transform((v) => (v && v.trim() !== "" ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), msg);

const roundSchema = z.object({
  player_id: uuid,
  played_on: z.iso.date("Enter the date played."),
  course_id: uuid,
  tee_id: z.string().optional().transform((v) => (v ? v : null)),
  start_hole: z.coerce.number().int().min(1).max(18),
  gross_score: optionalInt(18, 120, "The 9-hole gross must be a whole number from 18 to 120."),
  course_handicap: optionalInt(-10, 54, "Course handicap must be a whole number from -10 to 54."),
  notes: z.string().trim().max(300, "Notes are too long.").optional().transform((v) => (v ? v : null)),
});

/** Adds an individual 9-hole round: a player's own score, never a scramble score. */
export async function addPlayerRound(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const v = check(roundSchema, formData);
    const holes: number[] = [];
    for (let i = 1; i <= 9; i++) {
      const raw = String(formData.get(`hole_${i}`) ?? "").trim();
      if (raw === "") continue;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 15) throw new Error(`Hole ${i} must be a whole number from 1 to 15.`);
      holes.push(n);
    }
    if (holes.length > 0 && holes.length < 9) throw new Error("Enter all nine hole scores, or leave them all empty and enter just the total.");
    const gross = holes.length === 9 ? holes.reduce((a, b) => a + b, 0) : v.gross_score;
    if (gross === null) throw new Error("Enter the 9-hole gross score (or all nine hole scores).");

    // Work out the 9-hole course handicap when it wasn't typed in and the tee has verified 9-hole ratings.
    let courseHandicap = v.course_handicap;
    let note = v.notes;
    if (courseHandicap === null && v.tee_id && (v.start_hole === 1 || v.start_hole === 10)) {
      const [{ data: tee }, { data: history }, { data: courseHoles }] = await Promise.all([
        db.from("tees").select("front_course_rating, front_slope_rating, back_course_rating, back_slope_rating").eq("id", v.tee_id).single(),
        db.from("handicaps").select("handicap_index, effective_date").eq("player_id", v.player_id),
        db.from("holes").select("hole_number, par").eq("course_id", v.course_id),
      ]);
      const front = v.start_hole === 1;
      const cr = tee ? Number(front ? tee.front_course_rating : tee.back_course_rating) : NaN;
      const sr = tee ? Number(front ? tee.front_slope_rating : tee.back_slope_rating) : NaN;
      const nine = (courseHoles ?? []).filter((h) => (front ? h.hole_number <= 9 : h.hole_number >= 10));
      const index = indexOn((history ?? []).map((h) => ({ index: Number(h.handicap_index), effectiveDate: h.effective_date })), v.played_on)?.index ?? null;
      if (index !== null && cr && sr && nine.length === 9) {
        courseHandicap = roundWhole(courseHandicap9(index, { courseRating: cr, slopeRating: sr, par: nine.reduce((s, h) => s + h.par, 0) }));
        note = [note, `Course handicap ${courseHandicap} from index ${index.toFixed(1)}`].filter(Boolean).join(" · ");
      }
    }

    const { error } = await db.from("player_rounds").insert({
      player_id: v.player_id, played_on: v.played_on, course_id: v.course_id, tee_id: v.tee_id, start_hole: v.start_hole,
      gross_score: gross, hole_scores: holes.length === 9 ? holes : null, course_handicap: courseHandicap, notes: note,
    });
    if (error) throw new Error(error.message);
    return courseHandicap === null
      ? `Round saved: ${gross} gross. No net score, because no course handicap could be worked out.`
      : `Round saved: ${gross} gross, ${gross - courseHandicap} net.`;
  }, PATHS);
}

export async function deletePlayerRound(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = check(z.object({ id: uuid }), formData).id;
    const { error } = await db.from("player_rounds").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return "Round removed.";
  }, PATHS);
}

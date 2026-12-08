"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { adminDb, check, optionalText, run, uuid, type ActionState } from "./helpers";

// Courses are entered by the commissioner from verified sources (the
// official scorecard, the club, or Golf Canada). Nothing is pre-filled.

const PATHS = ["/admin", "/matches", "/"];

const courseSchema = z.object({
  name: z.string().trim().min(1, "Course name is required.").max(80),
  facility: z.string().trim().min(1, "Facility is required.").max(120),
  city: z.string().trim().min(1, "City is required.").max(120),
  data_source: optionalText,
  notes: z.string().trim().max(1000).optional().transform((v) => (v ? v : null)),
});

export async function createCourse(_: ActionState, formData: FormData): Promise<ActionState> {
  let newId: string | null = null;
  const state = await run(async () => {
    const { db } = await adminDb();
    const values = check(courseSchema, formData);
    const { data, error } = await db.from("courses").insert(values).select("id").single();
    if (error) throw new Error(error.message);
    newId = data.id;
  }, PATHS);
  if (newId) redirect(`/admin/courses/${newId}`);
  return state;
}

export async function updateCourse(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const values = check(courseSchema, formData);
    const { error } = await db.from("courses").update({ ...values, is_active: formData.get("is_active") === "on" }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Course saved.";
  }, PATHS);
}

/**
 * Saves the scorecard: par, stroke index and (optionally) yardage for each
 * hole. Rows left blank are skipped, so the front nine can be entered first.
 */
export async function saveHoles(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const courseId = uuid.parse(formData.get("course_id"));
    const source = String(formData.get("data_source") ?? "").trim();
    if (!source) throw new Error("Say where these numbers come from (for example, the official scorecard).");

    const rows: { course_id: string; hole_number: number; par: number; stroke_index: number; yardage: number | null }[] = [];
    for (let h = 1; h <= 18; h++) {
      const par = String(formData.get(`par_${h}`) ?? "").trim();
      const si = String(formData.get(`si_${h}`) ?? "").trim();
      const yards = String(formData.get(`yards_${h}`) ?? "").trim();
      if (!par && !si && !yards) continue;
      if (!par || !si) throw new Error(`Hole ${h} needs both a par and a stroke index.`);
      const p = Number(par), s = Number(si), y = yards ? Number(yards) : null;
      if (!Number.isInteger(p) || p < 3 || p > 6) throw new Error(`Hole ${h}: par must be 3, 4, 5 or 6.`);
      if (!Number.isInteger(s) || s < 1 || s > 18) throw new Error(`Hole ${h}: stroke index must be 1 to 18.`);
      if (y !== null && (!Number.isInteger(y) || y < 50 || y > 700)) throw new Error(`Hole ${h}: yardage must be between 50 and 700.`);
      rows.push({ course_id: courseId, hole_number: h, par: p, stroke_index: s, yardage: y });
    }
    if (rows.length === 0) throw new Error("Enter at least one hole.");
    const dupes = rows.map((r) => r.stroke_index).filter((s, i, all) => all.indexOf(s) !== i);
    if (dupes.length) throw new Error(`Stroke index ${dupes[0]} is used on more than one hole.`);

    const { error } = await db.from("holes").upsert(rows, { onConflict: "course_id,hole_number" });
    if (error) throw new Error(error.message);
    const { error: srcError } = await db.from("courses").update({ data_source: source.slice(0, 500) }).eq("id", courseId);
    if (srcError) throw new Error(srcError.message);
    return `Scorecard saved (${rows.length} holes).`;
  }, PATHS);
}

const nineRating = z.string().trim().optional().transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (v >= 10 && v <= 45), "A 9-hole Course Rating is usually 30 to 40 (e.g. 35.6). Check the scorecard.");
const nineSlope = z.string().trim().optional().transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 55 && v <= 155), "Slope Rating is a whole number from 55 to 155.");

const teeSchema = z
  .object({
    course_id: uuid,
    name: z.string().trim().min(1, "Tee name is required.").max(40),
    course_rating: z.string().trim().optional().transform((v) => (v ? Number(v) : null))
      .refine((v) => v === null || (v >= 20 && v <= 90), "Course rating looks wrong; check the scorecard (e.g. 35.2 for nine holes or 70.4 for 18)."),
    slope_rating: z.string().trim().optional().transform((v) => (v ? Number(v) : null))
      .refine((v) => v === null || (Number.isInteger(v) && v >= 55 && v <= 155), "Slope rating is a whole number from 55 to 155."),
    front_course_rating: nineRating,
    front_slope_rating: nineSlope,
    back_course_rating: nineRating,
    back_slope_rating: nineSlope,
    data_source: optionalText,
  })
  .refine(
    (v) => [v.course_rating, v.slope_rating, v.front_course_rating, v.front_slope_rating, v.back_course_rating, v.back_slope_rating].every((x) => x === null) || v.data_source,
    "Add where the ratings come from.",
  )
  .refine((v) => (v.front_course_rating === null) === (v.front_slope_rating === null), "Enter both the front-nine Course Rating and Slope Rating, or neither.")
  .refine((v) => (v.back_course_rating === null) === (v.back_slope_rating === null), "Enter both the back-nine Course Rating and Slope Rating, or neither.");

const anyRating = (v: z.infer<typeof teeSchema>) =>
  [v.course_rating, v.slope_rating, v.front_course_rating, v.front_slope_rating, v.back_course_rating, v.back_slope_rating].some((x) => x !== null);

export async function addTee(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const values = check(teeSchema, formData);
    const verified = anyRating(values);
    const { error } = await db.from("tees").insert({ ...values, verified_at: verified ? new Date().toISOString() : null });
    if (error) throw new Error(error.message);
    return `${values.name} tees added.`;
  }, PATHS);
}

export async function updateTee(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const values = check(teeSchema, formData);
    const verified = anyRating(values);
    const { course_id: _course, ...rest } = values;
    void _course;
    const { error } = await db.from("tees").update({ ...rest, verified_at: verified ? new Date().toISOString() : null }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Tee saved.";
  }, PATHS);
}

export async function deleteTee(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const { data, error } = await db.from("tees").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("This tee is used by a match, so it can't be removed.");
    return "Tee removed.";
  }, PATHS);
}

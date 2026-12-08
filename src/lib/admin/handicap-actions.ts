"use server";

import { z } from "zod";
import { buildMatchHandicap, calculateIndexHistory, handicapSettings, indexOn, settingsToConfig, type HandicapSettings } from "@/lib/league/handicap";
import { adminDb, check, run, uuid, type ActionState } from "./helpers";

type Db = Awaited<ReturnType<typeof adminDb>>["db"];
const PATHS = ["/admin", "/matches", "/", "/players"];

// ---------------------------------------------------------------------------
// Season handicap settings
// ---------------------------------------------------------------------------

const settingsSchema = z
  .object({
    season_id: uuid,
    mode: z.enum(["gross", "calculated", "manual"]),
    index_source: z.enum(["manual", "calculated"]),
    low_allowance: z.coerce.number().min(0, "Allowances are 0 to 100%.").max(100, "Allowances are 0 to 100%."),
    high_allowance: z.coerce.number().min(0, "Allowances are 0 to 100%.").max(100, "Allowances are 0 to 100%."),
    strokes: z.enum(["difference", "full"]),
    max_strokes: z.string().optional().transform((v) => (v ? Number(v) : null))
      .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 36), "Maximum strokes is a whole number from 0 to 36."),
  });

export async function saveHandicapSettings(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const v = check(settingsSchema, formData);
    const { data: season, error } = await db.from("seasons").select("config").eq("id", v.season_id).single();
    if (error) throw new Error(error.message);
    const before = handicapSettings(season.config);
    const settings: HandicapSettings = {
      mode: v.mode, indexSource: v.index_source, lowAllowance: v.low_allowance, highAllowance: v.high_allowance,
      strokes: v.strokes, maxStrokes: v.max_strokes,
    };
    const config = {
      ...(season.config as Record<string, unknown>),
      handicap: settingsToConfig(settings),
      handicap_mode: settings.mode === "gross" ? "none" : settings.mode,
      require_opponent_confirmation: formData.get("require_opponent_confirmation") === "on",
    };
    const { error: upErr } = await db.from("seasons").update({ config }).eq("id", v.season_id);
    if (upErr) throw new Error(upErr.message);

    if (before.indexSource !== settings.indexSource) {
      const { data: players } = await db.from("players").select("id");
      for (const p of players ?? []) await rebuildCalculatedIndex(db, p.id, settings.indexSource === "calculated");
    }
    return "Handicap settings saved. Matches already final keep the strokes they were played with.";
  }, PATHS);
}

// ---------------------------------------------------------------------------
// Match strokes
// ---------------------------------------------------------------------------

async function strokesFor(db: Db, matchId: string) {
  const { data: m, error } = await db
    .from("matches")
    .select("id, season_id, team_a_id, team_b_id, course_id, start_hole, tee_id, match_date, status")
    .eq("id", matchId)
    .single();
  if (error) throw new Error(error.message);
  const [{ data: season }, { data: teams }, { data: tees }, { data: holes }] = await Promise.all([
    db.from("seasons").select("config").eq("id", m.season_id).single(),
    db.from("teams").select("id, name, player_1_id, player_2_id").in("id", [m.team_a_id, m.team_b_id]),
    db.from("tees").select("id, name, data_source, front_course_rating, front_slope_rating, back_course_rating, back_slope_rating").eq("course_id", m.course_id),
    db.from("holes").select("hole_number, par").eq("course_id", m.course_id),
  ]);
  const settings = handicapSettings(season?.config);
  if (settings.mode !== "calculated") throw new Error("This season isn't set to calculate strokes. Change it in the season's handicap settings.");

  const tee = m.tee_id ? tees?.find((t) => t.id === m.tee_id) : tees?.length === 1 ? tees[0] : undefined;
  if (!tee) throw new Error(tees?.length ? "Choose the tees for this match first." : "Add the course's tees and their 9-hole ratings first.");

  const playerIds = (teams ?? []).flatMap((t) => [t.player_1_id, t.player_2_id]);
  const [{ data: players }, { data: history }] = await Promise.all([
    db.from("players").select("id, first_name, last_name").in("id", playerIds),
    db.from("handicaps").select("player_id, handicap_index, effective_date").in("player_id", playerIds),
  ]);
  const side = (teamId: string) => {
    const t = teams?.find((x) => x.id === teamId);
    if (!t) throw new Error("Team not found.");
    return {
      teamId,
      players: [t.player_1_id, t.player_2_id].map((pid) => {
        const p = players?.find((x) => x.id === pid);
        const h = indexOn(
          (history ?? []).filter((x) => x.player_id === pid).map((x) => ({ index: Number(x.handicap_index), effectiveDate: x.effective_date })),
          m.match_date,
        );
        return { playerId: pid, name: p ? `${p.first_name} ${p.last_name}` : "A player", index: h?.index ?? null, indexDate: h?.effectiveDate ?? null };
      }),
    };
  };
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const snapshot = buildMatchHandicap({
    startHole: m.start_hole,
    tee: {
      id: tee.id, name: tee.name, source: tee.data_source,
      front: num(tee.front_course_rating) !== null && tee.front_slope_rating ? { courseRating: num(tee.front_course_rating) as number, slopeRating: tee.front_slope_rating } : null,
      back: num(tee.back_course_rating) !== null && tee.back_slope_rating ? { courseRating: num(tee.back_course_rating) as number, slopeRating: tee.back_slope_rating } : null,
    },
    pars: new Map((holes ?? []).map((h) => [h.hole_number, h.par])),
    teamA: side(m.team_a_id),
    teamB: side(m.team_b_id),
    settings,
    now: new Date().toISOString(),
  });
  return { match: m, snapshot, teeId: tee.id };
}

async function applyStrokes(db: Db, matchId: string) {
  const { match, snapshot, teeId } = await strokesFor(db, matchId);
  if (match.status === "final") throw new Error("This match is final; its strokes are part of the result.");
  const { error } = await db
    .from("matches")
    .update({ team_a_strokes: snapshot.strokes.a, team_b_strokes: snapshot.strokes.b, handicap_snapshot: snapshot, tee_id: teeId })
    .eq("id", matchId);
  if (error) throw new Error(error.message);
  return snapshot;
}

export async function calculateMatchStrokes(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const s = await applyStrokes(db, uuid.parse(formData.get("id")));
    return `Strokes calculated: ${s.strokes.a} and ${s.strokes.b}.`;
  }, PATHS);
}

/** Recalculates strokes for every match in the season that hasn't started. */
export async function calculateSeasonStrokes(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const seasonId = uuid.parse(formData.get("season_id"));
    const { data: matches, error } = await db.from("matches").select("id").eq("season_id", seasonId).eq("status", "scheduled");
    if (error) throw new Error(error.message);
    let done = 0;
    const problems: string[] = [];
    for (const m of matches ?? []) {
      try {
        await applyStrokes(db, m.id);
        done++;
      } catch (e) {
        problems.push(e instanceof Error ? e.message : String(e));
      }
    }
    const unique = [...new Set(problems)];
    if (done === 0 && unique.length) throw new Error(unique[0]);
    return `Strokes updated for ${done} unplayed match${done === 1 ? "" : "es"}.${unique.length ? ` ${problems.length} skipped: ${unique.join(" ")}` : ""}`;
  }, PATHS);
}

// ---------------------------------------------------------------------------
// WHS calculation workflow: individual scores and the calculated index
// ---------------------------------------------------------------------------

async function rebuildCalculatedIndex(db: Db, playerId: string, apply: boolean) {
  await db.from("handicaps").delete().eq("player_id", playerId).eq("source", "calculated");
  if (!apply) return null;
  const [{ data: scores }, { data: manual }] = await Promise.all([
    db.from("handicap_scores").select("id, played_on, score_differential").eq("player_id", playerId),
    db.from("handicaps").select("effective_date").eq("player_id", playerId),
  ]);
  const revisions = calculateIndexHistory((scores ?? []).map((s) => ({ id: s.id, date: s.played_on, differential: Number(s.score_differential) })));
  const taken = new Set((manual ?? []).map((h) => h.effective_date));
  const byDate = new Map<string, (typeof revisions)[number]>();
  for (const r of revisions) byDate.set(r.date, r); // the last revision of a day stands
  const rows = [...byDate.values()]
    .filter((r) => !taken.has(r.date))
    .map((r) => ({
      player_id: playerId,
      handicap_index: r.index,
      effective_date: r.date,
      source: "calculated",
      source_reference: `WHS calculation from ${r.scoresInRecord} score${r.scoresInRecord === 1 ? "" : "s"} (unofficial)${r.capped ? `, ${r.capped} cap` : ""}${r.exceptional ? `, exceptional score ${r.exceptional}` : ""}`,
    }));
  if (rows.length) {
    const { error } = await db.from("handicaps").insert(rows);
    if (error) throw new Error(error.message);
  }
  return revisions[revisions.length - 1]?.index ?? null;
}

async function usesCalculatedIndex(db: Db) {
  const { data } = await db.from("seasons").select("config, status, start_date").order("start_date", { ascending: false });
  const current = (data ?? []).find((s) => s.status !== "completed") ?? data?.[0];
  return handicapSettings(current?.config).indexSource === "calculated";
}

const scoreSchema = z.object({
  player_id: uuid,
  played_on: z.iso.date("Pick the date of the round."),
  course_name: z.string().trim().min(1, "Course is required.").max(120),
  tee_name: z.string().trim().max(40).optional().transform((v) => (v ? v : null)),
  adjusted_gross_score: z.coerce.number().int("Adjusted gross score is a whole number.").min(40).max(200),
  course_rating: z.coerce.number().min(50, "Enter the 18-hole Course Rating (e.g. 71.3).").max(90),
  slope_rating: z.coerce.number().int().min(55, "Slope Rating is 55 to 155.").max(155, "Slope Rating is 55 to 155."),
  pcc: z.coerce.number().int().min(-1).max(3).default(0),
  source: z.string().trim().min(1, "Say where this score comes from (e.g. Golf Canada score record).").max(300),
});

export async function addHandicapScore(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const v = check(scoreSchema, formData);
    const { error } = await db.from("handicap_scores").insert(v);
    if (error) throw new Error(error.message);
    const apply = await usesCalculatedIndex(db);
    const index = await rebuildCalculatedIndex(db, v.player_id, apply);
    return apply
      ? index === null ? "Score added. An index is calculated once there are 3 scores." : `Score added. Calculated index is now ${index.toFixed(1)}.`
      : "Score added. The league uses entered indexes, so this doesn't change the player's handicap.";
  }, PATHS);
}

export async function deleteHandicapScore(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const id = uuid.parse(formData.get("id"));
    const playerId = uuid.parse(formData.get("player_id"));
    const { error } = await db.from("handicap_scores").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await rebuildCalculatedIndex(db, playerId, await usesCalculatedIndex(db));
    return "Score removed.";
  }, PATHS);
}

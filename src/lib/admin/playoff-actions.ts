"use server";

import { z } from "zod";
import { getBracket } from "@/lib/data/league";
import { MATCHES_IN_ROUND, roundScheduleProblems } from "@/lib/league/playoffs";
import { adminDb, check, run, uuid, type ActionState } from "./helpers";

const PATHS = ["/admin", "/playoffs", "/standings", "/matches", "/", "/teams"];

/**
 * Confirms the bracket: seeds come from the final standings (worked out on
 * the server, never from the form) and are locked. The semifinals are
 * created on the chosen schedule; the final and third-place match are
 * created when both semifinals are done.
 */
export async function confirmBracket(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const seasonId = check(z.object({ season_id: uuid }), formData).season_id;
    const data = await getBracket(seasonId);
    if (!data) throw new Error("Season not found.");
    if (data.state === "confirmed") throw new Error("The bracket is already confirmed.");
    if (data.problems.length) throw new Error(data.problems[0]);

    const schedule: Record<string, { date: string; course_id: string; start_hole: number; tee_times: string[] }> = {};
    const problems: string[] = [];
    let after = data.regular.lastDate ?? undefined;
    for (const round of [1, 2] as const) {
      const count = MATCHES_IN_ROUND[round];
      const r = {
        date: String(formData.get(`r${round}_date`) ?? ""),
        courseId: String(formData.get(`r${round}_course`) ?? ""),
        startHole: Number(formData.get(`r${round}_nine`) ?? 0),
        teeTimes: Array.from({ length: count }, (_, i) => String(formData.get(`r${round}_tee_${i + 1}`) ?? "").slice(0, 5)),
      };
      problems.push(...roundScheduleProblems(round, r, after));
      after = r.date || after;
      schedule[String(round)] = { date: r.date, course_id: r.courseId, start_hole: r.startHole, tee_times: r.teeTimes };
    }
    if (problems.length) throw new Error(problems.join(" "));

    const { error } = await db.rpc("confirm_playoff_bracket", {
      p_season_id: seasonId,
      p_seeds: data.seeds.sort((a, b) => a.seed - b.seed).map((s) => s.teamId),
      p_schedule: schedule,
    });
    if (error) throw new Error(error.message);
    return "Bracket confirmed. Seeds are locked and the semifinals are scheduled.";
  }, PATHS);
}

export async function reopenSeeds(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const seasonId = check(z.object({ season_id: uuid }), formData).season_id;
    const reason = String(formData.get("reason") ?? "").trim();
    if (!reason) throw new Error("Give a reason for reopening the seeds. It's kept in the playoff record.");
    const { error } = await db.rpc("reopen_playoff_seeds", { p_season_id: seasonId, p_reason: reason });
    if (error) throw new Error(error.message);
    return "Seeds reopened. The unplayed bracket was removed and the season is back in the regular season.";
  }, PATHS);
}

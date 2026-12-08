"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendly, type ActionState } from "@/lib/admin/helpers";
import { sendEmailsSoon } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

// Score entry and confirmation. The database decides who may do what:
// players change only their own team's scores in open matches, final cards
// are locked, and only admins can finalize directly or reopen.

async function signedIn() {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new Error("Please sign in again.");
  return db;
}

function done(matchId: string) {
  revalidatePath(`/matches/${matchId}`);
  revalidatePath("/matches");
  revalidatePath("/");
  revalidatePath("/standings");
  revalidatePath("/playoffs");
}

async function attempt(matchId: string, fn: () => Promise<string>): Promise<ActionState> {
  try {
    const ok = await fn();
    done(matchId);
    sendEmailsSoon();
    return { ok };
  } catch (e) {
    return { error: friendly(e instanceof Error ? e.message : String(e)) };
  }
}

const scoreSchema = z.object({
  match_id: z.uuid(),
  hole_sequence: z.number().int().min(1).max(27),
  side: z.enum(["team_a", "team_b"]),
  gross: z.number().int().min(1, "A hole score is at least 1.").max(15, "A hole score is at most 15.").nullable(),
});

/** Saves one team's score on one hole (null clears it). */
export async function saveHoleScore(input: z.input<typeof scoreSchema>): Promise<ActionState> {
  const parsed = scoreSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the score." };
  const v = parsed.data;
  return attempt(v.match_id, async () => {
    const db = await signedIn();
    const column = v.side === "team_a" ? "team_a_gross" : "team_b_gross";
    const { data, error } = await db
      .from("scorecards")
      .update({ [column]: v.gross })
      .eq("match_id", v.match_id)
      .eq("hole_sequence", v.hole_sequence)
      .select("hole_sequence");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("You can't change this score. Only players in the match (for their own team) or an admin can, and only before the match is final.");
    return "Saved.";
  });
}

const idOnly = z.object({ match_id: z.uuid() });

export async function confirmScorecard(_: ActionState, formData: FormData): Promise<ActionState> {
  const { match_id } = idOnly.parse({ match_id: formData.get("match_id") });
  const side = formData.get("side");
  return attempt(match_id, async () => {
    const db = await signedIn();
    const { data, error } = await db.rpc("confirm_scorecard", { p_match_id: match_id, p_side: side === "team_a" || side === "team_b" ? side : null });
    if (error) throw new Error(error.message);
    return data === "final" ? "Confirmed. The match is final and the standings are updated." : "Confirmed. Waiting for the other team to confirm.";
  });
}

export async function finalizeMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  const { match_id } = idOnly.parse({ match_id: formData.get("match_id") });
  return attempt(match_id, async () => {
    const db = await signedIn();
    const { error } = await db.rpc("admin_finalize_match", { p_match_id: match_id });
    if (error) throw new Error(error.message);
    return "Match finalized. Standings and statistics are updated.";
  });
}

export async function reopenMatch(_: ActionState, formData: FormData): Promise<ActionState> {
  const { match_id } = idOnly.parse({ match_id: formData.get("match_id") });
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Give a reason for reopening the match. It's kept in the match history." };
  if (String(formData.get("confirm_text") ?? "").trim().toUpperCase() !== "REOPEN") return { error: "Type REOPEN to confirm." };
  return attempt(match_id, async () => {
    const db = await signedIn();
    const { error } = await db.rpc("reopen_match", { p_match_id: match_id, p_reason: reason });
    if (error) throw new Error(error.message);
    return "Match reopened. Correct the scores, then finalize it again.";
  });
}

/** Adds the next sudden-death hole to an all-square playoff match. */
export async function addPlayoffHole(_: ActionState, formData: FormData): Promise<ActionState> {
  const { match_id } = idOnly.parse({ match_id: formData.get("match_id") });
  return attempt(match_id, async () => {
    const db = await signedIn();
    const { data, error } = await db.rpc("add_playoff_hole", { p_match_id: match_id });
    if (error) throw new Error(error.message);
    return `Playoff hole added (hole ${data} on the card). First team to win a hole wins the match.`;
  });
}

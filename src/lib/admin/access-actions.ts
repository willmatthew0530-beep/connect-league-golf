"use server";

import { z } from "zod";
import { adminDb, requireTyped, run, type ActionState } from "./helpers";

const id = z.string().uuid("Pick a member.");

/** Make a member an admin, or return an admin to a regular member. The database keeps at least one admin. */
export async function setMemberRole(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db, userId } = await adminDb();
    const target = id.parse(formData.get("id"));
    const role = z.enum(["admin", "player"]).parse(formData.get("role"));
    requireTyped(formData, role === "admin" ? "ADMIN" : "REMOVE");
    if (role === "player" && target === userId && formData.get("self_ok") !== "on") throw new Error("Tick the box to confirm you are removing your own admin access.");
    const { error } = await db.rpc("set_user_role", { p_user_id: target, p_role: role });
    if (error) throw new Error(error.message);
    return role === "admin" ? "They are now an admin." : "Admin access removed.";
  }, ["/admin"]);
}

/** Turn a member's sign-in off or back on. Their league history stays. */
export async function setMemberActive(_: ActionState, formData: FormData): Promise<ActionState> {
  return run(async () => {
    const { db } = await adminDb();
    const target = id.parse(formData.get("id"));
    const active = formData.get("active") === "true";
    if (!active) requireTyped(formData, "DISABLE");
    const { error } = await db.rpc("set_user_active", { p_user_id: target, p_is_active: active });
    if (error) throw new Error(error.message);
    return active ? "Account turned back on." : "Account turned off. They can no longer sign in to the league.";
  }, ["/admin"]);
}

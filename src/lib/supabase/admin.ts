import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * Supabase client with the secret key. It bypasses row-level security, so it
 * is used only for actions Supabase reserves for it (sending invitations),
 * and only after the caller has been checked as an admin.
 * Returns null when SUPABASE_SECRET_KEY is not configured.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secret) return null;
  const { url } = supabaseEnv();
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}

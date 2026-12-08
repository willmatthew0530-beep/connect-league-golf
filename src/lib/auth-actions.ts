"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeRedirect } from "@/lib/safe-redirect";
import { siteOrigin } from "@/lib/admin/helpers";
import { createClient } from "@/lib/supabase/server";

const signInSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

export interface SignInState {
  error?: string;
  email?: string;
}


export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your details.", email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    return { error: "That email and password don't match an account.", email };
  }
  redirect(safeRedirect(parsed.data.next));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}

const passwordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, "The two passwords don't match.");

export interface PasswordState {
  error?: string;
}

export async function setPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your password." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Your link has expired. Use \"Forgot your password?\" on the sign-in page to get a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.message };
  // New players (from an invitation) see the welcome guide first.
  redirect(formData.get("welcome") === "1" ? "/welcome" : "/");
}

export interface ResetState {
  error?: string;
  sent?: boolean;
  email?: string;
}

// Sends a password reset link. The answer is the same whether or not the
// email has an account, so the form can't be used to find out who plays.
export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = z.email().safeParse(email);
  if (!parsed.success) return { error: "Enter a valid email address.", email };
  const supabase = await createClient();
  const origin = await siteOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${origin}/auth/confirm?next=/account/password`,
  });
  if (error && /rate|too many/i.test(error.message)) {
    return { error: "Too many emails were sent just now. Try again in an hour, or ask the commissioner.", email };
  }
  return { sent: true, email };
}

// Public Supabase settings. Both values are safe to expose in the browser:
// the publishable key only grants what row-level security allows.

// Accepts the full project URL, a URL without https://, or just the project
// ID, and ignores stray spaces or quotes pasted along with the value.
export function normalizeSupabaseUrl(raw: string | undefined): string | undefined {
  const value = raw?.trim().replace(/^["'`]+|["'`]+$/g, "").trim();
  if (!value) return undefined;
  if (/^[a-z0-9]{20}$/.test(value)) return `https://${value}.supabase.co`;
  if (!/^https?:\/\//i.test(value)) return `https://${value}`;
  return value.replace(/\/+$/, "");
}

export function cleanKey(raw: string | undefined): string | undefined {
  const value = raw?.trim().replace(/^["'`]+|["'`]+$/g, "").trim();
  return value || undefined;
}

export function supabaseEnv() {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanKey(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. " +
        "Copy .env.example to .env.local and fill them in (see docs/supabase-setup.md).",
    );
  }
  try {
    new URL(url);
  } catch {
    throw new Error(`NEXT_PUBLIC_SUPABASE_URL is not a valid URL (it is set to "${url}"). Expected https://<project-id>.supabase.co`);
  }
  return { url, key };
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./env";

// Refreshes the user's Supabase session cookie on every request.
// If Supabase is misconfigured or unreachable, the request still goes through
// so pages can show a clear error instead of a blank 500.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  try {
    const { url, key } = supabaseEnv();
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    });

    // Validates the token and refreshes it if needed. Do not remove.
    await supabase.auth.getClaims();
  } catch (error) {
    console.error("Supabase session refresh failed:", error);
  }

  return response;
}

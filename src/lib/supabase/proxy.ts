import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./env";

// Pages anyone can open without signing in.
// /api/cron checks its own secret.
const PUBLIC_PATHS = ["/sign-in", "/status", "/auth", "/api/cron"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Refreshes the user's Supabase session cookie on every request and sends
// signed-out visitors to the sign-in page. If Supabase is misconfigured or
// unreachable, the request still goes through so pages can show a clear error.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // Local layout previews with sample data skip sign-in (never on Vercel).
  if (!process.env.VERCEL && process.env.LOCAL_SAMPLE_DATA) return response;

  let signedIn = false;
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
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  } catch (error) {
    console.error("Supabase session refresh failed:", error);
    return response;
  }

  if (!signedIn && !isPublic(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    if (request.nextUrl.pathname !== "/") {
      url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    }
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return response;
}

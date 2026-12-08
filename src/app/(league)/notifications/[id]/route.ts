import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Opening a notification marks it read, then goes to what it is about.
export async function GET(request: NextRequest, ctx: RouteContext<"/notifications/[id]">) {
  const { id } = await ctx.params;
  const n = Number(id);
  let link = "/notifications";
  if (Number.isSafeInteger(n) && !process.env.LOCAL_SAMPLE_DATA) {
    const db = await createClient();
    const { data: user } = await db.auth.getUser();
    if (user.user) {
      const { data } = await db.from("notifications").select("link").eq("id", n).eq("profile_id", user.user.id).maybeSingle();
      await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n).eq("profile_id", user.user.id).is("read_at", null);
      if (data?.link && data.link.startsWith("/") && !data.link.startsWith("//")) link = data.link;
    }
  }
  return NextResponse.redirect(new URL(link, request.url));
}

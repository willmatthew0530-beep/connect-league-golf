import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { DesktopNav, MobileTabBar } from "@/components/nav";
import { getCurrentSeason, getViewer } from "@/lib/data/league";
import { signOut } from "@/lib/auth-actions";

export default async function LeagueLayout({ children }: LayoutProps<"/">) {
  const [viewer, season] = await Promise.all([getViewer(), getCurrentSeason().catch(() => null)]);
  if (!viewer) redirect("/sign-in");

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-forest-800 bg-forest-900 text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 md:h-16">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-full border border-gold-500/60 font-display text-sm text-gold-500">C</span>
            <span className="leading-tight">
              <span className="block font-display text-lg tracking-wide">Connect League Golf</span>
              {season && <span className="block text-[11px] uppercase tracking-[0.16em] text-forest-100/60 md:hidden">{season.name}</span>}
            </span>
          </Link>
          <DesktopNav isAdmin={viewer.isAdmin} />
          <form action={signOut} className="hidden md:block">
            <button type="submit" className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-forest-100/75 hover:text-white" title={`Signed in as ${viewer.email}`}>
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="pb-tabbar mx-auto w-full max-w-6xl flex-1 px-4 pt-6 md:pb-12">{children}</main>
      <MobileTabBar isAdmin={viewer.isAdmin} />
    </>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, LogOut, Settings } from "lucide-react";
import { DesktopNav, MobileTabBar } from "@/components/nav";
import { getCurrentSeason, getSeasonData, getViewer } from "@/lib/data/league";
import { TeamColorProvider } from "@/components/team-colors";
import { assignTeamColors } from "@/lib/league/team-colors";
import { LogoMark } from "@/components/logo";
import { getUnreadCount } from "@/lib/data/social";
import { signOut } from "@/lib/auth-actions";

export default async function LeagueLayout({ children }: LayoutProps<"/">) {
  const [viewer, season, unread] = await Promise.all([getViewer(), getCurrentSeason().catch(() => null), getUnreadCount()]);
  if (!viewer) redirect("/sign-in");
  const teams = season ? (await getSeasonData(season.id).catch(() => null))?.teams ?? [] : [];
  const colors = assignTeamColors(teams.map((t) => t.name));
  const photos = Object.fromEntries(teams.filter((t) => t.logoUrl).map((t) => [t.name.trim().toLowerCase(), t.logoUrl as string]));

  return (
    <TeamColorProvider assigned={colors} photos={photos}>
      <header className="course-lines sticky top-0 z-30 border-b border-gold-500/25 bg-forest-900 text-white shadow-[0_2px_12px_rgba(7,29,21,0.25)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 lg:h-16">
          <Link href="/" className="flex shrink-0 items-center gap-3">
            <LogoMark className="h-10 w-8" />
            <span className="leading-tight">
              <span className="block whitespace-nowrap font-display text-lg tracking-wide lg:hidden xl:block">Connect League Golf</span>
              {season && <span className="block text-[11px] uppercase tracking-[0.16em] text-forest-100/60 lg:hidden">{season.name}</span>}
            </span>
          </Link>
          <DesktopNav isAdmin={viewer.isAdmin} />
          <div className="flex shrink-0 items-center gap-1">
            <Link href="/notifications" className="relative flex size-11 items-center justify-center rounded-full text-forest-100/80 hover:bg-white/10 hover:text-white" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
              <Bell className="size-5" aria-hidden />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-gold-500 px-1 text-[10px] font-bold leading-4 text-forest-950">{unread > 9 ? "9+" : unread}</span>}
            </Link>
            <Link href="/settings" className="flex size-11 items-center justify-center rounded-full text-forest-100/80 hover:bg-white/10 hover:text-white" aria-label="Settings">
              <Settings className="size-5" aria-hidden />
            </Link>
            <form action={signOut} className="hidden lg:block">
              <button type="submit" className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-forest-100/75 hover:text-white" title="Sign out">
                <LogOut className="size-4" aria-hidden />
                <span className="sr-only xl:not-sr-only">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="pb-tabbar mx-auto w-full max-w-6xl flex-1 px-4 pt-6 lg:pb-12">{children}</main>
      <MobileTabBar isAdmin={viewer.isAdmin} />
    </TeamColorProvider>
  );
}

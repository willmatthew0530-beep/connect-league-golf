"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BarChart3, CalendarDays, CircleHelp, Ellipsis, House, ListOrdered, LogOut, ShieldCheck, Users } from "lucide-react";
import { signOut } from "@/lib/auth-actions";

const ITEMS = [
  { href: "/", label: "Home", icon: House },
  { href: "/matches", label: "Matches", icon: CalendarDays },
  { href: "/clubhouse", label: "Clubhouse", icon: Users },
  { href: "/standings", label: "Standings", icon: ListOrdered },
  { href: "/stats", label: "Stats", icon: BarChart3 },
  { href: "/welcome", label: "How it works", icon: CircleHelp, menuOnly: true },
  { href: "/admin", label: "Admin", icon: ShieldCheck, adminOnly: true },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function DesktopNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center">
        {ITEMS.filter((i) => (!("adminOnly" in i) || isAdmin) && !("menuOnly" in i)).map(({ href, label }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-medium transition-colors xl:px-3 ${
                  active ? "text-white" : "text-forest-100/75 hover:text-white"
                }`}
              >
                {label}
                {active && <span className="absolute inset-x-2.5 -bottom-[13px] xl:inset-x-3 h-0.5 rounded-full bg-gold-500" aria-hidden />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phone tab bar: the four most-used pages plus a More menu. */
export function MobileTabBar({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLLIElement>(null);
  const primary = ITEMS.slice(0, 4);
  const more = ITEMS.slice(4).filter((i) => !("adminOnly" in i) || isAdmin);
  const moreActive = more.some((i) => isActive(pathname, i.href));

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);

  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-forest-800 bg-forest-900 lg:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {primary.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-gold-500" : "text-forest-100/70"}`}
              >
                {active && <span className="absolute inset-x-5 top-0 h-0.5 rounded-b-full bg-gold-500" aria-hidden />}
                <span className={`flex h-7 w-12 items-center justify-center rounded-full ${active ? "bg-gold-500/15" : ""}`}><Icon className="size-5" aria-hidden /></span>
                {label}
              </Link>
            </li>
          );
        })}
        <li className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-haspopup="menu"
            className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium ${moreActive || open ? "text-gold-500" : "text-forest-100/70"}`}
          >
            <Ellipsis className="size-5" aria-hidden />
            More
          </button>
          {open && (
            <div role="menu" className="absolute right-2 bottom-[calc(100%+8px)] w-52 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-xl">
              {more.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={`flex min-h-12 items-center gap-3 px-4 text-sm font-medium ${isActive(pathname, href) ? "bg-forest-50 text-forest-900" : "text-ink hover:bg-forest-50"}`}
                >
                  <Icon className="size-4 text-forest-700" aria-hidden />
                  {label}
                </Link>
              ))}
              <form action={signOut} className="border-t border-line">
                <button type="submit" role="menuitem" className="flex min-h-12 w-full items-center gap-3 px-4 text-sm font-medium text-muted hover:bg-forest-50">
                  <LogOut className="size-4" aria-hidden />
                  Sign out
                </button>
              </form>
            </div>
          )}
        </li>
      </ul>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogOut, Settings, UserRound, Users } from "lucide-react";
import { signOut } from "@/lib/auth-actions";
import { Avatar } from "./ui";

/** The signed-in person's photo in the header, with a small menu. */
export function UserMenu({ firstName, lastName, photoUrl, playerId, teamId }: {
  firstName: string; lastName: string; photoUrl: string | null; playerId: string | null; teamId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const item = "flex min-h-12 items-center gap-3 px-4 text-sm font-medium text-ink hover:bg-forest-50";
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Your profile and settings"
        className="flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-1 hover:bg-white/10 lg:pr-3"
      >
        <span className="rounded-full ring-2 ring-gold-500/70"><Avatar name={{ firstName, lastName }} url={photoUrl} size="sm" /></span>
        <span className="hidden text-sm font-medium text-white lg:block">{firstName}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] w-56 overflow-hidden rounded-xl border border-line bg-white py-1 text-ink shadow-xl">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate font-semibold text-forest-900">{firstName} {lastName}</p>
            {!photoUrl && <p className="text-xs text-muted">Add a photo in Settings</p>}
          </div>
          {playerId && <Link role="menuitem" href={`/players/${playerId}`} onClick={() => setOpen(false)} className={item}><UserRound className="size-4 text-forest-700" aria-hidden />My profile</Link>}
          {teamId && <Link role="menuitem" href={`/teams/${teamId}`} onClick={() => setOpen(false)} className={item}><Users className="size-4 text-forest-700" aria-hidden />My team</Link>}
          <Link role="menuitem" href="/settings" onClick={() => setOpen(false)} className={item}><Settings className="size-4 text-forest-700" aria-hidden />Settings and photo</Link>
          <form action={signOut} className="border-t border-line">
            <button type="submit" role="menuitem" className={`${item} w-full text-muted`}><LogOut className="size-4" aria-hidden />Sign out</button>
          </form>
        </div>
      )}
    </div>
  );
}

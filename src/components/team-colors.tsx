"use client";

import { createContext, useContext, type ReactNode } from "react";
import { teamColor } from "@/lib/league/team-colors";

const Ctx = createContext<{ assigned: Record<string, number>; photos: Record<string, string> }>({ assigned: {}, photos: {} });

/** Colours and photos for the current season's teams, keyed by team name. */
export function TeamColorProvider({ assigned, photos = {}, children }: { assigned: Record<string, number>; photos?: Record<string, string>; children: ReactNode }) {
  return <Ctx.Provider value={{ assigned, photos }}>{children}</Ctx.Provider>;
}

export function useTeamColor(name: string) {
  return teamColor(name, useContext(Ctx).assigned);
}

export function useTeamPhoto(name: string): string | null {
  return useContext(Ctx).photos[name.trim().toLowerCase()] ?? null;
}

/** A team's round badge: its initials on its colour. */
export function TeamMark({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const c = useTeamColor(name);
  const photo = useTeamPhoto(name);
  const dimsPhoto = { sm: "size-7", md: "size-9", lg: "size-14" }[size];
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs; next/image would cache them
    return <img src={photo} alt="" className={`${dimsPhoto} shrink-0 rounded-full object-cover shadow-sm`} style={{ boxShadow: `0 0 0 2px ${c.bg}` }} aria-hidden />;
  }
  const letters = name.replace(/^team\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const dims = { sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-14 text-lg" }[size];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-wide shadow-sm ${dims}`}
      style={{ backgroundColor: c.bg, color: c.text, boxShadow: `inset 0 0 0 1.5px ${c.ring}55` }}
      aria-hidden
    >
      {letters || "?"}
    </span>
  );
}

/** A thin bar in the team's colour, for the edge of a row or card. */
export function TeamStripe({ name, className = "" }: { name: string; className?: string }) {
  const c = useTeamColor(name);
  return <span className={`block rounded-full ${className}`} style={{ backgroundColor: c.bg }} aria-hidden />;
}

"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

interface Option { value: string; label: string }

/** Filter selects that update the page as soon as one changes. Works as a plain form without JavaScript. */
export function StatsFilters({
  season, player, team, course, seasons, players, teams, courses,
}: {
  season: string; player: string; team: string; course: string;
  seasons: Option[]; players: Option[]; teams: Option[]; courses: Option[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();

  function change(form: HTMLFormElement, changed: string) {
    const data = new FormData(form);
    const p = new URLSearchParams();
    for (const key of ["season", "player", "team", "course"]) {
      let v = String(data.get(key) ?? "");
      // A player and a team are two ways to focus; picking one clears the other.
      if (changed === "player" && key === "team") v = "";
      if (changed === "team" && key === "player") v = "";
      if (changed === "season" && (key === "team" || key === "player")) v = "";
      if (v) p.set(key, v);
    }
    start(() => router.push(p.size ? `${pathname}?${p}` : pathname, { scroll: false }));
  }

  const select = (name: string, label: string, value: string, options: Option[], all: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted">
      {label}
      <select
        name={name}
        defaultValue={value}
        onChange={(e) => change(e.currentTarget.form as HTMLFormElement, name)}
        className="min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
      >
        {all && <option value="">{all}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );

  return (
    <form method="get" className={`grid grid-cols-2 gap-3 rounded-xl border border-line bg-white p-3 sm:grid-cols-4 sm:p-4 ${pending ? "opacity-70" : ""}`} aria-busy={pending}>
      {select("season", "Season", season, seasons, "")}
      {select("player", "Player", player, players, "All players")}
      {select("team", "Team", team, teams, "All teams")}
      {select("course", "Course", course, courses, "All courses")}
      <noscript><button type="submit" className="min-h-11 rounded-lg bg-forest-700 px-4 text-sm font-medium text-white">Apply</button></noscript>
    </form>
  );
}

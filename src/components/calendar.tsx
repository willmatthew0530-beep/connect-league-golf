import Link from "next/link";
import { formatMatchDate, formatTeeTime } from "@/lib/league/dashboard";
import type { MatchSummary } from "@/lib/league/types";
import { nineLabel } from "./league";
import { StatusBadge } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function monthsBetween(start: string, end: string): { year: number; month: number }[] {
  const out = [];
  let [y, m] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push({ year: y, month: m });
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const short = (name: string) => name.replace(/^team\s+/i, "");

/** Month grids for the season with each match day marked, then the day-by-day list. */
export function SeasonCalendar({ matches, startDate, endDate, today, highlightTeamId }: {
  matches: MatchSummary[]; startDate: string; endDate: string; today: string; highlightTeamId?: string | null;
}) {
  const dates = matches.map((m) => m.date).sort();
  const first = [startDate, dates[0]].filter(Boolean).sort()[0] as string;
  const last = [endDate, dates[dates.length - 1]].filter(Boolean).sort().reverse()[0] as string;
  const byDay = new Map<string, MatchSummary[]>();
  for (const m of matches) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
  // Only show months from the first to the last month that has matches (or the season if none).
  const span = dates.length ? monthsBetween(dates[0], dates[dates.length - 1]) : monthsBetween(first, last);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-2">
        {span.map(({ year, month }) => {
          const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
          const daysIn = new Date(Date.UTC(year, month, 0)).getUTCDate();
          const cells = [...Array(firstDow).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
          const label = new Intl.DateTimeFormat("en-CA", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 15)));
          return (
            <section key={`${year}-${month}`} className="rounded-xl border border-line bg-white p-3 sm:p-4">
              <h2 className="mb-3 font-display text-xl text-forest-900">{label}</h2>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
                {DAYS.map((d) => <div key={d} className="pb-1">{d}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {cells.map((d, i) => {
                  if (d === null) return <div key={`e${i}`} />;
                  const date = iso(year, month, d);
                  const ms = byDay.get(date) ?? [];
                  const mine = highlightTeamId ? ms.some((m) => m.teamA.id === highlightTeamId || m.teamB.id === highlightTeamId) : false;
                  const inSeason = date >= startDate && date <= endDate;
                  const base = `flex min-h-12 flex-col rounded-md p-1 text-left text-xs sm:min-h-20 ${date === today ? "ring-2 ring-gold-500" : ""}`;
                  if (ms.length === 0) {
                    return <div key={date} className={`${base} ${inSeason ? "bg-surface/60 text-muted" : "text-line"}`}><span>{d}</span></div>;
                  }
                  const allFinal = ms.every((m) => m.status === "final" || m.status === "cancelled");
                  return (
                    <a key={date} href={`#day-${date}`} className={`${base} ${mine ? "bg-gold-100 ring-1 ring-gold-500" : allFinal ? "bg-forest-50" : "bg-forest-900 text-white"} hover:opacity-90`}>
                      <span className="font-semibold">{d}</span>
                      <span className={`mt-auto hidden space-y-0.5 sm:block ${mine || allFinal ? "text-forest-900" : "text-forest-100"}`}>
                        {ms.slice(0, 4).map((m) => <span key={m.id} className={`block truncate text-[10px] leading-tight ${m.status === "cancelled" ? "line-through opacity-60" : ""}`}>{short(m.teamA.name)} v {short(m.teamB.name)}</span>)}
                      </span>
                      <span className={`mt-auto text-[10px] sm:hidden ${mine || allFinal ? "text-forest-700" : "text-gold-500"}`}>{ms.length} {ms.length === 1 ? "match" : "matches"}</span>
                    </a>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="space-y-4">
        {[...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, ms]) => (
          <section key={date} id={`day-${date}`} className="scroll-mt-24 rounded-xl border border-line bg-white">
            <h3 className="border-b border-line px-4 py-2.5 text-sm font-semibold text-forest-900 sm:px-5">
              {formatMatchDate(date, { weekday: true, year: true })}
              <span className="ml-2 font-normal text-muted">{[...new Set(ms.map((m) => (m.stage === "playoff" ? `Playoff round ${m.playoffRound}` : `Round ${m.weekNumber}`)))].join(", ")}</span>
            </h3>
            <ul className="divide-y divide-line">
              {ms.map((m) => {
                const mine = highlightTeamId && (m.teamA.id === highlightTeamId || m.teamB.id === highlightTeamId);
                return (
                  <li key={m.id}>
                    <Link href={`/matches/${m.id}`} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-forest-50/60 sm:px-5 ${mine ? "bg-gold-100/50" : ""}`}>
                      <span className="tabular w-16 text-sm font-semibold text-forest-900">{m.teeTime ? formatTeeTime(m.teeTime) : "TBD"}</span>
                      <span className={`min-w-0 flex-1 text-sm ${m.status === "cancelled" ? "text-muted line-through" : "text-ink"}`}>
                        <span className="font-medium">{m.teamA.name}</span> <span className="text-muted">vs</span> <span className="font-medium">{m.teamB.name}</span>
                        <span className="block text-xs text-muted">{m.courseName} · {nineLabel(m)}{m.status === "final" && m.margin ? ` · ${m.margin}` : ""}</span>
                      </span>
                      <StatusBadge status={m.status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

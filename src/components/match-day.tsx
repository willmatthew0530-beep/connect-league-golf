import Link from "next/link";
import { CalendarClock, Clock, MapPin, Play } from "lucide-react";
import { formatMatchDate, formatTeeTime, matchPhase } from "@/lib/league/dashboard";
import type { MatchSummary } from "@/lib/league/types";
import { nineLabel, roundLabel } from "./league";
import { TeamMark } from "./ui";

export const playHref = (id: string) => `/matches/${id}?play=1`;

/** Begin match / Continue match, or nothing when the match isn't open for scoring. */
export function PlayButton({ match, today, className = "" }: { match: MatchSummary; today: string; className?: string }) {
  const phase = matchPhase(match, today);
  if (phase !== "ready" && phase !== "live") return null;
  return (
    <Link href={playHref(match.id)} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gold-500 px-5 text-base font-semibold text-forest-950 shadow-sm hover:bg-gold-600 hover:text-white ${className}`}>
      <Play className="size-4 fill-current" aria-hidden />{phase === "live" ? "Continue match" : "Begin match"}
    </Link>
  );
}

/** The signed-in player's match: today's with a Begin button, or the next one. */
export function MyMatchPanel({ match, today, myTeamId }: { match: MatchSummary; today: string; myTeamId: string }) {
  const phase = matchPhase(match, today);
  const opponent = match.teamA.id === myTeamId ? match.teamB : match.teamA;
  const mine = match.teamA.id === myTeamId ? match.teamA : match.teamB;
  const isToday = match.date === today;
  return (
    <section className={`course-lines overflow-hidden rounded-2xl px-4 py-4 text-white shadow-[0_8px_24px_-12px_rgba(7,29,21,0.5)] sm:px-5 ${phase === "upcoming" ? "bg-forest-800" : "bg-forest-900"}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-500">
        {phase === "live" ? "Your match is under way" : phase === "ready" ? (isToday ? "It's match day" : "Your match is ready to score") : "Your next match"}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <TeamMark name={mine.name} />
        <span className="text-sm font-semibold text-forest-100/70">vs</span>
        <TeamMark name={opponent.name} />
        <div className="min-w-0">
          <p className="truncate font-display text-lg">{opponent.name}</p>
          <p className="truncate text-xs text-forest-100/70">{roundLabel(match)} · {formatMatchDate(match.date)}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1"><MapPin className="size-3.5" aria-hidden />{match.courseName} · {nineLabel(match)}</span>
        {match.teeTime && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1"><Clock className="size-3.5" aria-hidden />{formatTeeTime(match.teeTime)}</span>}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {phase === "upcoming" ? (
          <p className="flex items-center gap-2 text-sm text-forest-100/80"><CalendarClock className="size-4 text-gold-500" aria-hidden />Scoring opens on match day.</p>
        ) : (
          <PlayButton match={match} today={today} className="w-full sm:w-auto" />
        )}
        <Link href={`/matches/${match.id}`} className="text-sm font-medium text-gold-500 hover:text-gold-100">Match details</Link>
      </div>
    </section>
  );
}

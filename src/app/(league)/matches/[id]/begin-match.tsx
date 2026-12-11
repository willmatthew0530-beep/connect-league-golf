import Link from "next/link";
import { CalendarClock, Play, Users } from "lucide-react";
import type { MatchPhase } from "@/lib/league/dashboard";

/** Shown in place of the scorecard until the match begins. */
export function BeginMatch({ matchId, phase, dateLabel, participant, isAdmin, opponent }: {
  matchId: string; phase: MatchPhase; dateLabel: string; participant: boolean; isAdmin: boolean; opponent: string | null;
}) {
  if (phase === "off") return null;
  const href = `/matches/${matchId}?play=1`;
  const ready = phase === "ready";
  return (
    <section className="rounded-2xl border border-line bg-white px-5 py-6 text-center shadow-[0_1px_2px_rgba(11,42,31,0.04),0_4px_16px_-6px_rgba(11,42,31,0.08)]">
      {participant && ready ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-600">It&apos;s match day</p>
          <h2 className="mt-1 font-display text-2xl text-forest-900">Ready to play{opponent ? ` ${opponent}` : ""}?</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Tap Begin match on the first tee. Enter your team&apos;s score after each hole; the other team enters theirs and you&apos;ll both see the card update live.</p>
          <Link href={href} className="mx-auto mt-5 flex min-h-14 w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-gold-500 text-lg font-semibold text-forest-950 shadow-sm hover:bg-gold-600 hover:text-white">
            <Play className="size-5 fill-current" aria-hidden />Begin match
          </Link>
          <p className="mx-auto mt-3 flex max-w-sm items-center justify-center gap-1.5 text-xs text-muted"><Users className="size-3.5" aria-hidden />One of you keeps score for your team. Your partner can follow along.</p>
        </>
      ) : (
        <>
          <CalendarClock className="mx-auto size-7 text-gold-500" aria-hidden />
          <h2 className="mt-2 font-display text-xl text-forest-900">{ready ? "Not started yet" : `Scoring opens on ${dateLabel}`}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            {participant ? "Come back on match day and tap Begin match on the first tee." : "The scorecard appears here, live, once the match begins."}
          </p>
        </>
      )}
      {isAdmin && !(participant && ready) && (
        <Link href={href} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-4 text-sm font-semibold text-forest-900 hover:bg-forest-50">
          <Play className="size-4" aria-hidden />Open the scorecard (commissioner)
        </Link>
      )}
    </section>
  );
}

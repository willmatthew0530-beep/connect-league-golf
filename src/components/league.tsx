import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { formatMatchDate, formatTeeTime, signed, teamPlayersLabel } from "@/lib/league/dashboard";
import type { MatchSummary, StandingRow } from "@/lib/league/types";
import { StatusBadge, TeamMark } from "./ui";

/** "Front 9", "Back 9", or "Holes 5–13" for any other start. */
export function nineLabel(m: { startHole: number; finishHole: number }) {
  if (m.startHole === 1) return "Front 9";
  if (m.startHole === 10) return "Back 9";
  return `Holes ${m.startHole}–${m.finishHole}`;
}

function TeamLine({ name, holes, won, final }: { name: string; holes: number | null; won: boolean; final: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2.5">
        <TeamMark name={name} size="sm" />
        <span className={`truncate ${won ? "font-semibold text-forest-900" : final ? "text-muted" : "font-medium text-ink"}`}>{name}</span>
      </span>
      {final && <span className={`tabular text-sm ${won ? "font-semibold text-forest-900" : "text-muted"}`}>{holes ?? "–"}</span>}
    </div>
  );
}

/** A matchup with date, place and result. Holes won are shown once final. */
export function MatchCard({ match, highlightTeamId }: { match: MatchSummary; highlightTeamId?: string | null }) {
  const final = match.status === "final";
  const mine = highlightTeamId && (match.teamA.id === highlightTeamId || match.teamB.id === highlightTeamId);
  return (
    <Link
      href={`/matches/${match.id}`}
      className={`block rounded-lg border bg-white px-4 py-3 transition-colors hover:border-forest-600 ${mine ? "border-gold-500" : "border-line"}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          {match.stage === "playoff" ? `Playoff round ${match.playoffRound}` : `Round ${match.weekNumber}`} · {formatMatchDate(match.date)}
        </span>
        <StatusBadge status={match.status} />
      </div>
      <div className="space-y-1.5">
        <TeamLine name={match.teamA.name} holes={match.teamAHolesWon} won={final && match.winnerTeamId === match.teamA.id} final={final} />
        <TeamLine name={match.teamB.name} holes={match.teamBHolesWon} won={final && match.winnerTeamId === match.teamB.id} final={final} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{match.courseName} · {nineLabel(match)}</span>
        {match.teeTime && <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{formatTeeTime(match.teeTime)}</span>}
        {final && match.margin && <span className="font-medium text-forest-700">{match.margin}</span>}
      </div>
    </Link>
  );
}

/** Standings table. compact hides secondary columns for the dashboard. */
export function StandingsTable({ rows, compact = false, highlightTeamId }: { rows: StandingRow[]; compact?: boolean; highlightTeamId?: string | null }) {
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
            <th scope="col" className="w-10 py-2 pl-4 pr-1 font-semibold sm:pl-5">#</th>
            <th scope="col" className="py-2 pr-2 font-semibold">Team</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Matches played">MP</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Wins-losses-halved">W-L-H</th>
            {!compact && <th scope="col" className="hidden px-2 py-2 text-center font-semibold sm:table-cell" title="Holes won">HW</th>}
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Hole differential">+/-</th>
            <th scope="col" className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5" title="Points">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const pos = r.rank ?? i + 1;
            const mine = highlightTeamId === r.team.id;
            return (
              <tr key={r.team.id} className={`border-b border-line last:border-0 ${mine ? "bg-gold-100/50" : ""}`}>
                <td className="py-2.5 pl-4 pr-1 sm:pl-5">
                  <span className={`inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold ${pos === 1 && r.matchesPlayed > 0 ? "bg-gold-500 text-forest-950" : "text-muted"}`}>{pos}</span>
                </td>
                <td className="py-2.5 pr-2">
                  <Link href={`/teams/${r.team.id}`} className="flex min-w-0 items-center gap-2.5">
                    {!compact && <TeamMark name={r.team.name} size="sm" />}
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{r.team.name}</span>
                      {!compact && <span className="block truncate text-xs text-muted">{teamPlayersLabel(r.team)}</span>}
                    </span>
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-center text-muted">{r.matchesPlayed}</td>
                <td className="px-2 py-2.5 text-center">{r.wins}-{r.losses}-{r.ties}</td>
                {!compact && <td className="hidden px-2 py-2.5 text-center text-muted sm:table-cell">{r.holesWon}</td>}
                <td className={`px-2 py-2.5 text-center ${r.differential > 0 ? "text-win" : r.differential < 0 ? "text-loss" : "text-muted"}`}>{signed(r.differential)}</td>
                <td className="py-2.5 pl-2 pr-4 text-right font-semibold text-forest-900 sm:pr-5">{r.points % 1 === 0 ? r.points : r.points.toFixed(1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { formatMatchDate, formatTeeTime, signed, teamPlayersLabel } from "@/lib/league/dashboard";
import type { MatchSummary, StandingRow } from "@/lib/league/types";
import { StatusBadge, TeamMark } from "./ui";

const PLAYOFF_LABEL: Record<string, string> = {
  SF1: "Semifinal", SF2: "Semifinal", F: "Championship", "3P": "Third-place match",
};

/** "Round 3", or the playoff stage ("Semifinal", "Championship"). */
export function roundLabel(m: Pick<MatchSummary, "stage" | "weekNumber" | "playoffRound" | "bracketSlot">) {
  if (m.stage !== "playoff") return `Round ${m.weekNumber}`;
  return (m.bracketSlot && PLAYOFF_LABEL[m.bracketSlot]) ?? ["Semifinals", "Finals"][(m.playoffRound ?? 1) - 1] ?? "Playoffs";
}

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
      className={`block rounded-xl border bg-white px-4 py-3 shadow-[0_1px_2px_rgba(11,42,31,0.04)] transition hover:-translate-y-px hover:border-forest-600 hover:shadow-md ${mine ? "border-gold-500 ring-1 ring-gold-500/30" : "border-line"}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          {roundLabel(match)} · {formatMatchDate(match.date)}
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

function Diff({ n }: { n: number }) {
  return <span className={n > 0 ? "text-win" : n < 0 ? "text-loss" : "text-muted"}>{signed(n)}</span>;
}

function RankBadge({ row }: { row: StandingRow }) {
  const leader = row.rank === 1 && row.matchesPlayed > 0 && !row.tied;
  return (
    <span
      title={row.tied && row.matchesPlayed > 0 ? "Still tied after every tiebreaker" : undefined}
      className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${leader ? "bg-gold-500 text-forest-950" : "text-muted"}`}
    >
      {row.tied && row.matchesPlayed > 0 ? `T${row.rank}` : row.rank}
    </span>
  );
}

const th = "px-1.5 py-2 text-center font-semibold sm:px-2";

/**
 * Standings table. The full table shows every column; compact keeps the
 * essentials for the dashboard.
 */
export function StandingsTable({ rows, compact = false, highlightTeamId }: { rows: StandingRow[]; compact?: boolean; highlightTeamId?: string | null }) {
  const pts = (n: number) => (n % 1 === 0 ? n : n.toFixed(1));
  if (compact) {
    return (
      <div className="overflow-x-auto">
        <table className="tabular w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
              <th scope="col" className="w-10 py-2 pl-4 pr-1 font-semibold sm:pl-5">#</th>
              <th scope="col" className="py-2 pr-2 font-semibold">Team</th>
              <th scope="col" className={th} title="Matches played">MP</th>
              <th scope="col" className={th} title="Wins-losses-ties">W-L-T</th>
              <th scope="col" className={th} title="Hole differential">+/-</th>
              <th scope="col" className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5" title="Points">Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.team.id} className={`border-b border-line last:border-0 ${highlightTeamId === r.team.id ? "bg-gold-100/50" : ""}`}>
                <td className="py-2.5 pl-4 pr-1 sm:pl-5"><RankBadge row={r} /></td>
                <td className="py-2.5 pr-2">
                  <Link href={`/teams/${r.team.id}`} className="flex min-w-0 items-center gap-2.5 font-medium text-ink hover:text-forest-700">
                    <TeamMark name={r.team.name} size="sm" />
                    <span className="truncate">{r.team.name}</span>
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-center text-muted">{r.matchesPlayed}</td>
                <td className="px-2 py-2.5 text-center">{r.wins}-{r.losses}-{r.ties}</td>
                <td className="px-2 py-2.5 text-center"><Diff n={r.holeDifferential} /></td>
                <td className="py-2.5 pl-2 pr-4 text-right font-display text-lg font-semibold text-forest-900 sm:pr-5">{pts(r.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[600px] text-sm sm:min-w-[720px]">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
            <th scope="col" className="sticky left-0 z-10 w-12 bg-white py-2 pl-4 pr-1 font-semibold sm:pl-5">#</th>
            <th scope="col" className="sticky left-12 z-10 bg-white py-2 pr-2 font-semibold">Team</th>
            <th scope="col" className={th} title="Matches played">MP</th>
            <th scope="col" className={th} title="Wins">W</th>
            <th scope="col" className={th} title="Losses">L</th>
            <th scope="col" className={th} title="Ties">T</th>
            <th scope="col" className={`${th} text-forest-900`} title="Points">Pts</th>
            <th scope="col" className={th} title="Holes won">HW</th>
            <th scope="col" className={th} title="Holes lost">HL</th>
            <th scope="col" className={th} title="Hole differential: holes won minus holes lost">Hole +/-</th>
            <th scope="col" className="py-2 pl-2 pr-4 text-center font-semibold sm:pr-5" title="Match differential: wins minus losses">Match +/-</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const mine = highlightTeamId === r.team.id;
            const bg = mine ? "bg-gold-100" : "bg-white";
            return (
              <tr key={r.team.id} className={`border-b border-line last:border-0 ${mine ? "bg-gold-100" : ""}`}>
                <td className={`sticky left-0 z-10 py-2.5 pl-4 pr-1 sm:pl-5 ${bg}`}><RankBadge row={r} /></td>
                <td className={`sticky left-12 z-10 py-2.5 pr-2 ${bg}`}>
                  <Link href={`/teams/${r.team.id}`} className="flex min-w-0 items-center gap-2.5">
                    <span className="hidden sm:block"><TeamMark name={r.team.name} size="sm" /></span>
                    <span className="min-w-0">
                      <span className="block max-w-[7.5rem] truncate font-medium text-ink sm:max-w-[11rem]">{r.team.name}</span>
                      <span className="hidden max-w-[11rem] truncate text-xs text-muted sm:block">{teamPlayersLabel(r.team)}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-center text-muted">{r.matchesPlayed}</td>
                <td className="px-2 py-2.5 text-center">{r.wins}</td>
                <td className="px-2 py-2.5 text-center">{r.losses}</td>
                <td className="px-2 py-2.5 text-center">{r.ties}</td>
                <td className="px-2 py-2.5 text-center font-semibold text-forest-900">{pts(r.points)}</td>
                <td className="px-2 py-2.5 text-center text-muted">{r.holesWon}</td>
                <td className="px-2 py-2.5 text-center text-muted">{r.holesLost}</td>
                <td className="px-2 py-2.5 text-center"><Diff n={r.holeDifferential} /></td>
                <td className="py-2.5 pl-2 pr-4 text-center sm:pr-5"><Diff n={r.matchDifferential} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

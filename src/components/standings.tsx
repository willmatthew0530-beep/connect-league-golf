import Link from "next/link";
import { AlertTriangle, Scale, TrendingUp } from "lucide-react";
import { decidedByLabel, TIEBREAKERS, type StandingsRules } from "@/lib/league/standings";
import type { StandingRow } from "@/lib/league/types";
import { BumpChart, TableView } from "./charts";
import { Card, CardHeader } from "./ui";

const fmt = (n: number) => (n % 1 === 0 ? String(n) : n.toFixed(1));

/** One line per tiebreak that decided an order on the table. */
export function TiebreakNotes({ rows, rules }: { rows: StandingRow[]; rules: StandingsRules }) {
  const notes = rows
    .map((r, i) => ({ r, next: rows[i + 1] }))
    .filter(({ r, next }) => r.decidedBy && next && next.points === r.points && r.matchesPlayed > 0);
  if (!notes.length) return null;
  return (
    <ul className="space-y-1 border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
      {notes.map(({ r, next }) => (
        <li key={r.team.id}>
          <span className="font-medium text-ink">{r.team.name}</span> is ahead of <span className="font-medium text-ink">{next.team.name}</span> on {decidedByLabel(r.decidedBy)}
          {r.decidedBy === "commissioner" && rules.manualNote ? ` (${rules.manualNote})` : ""}.
        </li>
      ))}
    </ul>
  );
}

/** Banner for teams still level after every tiebreaker. */
export function UnresolvedTies({ groups, rows, isAdmin, seasonId }: { groups: string[][]; rows: StandingRow[]; isAdmin: boolean; seasonId: string }) {
  if (!groups.length) return null;
  const name = new Map(rows.map((r) => [r.team.id, r.team.name]));
  return (
    <div role="status" className="mb-4 flex gap-3 rounded-lg border border-gold-500/40 bg-gold-100 px-4 py-3 text-sm text-ink">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold-600" aria-hidden />
      <div>
        {groups.map((g) => (
          <p key={g.join()}>
            <span className="font-medium">{g.map((id) => name.get(id)).join(" and ")}</span> are still tied after every tiebreaker, so they share a rank (marked T).
          </p>
        ))}
        <p className="mt-1 text-muted">
          The commissioner settles it with a playoff or a decision.
          {isAdmin && (
            <> <Link href={`/admin/seasons/${seasonId}/standings`} className="font-medium text-forest-700 underline-offset-2 hover:underline">Record the order</Link></>
          )}
        </p>
      </div>
    </div>
  );
}

/** The season's points and tiebreak order, in plain words. */
export function TiebreakRules({ rules }: { rules: StandingsRules }) {
  const keys = rules.tiebreakers.filter((k) => k !== "points");
  return (
    <Card>
      <CardHeader title="How standings work" icon={<Scale className="size-4" />} />
      <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
        <p>
          <span className="font-medium">Points:</span> win {fmt(rules.points.win)}, tie {fmt(rules.points.tie)}, loss {fmt(rules.points.loss)}. Standings update as soon as a match is confirmed final.
        </p>
        <div>
          <p className="font-medium">When teams are level on points:</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-muted">
            {keys.map((k) => (
              <li key={k}><span className="text-ink">{TIEBREAKERS[k].label}.</span> {TIEBREAKERS[k].help}</li>
            ))}
            <li><span className="text-ink">Commissioner&apos;s decision.</span> A playoff or decision recorded by the commissioner if teams are still tied.</li>
          </ol>
          <p className="mt-2 text-xs text-muted">If a tiebreaker separates some of the tied teams but not all, the teams still level start again from the first tiebreaker.</p>
        </div>
      </div>
    </Card>
  );
}

/** Rank after each round, one line per team. */
export function ProgressionCard({
  progression, rows, highlightTeamId,
}: {
  progression: { round: number; ranks: Map<string, number> }[];
  rows: StandingRow[];
  highlightTeamId?: string | null;
}) {
  if (!progression.length) return null;
  const rounds = progression.map((p) => p.round);
  const teams = rows.map((r) => ({ teamId: r.team.id, name: r.team.name, ranks: progression.map((p) => p.ranks.get(r.team.id) as number) }));
  const focus = highlightTeamId && rows.some((r) => r.team.id === highlightTeamId) ? highlightTeamId : rows[0]?.team.id;
  const focusName = rows.find((r) => r.team.id === focus)?.team.name;
  return (
    <Card>
      <CardHeader title="Standings by round" icon={<TrendingUp className="size-4" />} />
      <div className="px-4 py-4 sm:px-5">
        <p className="mb-3 text-xs text-muted">
          Position after each round. {focusName} is highlighted{highlightTeamId === focus ? " (your team)" : ""}; hover or tap a round for every position.
        </p>
        <BumpChart rounds={rounds} teams={teams} highlight={focus ? [focus] : []} ariaLabel={`Standings position by round for ${teams.length} teams`} />
        <TableView>
          <table className="tabular w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                <th scope="col" className="py-1.5 pr-2 font-semibold">Team</th>
                {rounds.map((r) => <th key={r} scope="col" className="px-1.5 py-1.5 text-center font-semibold">R{r}</th>)}
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.teamId} className="border-b border-line last:border-0">
                  <th scope="row" className="py-1.5 pr-2 text-left font-medium">{t.name}</th>
                  {t.ranks.map((rk, i) => <td key={i} className="px-1.5 py-1.5 text-center">{rk}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </TableView>
      </div>
    </Card>
  );
}

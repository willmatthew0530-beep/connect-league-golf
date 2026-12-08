import { formatNumber } from "@/lib/league/dashboard";
import type { IndividualLine } from "@/lib/league/leaderboards";
import type { StatLine } from "@/lib/league/stats";

/** Team scramble results, one row per season (or career). Every score here is a team score. */
export function StatLineTable({ rows }: { rows: { key: string; label: React.ReactNode; line: StatLine; emphasis?: boolean }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[600px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
            <th scope="col" className="py-2 pl-4 pr-2 font-semibold sm:pl-5">Season</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Matches played">MP</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Wins-losses-ties">W-L-T</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Average 9-hole team scramble score">Team avg</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Lowest 9-hole team scramble score">Team low</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Team scramble birdies">Team birdies</th>
            <th scope="col" className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5" title="Team scramble pars">Team pars</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, line, emphasis }) => (
            <tr key={key} className={`border-b border-line last:border-0 ${emphasis ? "bg-forest-50 font-semibold" : ""}`}>
              <th scope="row" className="py-2.5 pl-4 pr-2 text-left font-medium sm:pl-5">{label}</th>
              <td className="px-2 py-2.5 text-center">{line.matchesPlayed}</td>
              <td className="px-2 py-2.5 text-center">{line.wins}-{line.losses}-{line.ties}</td>
              <td className="px-2 py-2.5 text-center">{line.averageScore === null ? "–" : formatNumber(line.averageScore)}</td>
              <td className="px-2 py-2.5 text-center">{line.lowestScore ?? "–"}</td>
              <td className="px-2 py-2.5 text-center">{line.birdies}</td>
              <td className="py-2.5 pl-2 pr-4 text-right sm:pr-5">{line.pars}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A player's own scoring from individual rounds, one row per season (or career). */
export function IndividualLineTable({ rows }: { rows: { key: string; label: React.ReactNode; line: IndividualLine; emphasis?: boolean }[] }) {
  const n = (v: number | null) => (v === null ? "–" : formatNumber(v));
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
            <th scope="col" className="py-2 pl-4 pr-2 font-semibold sm:pl-5">Season</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold">Rounds</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Average 9-hole gross">Avg gross</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Average 9-hole net">Avg net</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Lowest 9-hole gross">Low</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold">Birdies</th>
            <th scope="col" className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5">Pars</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, line, emphasis }) => (
            <tr key={key} className={`border-b border-line last:border-0 ${emphasis ? "bg-forest-50 font-semibold" : ""}`}>
              <th scope="row" className="py-2.5 pl-4 pr-2 text-left font-medium sm:pl-5">{label}</th>
              <td className="px-2 py-2.5 text-center">{line.rounds}</td>
              <td className="px-2 py-2.5 text-center">{n(line.averageGross)}</td>
              <td className="px-2 py-2.5 text-center">{n(line.averageNet)}</td>
              <td className="px-2 py-2.5 text-center">{line.lowGross ?? "–"}</td>
              <td className="px-2 py-2.5 text-center">{line.holeByHoleRounds ? line.birdies : "–"}</td>
              <td className="py-2.5 pl-2 pr-4 text-right sm:pr-5">{line.holeByHoleRounds ? line.pars : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

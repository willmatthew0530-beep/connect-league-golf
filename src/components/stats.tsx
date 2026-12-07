import { formatNumber } from "@/lib/league/dashboard";
import type { StatLine } from "@/lib/league/stats";

/** Table of stat lines, one row per season (or career). */
export function StatLineTable({ rows }: { rows: { key: string; label: React.ReactNode; line: StatLine; emphasis?: boolean }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
            <th scope="col" className="py-2 pl-4 pr-2 font-semibold sm:pl-5">Season</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Matches played">MP</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Wins-losses-ties">W-L-T</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Average 9-hole score">Avg</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold" title="Lowest 9-hole score">Low</th>
            <th scope="col" className="px-2 py-2 text-center font-semibold">Birdies</th>
            <th scope="col" className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5">Pars</th>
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

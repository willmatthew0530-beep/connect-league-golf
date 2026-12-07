import Link from "next/link";
import { Users } from "lucide-react";
import { Card, EmptyState, PageHeader, TeamMark } from "@/components/ui";
import { getCurrentSeason, getPlayers, getSeasonStats } from "@/lib/data/league";
import { formatNumber } from "@/lib/league/dashboard";

export const metadata = { title: "Players" };

export default async function PlayersPage() {
  const [players, season] = await Promise.all([getPlayers(), getCurrentSeason()]);
  const stats = season ? await getSeasonStats(season.id) : [];
  const statsBy = new Map(stats.map((s) => [s.playerId, s]));
  const active = players.filter((p) => p.isActive).sort((a, b) => (a.team?.name ?? "~").localeCompare(b.team?.name ?? "~") || a.lastName.localeCompare(b.lastName));

  return (
    <>
      <PageHeader eyebrow={season?.name} title="Players" description="Sixteen players, eight permanent partnerships." />
      {active.length === 0 ? (
        <Card><EmptyState icon={<Users className="size-5" />} title="No players added yet">Players appear here once the commissioner adds them.</EmptyState></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                  <th scope="col" className="py-2 pl-4 pr-2 font-semibold sm:pl-5">Player</th>
                  <th scope="col" className="hidden px-2 py-2 font-semibold sm:table-cell">Team</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold" title="Handicap index">HCP</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold" title="Rounds played">Rds</th>
                  <th scope="col" className="hidden px-2 py-2 text-center font-semibold sm:table-cell" title="Team scoring average">Avg</th>
                  <th scope="col" className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5" title="Wins-losses-halved">W-L-H</th>
                </tr>
              </thead>
              <tbody>
                {active.map((p) => {
                  const s = statsBy.get(p.id);
                  return (
                    <tr key={p.id} className="border-b border-line last:border-0 hover:bg-forest-50">
                      <td className="py-2.5 pl-4 pr-2 sm:pl-5">
                        <Link href={`/players/${p.id}`} className="flex items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-forest-50 text-xs font-semibold text-forest-700">{p.firstName[0]}{p.lastName[0]}</span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">{p.firstName} {p.lastName}</span>
                            <span className="block truncate text-xs text-muted sm:hidden">{p.team?.name ?? "No team"}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="hidden px-2 py-2.5 sm:table-cell">
                        {p.team ? <span className="flex items-center gap-2"><TeamMark name={p.team.name} size="sm" />{p.team.name}</span> : <span className="text-muted">No team</span>}
                      </td>
                      <td className="px-2 py-2.5 text-center">{p.currentHandicapIndex === null ? <span className="text-muted">–</span> : p.currentHandicapIndex < 0 ? `+${Math.abs(p.currentHandicapIndex).toFixed(1)}` : p.currentHandicapIndex.toFixed(1)}</td>
                      <td className="px-2 py-2.5 text-center text-muted">{s?.roundsPlayed ?? 0}</td>
                      <td className="hidden px-2 py-2.5 text-center sm:table-cell">{s?.averageScore != null ? formatNumber(s.averageScore) : <span className="text-muted">–</span>}</td>
                      <td className="py-2.5 pl-2 pr-4 text-right sm:pr-5">{s ? `${s.wins}-${s.losses}-${s.ties}` : "0-0-0"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
            HCP is the handicap index recorded by the commissioner from its source; blank until entered. Scores are team scramble scores.
          </p>
        </Card>
      )}
    </>
  );
}

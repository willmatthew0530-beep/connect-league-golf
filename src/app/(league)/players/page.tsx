import Link from "next/link";
import { Users } from "lucide-react";
import { Avatar, Card, EmptyState, formatHandicap, PageHeader, TeamMark } from "@/components/ui";
import { getCurrentSeason, getPlayers } from "@/lib/data/league";

export const metadata = { title: "Players" };

export default async function PlayersPage({ searchParams }: PageProps<"/players">) {
  const { show } = await searchParams;
  const [players, season] = await Promise.all([getPlayers(), getCurrentSeason()]);
  const includeInactive = show === "all";
  const list = players
    .filter((p) => includeInactive || p.isActive)
    .sort((a, b) => (a.team?.name ?? "~").localeCompare(b.team?.name ?? "~") || a.lastName.localeCompare(b.lastName));
  const inactiveCount = players.filter((p) => !p.isActive).length;

  // Group by team so partners sit together.
  const groups = new Map<string, typeof list>();
  for (const p of list) {
    const key = p.team?.name ?? "Not on a team";
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  return (
    <>
      <PageHeader
        eyebrow={season?.name}
        title="Players"
        description="Sixteen players in eight permanent partnerships. Tap a player for their profile."
        action={inactiveCount > 0 ? (
          <Link href={includeInactive ? "/players" : "/players?show=all"} className="text-sm font-medium text-forest-700 hover:text-forest-900">
            {includeInactive ? "Hide former players" : `Show former players (${inactiveCount})`}
          </Link>
        ) : undefined}
      />
      {list.length === 0 ? (
        <Card><EmptyState icon={<Users className="size-5" />} title="No players added yet">Players appear here once the commissioner adds them.</EmptyState></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...groups.entries()].map(([teamName, members]) => (
            <Card key={teamName} className="overflow-hidden">
              {members[0].team ? (
                <Link href={`/teams/${members[0].team.id}`} className="flex items-center gap-2.5 border-b border-line bg-forest-900 px-4 py-2.5 text-white hover:bg-forest-800">
                  <TeamMark name={teamName} size="sm" />
                  <span className="truncate text-sm font-semibold">{teamName}</span>
                </Link>
              ) : (
                <p className="border-b border-line bg-surface px-4 py-2.5 text-sm font-semibold text-muted">{teamName}</p>
              )}
              <ul className="divide-y divide-line">
                {members.map((p) => (
                  <li key={p.id}>
                    <Link href={`/players/${p.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-forest-50">
                      <Avatar name={p} url={p.photoUrl} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{p.firstName} {p.lastName}</span>
                        <span className="block text-xs text-muted">{p.isActive ? `Handicap ${formatHandicap(p.currentHandicapIndex)}` : "Former player"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

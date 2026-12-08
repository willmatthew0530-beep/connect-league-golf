import Link from "next/link";
import { ChevronRight, History, Lock, Trophy } from "lucide-react";
import { HistoryTabs, PLACE_STYLE } from "@/components/history";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getChampionsRoll } from "@/lib/data/history";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "History" };

export default async function HistoryPage() {
  const roll = await getChampionsRoll();
  const latest = roll.find((r) => r.places.champion);
  const titles = new Map<string, { players: string; count: number; seasons: string[] }>();
  for (const r of roll) {
    const c = r.places.champion;
    if (!c) continue;
    const t = titles.get(c.players) ?? { players: c.players, count: 0, seasons: [] };
    t.count++;
    t.seasons.push(r.season.name);
    titles.set(c.players, t);
  }

  return (
    <>
      <PageHeader title="History" description="Every season is kept permanently: champions, final standings, results, statistics and awards." />
      <HistoryTabs current="/history" />

      {roll.length === 0 ? (
        <Card><EmptyState icon={<History className="size-5" />} title="No completed seasons yet">Seasons appear here once their championship tournament begins, and are archived when it ends.</EmptyState></Card>
      ) : (
        <>
          {latest?.places.champion && (
            <Card className="mb-6 overflow-hidden">
              <div className="relative flex flex-wrap items-center gap-4 bg-forest-900 px-5 py-6 text-white sm:px-6">
                <span className="flex size-14 items-center justify-center rounded-full bg-gold-500 text-forest-950"><Trophy className="size-7" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-500">{latest.season.name} champions</p>
                  <Link href={`/teams/${latest.places.champion.teamId}`} className="font-display text-3xl hover:underline">{latest.places.champion.name}</Link>
                  <p className="text-sm text-forest-100/80">{latest.places.champion.players}</p>
                </div>
                <Link href={`/history/${latest.season.id}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-white/10 px-4 text-sm font-semibold hover:bg-white/20">Season recap<ChevronRight className="size-4" aria-hidden /></Link>
              </div>
            </Card>
          )}

          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">Roll of champions</h2>
          <div className="space-y-3">
            {roll.map((r) => (
              <Link key={r.season.id} href={`/history/${r.season.id}`} className="group block">
                <Card className="transition-colors group-hover:border-forest-600">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
                    <div className="w-full sm:w-48">
                      <p className="font-display text-xl text-forest-900">{r.season.name}</p>
                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        {r.archivedAt ? <><Lock className="size-3" aria-hidden />Archived {formatMatchDate(r.archivedAt.slice(0, 10), { weekday: false, year: true })}</> : "Championship in progress"}
                      </p>
                    </div>
                    <dl className="grid flex-1 grid-cols-1 gap-3 text-sm min-[420px]:grid-cols-3">
                      {(["champion", "runner_up", "third_place"] as const).map((place) => (
                        <div key={place}>
                          <dt className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted">{PLACE_STYLE[place].icon}{PLACE_STYLE[place].label}</dt>
                          <dd className={`truncate ${place === "champion" ? "font-semibold text-forest-900" : "font-medium text-ink"}`}>{r.places[place]?.name ?? "–"}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="hidden text-right text-xs text-muted md:block">
                      <p>Regular season: <span className="font-medium text-ink">{r.regularLeader?.name ?? "–"}</span></p>
                      <p className="tabular">{r.matches} matches</p>
                    </div>
                    <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden />
                  </div>
                </Card>
              </Link>
            ))}
          </div>

          {titles.size > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">Titles by partnership</h2>
              <Card>
                <ul className="divide-y divide-line">
                  {[...titles.values()].sort((a, b) => b.count - a.count || a.players.localeCompare(b.players)).map((t) => (
                    <li key={t.players} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <span className="flex gap-0.5" aria-label={`${t.count} titles`}>{Array.from({ length: t.count }, (_, i) => <Trophy key={i} className="size-4 text-gold-500" aria-hidden />)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">{t.players}</span>
                        <span className="block text-xs text-muted">{t.seasons.join(", ")}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
        </>
      )}
    </>
  );
}

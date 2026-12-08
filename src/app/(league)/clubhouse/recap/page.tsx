import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, CalendarDays, Flame, Minus, Newspaper, Trophy, Zap } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getWeekRecap } from "@/lib/data/recap";
import type { Highlight, RecapMatch } from "@/lib/league/recap";

export const metadata = { title: "Weekly recap" };

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });

function HighlightCard({ h, icon, tone = "forest" }: { h: Highlight; icon: React.ReactNode; tone?: "forest" | "gold" }) {
  const body = (
    <>
      <p className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${tone === "gold" ? "text-gold-600" : "text-forest-700"}`}>{icon}{h.title}</p>
      <p className="mt-1 font-display text-lg leading-snug text-forest-900">{h.headline}</p>
      <p className="mt-1 text-sm text-muted">{h.detail}</p>
    </>
  );
  const cls = `block min-w-0 rounded-xl border bg-white px-4 py-4 sm:px-5 ${tone === "gold" ? "border-gold-500/60" : "border-line"}`;
  return h.matchId ? <Link href={`/matches/${h.matchId}`} className={`${cls} hover:border-forest-600`}>{body}</Link> : <div className={cls}>{body}</div>;
}

function ResultRow({ m }: { m: RecapMatch }) {
  const aWon = m.winner === m.teamA.id, bWon = m.winner === m.teamB.id;
  return (
    <li>
      <Link href={`/matches/${m.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-surface sm:px-5">
        <span className="min-w-0 flex-1 text-sm">
          <span className={`block truncate ${aWon ? "font-semibold text-forest-900" : "text-ink"}`}>{m.teamA.name}</span>
          <span className={`block truncate ${bWon ? "font-semibold text-forest-900" : "text-ink"}`}>{m.teamB.name}</span>
        </span>
        <span className="shrink-0 text-right text-sm tabular-nums">
          <span className="block font-semibold text-forest-900">{m.winner ? (m.margin ?? "Won") : "Halved"}</span>
          <span className="block text-xs text-muted">{m.aHoles ?? 0}–{m.bHoles ?? 0} holes</span>
        </span>
      </Link>
    </li>
  );
}

export default async function RecapPage({ searchParams }: PageProps<"/clubhouse/recap">) {
  const sp = await searchParams;
  const season = typeof sp.season === "string" ? sp.season : undefined;
  const weekParam = typeof sp.week === "string" ? Number(sp.week) : undefined;
  const data = await getWeekRecap(season, Number.isFinite(weekParam) ? weekParam : undefined);

  if (!data) {
    if (season) notFound();
    return (
      <>
        <PageHeader eyebrow="Clubhouse" title="Weekly recap" />
        <Card><EmptyState icon={<Newspaper className="size-5" />} title="No recap yet">The first recap appears after the first week of results.</EmptyState></Card>
      </>
    );
  }
  const { recap: r, label, weeks } = data;
  const dates = r.dates.length ? r.dates.map(day).join(" & ") : null;

  return (
    <>
      <PageHeader eyebrow={`Clubhouse · ${data.season.name}`} title={`${label} recap`} description={dates ? `Played ${dates}.` : undefined} />

      <nav aria-label="Choose a week" className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2">
          {weeks.map((w) => (
            <li key={w.week} className="shrink-0">
              <Link
                href={`/clubhouse/recap?season=${data.season.id}&week=${w.week}`}
                aria-current={w.week === r.week ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${w.week === r.week ? "border-forest-700 bg-forest-700 text-white" : "border-line bg-white text-ink hover:border-forest-600"}`}
              >{w.label}</Link>
            </li>
          ))}
        </ul>
      </nav>

      {r.finals.length === 0 ? (
        <Card><EmptyState icon={<CalendarDays className="size-5" />} title="No results yet this week">The recap fills in as match results are confirmed.</EmptyState></Card>
      ) : (
        <div className="space-y-5">
          {r.unfinished > 0 && <p className="rounded-lg bg-gold-100 px-4 py-3 text-sm text-gold-600">{r.unfinished} match{r.unfinished === 1 ? "" : "es"} this week still to be played or confirmed. The recap updates when they are.</p>}

          {(r.biggest || r.upset) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {r.biggest && <HighlightCard h={r.biggest} icon={<Trophy className="size-3.5" aria-hidden />} />}
              {r.upset && <HighlightCard h={r.upset} icon={<Zap className="size-3.5" aria-hidden />} tone="gold" />}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
            <Card className="min-w-0">
              <CardHeader title="Results" icon={<Trophy className="size-4" />} />
              <ul className="divide-y divide-line">{r.finals.map((m) => <ResultRow key={m.id} m={m} />)}</ul>
            </Card>

            {r.movers.length > 0 && (
              <Card className="min-w-0">
                <CardHeader title="Standings changes" icon={<ArrowUp className="size-4" />} href="/standings" linkLabel="Standings" />
                <table className="w-full text-sm">
                  <caption className="sr-only">Rank of each team before and after {label}</caption>
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-muted">
                      <th scope="col" className="px-4 py-2 font-medium sm:px-5">Team</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Before</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Now</th>
                      <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5"><span className="sr-only">Change</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {r.movers.map((m) => (
                      <tr key={m.teamId}>
                        <th scope="row" className="w-full max-w-0 truncate px-4 py-2 text-left font-medium text-ink sm:px-5"><Link href={`/teams/${m.teamId}`} className="hover:text-forest-700">{m.name}</Link></th>
                        <td className="px-2 py-2 text-right tabular-nums text-muted">{m.before ?? "–"}</td>
                        <td className="px-2 py-2 text-right font-semibold tabular-nums text-forest-900">{m.after}</td>
                        <td className="px-4 py-2 text-right sm:px-5">
                          {m.change > 0 ? <span className="inline-flex items-center gap-0.5 text-forest-700"><ArrowUp className="size-3.5" aria-hidden />{m.change}<span className="sr-only"> up</span></span>
                            : m.change < 0 ? <span className="inline-flex items-center gap-0.5 text-red-700"><ArrowDown className="size-3.5" aria-hidden />{-m.change}<span className="sr-only"> down</span></span>
                            : <span className="inline-flex text-muted"><Minus className="size-3.5" aria-hidden /><span className="sr-only">no change</span></span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>

          {r.performances.length > 0 && (
            <section aria-labelledby="perf">
              <h2 id="perf" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900"><Flame className="size-4 text-gold-500" aria-hidden />Top performances</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {r.performances.map((h) => <HighlightCard key={h.title} h={h} icon={null} />)}
              </div>
            </section>
          )}
        </div>
      )}

      <Card className="mt-5">
        <CardHeader title="Coming up" icon={<CalendarDays className="size-4" />} href="/matches" linkLabel="All matches" />
        {r.upcoming.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted sm:px-5">No more matches are scheduled yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {r.upcoming.map((m) => (
              <li key={m.id}>
                <Link href={`/matches/${m.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-surface sm:px-5">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{m.teamA.name} <span className="font-normal text-muted">vs</span> {m.teamB.name}</span>
                  <span className="shrink-0 text-right text-xs text-muted">{m.label}<br />{day(m.date)}{m.teeTime ? ` · ${m.teeTime.slice(0, 5)}` : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

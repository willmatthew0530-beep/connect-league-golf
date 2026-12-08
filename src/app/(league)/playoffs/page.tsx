import Link from "next/link";
import { History, Lock, Medal, Network, Trophy } from "lucide-react";
import { Bracket } from "@/components/bracket";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getBracket, getCurrentSeason, getViewer } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";
import { SLOT_INFO, type Slot } from "@/lib/league/playoffs";
import type { BracketData } from "@/lib/league/types";

export const metadata = { title: "Playoffs" };

const EVENT: Record<string, string> = {
  bracket_confirmed: "Bracket confirmed and seeds locked",
  seeds_reopened: "Seeds reopened",
  advanced: "advanced",
  champion: "won the championship",
  advancement_undone: "Advancement taken back for a correction",
  champion_undone: "Championship result reopened for a correction",
};

function eventText(e: BracketData["events"][number]) {
  const where = e.slot ? SLOT_INFO[e.slot as Slot]?.label ?? e.slot : null;
  if (e.kind === "advanced") return e.slot === "3P" ? `${e.teamName ?? "A team"} won the third-place match${e.margin ? ` (${e.margin})` : ""}` : `${e.teamName ?? "A team"} won ${where ?? "a match"}${e.margin ? ` (${e.margin})` : ""}`;
  if (e.kind === "champion") return `${e.teamName ?? "A team"} won the championship${e.margin ? ` (${e.margin})` : ""}`;
  if (e.kind === "advancement_undone" || e.kind === "champion_undone") return `${EVENT[e.kind]}${where ? `: ${where}` : ""}`;
  return EVENT[e.kind] ?? e.kind;
}

export default async function PlayoffsPage() {
  const [season, viewer] = await Promise.all([getCurrentSeason(), getViewer()]);
  const data = season ? await getBracket(season.id) : null;
  if (!season || !data) {
    return (
      <>
        <PageHeader title="Playoffs" />
        <Card><EmptyState icon={<Network className="size-5" />} title="No season yet">The championship bracket appears once a season is set up.</EmptyState></Card>
      </>
    );
  }
  const teamCount = Object.keys(data.teams).length;
  const anyPlayed = data.regular.total > data.regular.unfinished;
  const champion = data.champion ? data.teams[data.champion] : null;
  const placings = [
    { label: "Champion", id: data.champion, icon: <Trophy className="size-4 text-gold-500" aria-hidden /> },
    { label: "Runner-up", id: data.runnerUp, icon: <Medal className="size-4 text-muted" aria-hidden /> },
    { label: "Third place", id: data.third, icon: <Medal className="size-4 text-gold-600" aria-hidden /> },
    { label: "Fourth place", id: data.fourth, icon: null },
  ];

  return (
    <>
      <PageHeader
        eyebrow={season.name}
        title="Championship"
        description="All eight teams qualify. Final regular-season standings set the seeds for a single-elimination bracket with a third-place match."
        action={viewer?.isAdmin ? <Link href={`/admin/seasons/${season.id}/playoffs`} className="inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-forest-900 hover:bg-forest-50">Manage playoffs</Link> : undefined}
      />

      {champion && (
        <Card className="mb-6 overflow-hidden">
          <div className="flex items-center gap-4 bg-gradient-to-r from-forest-900 to-forest-700 px-5 py-5 text-white">
            <Trophy className="size-10 shrink-0 text-gold-500" aria-hidden />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.2em] text-gold-500">{season.name} champions</p>
              <Link href={`/teams/${champion.id}`} className="block truncate font-display text-2xl hover:underline">{champion.name}</Link>
              <p className="truncate text-sm text-forest-100/80">{champion.players}</p>
            </div>
          </div>
        </Card>
      )}

      {teamCount < 8 ? (
        <Card><EmptyState icon={<Network className="size-5" />} title="The bracket appears once all eight teams are set">Quarterfinals pair seeds 1 v 8, 4 v 5, 2 v 7 and 3 v 6.</EmptyState></Card>
      ) : (
        <>
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-line bg-white px-4 py-3 text-sm">
            {data.state === "confirmed" ? (
              <><Lock className="mt-0.5 size-4 shrink-0 text-forest-700" aria-hidden /><p><span className="font-medium">Seeds are locked.</span> <span className="text-muted">Confirmed {data.confirmedAt ? formatMatchDate(data.confirmedAt.slice(0, 10), { year: true }) : ""} from the final regular-season standings. Winners advance automatically when a result is confirmed.</span></p></>
            ) : (
              <><Network className="mt-0.5 size-4 shrink-0 text-forest-700" aria-hidden /><p><span className="font-medium">Projected bracket.</span> <span className="text-muted">{anyPlayed ? "If the regular season ended today. Seeds lock when the commissioner confirms the bracket after the last regular-season match." : "No results yet, so teams are listed alphabetically. Seeds will follow the standings."}</span>{data.reopened && <span className="mt-1 block text-muted">The seeds were reopened {formatMatchDate(data.reopened.at.slice(0, 10), { year: true })}{data.reopened.reason ? `: ${data.reopened.reason}` : ""}.</span>}</p></>
            )}
          </div>
          <Bracket data={data} />
        </>
      )}

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader title="Seeds" icon={<Network className="size-4" />} />
          {data.seeds.length ? (
            <ol className="divide-y divide-line">
              {data.seeds.map((s) => {
                const t = data.teams[s.teamId];
                return (
                  <li key={s.seed} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                    <span className="tabular inline-flex size-6 items-center justify-center rounded bg-forest-900 text-xs font-bold text-gold-500">{s.seed}</span>
                    <Link href={`/teams/${t.id}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-forest-700">{t.name}</Link>
                    <span className="tabular text-xs text-muted">{t.record} · {t.points} pts</span>
                  </li>
                );
              })}
            </ol>
          ) : <p className="px-4 py-6 text-sm text-muted sm:px-5">Seeds appear once the teams are set.</p>}
        </Card>

        <Card>
          <CardHeader title="Final placings" icon={<Trophy className="size-4" />} />
          <ul className="divide-y divide-line">
            {placings.map((p) => (
              <li key={p.label} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                <span className="flex items-center gap-2 text-muted">{p.icon}{p.label}</span>
                <span className="truncate font-medium text-ink">{p.id ? data.teams[p.id]?.name : "–"}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Format" />
          <ul className="space-y-1.5 px-4 py-4 text-sm text-muted sm:px-5">
            <li>Quarterfinals 1 v 8, 4 v 5, 2 v 7 and 3 v 6. Winners meet in the semifinals by bracket position.</li>
            <li>Semifinal winners play for the championship; semifinal losers play for third place.</li>
            <li>9-hole 2v2 scramble match play with the league&apos;s normal handicap rules. A higher seed gets no strokes or scoring advantage.</li>
            <li>Higher seeds get first choice of tee times and are the home team.</li>
            <li>No playoff match ends all square: sudden-death holes are played from the first hole of the nine until a team wins a hole.</li>
          </ul>
        </Card>
      </div>

      {data.events.length > 0 && (
        <Card className="mt-5">
          <CardHeader title="Playoff record" icon={<History className="size-4" />} />
          <ul className="divide-y divide-line">
            {data.events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:px-5">
                <span>{eventText(e)}{e.reason ? <span className="text-muted"> · {e.reason}</span> : null}</span>
                <span className="text-xs text-muted">{formatMatchDate(e.at.slice(0, 10), { year: true })}{e.actorName ? ` · ${e.actorName}` : ""}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

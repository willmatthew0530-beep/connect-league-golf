import Link from "next/link";
import { CalendarDays, List } from "lucide-react";
import { SeasonCalendar } from "@/components/calendar";
import { MatchCard } from "@/components/league";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getCurrentSeason, getSeasonData, getViewer } from "@/lib/data/league";
import { currentMatch, formatMatchDate, leagueToday, matchPhase, nextMatch } from "@/lib/league/dashboard";
import { MyMatchPanel, PlayButton } from "@/components/match-day";
import type { MatchSummary } from "@/lib/league/types";

export const metadata = { title: "Matches" };

const VIEWS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "results", label: "Results" },
  { key: "all", label: "All" },
] as const;

export default async function MatchesPage({ searchParams }: PageProps<"/matches">) {
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.key === sp.view) ? (sp.view as string) : "upcoming";
  const teamFilter = typeof sp.team === "string" ? sp.team : null;
  const layout = sp.layout === "calendar" ? "calendar" : "list";

  const [viewer, season] = await Promise.all([getViewer(), getCurrentSeason()]);
  if (!season) {
    return (
      <>
        <PageHeader title="Matches" />
        <Card><EmptyState icon={<CalendarDays className="size-5" />} title="No season yet">The schedule appears once a season is set up.</EmptyState></Card>
      </>
    );
  }

  const { teams, matches } = await getSeasonData(season.id);
  const myTeam = viewer?.playerId ? teams.find((t) => t.players.some((p) => p.id === viewer.playerId)) ?? null : null;
  const today = leagueToday();
  const featured = myTeam ? currentMatch(matches, today, myTeam.id) ?? nextMatch(matches, today, myTeam.id) : null;
  const team = teamFilter === "mine" ? myTeam : teams.find((t) => t.slug === teamFilter) ?? null;

  let shown = matches;
  if (team) shown = shown.filter((m) => m.teamA.id === team.id || m.teamB.id === team.id);
  if (view === "upcoming") shown = shown.filter((m) => m.status !== "final" && m.status !== "cancelled" && (m.date >= today || m.status === "in_progress" || m.status === "submitted"));
  if (view === "results") shown = shown.filter((m) => m.status === "final").reverse();

  const groups = new Map<string, MatchSummary[]>();
  for (const m of shown) {
    const key = m.stage === "playoff" ? `Playoffs · ${["Semifinals", "Finals"][(m.playoffRound ?? 1) - 1]}` : `Round ${m.weekNumber}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }

  const href = (next: { view?: string; team?: string | null; layout?: string }) => {
    const p = new URLSearchParams();
    const v = next.view ?? view;
    const t = next.team === undefined ? teamFilter : next.team;
    const l = next.layout ?? layout;
    if (l !== "list") p.set("layout", l);
    if (v !== "upcoming") p.set("view", v);
    if (t) p.set("team", t);
    const s = p.toString();
    return s ? `/matches?${s}` : "/matches";
  };

  return (
    <>
      <PageHeader
        eyebrow={season.name}
        title="Matches"
        description="Your matches, every tee time and every result. On match day, tap Begin match to start scoring."
        action={
          <div className="inline-flex rounded-lg border border-line bg-white p-1" aria-label="Layout">
            {[{ key: "list", label: "Schedule", Icon: List }, { key: "calendar", label: "Calendar", Icon: CalendarDays }].map(({ key, label, Icon }) => (
              <Link key={key} href={href({ layout: key })} aria-current={layout === key ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${layout === key ? "bg-forest-900 text-white" : "text-muted hover:text-ink"}`}>
                <Icon className="size-4" aria-hidden />{label}
              </Link>
            ))}
          </div>
        }
      />

      {featured && myTeam && <div className="mb-5"><MyMatchPanel match={featured} today={today} myTeamId={myTeam.id} /></div>}

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-line bg-white p-1" role="tablist" aria-label="Filter matches">
          {VIEWS.map((v) => (
            <Link key={v.key} href={href({ view: v.key })} role="tab" aria-selected={view === v.key}
              className={`min-h-11 rounded-md px-3 py-1.5 text-sm font-medium ${view === v.key ? "bg-forest-900 text-white" : "text-muted hover:text-ink"}`}>
              {v.label}
            </Link>
          ))}
        </div>
        {myTeam && (
          <Link href={href({ team: teamFilter === "mine" ? null : "mine" })}
            className={`min-h-11 rounded-lg border px-3 py-2.5 text-sm font-medium ${teamFilter === "mine" ? "border-gold-500 bg-gold-100 text-forest-900" : "border-line bg-white text-muted hover:text-ink"}`}>
            My team only
          </Link>
        )}
        {team && teamFilter !== "mine" && (
          <Link href={href({ team: null })} className="min-h-11 rounded-lg border border-gold-500 bg-gold-100 px-3 py-2.5 text-sm font-medium text-forest-900">
            {team.name} ✕
          </Link>
        )}
      </div>

      {teamFilter === "mine" && !myTeam && (
        <Card className="mb-5"><EmptyState title="You're not on a team this season">Ask the commissioner to link your account to your player profile.</EmptyState></Card>
      )}

      {layout === "calendar" && shown.length > 0 ? (
        <SeasonCalendar matches={shown} startDate={season.startDate} endDate={season.endDate} today={today} highlightTeamId={myTeam?.id} />
      ) : groups.size === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDays className="size-5" />} title={matches.length === 0 ? "Schedule not published yet" : "No matches match this filter"}>
            {matches.length === 0 ? "All regular-season matchups and dates are set before the season starts." : "Try a different filter."}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-6">
          {[...groups.entries()].map(([label, ms]) => (
            <section key={label}>
              <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900">
                {label}
                <span className="text-xs font-normal normal-case tracking-normal text-muted">{formatMatchDate(ms[0].date, { weekday: true, year: false })}</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ms.map((m) => {
                  const mine = myTeam && (m.teamA.id === myTeam.id || m.teamB.id === myTeam.id);
                  const open = mine && ["ready", "live"].includes(matchPhase(m, today));
                  return open ? (
                    <div key={m.id} className="space-y-2">
                      <MatchCard match={m} highlightTeamId={myTeam?.id} />
                      <PlayButton match={m} today={today} className="w-full" />
                    </div>
                  ) : <MatchCard key={m.id} match={m} highlightTeamId={myTeam?.id} />;
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

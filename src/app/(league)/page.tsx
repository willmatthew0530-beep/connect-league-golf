import Link from "next/link";
import { CalendarDays, ChevronRight, Clock, Megaphone, Flag, ListOrdered, MapPin, Medal, PenLine, Star, TrendingUp, Trophy } from "lucide-react";
import { MatchCard, nineLabel, StandingsTable } from "@/components/league";
import { ButtonLink, Card, CardHeader, EmptyState, TeamMark } from "@/components/ui";
import { getCurrentSeason, getSeasonData, getStatistics, getViewer } from "@/lib/data/league";
import {
  formatMatchDate, formatTeeTime, leagueLeaders, leagueToday, nextMatch, playerName, playersOfTheWeek,
  recentResults, seasonProgress, upcomingMatches,
} from "@/lib/league/dashboard";
import type { Season } from "@/lib/league/types";
import { getAnnouncements } from "@/lib/data/social";

export const metadata = { title: "Home" };

const STATUS_LABEL: Record<Season["status"], string> = {
  draft: "In setup",
  scheduled: "Starts soon",
  active: "Regular season",
  playoffs: "Championship",
  completed: "Completed",
};

export default async function HomePage() {
  const [viewer, season] = await Promise.all([getViewer(), getCurrentSeason()]);

  if (!season) {
    return (
      <Card className="mt-2">
        <EmptyState icon={<Flag className="size-5" />} title="No season has been set up yet">
          Once the commissioner creates the first season, its teams, schedule and standings appear here.
          {viewer?.isAdmin && (
            <div className="mt-4">
              <ButtonLink href="/admin">Go to Admin</ButtonLink>
            </div>
          )}
        </EmptyState>
      </Card>
    );
  }

  const [{ teams, matches, standings }, stats, news] = await Promise.all([getSeasonData(season.id), getStatistics({ season: season.id }), getAnnouncements(1)]);
  const latest = news[0] ?? null;
  const today = leagueToday();
  const myTeam = viewer?.playerId ? teams.find((t) => t.players.some((p) => p.id === viewer.playerId)) ?? null : null;
  const progress = seasonProgress(matches);
  const myNext = nextMatch(matches, today, myTeam?.id);
  const leagueNext = myTeam ? null : nextMatch(matches, today);
  const featured = myNext ?? leagueNext;
  const upcoming = upcomingMatches(matches, today, 6).filter((m) => m.id !== featured?.id).slice(0, 4);
  const results = recentResults(matches, 4);
  const names = new Map(teams.flatMap((t) => t.players.map((p) => [p.id, playerName(p)] as const)));
  const leaders = leagueLeaders(standings, stats.individualBoards, names);
  const pow = playersOfTheWeek(matches, teams);
  const started = progress.finalMatches > 0;
  const enterScoresHref = myNext ? `/matches/${myNext.id}` : "/matches?team=mine";

  return (
    <div className="space-y-6">
      {/* Season hero */}
      <section className="relative overflow-hidden rounded-2xl bg-forest-900 px-5 py-6 text-white sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full border border-gold-500/20" aria-hidden />
        <div className="pointer-events-none absolute -right-4 -top-4 size-40 rounded-full border border-gold-500/10" aria-hidden />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Hidden Lake Golf Club · {STATUS_LABEL[season.status]}</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">{season.name}</h1>
        <p className="mt-1 text-sm text-forest-100/70">
          {formatMatchDate(season.startDate, { year: true })} to {formatMatchDate(season.endDate, { year: true })} · {teams.length} teams
        </p>

        <div className="mt-6 max-w-xl">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-forest-100/80">Season progress</span>
            <span className="tabular font-semibold">
              {progress.totalWeeks === 0
                ? "Schedule not published"
                : progress.finalMatches === 0
                  ? `${progress.totalWeeks} rounds · starts ${formatMatchDate(season.startDate, { weekday: false })}`
                  : `Round ${progress.completedWeeks} of ${progress.totalWeeks} complete`}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-forest-800" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Matches completed">
            <div className="h-full rounded-full bg-gold-500" style={{ width: `${progress.percent}%` }} />
          </div>
          <p className="tabular mt-1.5 text-xs text-forest-100/60">{progress.finalMatches} of {progress.totalMatches} matches played</p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:flex">
          <ButtonLink href={enterScoresHref} variant="gold"><PenLine className="size-4" aria-hidden />Enter scores</ButtonLink>
          <Link href="/standings" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-forest-100/25 px-4 text-sm font-semibold text-white hover:bg-forest-800">
            <ListOrdered className="size-4" aria-hidden />Standings
          </Link>
        </div>
      </section>

      {latest && (
        <Link href={`/clubhouse#a-${latest.id}`} className="flex min-h-14 items-center gap-3 rounded-xl border border-gold-500/50 bg-gold-100/60 px-4 py-3 hover:border-gold-500">
          <Megaphone className="size-5 shrink-0 text-gold-600" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wider text-gold-600">Clubhouse</span>
            <span className="block truncate text-sm font-medium text-forest-900">{latest.title}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-forest-700" aria-hidden />
        </Link>
      )}

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        {/* Next match */}
        <Card className="lg:col-span-1">
          <CardHeader title={myTeam ? "Your next match" : "Next match"} icon={<CalendarDays className="size-4" />} href="/matches" linkLabel="Schedule" />
          {featured ? (
            <Link href={`/matches/${featured.id}`} className="block px-4 py-5 sm:px-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Round {featured.weekNumber} · {formatMatchDate(featured.date)}
              </p>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
                <div className="flex flex-col items-center gap-2">
                  <TeamMark name={featured.teamA.name} size="lg" />
                  <span className="text-sm font-semibold text-forest-900">{featured.teamA.name}</span>
                </div>
                <span className="font-display text-lg text-gold-600">vs</span>
                <div className="flex flex-col items-center gap-2">
                  <TeamMark name={featured.teamB.name} size="lg" />
                  <span className="text-sm font-semibold text-forest-900">{featured.teamB.name}</span>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted">
                <span className="flex items-center gap-1"><MapPin className="size-4" aria-hidden />{featured.courseName} · {nineLabel(featured)}</span>
                {featured.teeTime && <span className="flex items-center gap-1"><Clock className="size-4" aria-hidden />{formatTeeTime(featured.teeTime)}</span>}
              </div>
            </Link>
          ) : (
            <EmptyState icon={<CalendarDays className="size-5" />} title={matches.length === 0 ? "Schedule coming soon" : "No more matches scheduled"}>
              {matches.length === 0 ? "Matchups and dates appear here once the commissioner publishes the schedule." : "The regular season schedule is complete."}
            </EmptyState>
          )}
        </Card>

        {/* Standings snapshot */}
        <Card className="lg:col-span-2">
          <CardHeader title="Standings" icon={<ListOrdered className="size-4" />} href="/standings" linkLabel="Full table" />
          {standings.length > 0 ? (
            <>
              <StandingsTable rows={standings} compact highlightTeamId={myTeam?.id} />
              {!started && <p className="border-t border-line px-5 py-2 text-xs text-muted">No matches played yet. Teams are listed alphabetically.</p>}
            </>
          ) : (
            <EmptyState icon={<ListOrdered className="size-5" />} title="Teams not set yet">Standings appear once the eight teams are entered.</EmptyState>
          )}
        </Card>

        {/* Recent results */}
        <Card className="lg:col-span-2">
          <CardHeader title="Recent results" icon={<Trophy className="size-4" />} href="/matches?view=results" />
          {results.length > 0 ? (
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {results.map((m) => <MatchCard key={m.id} match={m} highlightTeamId={myTeam?.id} />)}
            </div>
          ) : (
            <EmptyState icon={<Trophy className="size-5" />} title="No results yet">Final scores appear here after each match is finalized.</EmptyState>
          )}
        </Card>

        {/* Players of the week */}
        <Card>
          <CardHeader title="Players of the week" icon={<Star className="size-4" />} />
          {pow ? (
            <div className="px-4 py-5 text-center sm:px-5">
              <TeamMark name={pow.team.name} size="lg" />
              <p className="mt-3 font-display text-xl text-forest-900">{pow.team.name}</p>
              <p className="text-sm text-muted">{playerName(pow.team.players[0])} & {playerName(pow.team.players[1])}</p>
              <p className="mt-3 inline-flex rounded-full bg-gold-100 px-3 py-1 text-xs font-semibold text-gold-600">
                Round {pow.weekNumber} · won by {pow.holesUp} {pow.holesUp === 1 ? "hole" : "holes"}
              </p>
              <p className="mt-3 text-xs text-muted">Biggest winning margin of the latest completed week.</p>
            </div>
          ) : (
            <EmptyState icon={<Star className="size-5" />} title="Awarded after week 1">The team with the biggest winning margin each week takes the honour.</EmptyState>
          )}
        </Card>

        {/* Upcoming schedule */}
        <Card className="lg:col-span-2">
          <CardHeader title="Upcoming" icon={<CalendarDays className="size-4" />} href="/matches" linkLabel="All matches" />
          {upcoming.length > 0 ? (
            <ul className="divide-y divide-line">
              {upcoming.map((m) => (
                <li key={m.id}>
                  <Link href={`/matches/${m.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-forest-50 sm:px-5">
                    <span className="w-14 shrink-0 text-center">
                      <span className="block text-[11px] font-semibold uppercase text-gold-600">{formatMatchDate(m.date, { weekday: false }).split(" ")[0]}</span>
                      <span className="tabular block font-display text-2xl leading-none text-forest-900">{m.date.slice(8).replace(/^0/, "")}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{m.teamA.name} vs {m.teamB.name}</span>
                      <span className="block truncate text-xs text-muted">
                        Round {m.weekNumber} · {m.courseName} · {nineLabel(m)}{m.teeTime ? ` · ${formatTeeTime(m.teeTime)}` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<CalendarDays className="size-5" />} title="Nothing else scheduled">Upcoming matchups appear here.</EmptyState>
          )}
        </Card>

        {/* League leaders */}
        <Card>
          <CardHeader title="League leaders" icon={<TrendingUp className="size-4" />} href="/stats" linkLabel="All stats" />
          {leaders.length > 0 ? (
            <ul className="divide-y divide-line">
              {leaders.map((l) => (
                <li key={l.label} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0">
                    <span className="block text-xs uppercase tracking-wider text-muted">{l.label}<span className="ml-1.5 normal-case tracking-normal text-muted/80">{l.basis === "team" ? "· team" : "· individual scores"}</span></span>
                    {l.playerId ? (
                      <Link href={`/players/${l.playerId}`} className="block truncate font-medium text-ink hover:text-forest-700">{l.name}</Link>
                    ) : (
                      <span className="block truncate font-medium text-ink">{l.name}</span>
                    )}
                  </span>
                  <span className="tabular flex items-center gap-1.5 font-display text-xl text-forest-900">
                    <Medal className="size-4 text-gold-500" aria-hidden />{l.value}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<TrendingUp className="size-5" />} title="Leaders appear after round 1">Team points and hole differential, plus individual scoring once individual scores are entered.</EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}

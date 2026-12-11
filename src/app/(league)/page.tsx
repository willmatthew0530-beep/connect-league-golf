import Link from "next/link";
import { CalendarDays, Clock, Flag, ListOrdered, MapPin, Play, Trophy } from "lucide-react";
import { playHref, PlayButton } from "@/components/match-day";
import { PlayoffsCard } from "@/components/playoffs-card";
import { MatchCard, nineLabel, roundLabel, StandingsTable } from "@/components/league";
import { ButtonLink, Card, CardHeader, EmptyState, TeamMark } from "@/components/ui";
import { getBracket, getCurrentSeason, getSeasonData, getViewer } from "@/lib/data/league";
import {
  currentMatch, formatMatchDate, formatTeeTime, leagueToday, matchPhase, nextMatch, recentResults, seasonProgress, upcomingMatches,
} from "@/lib/league/dashboard";
import type { Season } from "@/lib/league/types";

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

  const [{ teams, matches, standings }, bracket] = await Promise.all([getSeasonData(season.id), getBracket(season.id)]);
  const today = leagueToday();
  const myTeam = viewer?.playerId ? teams.find((t) => t.players.some((p) => p.id === viewer.playerId)) ?? null : null;
  const progress = seasonProgress(matches);
  const myNext = nextMatch(matches, today, myTeam?.id);
  const leagueNext = myTeam ? null : nextMatch(matches, today);
  const featured = myNext ?? leagueNext;
  const upcoming = upcomingMatches(matches, today, 6).filter((m) => m.id !== featured?.id).slice(0, 4);
  const results = recentResults(matches, 4);
  const started = progress.finalMatches > 0;
  // The playoffs card shows once the regular season is over or the bracket is set.
  const regularDone = progress.totalMatches > 0 && bracket !== null && bracket.regular.unfinished === 0;
  const playoffs = bracket && (season.status === "playoffs" || season.status === "completed" || bracket.state === "confirmed" || regularDone) ? bracket : null;
  const firstName = (myTeam?.players.find((p) => p.id === viewer?.playerId)?.firstName ?? viewer?.name.split(" ")[0]) || null;
  const myRow = myTeam ? standings.find((r) => r.team.id === myTeam.id) ?? null : null;
  const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
  const firstNames = (id: string) => teams.find((t) => t.id === id)?.players.map((p) => p.firstName).join(" & ") ?? "";
  const playNow = currentMatch(matches, today, myTeam?.id);
  const playLive = playNow ? matchPhase(playNow, today) === "live" : false;

  return (
    <div className="space-y-6">
      {/* Season hero */}
      <section className="course-lines relative overflow-hidden rounded-3xl bg-forest-900 px-5 py-6 text-white shadow-[0_12px_32px_-12px_rgba(7,29,21,0.55)] sm:px-8 sm:py-8">
        <svg viewBox="0 0 200 200" className="pointer-events-none absolute -right-10 -top-6 size-48 opacity-25 sm:size-64 sm:opacity-30" aria-hidden>
          <ellipse cx="110" cy="160" rx="80" ry="22" fill="#1d5a41" />
          <ellipse cx="110" cy="160" rx="56" ry="14" fill="#245f46" />
          <circle cx="118" cy="159" r="4" fill="#071d15" />
          <line x1="118" y1="158" x2="118" y2="40" stroke="#f1e6c8" strokeWidth="3" strokeLinecap="round" />
          <path d="M118 41 L168 58 L118 76 Z" fill="#b8964e" />
        </svg>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Hidden Lake Golf Club · {STATUS_LABEL[season.status]}</p>
        {firstName && <p className="mt-3 text-lg text-forest-100/90">Hey {firstName} 👋</p>}
        <h1 className={`${firstName ? "mt-0.5" : "mt-2"} font-display text-3xl sm:text-4xl`}>{season.name}</h1>
        <p className="mt-1 text-sm text-forest-100/70">
          {formatMatchDate(season.startDate, { year: true })} to {formatMatchDate(season.endDate, { year: true })} · {teams.length} teams
        </p>

        {myTeam && (
          <Link href={`/teams/${myTeam.id}`} className="mt-4 inline-flex max-w-full items-center gap-2.5 rounded-full bg-white/10 py-1.5 pl-1.5 pr-4 text-sm hover:bg-white/15">
            <TeamMark name={myTeam.name} size="sm" />
            <span className="truncate font-semibold">{myTeam.name}</span>
            {myRow && myRow.matchesPlayed > 0 && <span className="tabular shrink-0 text-forest-100/75">{ordinal(myRow.rank)} · {myRow.wins}-{myRow.losses}-{myRow.ties}</span>}
          </Link>
        )}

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
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-forest-950/60 ring-1 ring-white/5" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Matches completed">
            <div className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-500" style={{ width: `${progress.percent}%` }} />
          </div>
          <p className="tabular mt-1.5 text-xs text-forest-100/60">{progress.finalMatches} of {progress.totalMatches} matches played</p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:flex">
          {playNow ? (
            <ButtonLink href={playHref(playNow.id)} variant="gold"><Play className="size-4 fill-current" aria-hidden />{playLive ? "Continue match" : "Begin match"}</ButtonLink>
          ) : (
            <ButtonLink href={myTeam ? "/matches?team=mine" : "/matches"} variant="gold"><CalendarDays className="size-4" aria-hidden />{myTeam ? "My matches" : "Matches"}</ButtonLink>
          )}
          <Link href="/standings" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-forest-100/25 px-4 text-sm font-semibold text-white hover:bg-forest-800">
            <ListOrdered className="size-4" aria-hidden />Standings
          </Link>
        </div>
      </section>

      {playoffs && <PlayoffsCard data={playoffs} />}

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        {/* Next match */}
        <Card className="lg:col-span-1">
          <CardHeader title={myTeam ? "Your next match" : "Next match"} icon={<CalendarDays className="size-4" />} href="/matches" linkLabel="Schedule" />
          {featured ? (
            <>
            <Link href={`/matches/${featured.id}`} className="block px-4 py-5 sm:px-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                {roundLabel(featured)} · {formatMatchDate(featured.date)}
              </p>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
                <div className="flex flex-col items-center gap-2">
                  <TeamMark name={featured.teamA.name} size="lg" />
                  <span className="text-sm font-semibold text-forest-900">{featured.teamA.name}</span>
                  <span className="-mt-1.5 text-xs text-muted">{firstNames(featured.teamA.id)}</span>
                </div>
                <span className="text-sm font-bold uppercase tracking-widest text-gold-600">vs</span>
                <div className="flex flex-col items-center gap-2">
                  <TeamMark name={featured.teamB.name} size="lg" />
                  <span className="text-sm font-semibold text-forest-900">{featured.teamB.name}</span>
                  <span className="-mt-1.5 text-xs text-muted">{firstNames(featured.teamB.id)}</span>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap justify-center gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-50 px-3 py-1 text-forest-900"><MapPin className="size-4 text-forest-700" aria-hidden />{featured.courseName} · {nineLabel(featured)}</span>
                {featured.teeTime && <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-100 px-3 py-1 font-semibold text-forest-900"><Clock className="size-4 text-gold-600" aria-hidden />{formatTeeTime(featured.teeTime)}</span>}
              </div>
            </Link>
            {myNext && <div className="-mt-1 px-4 pb-5 sm:px-5"><PlayButton match={featured} today={today} className="w-full" /></div>}
            </>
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
            <EmptyState icon={<ListOrdered className="size-5" />} title="Teams not set yet">Standings appear once the four teams are entered.</EmptyState>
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

        {/* Upcoming schedule */}
        <Card>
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
                        {roundLabel(m)} · {m.courseName} · {nineLabel(m)}{m.teeTime ? ` · ${formatTeeTime(m.teeTime)}` : ""}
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
      </div>
    </div>
  );
}

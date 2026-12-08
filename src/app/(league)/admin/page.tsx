import Link from "next/link";
import {
  AlertTriangle, Archive, Award, CalendarDays, CheckCircle2, ChevronRight, Circle, ClipboardCheck, Flag, GitBranch, History, ListOrdered, MapPin, Scale, ShieldCheck, Trophy, Users,
} from "lucide-react";
import { SEASON_STATUS } from "@/components/admin-nav";
import { roundLabel, StandingsTable } from "@/components/league";
import { Card, CardHeader, PageHeader, StatTile } from "@/components/ui";
import { getAdminDashboard } from "@/lib/data/admin";
import { getAdminOverview } from "@/lib/data/league";
import { CARD_STATE } from "@/lib/league/admin";
import { formatMatchDate, formatTeeTime } from "@/lib/league/dashboard";

export const metadata = { title: "Admin" };

const TONE = { info: "border-line bg-white", ok: "border-gold-500/60 bg-gold-100/40", warn: "border-gold-500 bg-gold-100" } as const;

export default async function AdminPage() {
  const [d, o] = await Promise.all([getAdminDashboard(), getAdminOverview()]);
  const s = d.season;
  const sid = s?.id;
  const seasonHref = (path = "") => (sid ? `/admin/seasons/${sid}${path}` : "/admin/seasons");

  const steps = [
    { done: o.courses > 0 && o.coursesWithHoles === o.courses, icon: MapPin, title: "Courses and scorecards", href: "/admin/courses", detail: o.courses === 0 ? "Add the two Hidden Lake courses with par and stroke index from the official scorecard." : `${o.coursesWithHoles} of ${o.courses} courses have hole data.` },
    { done: o.activePlayers >= 16, icon: Users, title: "Players", href: "/admin/players", detail: `${o.activePlayers} of 16 active players added.` },
    { done: o.seasons > 0, icon: Flag, title: "Season and rules", href: "/admin/seasons", detail: s ? `${s.name} (${SEASON_STATUS[s.status] ?? s.status}).` : "Create the season and confirm points, tiebreakers and playoff format." },
    { done: o.teamsInCurrentSeason >= 8, icon: ListOrdered, title: "Teams", href: seasonHref(), detail: `${o.teamsInCurrentSeason} of 8 teams set for the current season.` },
    { done: o.matchesInCurrentSeason >= 28, icon: CalendarDays, title: "Schedule", href: seasonHref("/schedule"), detail: `${o.matchesInCurrentSeason} of 28 regular-season matches scheduled.` },
  ];
  const setupDone = steps.every((x) => x.done);

  const tools = [
    { href: "/admin/seasons", icon: Flag, title: "Seasons and dates", detail: "Create seasons, edit dates, publish and start" },
    { href: "/admin/players", icon: Users, title: "Players", detail: `The 16 player positions: ${d.players.active} active` },
    { href: seasonHref(), icon: ListOrdered, title: "Teams", detail: `The 8 permanent teams: ${d.teams} set` },
    { href: seasonHref("/schedule"), icon: CalendarDays, title: "Schedule", detail: "Generate, edit, postpone or cancel matches" },
    { href: seasonHref("/standings"), icon: Scale, title: "Points and tiebreakers", detail: "Win, tie and loss points and tiebreaker order" },
    { href: seasonHref("/handicaps"), icon: Scale, title: "Handicap allowances", detail: "Allowance percentages, strokes and index source" },
    { href: "/admin/courses", icon: MapPin, title: "Courses", detail: "Scorecards, tees and ratings from verified sources" },
    { href: "/admin/scorecards", icon: ClipboardCheck, title: "Scorecards and results", detail: "Confirm results and correct mistakes" },
    { href: seasonHref("/playoffs"), icon: GitBranch, title: "Playoff bracket", detail: "Confirm seeds and generate the bracket" },
    { href: "/admin/awards", icon: Award, title: "Awards", detail: "Award types, season winners, Player of the Week" },
    { href: seasonHref("/archive"), icon: Archive, title: "Archive season", detail: "Lock the finished season into history" },
    { href: "/admin/audit", icon: History, title: "Audit log", detail: "Every important change and who made it" },
    { href: "/admin/access", icon: ShieldCheck, title: "Administrators", detail: "Who can manage the league" },
  ];

  return (
    <>
      <PageHeader eyebrow="Commissioner" title="Admin dashboard" description={s ? <>{s.name} · {SEASON_STATUS[s.status] ?? s.status}. Only admins can see this page.</> : "Only admins can see this page."} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Registered players" value={<>{d.players.active}<span className="text-base font-normal text-muted"> / 16</span></>} hint={`${d.players.linked} signed up · ${d.players.invited} invited`} />
        <StatTile label="Active teams" value={<>{d.teams}<span className="text-base font-normal text-muted"> / 8</span></>} hint={s?.name ?? "No season yet"} />
        <StatTile label="Current season" value={<span className="text-lg">{s ? (SEASON_STATUS[s.status] ?? s.status) : "–"}</span>} hint={s ? `${formatMatchDate(s.startDate, { weekday: false })} to ${formatMatchDate(s.endDate, { weekday: false })}` : "Create one to begin"} />
        <StatTile label="Matches completed" value={d.counts.completed} hint={`of ${d.counts.total}${d.counts.cancelled ? ` · ${d.counts.cancelled} cancelled` : ""}`} />
        <StatTile label="Matches remaining" value={d.counts.remaining} hint="Not yet final" />
        <StatTile label="Upcoming" value={d.counts.upcoming} hint="Dated today or later" />
        <Link href="/admin/scorecards" className="block rounded-lg focus-visible:outline-2">
          <StatTile label="Incomplete scorecards" value={<span className={d.issues.length ? "text-loss" : ""}>{d.issues.length}</span>} hint={d.issues.length ? "Tap to review" : "All caught up"} />
        </Link>
        <StatTile label="Playoffs" value={<span className="text-lg">{d.playoff?.headline ?? "–"}</span>} />
      </div>

      {!setupDone && (
        <Card className="mb-6">
          <CardHeader title={`Season setup · ${steps.filter((x) => x.done).length} of ${steps.length}`} />
          <ol className="divide-y divide-line">
            {steps.map(({ done, icon: Icon, title, detail, href }) => (
              <li key={title} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                {done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-win" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-line" aria-label="To do" />}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium text-ink"><Icon className="size-4 text-forest-700" aria-hidden /><Link href={href} className="hover:text-forest-700 hover:underline">{title}</Link></p>
                  <p className="text-sm text-muted">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="mb-6 grid gap-5 lg:grid-cols-[1fr_24rem] lg:items-start [&>*]:min-w-0">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Needs attention" icon={<AlertTriangle className="size-4" />} href="/admin/scorecards" linkLabel="All scorecards" />
            {d.issues.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted sm:px-5">No scorecards need you right now.</p>
            ) : (
              <ul className="divide-y divide-line">
                {d.issues.slice(0, 5).map((i) => (
                  <li key={i.input.match.id}>
                    <Link href={`/matches/${i.input.match.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-surface sm:px-5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{i.input.label}</span>
                        <span className="block text-xs text-muted">{formatMatchDate(i.input.match.date)} · {i.detail}</span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${i.state === "ready" ? "bg-forest-700 text-white" : "bg-gold-100 text-gold-600"}`}>{CARD_STATE[i.state].label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Upcoming matches" icon={<CalendarDays className="size-4" />} href={seasonHref("/schedule")} linkLabel="Edit schedule" />
            {d.upcoming.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted sm:px-5">Nothing scheduled ahead.</p>
            ) : (
              <ul className="divide-y divide-line">
                {d.upcoming.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/matches/${m.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-surface sm:px-5">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{m.teamA.name} <span className="font-normal text-muted">vs</span> {m.teamB.name}</span>
                      <span className="shrink-0 text-right text-xs text-muted">{m.stage === "playoff" ? roundLabel(m) : `Week ${m.weekNumber}`}<br />{formatMatchDate(m.date)}{m.teeTime ? ` · ${formatTeeTime(m.teeTime)}` : ""}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          {d.playoff && (
            <Link href={seasonHref("/playoffs")} className={`block rounded-xl border px-4 py-4 hover:border-forest-600 sm:px-5 ${TONE[d.playoff.tone]}`}>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-forest-700"><Trophy className="size-3.5 text-gold-500" aria-hidden />Playoff status</p>
              <p className="mt-1 font-display text-xl text-forest-900">{d.playoff.headline}</p>
              <p className="mt-1 text-sm text-muted">{d.playoff.detail}</p>
            </Link>
          )}
          <Card>
            <CardHeader title="Current standings" icon={<ListOrdered className="size-4" />} href="/standings" linkLabel="Full table" />
            {d.standings.length ? <StandingsTable rows={d.standings} compact /> : <p className="px-4 py-5 text-sm text-muted sm:px-5">Standings appear once teams are set.</p>}
          </Card>
        </div>
      </div>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">League management</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map(({ href, icon: Icon, title, detail }) => (
          <Link key={title} href={href} className="flex min-w-0 items-center gap-4 rounded-xl border border-line bg-white px-4 py-4 transition-colors hover:border-forest-600 sm:px-5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-forest-900 text-gold-500"><Icon className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">{title}</span>
              <span className="block text-sm text-muted">{detail}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
          </Link>
        ))}
      </div>
    </>
  );
}

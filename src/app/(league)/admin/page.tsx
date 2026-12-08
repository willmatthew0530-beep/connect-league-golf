import Link from "next/link";
import { Award, CalendarDays, CheckCircle2, ChevronRight, Circle, Flag, ListOrdered, MapPin, Users } from "lucide-react";
import { Card, CardHeader, PageHeader, StatTile } from "@/components/ui";
import { getAdminOverview, getCurrentSeason } from "@/lib/data/league";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const [o, season] = await Promise.all([getAdminOverview(), getCurrentSeason()]);

  const steps = [
    { done: o.courses > 0 && o.coursesWithHoles === o.courses, icon: MapPin, title: "Courses and scorecards", href: "/admin/courses", detail: o.courses === 0 ? "Add the two Hidden Lake courses with par and stroke index from the official scorecard." : `${o.coursesWithHoles} of ${o.courses} courses have hole data.` },
    { done: o.activePlayers >= 16, icon: Users, title: "Players", href: "/admin/players", detail: `${o.activePlayers} of 16 active players added.` },
    { done: o.seasons > 0, icon: Flag, title: "Season and rules", href: "/admin/seasons", detail: season ? `${season.name} (${season.status}).` : "Create the season and confirm points, tiebreakers and playoff format." },
    { done: o.teamsInCurrentSeason >= 8, icon: ListOrdered, title: "Teams", href: season ? `/admin/seasons/${season.id}` : "/admin/seasons", detail: `${o.teamsInCurrentSeason} of 8 teams set for the current season.` },
    { done: o.matchesInCurrentSeason >= 28, icon: CalendarDays, title: "Schedule", href: season ? `/admin/seasons/${season.id}/schedule` : "/admin/seasons", detail: `${o.matchesInCurrentSeason} of 28 regular-season matches scheduled.` },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <>
      <PageHeader eyebrow="Commissioner" title="Admin" description="League setup and management. Only admins can see this page." />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Members" value={o.members} hint={`${o.admins} admin${o.admins === 1 ? "" : "s"}`} />
        <StatTile label="Players" value={o.activePlayers} hint={`${o.players} total`} />
        <StatTile label="Seasons" value={o.seasons} />
        <StatTile label="Courses" value={o.courses} />
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        {[
          { href: "/admin/players", icon: Users, title: "Players", detail: "Add, invite, photos, handicaps, activate or deactivate" },
          { href: "/admin/seasons", icon: Flag, title: "Seasons and teams", detail: "Create seasons, name teams and pair partners" },
          { href: season ? `/admin/seasons/${season.id}/schedule` : "/admin/seasons", icon: CalendarDays, title: "Schedule", detail: "Generate the season, edit, postpone or cancel matches" },
          { href: "/admin/courses", icon: MapPin, title: "Courses", detail: "Scorecards, tees and ratings from verified sources" },
          { href: "/admin/awards", icon: Award, title: "Award types", detail: "Add, rename or retire the league's annual awards" },
          ...(season ? [{ href: `/admin/seasons/${season.id}/awards`, icon: Award, title: "Season awards", detail: "Player of the Week picks and this season's winners" }] : []),
        ].map(({ href, icon: Icon, title, detail }) => (
          <Link key={href} href={href} className="flex items-center gap-4 rounded-xl border border-line bg-white px-4 py-4 transition-colors hover:border-forest-600 sm:px-5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-forest-900 text-gold-500"><Icon className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-forest-900">{title}</span>
              <span className="block text-sm text-muted">{detail}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader title={`Season setup · ${doneCount} of ${steps.length}`} />
        <ol className="divide-y divide-line">
          {steps.map(({ done, icon: Icon, title, detail, href }) => (
            <li key={title} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
              {done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-win" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-line" aria-label="To do" />}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium text-ink">
                  <Icon className="size-4 text-forest-700" aria-hidden />
                  {href ? <Link href={href} className="hover:text-forest-700 hover:underline">{title}</Link> : title}
                </p>
                <p className="text-sm text-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
          Everything above can be managed from these pages. Scoring and playoff tools come in later steps.
        </p>
      </Card>
    </>
  );
}

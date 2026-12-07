import { CalendarDays, CheckCircle2, Circle, Flag, ListOrdered, MapPin, ShieldCheck, Users } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui";
import { getAdminOverview, getCurrentSeason, getViewer } from "@/lib/data/league";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) {
    return (
      <Card className="mt-2">
        <EmptyState icon={<ShieldCheck className="size-5" />} title="Admins only">This area is for the league commissioner.</EmptyState>
      </Card>
    );
  }
  const [o, season] = await Promise.all([getAdminOverview(), getCurrentSeason()]);

  const steps = [
    { done: o.courses > 0 && o.coursesWithHoles === o.courses, icon: MapPin, title: "Courses and scorecards", detail: o.courses === 0 ? "Add the two Hidden Lake courses with par and stroke index from the official scorecard." : `${o.coursesWithHoles} of ${o.courses} courses have hole data.` },
    { done: o.activePlayers >= 16, icon: Users, title: "Players", detail: `${o.activePlayers} of 16 active players added.` },
    { done: o.seasons > 0, icon: Flag, title: "Season and rules", detail: season ? `${season.name} (${season.status}).` : "Create the season and confirm points, tiebreakers and playoff format." },
    { done: o.teamsInCurrentSeason >= 8, icon: ListOrdered, title: "Teams", detail: `${o.teamsInCurrentSeason} of 8 teams set for the current season.` },
    { done: o.matchesInCurrentSeason >= 28, icon: CalendarDays, title: "Schedule", detail: `${o.matchesInCurrentSeason} of 28 regular-season matches scheduled.` },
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

      <Card>
        <CardHeader title={`Season setup · ${doneCount} of ${steps.length}`} />
        <ol className="divide-y divide-line">
          {steps.map(({ done, icon: Icon, title, detail }) => (
            <li key={title} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
              {done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-win" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-line" aria-label="To do" />}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium text-ink"><Icon className="size-4 text-forest-700" aria-hidden />{title}</p>
                <p className="text-sm text-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
          Forms for adding courses, players, teams and the schedule are the next step in the build. Until then, data can be entered in the Supabase Table Editor.
        </p>
      </Card>
    </>
  );
}

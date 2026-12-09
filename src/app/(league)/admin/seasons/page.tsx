import Link from "next/link";
import { CalendarPlus, ChevronRight } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { BackLink, SEASON_STATUS } from "@/components/admin-nav";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { createSeason } from "@/lib/admin/actions";
import { getSeasons } from "@/lib/data/league";
import { formatMatchDate } from "@/lib/league/dashboard";

export const metadata = { title: "Seasons and teams" };

export default async function AdminSeasonsPage() {
  const seasons = await getSeasons();
  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader eyebrow="Commissioner" title="Seasons and teams" description="Each season has its own 4 teams. Partners can be changed while a season is a draft; once it is published they are permanent for that season." />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title="Seasons" />
          {seasons.length === 0 ? (
            <EmptyState title="No seasons yet">Create the first season, then add its teams.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {seasons.map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/seasons/${s.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-forest-50/60 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{s.name}</span>
                      <span className="block text-xs text-muted">{formatMatchDate(s.startDate, { year: true })} to {formatMatchDate(s.endDate, { year: true })}</span>
                    </span>
                    <span className="rounded-full bg-forest-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-forest-700">{SEASON_STATUS[s.status]}</span>
                    <ChevronRight className="size-4 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="New season" icon={<CalendarPlus className="size-4" />} />
          <div className="px-4 py-4 sm:px-5">
            <ActionForm action={createSeason} submitLabel="Create season" resetOnSuccess>
              <Field label="Name" name="name" placeholder="2027 Season" required />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start date" name="start_date" type="date" required />
                <Field label="End date" name="end_date" type="date" required />
              </div>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}

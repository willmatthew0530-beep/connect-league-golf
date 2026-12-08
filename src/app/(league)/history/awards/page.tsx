import Link from "next/link";
import { Award, CalendarCheck } from "lucide-react";
import { AwardList, HistoryTabs, WeeklyList } from "@/components/history";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getAwardsHistory } from "@/lib/data/history";

export const metadata = { title: "Awards" };

export default async function AwardsPage() {
  const { seasons, types } = await getAwardsHistory();
  return (
    <>
      <PageHeader title="History" description="Annual league awards and every Player of the Week, chosen by the commissioner." />
      <HistoryTabs current="/history/awards" />
      {seasons.length === 0 ? (
        <Card>
          <EmptyState icon={<Award className="size-5" />} title="No awards given yet">
            {types.length ? `This season's awards: ${types.map((t) => t.name).join(", ")}.` : "Awards appear here once the commissioner gives them."}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-8">
          {seasons.map(({ season, awards, weekly }) => (
            <section key={season.id} aria-label={season.name}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="font-display text-2xl text-forest-900">{season.name}</h2>
                <Link href={`/history/${season.id}`} className="text-sm font-medium text-forest-700 hover:underline">Season recap</Link>
              </div>
              <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
                <Card>
                  <CardHeader title="Season awards" icon={<Award className="size-4" />} />
                  {awards.length ? <AwardList awards={awards} /> : <p className="px-4 py-6 text-sm text-muted sm:px-5">Not announced yet.</p>}
                </Card>
                <Card>
                  <CardHeader title={`Player of the Week · ${weekly.length}`} icon={<CalendarCheck className="size-4" />} />
                  {weekly.length ? <WeeklyList weekly={weekly} /> : <p className="px-4 py-6 text-sm text-muted sm:px-5">No weekly picks yet.</p>}
                </Card>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

import { HistoryTabs, RecordCard } from "@/components/history";
import { PageHeader, StatTile } from "@/components/ui";
import { getAllTimeRecords } from "@/lib/data/history";

export const metadata = { title: "All-time records" };

export default async function RecordsPage() {
  const { boards, seasons, matches, rounds } = await getAllTimeRecords();
  const groups: { title: string; keys: string[] }[] = [
    { title: "Championships", keys: ["championships", "appearances", "playoff_wins"] },
    { title: "Match play", keys: ["regular_wins", "win_pct", "win_streak", "team_season"] },
    { title: "Individual scoring", keys: ["low_round", "scoring_average", "birdies"] },
  ];
  return (
    <>
      <PageHeader title="History" description="League records across every season. Match records are team scramble results shared by both partners; scoring records come only from individual rounds." />
      <HistoryTabs current="/history/records" />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatTile label="Seasons" value={seasons} />
        <StatTile label="Matches" value={matches} hint="final" />
        <StatTile label="Individual rounds" value={rounds} />
      </div>
      <div className="space-y-8">
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-forest-900">{g.title}</h2>
            <div className={`grid gap-4 md:grid-cols-2 ${g.keys.length === 4 ? "" : "xl:grid-cols-3"}`}>
              {g.keys.map((k) => boards.find((b) => b.key === k)).filter((b) => b !== undefined).map((b) => <RecordCard key={b.key} board={b} />)}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

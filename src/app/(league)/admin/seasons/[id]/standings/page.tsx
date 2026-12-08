import { notFound } from "next/navigation";
import { Gavel, ListOrdered, Scale } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { StandingsTable } from "@/components/league";
import { TiebreakNotes } from "@/components/standings";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { clearCommissionerOrder, saveCommissionerOrder, saveStandingsRules } from "@/lib/admin/standings-actions";
import { getSeasonData, getSeasons } from "@/lib/data/league";
import { TIEBREAKERS, type TiebreakerKey } from "@/lib/league/standings";

export const metadata = { title: "Standings rules" };

const CHOICES = (Object.keys(TIEBREAKERS) as TiebreakerKey[]).filter((k) => k !== "points").map((k) => ({ value: k, label: TIEBREAKERS[k].label }));
const ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th"];

export default async function StandingsRulesPage({ params }: PageProps<"/admin/seasons/[id]/standings">) {
  const { id } = await params;
  const season = (await getSeasons()).find((s) => s.id === id);
  if (!season) notFound();
  const { standings, standingsInfo, teams } = await getSeasonData(id);
  const { rules, unresolved } = standingsInfo;
  const keys = rules.tiebreakers.filter((k) => k !== "points");
  const name = new Map(teams.map((t) => [t.id, t.name]));
  const decided = rules.manualOrder.filter((id) => name.has(id));

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <PageHeader eyebrow="Commissioner" title="Standings rules" description="Points for each result, the order of tiebreakers, and your decision when teams are still tied." />

      <div className="grid gap-5 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Points and tiebreakers" icon={<Scale className="size-4" />} />
            <div className="px-4 py-4 sm:px-5">
              <ActionForm action={saveStandingsRules} hidden={{ season_id: season.id }} submitLabel="Save rules">
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-ink">Points</legend>
                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Win" name="win" type="number" inputMode="decimal" defaultValue={String(rules.points.win)} required />
                    <Field label="Tie" name="tie" type="number" inputMode="decimal" defaultValue={String(rules.points.tie)} required />
                    <Field label="Loss" name="loss" type="number" inputMode="decimal" defaultValue={String(rules.points.loss)} required />
                  </div>
                  <p className="mt-2 text-xs text-muted">Points are written onto each match when it becomes final, so changing them affects matches finalized afterwards. Reopen and re-finalize a match to re-award it.</p>
                </fieldset>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-ink">Tiebreakers, after total points</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {ordinal.map((label, i) => (
                      <SelectField
                        key={label}
                        label={`${label} tiebreaker`}
                        name={`tiebreaker_${i + 1}`}
                        defaultValue={keys[i] ?? ""}
                        options={[{ value: "", label: "None" }, ...CHOICES]}
                      />
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted">If teams are still level after these, the commissioner&apos;s decision below sets the order. Tiebreakers take effect immediately.</p>
                </fieldset>
              </ActionForm>
            </div>
          </Card>

          <Card>
            <CardHeader title="Commissioner's decision" icon={<Gavel className="size-4" />} />
            <div className="space-y-4 px-4 py-4 text-sm sm:px-5">
              {unresolved.length === 0 ? (
                <p className="text-muted">No teams are tied after every tiebreaker right now. If that happens, you&apos;ll set their order here after a playoff or decision.</p>
              ) : (
                <ActionForm action={saveCommissionerOrder} hidden={{ season_id: season.id }} submitLabel="Save order">
                  {unresolved.map((g) => (
                    <fieldset key={g.join()} className="rounded-lg border border-line p-3">
                      <legend className="px-1 text-sm font-semibold text-ink">{g.map((id) => name.get(id)).join(", ")}</legend>
                      <input type="hidden" name="group" value={g.join(",")} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        {g.map((_, i) => (
                          <SelectField
                            key={i}
                            label={`${ordinal[i] ?? `${i + 1}th`} of these`}
                            name={`${g.join(",")}:${i}`}
                            defaultValue={g[i]}
                            options={g.map((id) => ({ value: id, label: name.get(id) ?? "Team" }))}
                          />
                        ))}
                      </div>
                    </fieldset>
                  ))}
                  <Field label="How it was settled" name="note" placeholder="Playoff hole, Aug 30" defaultValue={rules.manualNote ?? ""} required hint="Shown on the standings page next to the decision." />
                </ActionForm>
              )}
              {decided.length > 0 && (
                <div className="border-t border-line pt-4">
                  <p className="text-muted">
                    Recorded order: {decided.map((id) => name.get(id)).join(", ")}
                    {rules.manualNote ? ` (${rules.manualNote})` : ""}. Used only where every tiebreaker leaves teams level.
                  </p>
                  <div className="mt-3">
                    <ActionForm action={clearCommissionerOrder} hidden={{ season_id: season.id }} submitLabel="Clear the recorded order" variant="secondary" confirm="Clear the commissioner's order? Tied teams will share a rank again." />
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader title="Current standings" icon={<ListOrdered className="size-4" />} href="/standings" linkLabel="Standings" />
          <StandingsTable rows={standings} compact />
          <TiebreakNotes rows={standings} rules={rules} />
        </Card>
      </div>
    </>
  );
}

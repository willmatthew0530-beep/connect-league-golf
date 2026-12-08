import { notFound } from "next/navigation";
import { Calculator, Info, Scale } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { calculateSeasonStrokes, saveHandicapSettings } from "@/lib/admin/handicap-actions";
import { getSeasonRules, getSeasons } from "@/lib/data/league";

export const metadata = { title: "Handicap settings" };

function Radio({ name, value, current, title, children }: { name: string; value: string; current: string; title: string; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-lg border border-line bg-white px-3 py-3 text-sm has-[:checked]:border-forest-600 has-[:checked]:bg-forest-50">
      <input type="radio" name={name} value={value} defaultChecked={current === value} className="mt-0.5 accent-forest-700" />
      <span><span className="block font-medium text-ink">{title}</span><span className="block text-xs text-muted">{children}</span></span>
    </label>
  );
}

const TERMS = [
  ["Handicap Index", "The player's official measure of ability (e.g. 14.2), issued by Golf Canada or calculated here from entered scores. Kept with effective dates in each player's history."],
  ["Course Handicap", "Strokes for the tees and nine being played: (Index ÷ 2) × (9-hole Slope ÷ 113) + (9-hole Course Rating − 9-hole par), under WHS Rule 6.1b."],
  ["Playing Handicap", "A Course Handicap after the format's allowance is applied (WHS Rule 6.2). In this league, that is each partner's percentage below."],
  ["Team scramble handicap", "The two partners' shares added together and rounded once. This is the league's own rule, set here."],
];

export default async function HandicapSettingsPage({ params }: PageProps<"/admin/seasons/[id]/handicaps">) {
  const { id } = await params;
  const season = (await getSeasons()).find((s) => s.id === id);
  if (!season) notFound();
  const rules = await getSeasonRules(id);
  const h = rules.handicap;

  return (
    <>
      <BackLink href={`/admin/seasons/${season.id}`}>{season.name}</BackLink>
      <PageHeader eyebrow="Commissioner" title="Handicaps and scoring" description="How strokes are given in this season's 2v2 scramble matches, and how scorecards become official." />

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title="Settings" icon={<Scale className="size-4" />} />
          <div className="px-4 py-4 sm:px-5">
            <ActionForm action={saveHandicapSettings} hidden={{ season_id: season.id }} submitLabel="Save settings">
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold text-ink">Match strokes</legend>
                <Radio name="mode" value="gross" current={h.mode} title="No handicaps (gross)">Lowest scramble score wins each hole.</Radio>
                <Radio name="mode" value="calculated" current={h.mode} title="Calculated from handicaps">Each team&apos;s scramble handicap is worked out from both partners&apos; indexes, the tees&apos; 9-hole ratings and the percentages below.</Radio>
                <Radio name="mode" value="manual" current={h.mode} title="Entered by the commissioner">You type the strokes for each match.</Radio>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold text-ink">Team scramble handicap</legend>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Lower handicap partner (%)" name="low_allowance" type="number" defaultValue={String(h.lowAllowance)} required />
                  <Field label="Higher handicap partner (%)" name="high_allowance" type="number" defaultValue={String(h.highAllowance)} required />
                </div>
                <p className="flex gap-2 rounded-lg bg-surface px-3 py-2 text-xs text-muted">
                  <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  WHS Appendix C recommends 35% of the lower and 15% of the higher Course Handicap for a two-player scramble. It&apos;s a recommendation; the league sets its own.
                </p>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold text-ink">Strokes in a match</legend>
                <Radio name="strokes" value="difference" current={h.strokes} title="Difference (match play)">The team with the higher handicap receives the difference; the other plays off zero.</Radio>
                <Radio name="strokes" value="full" current={h.strokes} title="Full handicaps">Each team receives its whole team handicap.</Radio>
                <Field label="Maximum strokes per match (optional)" name="max_strokes" type="number" defaultValue={h.maxStrokes === null ? "" : String(h.maxStrokes)} />
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold text-ink">Where Handicap Indexes come from</legend>
                <Radio name="index_source" value="manual" current={h.indexSource} title="Entered official indexes">You record each player&apos;s index (for example from Golf Canada) with its effective date.</Radio>
                <Radio name="index_source" value="calculated" current={h.indexSource} title="Calculated in this app (WHS method)">Enter players&apos; individual 18-hole rounds; the index is calculated under WHS Rule 5 (best 8 of 20, caps, exceptional scores). It is not an official Golf Canada index, and league scramble scores are never used.</Radio>
              </fieldset>

              <fieldset>
                <legend className="mb-1 text-sm font-semibold text-ink">Scorecards</legend>
                <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
                  <input type="checkbox" name="require_opponent_confirmation" defaultChecked={rules.requireConfirmation} className="size-4 accent-forest-700" />
                  Both teams must confirm a scorecard before it is official
                </label>
              </fieldset>
            </ActionForm>
          </div>
        </Card>

        <div className="space-y-5">
          {h.mode === "calculated" && (
            <Card>
              <CardHeader title="Update strokes" icon={<Calculator className="size-4" />} />
              <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
                <p className="text-muted">Recalculates strokes for every match that hasn&apos;t started, using each player&apos;s index on the match date. Final matches keep the strokes they were played with.</p>
                <ActionForm action={calculateSeasonStrokes} hidden={{ season_id: season.id }} submitLabel="Update strokes for unplayed matches" pendingLabel="Calculating…" variant="gold" />
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="The four handicaps" />
            <dl className="space-y-3 px-4 py-4 text-sm sm:px-5">
              {TERMS.map(([term, text]) => (
                <div key={term}><dt className="font-semibold text-forest-900">{term}</dt><dd className="text-muted">{text}</dd></div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

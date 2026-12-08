import { Award, Plus, Settings2 } from "lucide-react";
import { ActionForm, Field, SelectField } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { deleteAwardType, saveAwardType, setAwardTypeActive } from "@/lib/admin/history-actions";
import { getAwardTypes } from "@/lib/data/history";
import { AWARD_METRICS } from "@/lib/league/records";

export const metadata = { title: "Award types" };

const SUBJECTS = [{ value: "player", label: "A player" }, { value: "team", label: "A team" }];
const METRICS = AWARD_METRICS.map((m) => ({ value: m.value, label: m.label }));
const metricLabel = (v: string) => AWARD_METRICS.find((m) => m.value === v)?.label ?? v;

function AwardFields({ d }: { d?: { name: string; description: string | null; subject: string; metric: string; sort_order: number } }) {
  return (
    <>
      <Field label="Name" name="name" defaultValue={d?.name} required />
      <Field label="Description" name="description" defaultValue={d?.description ?? ""} hint="Shown with the award in History." />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Goes to" name="subject" options={SUBJECTS} defaultValue={d?.subject ?? "player"} />
        <Field label="Order" name="sort_order" type="number" defaultValue={String(d?.sort_order ?? 100)} hint="Lower numbers are listed first." />
      </div>
      <SelectField label="Suggestion" name="metric" options={METRICS} defaultValue={d?.metric ?? "manual"} hint="How the app suggests a winner. The commissioner always makes the final call." />
    </>
  );
}

export default async function AwardTypesPage() {
  const types = await getAwardTypes();
  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader eyebrow="Commissioner" title="Award types" description="The league's annual awards. Renaming an award never changes past winners: each winner keeps the name the award had when it was given." />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title={`Awards · ${types.filter((t) => t.type.is_active).length} active`} icon={<Award className="size-4" />} />
          {types.length === 0 ? (
            <EmptyState title="No awards yet">Add the first award with the form.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {types.map(({ type, winners }) => (
                <li key={type.id} className="space-y-3 px-4 py-4 sm:px-5">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${type.is_active ? "text-forest-900" : "text-muted line-through"}`}>{type.name}</p>
                      <p className="text-sm text-muted">{type.subject === "team" ? "Team award" : "Player award"} · {metricLabel(type.metric)}</p>
                      {type.description && <p className="mt-1 text-sm text-ink">{type.description}</p>}
                    </div>
                    <span className="shrink-0 text-xs text-muted tabular">{winners} winner{winners === 1 ? "" : "s"}</span>
                  </div>
                  <details className="rounded-lg border border-line">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-forest-700"><Settings2 className="size-4" aria-hidden />Edit</summary>
                    <div className="space-y-4 border-t border-line px-3 py-4">
                      <ActionForm action={saveAwardType} hidden={{ id: type.id }} submitLabel="Save award">
                        <AwardFields d={type} />
                      </ActionForm>
                      <div className="flex flex-wrap gap-3">
                        <ActionForm action={setAwardTypeActive} hidden={{ id: type.id, is_active: String(!type.is_active) }} submitLabel={type.is_active ? "Retire award" : "Bring back"} variant="secondary" />
                        {winners === 0 && <ActionForm action={deleteAwardType} hidden={{ id: type.id }} submitLabel="Delete" variant="danger" confirm={`Delete ${type.name}?`} />}
                      </div>
                      {winners > 0 && <p className="text-xs text-muted">This award has winners in league history, so it can be retired but not deleted.</p>}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="New award" icon={<Plus className="size-4" />} />
          <div className="px-4 py-4 sm:px-5">
            <ActionForm action={saveAwardType} submitLabel="Add award" resetOnSuccess>
              <AwardFields />
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}

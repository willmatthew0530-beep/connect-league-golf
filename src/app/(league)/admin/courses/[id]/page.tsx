import { notFound } from "next/navigation";
import { Flag, Info, ListOrdered } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { BackLink, Notice } from "@/components/admin-nav";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { addTee, deleteTee, saveHoles, updateCourse, updateTee } from "@/lib/admin/course-actions";
import { getCourses } from "@/lib/data/league";

export const metadata = { title: "Course" };

const CELL = "block h-10 w-full min-w-0 rounded-md border border-line bg-white px-2 text-center text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm";

export default async function AdminCoursePage({ params }: PageProps<"/admin/courses/[id]">) {
  const { id } = await params;
  const course = (await getCourses()).find((c) => c.id === id);
  if (!course) notFound();
  const hole = new Map(course.holes.map((h) => [h.number, h]));
  const nines = [[1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11, 12, 13, 14, 15, 16, 17, 18]];
  const parTotal = (ns: number[]) => (ns.every((n) => hole.has(n)) ? ns.reduce((s, n) => s + (hole.get(n)?.par ?? 0), 0) : null);

  return (
    <>
      <BackLink href="/admin/courses">Courses</BackLink>
      <PageHeader eyebrow={course.facility} title={course.name} description={course.dataSource ? `Scorecard source: ${course.dataSource}` : "Enter the scorecard below from a verified source."} />

      {course.matches > 0 && course.holes.length > 0 && (
        <Notice tone="warn">
          <Info className="mr-1.5 inline size-4 align-[-3px]" aria-hidden />
          This course has {course.matches} match{course.matches === 1 ? "" : "es"}. Only correct the scorecard to fix a genuine mistake: par and stroke index feed birdie, par and handicap calculations.
        </Notice>
      )}

      <div className="space-y-5">
        <Card>
          <CardHeader title="Scorecard" icon={<ListOrdered className="size-4" />} />
          <div className="px-4 py-4 sm:px-5">
            <ActionForm action={saveHoles} hidden={{ course_id: course.id }} submitLabel="Save scorecard">
              <p className="text-sm text-muted">
                Par and stroke index (handicap) for each hole, from the official scorecard. Yardage is optional. Leave a row blank if you don&apos;t have it yet.
              </p>
              <div className="grid gap-5 lg:grid-cols-2">
                {nines.map((ns, i) => (
                  <div key={i} className="overflow-x-auto">
                    <table className="w-full min-w-[18rem] text-sm">
                      <caption className="mb-2 text-left text-xs font-semibold uppercase tracking-wider text-forest-900">
                        {i === 0 ? "Front nine" : "Back nine"}{parTotal(ns) !== null && <span className="ml-2 font-normal normal-case tracking-normal text-muted">Par {parTotal(ns)}</span>}
                      </caption>
                      <thead>
                        <tr className="text-xs text-muted">
                          <th scope="col" className="w-12 pb-1 text-left font-medium">Hole</th>
                          <th scope="col" className="pb-1 font-medium">Par</th>
                          <th scope="col" className="pb-1 font-medium">Stroke index</th>
                          <th scope="col" className="pb-1 font-medium">Yards</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ns.map((n) => {
                          const h = hole.get(n);
                          return (
                            <tr key={n}>
                              <th scope="row" className="py-1 text-left font-semibold text-forest-900">{n}</th>
                              <td className="p-1"><input aria-label={`Hole ${n} par`} name={`par_${n}`} inputMode="numeric" defaultValue={h?.par ?? ""} className={CELL} /></td>
                              <td className="p-1"><input aria-label={`Hole ${n} stroke index`} name={`si_${n}`} inputMode="numeric" defaultValue={h?.strokeIndex ?? ""} className={CELL} /></td>
                              <td className="p-1"><input aria-label={`Hole ${n} yards`} name={`yards_${n}`} inputMode="numeric" defaultValue={h?.yardage ?? ""} className={CELL} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
              <Field label="Source" name="data_source" defaultValue={course.dataSource ?? ""} required placeholder="e.g. Official club scorecard, 2027 edition" hint="Required. Where these numbers come from, so anyone can check them." />
            </ActionForm>
          </div>
        </Card>

        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <Card>
            <CardHeader title="Tees and ratings" icon={<Flag className="size-4" />} />
            <div className="space-y-5 px-4 py-4 sm:px-5">
              <p className="text-sm text-muted">Ratings are optional. Only enter them from the scorecard or Golf Canada, and say where they come from. Handicap strokes need the front- and back-nine Course and Slope Ratings.</p>
              {course.tees.map((t) => (
                <details key={t.id} className="rounded-lg border border-line">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm">
                    <span className="font-medium text-ink">{t.name}</span>
                    <span className="text-right text-xs text-muted">
                      {t.courseRating !== null || t.slopeRating !== null ? `18: ${t.courseRating ?? "–"} / ${t.slopeRating ?? "–"}` : "18: no ratings"}
                      <span className="block">{t.front ? `Front ${t.front.courseRating} / ${t.front.slopeRating}` : "Front: –"} · {t.back ? `Back ${t.back.courseRating} / ${t.back.slopeRating}` : "Back: –"}</span>
                    </span>
                  </summary>
                  <div className="space-y-4 border-t border-line px-3 py-4">
                    <ActionForm action={updateTee} hidden={{ id: t.id, course_id: course.id }} submitLabel="Save tee">
                      <Field label="Tee name" name="name" defaultValue={t.name} required />
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="18-hole Course Rating" name="course_rating" inputMode="decimal" defaultValue={t.courseRating?.toString() ?? ""} />
                        <Field label="18-hole Slope" name="slope_rating" inputMode="decimal" defaultValue={t.slopeRating?.toString() ?? ""} />
                      </div>
                      <NineFields front={t.front} back={t.back} />
                      <Field label="Source of ratings" name="data_source" defaultValue={t.dataSource ?? ""} />
                    </ActionForm>
                    <ActionForm action={deleteTee} hidden={{ id: t.id }} submitLabel="Remove tee" variant="danger" confirm={`Remove the ${t.name} tees?`} />
                  </div>
                </details>
              ))}
              <div className="rounded-lg bg-surface p-3">
                <p className="mb-3 text-sm font-semibold text-forest-900">Add tees</p>
                <ActionForm action={addTee} hidden={{ course_id: course.id }} submitLabel="Add tees" resetOnSuccess>
                  <Field label="Tee name" name="name" required placeholder="e.g. White" />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="18-hole Course Rating" name="course_rating" inputMode="decimal" />
                    <Field label="18-hole Slope" name="slope_rating" inputMode="decimal" />
                  </div>
                  <NineFields front={null} back={null} />
                  <Field label="Source of ratings" name="data_source" placeholder="Needed if you enter ratings" />
                </ActionForm>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Course details" />
            <div className="px-4 py-4 sm:px-5">
              <ActionForm action={updateCourse} hidden={{ id: course.id, data_source: course.dataSource ?? "" }} submitLabel="Save details">
                <Field label="Course name" name="name" defaultValue={course.name} required />
                <Field label="Facility" name="facility" defaultValue={course.facility} required />
                <Field label="City" name="city" defaultValue={course.city} required />
                <div>
                  <label htmlFor="f-notes" className="mb-1 block text-sm font-medium text-ink">Notes</label>
                  <textarea id="f-notes" name="notes" rows={3} defaultValue={course.notes ?? ""} className="block w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm" />
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
                  <input type="checkbox" name="is_active" defaultChecked={course.isActive} className="size-4 accent-forest-700" />
                  Available for new matches
                </label>
              </ActionForm>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function NineFields({ front, back }: { front: { courseRating: number; slopeRating: number } | null; back: { courseRating: number; slopeRating: number } | null }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Front 9 Course Rating" name="front_course_rating" inputMode="decimal" defaultValue={front?.courseRating.toString() ?? ""} />
      <Field label="Front 9 Slope" name="front_slope_rating" inputMode="decimal" defaultValue={front?.slopeRating.toString() ?? ""} />
      <Field label="Back 9 Course Rating" name="back_course_rating" inputMode="decimal" defaultValue={back?.courseRating.toString() ?? ""} />
      <Field label="Back 9 Slope" name="back_slope_rating" inputMode="decimal" defaultValue={back?.slopeRating.toString() ?? ""} />
    </div>
  );
}

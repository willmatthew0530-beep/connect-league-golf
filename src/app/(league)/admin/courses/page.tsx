import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { createCourse } from "@/lib/admin/course-actions";
import { getCourses } from "@/lib/data/league";

export const metadata = { title: "Courses" };

export default async function AdminCoursesPage() {
  const courses = await getCourses();
  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title="Courses"
        description="Enter each course exactly as it appears on the official scorecard or the club's published information. Nothing here is pre-filled or estimated."
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title={`Courses · ${courses.length}`} icon={<MapPin className="size-4" />} />
          {courses.length === 0 ? (
            <EmptyState title="No courses yet">Add the two Hidden Lake courses using their official names.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {courses.map((c) => (
                <li key={c.id}>
                  <Link href={`/admin/courses/${c.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-forest-50/60 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{c.name}{!c.isActive && <span className="ml-2 text-xs text-muted">(inactive)</span>}</span>
                      <span className="block text-xs text-muted">
                        {c.holes.length === 18 ? "Scorecard complete" : `${c.holes.length} of 18 holes entered`} · {c.tees.length} tee{c.tees.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${c.holes.length === 18 ? "bg-forest-50 text-forest-700" : "bg-gold-100 text-gold-600"}`}>
                      {c.holes.length === 18 ? "Ready" : "Needs holes"}
                    </span>
                    <ChevronRight className="size-4 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Add a course" />
          <div className="px-4 py-4 sm:px-5">
            <ActionForm action={createCourse} submitLabel="Add course">
              <Field label="Course name" name="name" required hint="As the club names it." />
              <Field label="Facility" name="facility" defaultValue="Hidden Lake Golf Club" required />
              <Field label="City" name="city" defaultValue="Burlington, Ontario" required />
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}

import { Field, SelectField } from "@/components/admin-forms";
import type { CourseInfo, Team } from "@/lib/league/types";

export interface MatchDefaults {
  weekNumber?: number;
  teamAId?: string;
  teamBId?: string;
  courseId?: string;
  startHole?: number;
  date?: string;
  teeTime?: string | null;
  teeId?: string | null;
}

const START_OPTIONS = Array.from({ length: 18 }, (_, i) => {
  const start = i + 1;
  const finish = ((start + 7) % 18) + 1;
  const label = start === 1 ? "Front nine · holes 1–9" : start === 10 ? "Back nine · holes 10–18" : `Start ${start}, finish ${finish}`;
  return { value: String(start), label };
});

/** The fields shared by the add-match and edit-match forms. */
export function MatchFields({ teams, courses, d = {}, lockTeams, lockHoles }: {
  teams: Team[]; courses: CourseInfo[]; d?: MatchDefaults; lockTeams?: boolean; lockHoles?: boolean;
}) {
  const teamOptions = teams.map((t) => ({ value: t.id, label: t.name }));
  const tees = courses.flatMap((c) => c.tees.map((t) => ({ value: t.id, label: `${c.name} · ${t.name}` })));
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Team" name="team_a_id" options={teamOptions} defaultValue={d.teamAId} placeholder="Choose a team" required disabled={lockTeams} />
        <SelectField label="Opponent" name="team_b_id" options={teamOptions} defaultValue={d.teamBId} placeholder="Choose a team" required disabled={lockTeams} />
      </div>
      {lockTeams && (
        <>
          <input type="hidden" name="team_a_id" value={d.teamAId} />
          <input type="hidden" name="team_b_id" value={d.teamBId} />
        </>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Date" name="match_date" type="date" defaultValue={d.date} required />
        <Field label="Tee time" name="tee_time" type="time" defaultValue={d.teeTime?.slice(0, 5) ?? ""} />
        <Field label="Round" name="week_number" type="number" defaultValue={d.weekNumber ? String(d.weekNumber) : ""} required />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Course" name="course_id" options={courses.map((c) => ({ value: c.id, label: c.name }))} defaultValue={d.courseId ?? courses[0]?.id} required disabled={lockHoles} />
        <SelectField label="Nine holes" name="start_hole" options={START_OPTIONS} defaultValue={String(d.startHole ?? 1)} disabled={lockHoles} />
      </div>
      {lockHoles && (
        <>
          <input type="hidden" name="course_id" value={d.courseId} />
          <input type="hidden" name="start_hole" value={d.startHole} />
        </>
      )}
      {tees.length > 0 && (
        <SelectField label="Tees (optional)" name="tee_id" options={[{ value: "", label: "Not set" }, ...tees]} defaultValue={d.teeId ?? ""} hint="Must be a tee on the match's course." />
      )}
    </>
  );
}

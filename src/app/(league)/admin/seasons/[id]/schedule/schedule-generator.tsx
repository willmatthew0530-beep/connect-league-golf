"use client";

import { useActionState, useMemo, useState } from "react";
import { generateSchedule } from "@/lib/admin/schedule-actions";
import type { ActionState } from "@/lib/admin/helpers";
import { roundDates, roundsNeeded, type Frequency } from "@/lib/league/schedule";

const INPUT = "block min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm";
const LABEL = "mb-1 block text-sm font-medium text-ink";

function Choice({ name, value, checked, onChange, title, detail }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; detail: string }) {
  return (
    <label className={`flex min-h-11 cursor-pointer gap-3 rounded-lg border px-3 py-2.5 text-sm ${checked ? "border-forest-600 bg-forest-50" : "border-line bg-white"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="mt-0.5 accent-forest-700" />
      <span><span className="block font-medium text-ink">{title}</span><span className="block text-xs text-muted">{detail}</span></span>
    </label>
  );
}

function weekday(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function ScheduleGenerator({
  seasonId, seasonStart, seasonEnd, teamCount, courses, existingMatches,
}: {
  seasonId: string;
  seasonStart: string;
  seasonEnd: string;
  teamCount: number;
  courses: { id: string; name: string; ready: boolean }[];
  existingMatches: number;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(generateSchedule, {});
  const [format, setFormat] = useState<number>(3);
  const [frequency, setFrequency] = useState<Frequency>("weekly");
  const [first, setFirst] = useState(seasonStart);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [course2, setCourse2] = useState(courses[1]?.id ?? "");
  const [holes, setHoles] = useState("front");
  const [courseMode, setCourseMode] = useState<"split" | "alternate">("split");

  const count = roundsNeeded(teamCount, format);
  const dates = useMemo(() => (first ? roundDates(first, frequency, count) : []), [first, frequency, count]);
  const finalDates = dates.map((d, i) => overrides[i + 1] ?? d);
  const late = finalDates.filter((d) => d > seasonEnd).length;

  return (
    <form
      action={action}
      className="space-y-5"
      onSubmit={(e) => {
        if (existingMatches > 0 && !window.confirm(`Replace the ${existingMatches} unplayed matches already scheduled?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="season_id" value={seasonId} />

      <fieldset className="space-y-2">
        <legend className={LABEL}>Times each pair of teams meets</legend>
        <div className="grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((n) => (
            <label key={n} className={`flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-lg border px-2 py-2 text-center ${format === n ? "border-forest-600 bg-forest-50" : "border-line bg-white"}`}>
              <input type="radio" name="format" value={n} checked={format === n} onChange={() => { setFormat(n); setOverrides({}); }} className="sr-only" />
              <span className="text-base font-semibold text-ink">{n}×</span>
              <span className="text-xs text-muted">{roundsNeeded(teamCount, n)} rounds</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">With {teamCount} teams, every round has {Math.floor(teamCount / 2)} match{Math.floor(teamCount / 2) === 1 ? "" : "es"}. Sides switch each time a pair meets again.</p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="g-first" className={LABEL}>First match date</label>
          <input id="g-first" type="date" value={first} min={seasonStart} max={seasonEnd} onChange={(e) => { setFirst(e.target.value); setOverrides({}); }} className={INPUT} required />
        </div>
        <fieldset>
          <legend className={LABEL}>How often</legend>
          <div className="grid grid-cols-2 gap-2">
            <Choice name="frequency" value="weekly" checked={frequency === "weekly"} onChange={() => { setFrequency("weekly"); setOverrides({}); }} title="Weekly" detail="Every 7 days" />
            <Choice name="frequency" value="biweekly" checked={frequency === "biweekly"} onChange={() => { setFrequency("biweekly"); setOverrides({}); }} title="Biweekly" detail="Every 14 days" />
          </div>
        </fieldset>
      </div>

      <div>
        <p className={LABEL}>Match dates <span className="font-normal text-muted">· change any date to skip a holiday or course closure</span></p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {finalDates.map((d, i) => (
            <label key={i} className="block rounded-lg border border-line bg-white p-2">
              <span className="flex items-baseline justify-between text-xs text-muted"><span className="font-semibold text-forest-900">Round {i + 1}</span>{d && weekday(d)}</span>
              <input
                type="date"
                name={`round_${i + 1}`}
                value={d}
                onChange={(e) => setOverrides((o) => ({ ...o, [i + 1]: e.target.value }))}
                className={`mt-1 block h-9 w-full rounded-md border px-1 text-sm ${d > seasonEnd ? "border-loss text-loss" : "border-line"}`}
                required
              />
            </label>
          ))}
        </div>
        {late > 0 && <p className="mt-2 text-sm text-loss">{late} round{late === 1 ? " falls" : "s fall"} after the season&apos;s end date ({seasonEnd}). Move the dates or extend the season.</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="g-c1" className={LABEL}>Course</label>
          <select id="g-c1" name="course_1" defaultValue={courses[0]?.id} className={INPUT} required>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.ready ? "" : " (scorecard incomplete)"}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="g-c2" className={LABEL}>Second course <span className="font-normal text-muted">(optional)</span></label>
          <select id="g-c2" name="course_2" value={course2} onChange={(e) => setCourse2(e.target.value)} className={INPUT}>
            <option value="">Only use one course</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>

      {course2 && (
        <fieldset className="space-y-2">
          <legend className={LABEL}>Sharing the two courses</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <Choice name="course_mode" value="split" checked={courseMode === "split"} onChange={() => setCourseMode("split")} title="Split every round" detail="Half the matches on each course every round, balanced for every team" />
            <Choice name="course_mode" value="alternate" checked={courseMode === "alternate"} onChange={() => setCourseMode("alternate")} title="Alternate rounds" detail="The whole league plays one course, then the other" />
          </div>
        </fieldset>
      )}
      {!course2 && <input type="hidden" name="course_mode" value="split" />}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="g-holes" className={LABEL}>Nine holes played</label>
          <select id="g-holes" name="holes" value={holes} onChange={(e) => setHoles(e.target.value)} className={INPUT}>
            <option value="front">Front nine (start 1, finish 9)</option>
            <option value="back">Back nine (start 10, finish 18)</option>
            <option value="alternate">Alternate front and back by round</option>
            <option value="custom">Custom starting hole</option>
          </select>
        </div>
        {holes === "custom" && (
          <div>
            <label htmlFor="g-start" className={LABEL}>Starting hole</label>
            <input id="g-start" name="start_hole" type="number" min={1} max={18} defaultValue={1} className={INPUT} required />
            <p className="mt-1 text-xs text-muted">Nine holes in a row from here (after 18 comes 1).</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="g-tee" className={LABEL}>First tee time</label>
          <input id="g-tee" name="first_tee_time" type="time" defaultValue="17:00" className={INPUT} required />
        </div>
        <div>
          <label htmlFor="g-int" className={LABEL}>Minutes between groups</label>
          <input id="g-int" name="tee_interval" type="number" min={5} max={30} defaultValue={10} className={INPUT} required />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || teamCount < 2 || courses.length === 0} className="inline-flex min-h-11 items-center rounded-lg bg-gold-500 px-5 text-sm font-semibold text-forest-950 hover:bg-gold-600 hover:text-white disabled:opacity-60">
          {pending ? "Generating…" : existingMatches > 0 ? "Regenerate schedule" : "Generate schedule"}
        </button>
        {state.ok && !pending && <p role="status" className="text-sm text-win">{state.ok}</p>}
      </div>
      {state.error && !pending && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
    </form>
  );
}

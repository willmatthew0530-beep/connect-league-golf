import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, CircleDashed, Lock, Rocket, XCircle } from "lucide-react";
import { BackLink } from "@/components/admin-nav";
import { InviteAllCard } from "@/components/invite-all";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { getSetupProgress } from "@/lib/data/admin";
import { getAdminPlayers } from "@/lib/data/league";
import { deploymentChecks } from "@/lib/deployment";
import { nextStep, type StepState } from "@/lib/league/setup";

export const metadata = { title: "Season setup" };

const ICON: Record<StepState, React.ReactNode> = {
  done: <CheckCircle2 className="size-6 text-win" aria-label="Done" />,
  todo: <Circle className="size-6 text-forest-700" aria-label="To do" />,
  optional: <CircleDashed className="size-6 text-gold-600" aria-label="Optional for now" />,
  blocked: <Lock className="size-5 text-muted" aria-label="Waiting on an earlier step" />,
};

export default async function SetupPage() {
  const [{ season, steps, uninvited }, players, checks] = await Promise.all([getSetupProgress(), getAdminPlayers(), deploymentChecks()]);
  const required = steps.filter((s) => s.state !== "optional");
  const done = required.filter((s) => s.state === "done").length;
  const next = nextStep(steps);
  const active = players.filter((p) => p.isActive);

  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader
        eyebrow="Commissioner"
        title="Season setup"
        description={season ? `Getting ${season.name} ready for real players. Each step updates as you go.` : "Getting the league ready for its first real season. Each step updates as you go."}
      />

      <div className="mb-5 rounded-2xl bg-forest-900 px-5 py-5 text-white sm:px-6">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-display text-2xl">{done === required.length ? "Ready to play" : `${done} of ${required.length} steps done`}</p>
          <Rocket className="size-5 text-gold-500" aria-hidden />
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={done} aria-label="Setup progress">
          <div className="h-full rounded-full bg-gold-500" style={{ width: `${(done / required.length) * 100}%` }} />
        </div>
        {next && (
          <Link href={next.href} className="mt-4 flex min-h-12 items-center justify-between gap-3 rounded-lg bg-white/10 px-4 py-3 hover:bg-white/15">
            <span><span className="block text-xs uppercase tracking-[0.18em] text-gold-500">Next</span><span className="block font-semibold">{next.title}</span></span>
            <ArrowRight className="size-5 shrink-0" aria-hidden />
          </Link>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title="Steps" />
          <ol className="divide-y divide-line">
            {steps.map((s, i) => (
              <li key={s.key} className={`flex gap-3 px-4 py-4 sm:px-5 ${next?.key === s.key ? "bg-gold-100/40" : ""}`}>
                <span className="flex w-7 shrink-0 justify-center pt-0.5">{ICON[s.state]}</span>
                <div className="min-w-0 flex-1">
                  <p className={`font-medium ${s.state === "blocked" ? "text-muted" : "text-ink"}`}><span className="tabular mr-1.5 text-muted">{i + 1}.</span>{s.title}{s.state === "optional" && <span className="ml-2 rounded-full bg-gold-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-gold-600">When available</span>}</p>
                  <p className="mt-0.5 text-sm text-muted">{s.detail}</p>
                </div>
                {s.state !== "blocked" && (
                  <Link href={s.href} className={`inline-flex min-h-11 shrink-0 items-center self-center rounded-lg px-3 text-sm font-semibold ${s.state === "done" ? "text-forest-700 hover:bg-forest-50" : "border border-forest-700 text-forest-900 hover:bg-forest-50"}`}>
                    {s.state === "done" ? "Edit" : s.action}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </Card>

        <div className="space-y-5">
          {active.length > 0 && (
            <InviteAllCard uninvited={uninvited} waiting={active.filter((p) => p.account === "invited").length} joined={active.filter((p) => p.account === "linked").length} />
          )}

          <Card>
            <CardHeader title="Deployment check" />
            <ul className="divide-y divide-line">
              {checks.map((c) => (
                <li key={c.label} className="flex gap-3 px-4 py-3 text-sm sm:px-5">
                  <span className="pt-0.5">{c.ok ? <CheckCircle2 className="size-5 text-win" aria-label="OK" /> : c.required ? <XCircle className="size-5 text-loss" aria-label="Needs fixing" /> : <CircleDashed className="size-5 text-gold-600" aria-label="Optional" />}</span>
                  <span><span className="block font-medium text-ink">{c.label}</span><span className="block text-muted">{c.detail}</span></span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Before you announce it" />
            <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
              <p className="text-muted">Check the real sign-in with one real player before inviting everyone. No test accounts needed:</p>
              <ol className="list-decimal space-y-1.5 pl-5 text-ink">
                <li>Invite one player you can reach (yourself, if you&apos;re one of the 16) from their player page.</li>
                <li>They open the email on a phone, choose a password, and see the welcome guide.</li>
                <li>They can see the schedule, standings and their match, and there&apos;s no Admin tab.</li>
                <li>They sign out, sign back in, and try &ldquo;Forgot your password?&rdquo;.</li>
                <li>Then invite everyone else with the button above.</li>
              </ol>
              <Link href="/welcome" className="inline-flex min-h-11 items-center font-semibold text-forest-700 hover:underline">Preview the welcome guide</Link>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

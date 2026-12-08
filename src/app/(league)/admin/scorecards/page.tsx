import Link from "next/link";
import { CheckCircle2, ClipboardCheck, PencilLine } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { BackLink } from "@/components/admin-nav";
import { Card, CardHeader, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { getScorecardQueue } from "@/lib/data/admin";
import { CARD_STATE, type CardState } from "@/lib/league/admin";
import { formatMatchDate } from "@/lib/league/dashboard";
import { finalizeMatch } from "@/lib/scoring-actions";

export const metadata = { title: "Scorecards" };

const ORDER: CardState[] = ["ready", "awaiting", "in_progress", "not_started", "postponed"];
const HELP: Record<CardState, string> = {
  ready: "Every hole is in and the card is submitted or confirmed by both teams. Confirm to make the result official and update the standings.",
  awaiting: "Every hole is in but one or both teams haven't confirmed. You can wait, or confirm the result yourself.",
  in_progress: "Some holes are missing a score. Open the card to see which.",
  not_started: "The match date has passed and no scores are in. Enter them from the card, or postpone the match.",
  postponed: "These matches need a new date.",
};

export default async function ScorecardsPage({ searchParams }: PageProps<"/admin/scorecards">) {
  const sp = await searchParams;
  const q = await getScorecardQueue(typeof sp.season === "string" ? sp.season : undefined);
  if (!q) return (<><BackLink href="/admin">Admin</BackLink><PageHeader title="Scorecards" /><Card><EmptyState title="No season yet" /></Card></>);

  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader eyebrow={q.season.name} title="Scorecards and results" description="Cards that need attention, confirming results, and correcting a result that's already official." />

      {q.seasons.length > 1 && (
        <nav aria-label="Season" className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex gap-2">
            {q.seasons.map((s) => (
              <li key={s.id} className="shrink-0"><Link href={`/admin/scorecards?season=${s.id}`} aria-current={s.id === q.season.id ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${s.id === q.season.id ? "border-forest-700 bg-forest-700 text-white" : "border-line bg-white hover:border-forest-600"}`}>{s.name}</Link></li>
            ))}
          </ul>
        </nav>
      )}

      {q.issues.length === 0 ? (
        <Card className="mb-5"><EmptyState icon={<CheckCircle2 className="size-5" />} title="All caught up">No scorecards need attention in {q.season.name}.</EmptyState></Card>
      ) : (
        <div className="mb-5 space-y-5">
          {ORDER.filter((st) => q.issues.some((i) => i.state === st)).map((st) => {
            const list = q.issues.filter((i) => i.state === st);
            return (
              <Card key={st}>
                <CardHeader title={`${CARD_STATE[st].label} · ${list.length}`} icon={<ClipboardCheck className="size-4" />} />
                <p className="border-b border-line px-4 py-2.5 text-sm text-muted sm:px-5">{HELP[st]}</p>
                <ul className="divide-y divide-line">
                  {list.map((i) => (
                    <li key={i.input.match.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink"><span className="min-w-0 truncate">{i.input.label}</span><StatusBadge status={i.input.match.status} /></p>
                        <p className="text-xs text-muted">{formatMatchDate(i.input.match.date)} · {i.detail}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Link href={st === "postponed" ? `/admin/matches/${i.input.match.id}` : `/matches/${i.input.match.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-forest-900 hover:bg-forest-50">
                          {st === "postponed" ? "Set a date" : "Open card"}
                        </Link>
                        {(st === "ready" || st === "awaiting") && (
                          <ActionForm action={finalizeMatch} hidden={{ match_id: i.input.match.id }} submitLabel="Confirm result" variant={st === "ready" ? "primary" : "secondary"}
                            confirm={st === "awaiting" ? "Not every team has confirmed this card. Make the result official anyway?" : undefined} />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader title="Correct a result" icon={<PencilLine className="size-4" />} />
        <p className="border-b border-line px-4 py-2.5 text-sm text-muted sm:px-5">Open a final match, choose <strong className="font-medium text-ink">Correct a mistake</strong>, give a reason and type REOPEN. Fix the scores, then confirm again. The reason and every changed score are kept in the match history and the audit log.</p>
        {q.finals.length === 0 ? <p className="px-4 py-5 text-sm text-muted sm:px-5">No final results yet.</p> : (
          <ul className="divide-y divide-line">
            {q.finals.map((m) => (
              <li key={m.id}>
                <Link href={`/matches/${m.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-surface sm:px-5">
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{m.teamA.name} <span className="text-muted">vs</span> {m.teamB.name}</span>
                  <span className="shrink-0 text-right text-xs text-muted">{m.margin ?? "Halved"}<br />{formatMatchDate(m.date, { weekday: false })}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

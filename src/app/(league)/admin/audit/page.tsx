import Link from "next/link";
import { History } from "lucide-react";
import { BackLink } from "@/components/admin-nav";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getAuditPage } from "@/lib/data/admin";
import { AUDIT_AREAS, type AuditArea } from "@/lib/league/admin";

export const metadata = { title: "Audit log" };

const when = (iso: string) => new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" }).format(new Date(iso));
const AREAS = (Object.keys(AUDIT_AREAS) as AuditArea[]).filter((a) => a !== "other");

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const sp = await searchParams;
  const area = typeof sp.area === "string" && (AREAS as string[]).includes(sp.area) ? (sp.area as AuditArea) : null;
  const before = typeof sp.before === "string" && /^\d+$/.test(sp.before) ? Number(sp.before) : null;
  const important = sp.important === "1";
  const { entries, nextBefore } = await getAuditPage(area, before, important);
  const href = (p: { area?: AuditArea | null; important?: boolean; before?: number | null }) => {
    const q = new URLSearchParams();
    const a = p.area === undefined ? area : p.area;
    const i = p.important === undefined ? important : p.important;
    if (a) q.set("area", a);
    if (i) q.set("important", "1");
    if (p.before) q.set("before", String(p.before));
    const s = q.toString();
    return `/admin/audit${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean) => `inline-flex min-h-10 items-center rounded-full border px-3 text-sm whitespace-nowrap ${active ? "border-forest-700 bg-forest-700 text-white" : "border-line bg-white text-ink hover:border-forest-600"}`;

  return (
    <>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader eyebrow="Commissioner" title="Audit log" description="Every change to league data is recorded automatically by the database, with who made it and when. Entries can't be edited or deleted." />

      <div className="-mx-4 mb-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2">
          <li><Link href={href({ area: null })} className={chip(!area)}>Everything</Link></li>
          {AREAS.map((a) => <li key={a}><Link href={href({ area: a })} className={chip(area === a)}>{AUDIT_AREAS[a].label}</Link></li>)}
        </ul>
      </div>
      <div className="mb-5 flex gap-2">
        <Link href={href({ important: false })} className={chip(!important)}>All changes</Link>
        <Link href={href({ important: true })} className={chip(important)}>Important only</Link>
      </div>

      {entries.length === 0 ? (
        <Card><EmptyState icon={<History className="size-5" />} title="Nothing here yet">{before ? "No older entries match." : "Changes appear here as the league is set up and played."}</EmptyState>
          {nextBefore && <div className="border-t border-line px-4 py-3 text-center sm:px-5"><Link href={href({ before: nextBefore })} className="inline-flex min-h-11 items-center text-sm font-semibold text-forest-700">Look further back</Link></div>}
        </Card>
      ) : (
        <Card>
          <ol className="divide-y divide-line">
            {entries.map((e) => (
              <li key={e.id} className="px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="min-w-0 text-sm">
                    <span className={`mr-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${e.verb === "Deleted" ? "bg-loss/10 text-loss" : e.important ? "bg-gold-100 text-gold-600" : "bg-forest-50 text-forest-700"}`}>{e.verb}</span>
                    {e.link ? <Link href={e.link} className="font-medium text-ink hover:text-forest-700 hover:underline">{e.subject}</Link> : <span className="font-medium text-ink">{e.subject}</span>}
                  </p>
                  <p className="text-xs text-muted">{when(e.at)} · {e.actor}</p>
                </div>
                <p className="mt-0.5 text-xs text-muted">{e.areaLabel}</p>
                {e.changes.length > 0 && (
                  <ul className="mt-2 space-y-1 rounded-lg bg-surface px-3 py-2 text-sm">
                    {e.changes.slice(0, 8).map((c, i) => (
                      <li key={i} className="break-words"><span className="text-muted">{c.field}:</span> <span className="text-muted line-through decoration-loss/50">{c.from}</span> <span aria-hidden>→</span><span className="sr-only">changed to</span> <span className="font-medium text-ink">{c.to}</span></li>
                    ))}
                    {e.changes.length > 8 && <li className="text-xs text-muted">and {e.changes.length - 8} more</li>}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          {nextBefore && (
            <div className="border-t border-line px-4 py-3 sm:px-5">
              <Link href={href({ before: nextBefore })} className="inline-flex min-h-11 items-center text-sm font-semibold text-forest-700 hover:text-forest-900">Older entries</Link>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

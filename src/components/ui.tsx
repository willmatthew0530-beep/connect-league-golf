import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { MatchStatus } from "@/lib/league/types";

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-600">{eyebrow}</p>}
        <h1 className="font-display text-3xl leading-tight text-forest-900 sm:text-4xl">{title}</h1>
        {description && <p className="max-w-prose text-sm text-muted sm:text-base">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(11,42,31,0.04)] ${className}`}>{children}</section>;
}

export function CardHeader({ title, href, linkLabel, icon }: { title: string; href?: string; linkLabel?: string; icon?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900">
        {icon && <span className="text-gold-500">{icon}</span>}
        {title}
      </h2>
      {href && (
        <Link href={href} className="-my-3 -mr-2 flex min-h-11 items-center gap-0.5 px-2 text-sm font-medium text-forest-700 hover:text-forest-900">
          {linkLabel ?? "View all"}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {icon && <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-forest-50 text-forest-700">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-white px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wider text-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold text-forest-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const STATUS_STYLE: Record<MatchStatus, { label: string; className: string }> = {
  scheduled: { label: "Scheduled", className: "bg-forest-50 text-forest-700" },
  in_progress: { label: "In progress", className: "bg-gold-100 text-gold-600" },
  submitted: { label: "Awaiting confirmation", className: "bg-gold-100 text-gold-600" },
  final: { label: "Final", className: "bg-forest-900 text-white" },
  postponed: { label: "Postponed", className: "bg-surface text-muted" },
  cancelled: { label: "Cancelled", className: "bg-surface text-muted line-through" },
};

export function StatusBadge({ status }: { status: MatchStatus }) {
  const s = STATUS_STYLE[status];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${s.className}`}>{s.label}</span>;
}

export function ButtonLink({ href, children, variant = "primary", className = "" }: { href: string; children: ReactNode; variant?: "primary" | "secondary" | "gold"; className?: string }) {
  const styles = {
    primary: "bg-forest-700 text-white hover:bg-forest-900",
    secondary: "border border-line bg-white text-forest-900 hover:bg-forest-50",
    gold: "bg-gold-500 text-forest-950 hover:bg-gold-600 hover:text-white",
  }[variant];
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${styles} ${className}`}>
      {children}
    </Link>
  );
}

/** A small round monogram for a team, used where a logo would go. */
export function TeamMark({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const letters = name.replace(/^team\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const dims = { sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-14 text-lg" }[size];
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-forest-900 font-semibold tracking-wide text-gold-500 ring-1 ring-gold-500/40 ${dims}`} aria-hidden>
      {letters || "?"}
    </span>
  );
}

/** Player photo, or initials when there is no photo. */
export function Avatar({ name, url, size = "md" }: { name: { firstName: string; lastName: string }; url?: string | null; size?: "sm" | "md" | "lg" | "xl" }) {
  const dims = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-16 text-xl", xl: "size-24 text-3xl" }[size];
  const initials = `${name.firstName[0] ?? ""}${name.lastName[0] ?? ""}`.toUpperCase();
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs; next/image would cache them
    return <img src={url} alt="" className={`${dims} shrink-0 rounded-full object-cover ring-1 ring-line`} />;
  }
  return (
    <span className={`${dims} inline-flex shrink-0 items-center justify-center rounded-full bg-forest-50 font-semibold text-forest-700 ring-1 ring-line`} aria-hidden>
      {initials}
    </span>
  );
}

export function formatHandicap(n: number | null): string {
  return n === null ? "–" : n < 0 ? `+${Math.abs(n).toFixed(1)}` : n.toFixed(1);
}

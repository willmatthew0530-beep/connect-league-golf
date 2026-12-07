import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { AdminPlayer } from "@/lib/league/types";

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 hover:text-forest-900">
      <ChevronLeft className="size-4" aria-hidden />{children}
    </Link>
  );
}

export function Notice({ tone = "ok", children }: { tone?: "ok" | "info" | "warn"; children: React.ReactNode }) {
  const style = { ok: "border-win/30 bg-win/5 text-win", info: "border-line bg-surface text-ink", warn: "border-gold-500/40 bg-gold-100 text-forest-900" }[tone];
  return <p className={`mb-4 rounded-lg border px-4 py-3 text-sm ${style}`}>{children}</p>;
}

export function AccountBadge({ p }: { p: Pick<AdminPlayer, "account" | "isActive"> }) {
  if (!p.isActive) return <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Inactive</span>;
  const style = {
    linked: ["Account active", "bg-forest-50 text-forest-700"],
    invited: ["Invited", "bg-gold-100 text-gold-600"],
    none: ["No account", "bg-surface text-muted"],
  }[p.account];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${style[1]}`}>{style[0]}</span>;
}


export const SEASON_STATUS: Record<string, string> = {
  draft: "Draft", scheduled: "Published", active: "In play", playoffs: "Playoffs", completed: "Completed",
};


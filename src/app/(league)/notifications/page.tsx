import Link from "next/link";
import { Bell, CalendarClock, CalendarX, CheckCheck, ClipboardCheck, Megaphone, MessageSquare, Network, Newspaper, Settings, Trophy } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getInbox } from "@/lib/data/social";
import type { NotificationKind } from "@/lib/notifications";
import { markAllRead } from "@/lib/social-actions";

export const metadata = { title: "Notifications" };

const ICON: Record<NotificationKind, React.ReactNode> = {
  match_reminder: <CalendarClock className="size-4" aria-hidden />,
  schedule_change: <CalendarX className="size-4" aria-hidden />,
  confirmation_request: <ClipboardCheck className="size-4" aria-hidden />,
  result_mine: <CheckCheck className="size-4" aria-hidden />,
  result_league: <CheckCheck className="size-4" aria-hidden />,
  playoff_qualification: <Network className="size-4" aria-hidden />,
  playoff_matchup: <Network className="size-4" aria-hidden />,
  championship: <Trophy className="size-4" aria-hidden />,
  announcement: <Megaphone className="size-4" aria-hidden />,
  match_comment: <MessageSquare className="size-4" aria-hidden />,
  weekly_recap: <Newspaper className="size-4" aria-hidden />,
};

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });
}

export default async function NotificationsPage() {
  const items = await getInbox();
  const unread = items.filter((i) => !i.read).length;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "You're all caught up."}
        action={<Link href="/settings" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-forest-900 hover:bg-forest-50"><Settings className="size-4" aria-hidden />Choose what you get</Link>}
      />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={<Bell className="size-5" />} title="No notifications yet">Reminders, results, playoff news and announcements will appear here.</EmptyState>
        ) : (
          <>
            {unread > 0 && (
              <div className="flex justify-end border-b border-line px-4 py-2 sm:px-5">
                <ActionForm action={markAllRead} submitLabel="Mark all as read" variant="secondary" />
              </div>
            )}
            <ul className="divide-y divide-line">
              {items.map((n) => (
                <li key={n.id}>
                  <a href={`/notifications/${n.id}`} className={`flex items-start gap-3 px-4 py-3.5 hover:bg-forest-50/60 sm:px-5 ${n.read ? "" : "bg-gold-100/40"}`}>
                    <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${n.read ? "bg-surface text-muted" : "bg-forest-900 text-gold-500"}`}>{ICON[n.kind] ?? <Bell className="size-4" aria-hidden />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className={`text-sm ${n.read ? "text-ink" : "font-semibold text-forest-900"}`}>{n.title}</span>
                        <span className="shrink-0 text-xs text-muted">{ago(n.at)}</span>
                      </span>
                      {n.body && <span className="mt-0.5 block text-sm text-muted">{n.body}</span>}
                      <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">{n.kindLabel}{!n.read && <span className="ml-2 text-gold-600">New</span>}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  );
}

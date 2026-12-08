// Notification kinds, what they mean and their defaults. The defaults match
// public.notification_default() in the database.

export type NotificationKind =
  | "match_reminder" | "schedule_change" | "result_mine" | "result_league" | "confirmation_request"
  | "playoff_qualification" | "playoff_matchup" | "championship" | "announcement" | "match_comment" | "weekly_recap";

export interface KindInfo {
  kind: NotificationKind;
  label: string;
  description: string;
  group: "Your matches" | "Playoffs" | "League";
  defaults: { inApp: boolean; email: boolean };
}

export const NOTIFICATION_KINDS: KindInfo[] = [
  { kind: "match_reminder", label: "Match reminders", description: "The day before you play: time, course and starting hole.", group: "Your matches", defaults: { inApp: true, email: true } },
  { kind: "schedule_change", label: "Schedule changes", description: "When your match is moved, postponed or cancelled.", group: "Your matches", defaults: { inApp: true, email: true } },
  { kind: "confirmation_request", label: "Scorecard confirmations", description: "When the other team has confirmed and it's your turn.", group: "Your matches", defaults: { inApp: true, email: true } },
  { kind: "result_mine", label: "Your results", description: "When one of your matches is final.", group: "Your matches", defaults: { inApp: true, email: false } },
  { kind: "match_comment", label: "Comments on your matches", description: "When someone comments on a match you play in.", group: "Your matches", defaults: { inApp: true, email: false } },
  { kind: "playoff_qualification", label: "Playoff qualification", description: "Your team's seed when the bracket is confirmed.", group: "Playoffs", defaults: { inApp: true, email: true } },
  { kind: "playoff_matchup", label: "Playoff matchups", description: "Who you play next, and when.", group: "Playoffs", defaults: { inApp: true, email: true } },
  { kind: "championship", label: "Championship", description: "When the champions are crowned.", group: "Playoffs", defaults: { inApp: true, email: true } },
  { kind: "announcement", label: "Announcements", description: "News from the commissioner.", group: "League", defaults: { inApp: true, email: true } },
  { kind: "weekly_recap", label: "Weekly recap", description: "When every match of the week is final.", group: "League", defaults: { inApp: true, email: false } },
  { kind: "result_league", label: "All league results", description: "Every final result, not just yours.", group: "League", defaults: { inApp: false, email: false } },
];

export const KIND_INFO = Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k.kind, k])) as Record<NotificationKind, KindInfo>;

export interface Preference { kind: NotificationKind; inApp: boolean; email: boolean }

/** A member's choices, falling back to the defaults for anything they haven't set. */
export function effectivePreferences(saved: { kind: string; in_app: boolean; email: boolean }[]): Preference[] {
  return NOTIFICATION_KINDS.map((k) => {
    const s = saved.find((x) => x.kind === k.kind);
    return { kind: k.kind, inApp: s ? s.in_app : k.defaults.inApp, email: s ? s.email : k.defaults.email };
  });
}

/** Tomorrow's date in the league's time zone (Toronto). */
export function tomorrowInToronto(now = new Date()): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}


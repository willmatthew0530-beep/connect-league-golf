import Link from "next/link";
import { Award, Medal, Trophy } from "lucide-react";
import type { RecordBoard } from "@/lib/league/records";
import type { AwardWinner, Placement, WeeklyAward } from "@/lib/league/types";
import { Card } from "./ui";

const TABS = [
  { href: "/history", label: "Seasons" },
  { href: "/history/records", label: "All-time records" },
  { href: "/history/awards", label: "Awards" },
];

export function HistoryTabs({ current }: { current: string }) {
  return (
    <nav aria-label="History sections" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === current ? "page" : undefined}
          className={`relative flex min-h-11 shrink-0 items-center px-3 text-sm font-semibold ${t.href === current ? "text-forest-900" : "text-muted hover:text-forest-900"}`}
        >
          {t.label}
          {t.href === current && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-gold-500" aria-hidden />}
        </Link>
      ))}
    </nav>
  );
}

export const PLACE_STYLE: Record<Placement, { label: string; ring: string; icon: React.ReactNode }> = {
  champion: { label: "Champion", ring: "border-gold-500 bg-gradient-to-b from-gold-100 to-white", icon: <Trophy className="size-5 text-gold-500" aria-hidden /> },
  runner_up: { label: "Runner-up", ring: "border-line bg-white", icon: <Medal className="size-5 text-[#8a96a3]" aria-hidden /> },
  third_place: { label: "Third place", ring: "border-line bg-white", icon: <Medal className="size-5 text-[#a8703a]" aria-hidden /> },
  fourth_place: { label: "Fourth place", ring: "border-line bg-white", icon: null },
};

export function Podium({ places }: { places: { place: Placement; teamId: string; name: string; players: string }[] }) {
  const top = places.filter((p) => p.place !== "fourth_place");
  if (!top.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {top.map((p) => {
        const s = PLACE_STYLE[p.place];
        return (
          <div key={p.place} className={`rounded-xl border px-4 py-4 ${s.ring} ${p.place === "champion" ? "sm:order-2" : p.place === "runner_up" ? "sm:order-1" : "sm:order-3"}`}>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{s.icon}{s.label}</p>
            <Link href={`/teams/${p.teamId}`} className={`mt-1 block font-display text-forest-900 hover:underline ${p.place === "champion" ? "text-2xl" : "text-xl"}`}>{p.name}</Link>
            <p className="text-sm text-muted">{p.players}</p>
          </div>
        );
      })}
    </div>
  );
}

const BASIS: Record<RecordBoard["basis"], string> = { team_scramble: "Team scramble", individual: "Individual rounds", championship: "Championship" };

export function RecordCard({ board }: { board: RecordBoard }) {
  const leader = board.entries[0];
  return (
    <Card className="flex min-w-0 flex-col">
      <div className="border-b border-line px-4 py-3 sm:px-5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-600">{BASIS[board.basis]}</p>
        <h2 className="font-display text-xl text-forest-900">{board.title}</h2>
        <p className="text-xs text-muted">{board.description}{board.minimum ? ` Minimum ${board.minimum}.` : ""}</p>
      </div>
      {leader ? (
        <>
          <div className="flex items-end justify-between gap-3 bg-forest-900 px-4 py-3 text-white sm:px-5">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-500">Record holder{board.entries.filter((e) => e.rank === 1).length > 1 ? "s" : ""}</p>
              <p className="truncate font-semibold">
                {board.entries.filter((e) => e.rank === 1).map((e, i) => (
                  <span key={e.id}>{i > 0 && ", "}<Link href={e.kind === "team" ? `/teams/${e.id}` : `/players/${e.id}`} className="hover:underline">{e.name}</Link></span>
                ))}
              </p>
              <p className="truncate text-xs text-forest-100/75">{leader.detail}</p>
            </div>
            <p className="tabular shrink-0 font-display text-3xl text-gold-500">{leader.display}</p>
          </div>
          <ol className="flex-1 divide-y divide-line">
            {board.entries.filter((e) => e.rank > 1).slice(0, 5).map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2 text-sm sm:px-5">
                <span className="w-6 text-xs font-semibold text-muted tabular">{e.rank}</span>
                <span className="min-w-0 flex-1">
                  <Link href={e.kind === "team" ? `/teams/${e.id}` : `/players/${e.id}`} className="block truncate font-medium text-ink hover:text-forest-700 hover:underline">{e.name}</Link>
                  <span className="block truncate text-xs text-muted">{e.detail}</span>
                </span>
                <span className="tabular font-semibold text-forest-900">{e.display}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="flex-1 px-4 py-6 text-sm text-muted sm:px-5">{board.emptyNote}</p>
      )}
    </Card>
  );
}

export function AwardList({ awards }: { awards: AwardWinner[] }) {
  return (
    <ul className="divide-y divide-line">
      {awards.map((a) => (
        <li key={a.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-gold-500 text-forest-950"><Award className="size-4" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wider text-gold-600">{a.awardName}</span>
            <Link href={a.subject === "team" ? `/teams/${a.winnerId}` : `/players/${a.winnerId}`} className="block font-semibold text-forest-900 hover:underline">{a.winnerName}</Link>
            <span className="block text-xs text-muted">{[a.detail, a.citation].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function WeeklyList({ weekly }: { weekly: WeeklyAward[] }) {
  return (
    <ul className="divide-y divide-line">
      {weekly.map((w) => (
        <li key={w.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
          <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-wider text-muted">{w.label}</span>
          <span className="min-w-0 flex-1">
            <Link href={`/players/${w.playerId}`} className="block font-medium text-forest-900 hover:underline">{w.name}</Link>
            <span className="block text-xs text-muted">{[w.teamName, w.citation].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

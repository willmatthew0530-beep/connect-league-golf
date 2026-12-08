"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Medal, Trophy } from "lucide-react";
import type { BracketData } from "@/lib/league/types";

// The championship bracket. Desktop shows the whole bracket with connector
// lines; phones show one round at a time. Hovering or tapping a team
// highlights its path through the bracket.

type SlotView = BracketData["slots"][string];
type Entrant = SlotView["top"];

const ROUNDS: { round: 1 | 2 | 3; name: string; slots: string[] }[] = [
  { round: 1, name: "Quarterfinals", slots: ["QF1", "QF2", "QF3", "QF4"] },
  { round: 2, name: "Semifinals", slots: ["SF1", "SF2"] },
  { round: 3, name: "Finals", slots: ["F", "3P"] },
];

function when(s: SlotView) {
  if (!s.date) return null;
  const [y, m, d] = s.date.split("-").map(Number);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(Date.UTC(y, m - 1, d, 12));
  if (!s.teeTime) return date;
  const [h, min] = s.teeTime.split(":").map(Number);
  const time = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(Date.UTC(2000, 0, 1, h, min));
  return `${date} · ${time}`;
}

function statusLabel(s: SlotView) {
  if (s.final) return "Final";
  if (!s.matchId) return null;
  return { scheduled: "Scheduled", in_progress: "In progress", submitted: "Confirming", postponed: "Postponed" }[s.status ?? ""] ?? null;
}

function TeamRow({
  e, data, highlight, onFocus,
}: {
  e: Entrant;
  data: BracketData;
  highlight: string | null;
  onFocus: (id: string | null) => void;
}) {
  const team = e.teamId ? data.teams[e.teamId] : null;
  const lit = Boolean(team && highlight === team.id);
  return (
    <div
      className={`flex min-h-11 items-center gap-2 px-3 py-1.5 transition-colors ${lit ? "bg-gold-100" : e.won ? "bg-forest-50" : ""}`}
      onMouseEnter={() => team && onFocus(team.id)}
      onMouseLeave={() => onFocus(null)}
    >
      <span className={`tabular inline-flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-bold ${e.seed ? "bg-forest-900 text-gold-500" : "text-muted"}`}>
        {e.seed ?? ""}
      </span>
      {team ? (
        <button
          type="button"
          onClick={() => onFocus(highlight === team.id ? null : team.id)}
          aria-pressed={lit}
          className={`-my-2.5 min-w-0 flex-1 truncate py-2.5 text-left text-sm ${e.won ? "font-semibold text-forest-900" : e.lost ? "text-muted line-through decoration-muted/40" : "font-medium text-ink"}`}
          title={`${team.name}: ${team.players} · regular season ${team.record}`}
        >
          {team.name}
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate text-sm italic text-muted">{e.placeholder}</span>
      )}
      {e.won && <Check className="size-4 shrink-0 text-win" aria-label="Winner" />}
      {e.holesWon !== null && <span className={`tabular w-5 shrink-0 text-right text-sm ${e.won ? "font-semibold text-forest-900" : "text-muted"}`}>{e.holesWon}</span>}
    </div>
  );
}

function MatchCard({ s, data, highlight, onFocus, emphasis }: { s: SlotView; data: BracketData; highlight: string | null; onFocus: (id: string | null) => void; emphasis?: "final" | "third" }) {
  const lit = Boolean(highlight && (s.top.teamId === highlight || s.bottom.teamId === highlight));
  const status = statusLabel(s);
  const meta = [when(s), s.courseName && `${s.courseName}${s.nine ? ` · ${s.nine}` : ""}`].filter(Boolean).join(" · ");
  return (
    <div
      className={`w-full overflow-hidden rounded-lg border bg-white shadow-[0_1px_2px_rgba(11,42,31,0.05)] transition-shadow ${
        emphasis === "final" ? "border-gold-500" : lit ? "border-gold-500" : "border-line"
      } ${lit ? "ring-2 ring-gold-500/30" : ""}`}
    >
      <div className={`flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] ${emphasis === "final" ? "bg-forest-900 text-gold-500" : "bg-surface text-muted"}`}>
        <span className="flex items-center gap-1 font-semibold uppercase tracking-wider">
          {emphasis === "final" && <Trophy className="size-3.5" aria-hidden />}
          {emphasis === "third" && <Medal className="size-3.5" aria-hidden />}
          {s.label}
        </span>
        {status && <span className={s.final ? "font-semibold" : ""}>{status}{s.final && s.margin ? ` · ${s.margin}` : ""}</span>}
      </div>
      <div className="divide-y divide-line">
        <TeamRow e={s.top} data={data} highlight={highlight} onFocus={onFocus} />
        <TeamRow e={s.bottom} data={data} highlight={highlight} onFocus={onFocus} />
      </div>
      {(meta || s.matchId) && (
        <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-1.5 text-[11px] text-muted">
          <span className="truncate">{meta || "Date to be set"}</span>
          {s.matchId && <Link href={`/matches/${s.matchId}`} className="shrink-0 font-medium text-forest-700 hover:text-forest-900">Details →</Link>}
        </div>
      )}
    </div>
  );
}

function ChampionCard({ data }: { data: BracketData }) {
  const team = data.champion ? data.teams[data.champion] : null;
  const seed = data.champion ? data.seeds.find((s) => s.teamId === data.champion)?.seed : null;
  return (
    <div className={`w-full rounded-lg px-4 py-4 text-center ${team ? "bg-gradient-to-br from-forest-900 to-forest-700 text-white" : "border border-dashed border-line bg-white text-muted"}`}>
      <Trophy className={`mx-auto size-8 ${team ? "text-gold-500" : "text-line"}`} aria-hidden />
      <p className={`mt-1 text-[11px] font-semibold uppercase tracking-[0.2em] ${team ? "text-gold-500" : ""}`}>League champion</p>
      {team ? (
        <>
          <p className="font-display text-xl">{team.name}</p>
          <p className="text-xs text-forest-100/80">{team.players}{seed ? ` · seed ${seed}` : ""}</p>
        </>
      ) : (
        <p className="mt-1 text-sm">To be decided</p>
      )}
    </div>
  );
}

export function Bracket({ data }: { data: BracketData }) {
  const [highlight, setHighlight] = useState<string | null>(null);
  const [round, setRound] = useState<1 | 2 | 3>(() => {
    const open = ROUNDS.find((r) => r.slots.some((s) => !data.slots[s].final));
    return open?.round ?? 3;
  });
  const card = (slot: string, emphasis?: "final" | "third") => (
    <MatchCard s={data.slots[slot]} data={data} highlight={highlight} onFocus={setHighlight} emphasis={emphasis} />
  );

  return (
    <div>
      {/* Phones: one round at a time */}
      <div className="md:hidden">
        <div role="tablist" aria-label="Playoff round" className="mb-4 grid grid-cols-3 rounded-lg border border-line bg-white p-1">
          {ROUNDS.map((r) => (
            <button
              key={r.round}
              role="tab"
              type="button"
              aria-selected={round === r.round}
              onClick={() => setRound(r.round)}
              className={`min-h-11 rounded-md text-sm font-medium ${round === r.round ? "bg-forest-900 text-white" : "text-muted"}`}
            >
              {r.name}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          {round === 3 && <ChampionCard data={data} />}
          {ROUNDS.find((r) => r.round === round)!.slots.map((s) => (
            <div key={s}>{card(s, s === "F" ? "final" : s === "3P" ? "third" : undefined)}</div>
          ))}
        </div>
      </div>

      {/* Desktop: the full bracket */}
      <div className="hidden md:block">
        <div className="mb-2 grid grid-cols-[1fr_28px_1fr_28px_1fr] text-xs font-semibold uppercase tracking-wider text-forest-900">
          <span>Quarterfinals</span><span /><span>Semifinals</span><span /><span>Championship</span>
        </div>
        <div className="grid min-h-[600px] grid-cols-[1fr_28px_1fr_28px_1fr] grid-rows-4">
          {(["QF1", "QF2", "QF3", "QF4"] as const).map((s, i) => (
            <div key={s} className="col-start-1 flex items-center py-2" style={{ gridRow: i + 1 }}>{card(s)}</div>
          ))}
          {/* QF -> SF connectors */}
          {[0, 1].map((g) => (
            <div key={g} className="relative col-start-2" style={{ gridRow: `${g * 2 + 1} / span 2` }} aria-hidden>
              <div className="absolute left-0 right-1/2 top-1/4 bottom-1/4 rounded-r-md border-y-2 border-r-2 border-line" />
              <div className="absolute left-1/2 right-0 top-1/2 border-t-2 border-line" />
            </div>
          ))}
          {(["SF1", "SF2"] as const).map((s, i) => (
            <div key={s} className="col-start-3 flex items-center py-2" style={{ gridRow: `${i * 2 + 1} / span 2` }}>{card(s)}</div>
          ))}
          {/* SF -> F connector */}
          <div className="relative col-start-4" style={{ gridRow: "1 / span 4" }} aria-hidden>
            <div className="absolute left-0 right-1/2 top-1/4 bottom-1/4 rounded-r-md border-y-2 border-r-2 border-line" />
            <div className="absolute left-1/2 right-0 top-1/2 border-t-2 border-line" />
          </div>
          <div className="col-start-5 flex items-end pb-3" style={{ gridRow: "1" }}><ChampionCard data={data} /></div>
          <div className="col-start-5 flex items-center" style={{ gridRow: "2 / span 2" }}>{card("F", "final")}</div>
          <div className="col-start-5 flex flex-col justify-center" style={{ gridRow: "4" }}>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-forest-900">Third place</p>
            {card("3P", "third")}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        Tap or hover a team to follow its path. Numbers are seeds; the higher seed is listed first and is the home team. Scores are holes won.
      </p>
    </div>
  );
}

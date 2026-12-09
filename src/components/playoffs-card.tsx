import Link from "next/link";
import { Trophy } from "lucide-react";
import type { BracketData } from "@/lib/league/types";
import { Card, CardHeader } from "./ui";

// A compact view of the 4-team playoffs for Home and Standings:
// the two semifinals, then the final and third-place match.

type SlotView = BracketData["slots"][string];

function Side({ e, data }: { e: SlotView["top"]; data: BracketData }) {
  const team = e.teamId ? data.teams[e.teamId] : null;
  return (
    <div className="flex min-h-9 items-center gap-2">
      <span className={`tabular inline-flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-bold ${e.seed ? "bg-forest-900 text-gold-500" : "text-muted"}`}>{e.seed ?? ""}</span>
      <span className={`min-w-0 flex-1 truncate text-sm ${team ? (e.won ? "font-semibold text-forest-900" : e.lost ? "text-muted" : "font-medium text-ink") : "italic text-muted"}`}>
        {team ? team.name : e.placeholder}
      </span>
      {e.holesWon !== null && <span className={`tabular text-sm ${e.won ? "font-semibold text-forest-900" : "text-muted"}`}>{e.holesWon}</span>}
    </div>
  );
}

function Slot({ s, data }: { s: SlotView; data: BracketData }) {
  const body = (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{s.label}{s.final ? " · Final" : ""}</p>
      <Side e={s.top} data={data} />
      <Side e={s.bottom} data={data} />
    </>
  );
  return s.matchId ? (
    <Link href={`/matches/${s.matchId}`} className="block rounded-lg border border-line bg-white px-3 py-2 hover:border-forest-600">{body}</Link>
  ) : (
    <div className="rounded-lg border border-line bg-white px-3 py-2">{body}</div>
  );
}

export function PlayoffsCard({ data }: { data: BracketData }) {
  const champion = data.champion ? data.teams[data.champion] : null;
  return (
    <Card>
      <CardHeader title={data.state === "confirmed" ? "Playoffs" : "Playoffs if the season ended today"} icon={<Trophy className="size-4" />} href="/playoffs" linkLabel="Bracket" />
      {champion && (
        <div className="flex items-center gap-3 bg-forest-900 px-4 py-3 text-white sm:px-5">
          <Trophy className="size-6 shrink-0 text-gold-500" aria-hidden />
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.2em] text-gold-500">Champions</p>
            <p className="truncate font-display text-lg">{champion.name}</p>
          </div>
        </div>
      )}
      <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-forest-900">Semifinals</p>
          {data.slots.SF1 && <Slot s={data.slots.SF1} data={data} />}
          {data.slots.SF2 && <Slot s={data.slots.SF2} data={data} />}
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-forest-900">Finals</p>
          {data.slots.F && <Slot s={data.slots.F} data={data} />}
          {data.slots["3P"] && <Slot s={data.slots["3P"]} data={data} />}
        </div>
      </div>
    </Card>
  );
}

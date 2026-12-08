"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { ActionForm } from "@/components/admin-forms";
import { holeWinner, matchPosition, netScore, positionLabel, type HoleOutcome, type Side } from "@/lib/league/match-play";
import { addPlayoffHole, confirmScorecard, finalizeMatch, reopenMatch, saveHoleScore } from "@/lib/scoring-actions";
import { createClient } from "@/lib/supabase/client";

export interface LiveHole {
  sequence: number;
  courseHoleNumber: number;
  par: number | null;
  strokeIndex: number | null;
  grossA: number | null;
  grossB: number | null;
}

interface Props {
  matchId: string;
  status: string;
  nameA: string;
  nameB: string;
  holes: LiveHole[];
  strokesA: number[];
  strokesB: number[];
  canEditA: boolean;
  canEditB: boolean;
  isAdmin: boolean;
  viewerSide: Side | null;
  confirmedA: boolean;
  confirmedB: boolean;
  requireConfirmation: boolean;
  live: boolean;
  /** Playoff matches can't end all square: sudden-death holes are added. */
  playoff?: boolean;
}

function Dots({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="ml-1 inline-flex gap-0.5 align-middle" aria-label={`${n} stroke${n === 1 ? "" : "s"} received`} title={`${n} stroke${n === 1 ? "" : "s"} received`}>
      {Array.from({ length: n }, (_, i) => <span key={i} className="size-1.5 rounded-full bg-gold-500" />)}
    </span>
  );
}

function Stepper({ value, par, disabled, onChange, label }: { value: number | null; par: number | null; disabled: boolean; onChange: (v: number | null) => void; label: string }) {
  const start = par ?? 4;
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      <button type="button" disabled={disabled || value === 1} onClick={() => onChange(value === null ? start : Math.max(1, value - 1))}
        className="flex size-12 items-center justify-center rounded-full border border-line bg-white text-forest-900 active:bg-forest-50 disabled:opacity-40" aria-label={`${label}: one less`}>
        <Minus className="size-5" aria-hidden />
      </button>
      <span className="tabular w-9 text-center text-2xl font-semibold text-forest-900" aria-live="polite">{value ?? "–"}</span>
      <button type="button" disabled={disabled || value === 15} onClick={() => onChange(value === null ? start : Math.min(15, value + 1))}
        className="flex size-12 items-center justify-center rounded-full border border-line bg-white text-forest-900 active:bg-forest-50 disabled:opacity-40" aria-label={`${label}: one more`}>
        <Plus className="size-5" aria-hidden />
      </button>
      {value !== null && (
        <button type="button" disabled={disabled} onClick={() => onChange(null)} className="flex size-10 items-center justify-center rounded-full text-muted hover:text-loss" aria-label={`${label}: clear`}>
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function LiveScorecard(p: Props) {
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const final = p.status === "final";
  const open = !final && p.status !== "cancelled" && p.status !== "postponed";

  // Live updates: when anyone saves a score or confirms, refresh this page.
  useEffect(() => {
    if (!p.live) return;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }
    const channel = supabase
      .channel(`match-${p.matchId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "scorecards", filter: `match_id=eq.${p.matchId}` }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${p.matchId}` }, () => router.refresh())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [p.live, p.matchId, router]);

  const gross = (h: LiveHole, side: Side) => {
    const k = `${h.sequence}:${side}`;
    return k in overrides ? overrides[k] : side === "team_a" ? h.grossA : h.grossB;
  };

  const save = (h: LiveHole, side: Side, value: number | null) => {
    const k = `${h.sequence}:${side}`;
    setOverrides((o) => ({ ...o, [k]: value }));
    setError(null);
    startTransition(async () => {
      const res = await saveHoleScore({ match_id: p.matchId, hole_sequence: h.sequence, side, gross: value });
      setOverrides((o) => {
        const next = { ...o };
        delete next[k];
        return next;
      });
      if (res.error) setError(res.error);
    });
  };

  const rows = p.holes.map((h, i) => {
    const ga = gross(h, "team_a");
    const gb = gross(h, "team_b");
    const na = netScore(ga ?? null, p.strokesA[i] ?? 0);
    const nb = netScore(gb ?? null, p.strokesB[i] ?? 0);
    return { h, i, ga: ga ?? null, gb: gb ?? null, na, nb, winner: holeWinner(na, nb) };
  });
  const total = p.playoff ? Math.max(9, rows.length) : 9;
  const outcomes: HoleOutcome[] = rows.filter((r) => r.h.sequence <= total).map((r) => r.winner);
  const position = matchPosition(outcomes, total);
  const missing = rows.filter((r) => r.h.sequence <= total && (r.ga === null || r.gb === null)).length;
  const suddenDeath = Boolean(p.playoff && position.complete && position.lead === 0);
  const label = p.playoff && position.result && position.result.winner && total > 9
    ? `${position.result.winner === "team_a" ? p.nameA : p.nameB} wins on hole ${total} (sudden death)`
    : suddenDeath
      ? `ALL SQUARE after ${total}: sudden death`
      : positionLabel(position, p.nameA, p.nameB);
  const usesStrokes = p.strokesA.some((s) => s > 0) || p.strokesB.some((s) => s > 0);
  const sum = (xs: (number | null)[]) => (xs.every((x) => x !== null) ? xs.reduce((a, b) => (a as number) + (b as number), 0) : null);

  return (
    <div className="space-y-4">
      {/* Match status */}
      <div className="sticky top-16 z-10 rounded-xl border border-line bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-5">
        <p className="text-center font-display text-xl text-forest-900" aria-live="polite">{label}</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          <div><p className="tabular text-lg font-semibold text-forest-900">{position.holesWonA}</p><p className="truncate text-muted">{p.nameA} won</p></div>
          <div><p className="tabular text-lg font-semibold text-forest-900">{position.halved}</p><p className="text-muted">Halved</p></div>
          <div><p className="tabular text-lg font-semibold text-forest-900">{position.holesWonB}</p><p className="truncate text-muted">{p.nameB} won</p></div>
        </div>
        <div className="mt-2 flex justify-between text-xs font-semibold uppercase tracking-wide">
          <span className="text-forest-700">{p.nameA}: {position.statusA}</span>
          <span className="text-forest-700">{p.nameB}: {position.statusB}</span>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{error}</p>}

      {/* Holes */}
      <ol className="space-y-2">
        {rows.map((r) => {
          const running = matchPosition(outcomes.slice(0, r.i + 1).concat(Array(Math.max(0, total - 1 - r.i)).fill(null)), total);
          return (
            <li key={r.h.sequence} className="rounded-xl border border-line bg-white">
              <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs text-muted sm:px-5">
                <span>
                  {r.h.sequence > 9 && <span className="mr-2 rounded bg-gold-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-gold-600">Playoff hole {r.h.sequence - 9}</span>}
                  <span className="mr-2 font-display text-lg text-forest-900">Hole {r.h.courseHoleNumber}</span>
                  Par {r.h.par ?? "–"} · SI {r.h.strokeIndex ?? "–"}
                </span>
                <span className="font-semibold uppercase tracking-wide">
                  {r.winner === null ? "" : r.winner === "halved" ? "Halved" : `${r.winner === "team_a" ? p.nameA : p.nameB} wins`}
                  {r.winner !== null && r.h.sequence <= total && <span className="ml-2 text-forest-700">{running.lead === 0 ? "AS" : `${running.lead > 0 ? p.nameA : p.nameB} ${Math.abs(running.lead)} UP`}</span>}
                </span>
              </div>
              {(["team_a", "team_b"] as const).map((side) => {
                const isA = side === "team_a";
                const g = isA ? r.ga : r.gb;
                const n = isA ? r.na : r.nb;
                const strokes = (isA ? p.strokesA : p.strokesB)[r.i] ?? 0;
                const won = r.winner === side;
                const editable = open && (isA ? p.canEditA : p.canEditB);
                return (
                  <div key={side} className={`flex min-h-14 items-center justify-between gap-3 px-4 py-2 sm:px-5 ${won ? "bg-forest-50" : ""}`}>
                    <div className="min-w-0">
                      <p className={`truncate text-sm ${won ? "font-semibold text-forest-900" : "text-ink"}`}>
                        {isA ? p.nameA : p.nameB}<Dots n={strokes} />
                      </p>
                      <p className="text-xs text-muted">
                        Gross {g ?? "–"}{usesStrokes && <> · Net {n ?? "–"}</>}
                      </p>
                    </div>
                    {editable ? (
                      <Stepper value={g} par={r.h.par} disabled={false} onChange={(v) => save(r.h, side, v)} label={`${isA ? p.nameA : p.nameB}, hole ${r.h.courseHoleNumber}`} />
                    ) : (
                      <span className={`tabular inline-flex size-11 items-center justify-center rounded-full text-xl font-semibold ${won ? "bg-forest-900 text-white" : "text-forest-900"}`}>{g ?? "–"}</span>
                    )}
                  </div>
                );
              })}
            </li>
          );
        })}
      </ol>

      {/* Totals */}
      <div className="grid grid-cols-2 gap-3 text-sm">
        {(["team_a", "team_b"] as const).map((side) => {
          const isA = side === "team_a";
          const g = sum(rows.filter((r) => r.h.sequence <= 9).map((r) => (isA ? r.ga : r.gb)));
          const n = sum(rows.filter((r) => r.h.sequence <= 9).map((r) => (isA ? r.na : r.nb)));
          return (
            <div key={side} className="rounded-xl border border-line bg-white px-4 py-3">
              <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted">{isA ? p.nameA : p.nameB}</p>
              <p className="tabular mt-1 text-forest-900"><span className="text-2xl font-semibold">{g ?? "–"}</span> gross</p>
              {usesStrokes && <p className="tabular text-muted">{n ?? "–"} net</p>}
            </div>
          );
        })}
      </div>

      {/* Confirmation */}
      <div className="rounded-xl border border-line bg-white px-4 py-4 sm:px-5">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-forest-900">{final ? "Official result" : "Confirm the scorecard"}</h3>
        {final ? (
          <p className="mt-2 text-sm text-muted">This scorecard is final and counts in the standings.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-1.5 text-sm">
              {[{ name: p.nameA, done: p.confirmedA }, { name: p.nameB, done: p.confirmedB }].map((t) => (
                <li key={t.name} className="flex items-center gap-2">
                  {t.done ? <Check className="size-4 text-win" aria-hidden /> : <span className="size-4 rounded-full border border-line" aria-hidden />}
                  <span className={t.done ? "text-ink" : "text-muted"}>{t.name} {t.done ? "confirmed" : "has not confirmed"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">
              {missing > 0
                ? `${missing} hole${missing === 1 ? "" : "s"} still need${missing === 1 ? "s" : ""} a score. A card can only be confirmed when both teams have a score on every hole.`
                : suddenDeath
                  ? "A playoff match needs a winner. Add a sudden-death hole: it replays the nine from its first hole with the same strokes, until a team wins a hole."
                  : p.requireConfirmation
                  ? "Both teams confirm, then the result becomes official. Changing any score clears the confirmations."
                  : "One team confirming makes the result official."}
            </p>
            {open && suddenDeath && (p.canEditA || p.canEditB || p.isAdmin) && (
              <div className="mt-3">
                <ActionForm action={addPlayoffHole} hidden={{ match_id: p.matchId }} submitLabel="Add a sudden-death hole" variant="gold" />
              </div>
            )}
            {open && missing === 0 && !suddenDeath && (
              <div className="mt-3 flex flex-wrap gap-3">
                {p.viewerSide && !(p.viewerSide === "team_a" ? p.confirmedA : p.confirmedB) && (
                  <ActionForm action={confirmScorecard} hidden={{ match_id: p.matchId, side: p.viewerSide }} submitLabel={`Confirm for ${p.viewerSide === "team_a" ? p.nameA : p.nameB}`} variant="gold" />
                )}
                {p.isAdmin && <ActionForm action={finalizeMatch} hidden={{ match_id: p.matchId }} submitLabel="Finalize now (admin)" variant="secondary" confirm="Make this result official without waiting for both teams?" />}
              </div>
            )}
          </>
        )}
        {p.isAdmin && (final || p.status === "submitted") && (
          <details className="mt-4 rounded-lg border border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium text-forest-700">Correct a mistake (admin)</summary>
            <div className="border-t border-line px-3 py-3">
              <ActionForm action={reopenMatch} hidden={{ match_id: p.matchId }} submitLabel="Reopen match" variant="danger" typeToConfirm="REOPEN">
                <label className="block text-sm font-medium text-ink" htmlFor={`reason-${p.matchId}`}>Reason</label>
                <textarea id={`reason-${p.matchId}`} name="reason" required rows={2} placeholder="e.g. Hole 6 entered as 4; the card shows 5"
                  className="block w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm" />
                <p className="text-xs text-muted">The result is withdrawn until you finalize again. The reason, and every corrected score, is kept in the match history.</p>
              </ActionForm>
            </div>
          </details>
        )}
      </div>
      {pending && <p className="sr-only" role="status">Saving…</p>}
    </div>
  );
}

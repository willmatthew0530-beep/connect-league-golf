"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, Lock, Minus, Pencil, Plus } from "lucide-react";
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

/** − [Enter] + : pick the team's score for the hole, then tap Enter to lock it in. */
function ScoreEntry({ initial, disabled, onEnter, label }: { initial: number; disabled: boolean; onEnter: (v: number) => void; label: string }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" disabled={disabled || value <= 1} onClick={() => setValue((v) => Math.max(1, v - 1))}
        className="flex size-12 items-center justify-center rounded-full border border-line bg-white text-forest-900 active:bg-forest-50 disabled:opacity-40" aria-label={`${label}: one less`}>
        <Minus className="size-5" aria-hidden />
      </button>
      <button type="button" disabled={disabled} onClick={() => onEnter(value)}
        className="flex h-14 w-20 flex-col items-center justify-center rounded-xl bg-gold-500 text-forest-950 shadow-sm active:bg-gold-600 disabled:opacity-60" aria-label={`${label}: enter ${value}`}>
        <span className="tabular text-2xl font-bold leading-none" aria-live="polite">{value}</span>
        <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider">Enter</span>
      </button>
      <button type="button" disabled={disabled || value >= 15} onClick={() => setValue((v) => Math.min(15, v + 1))}
        className="flex size-12 items-center justify-center rounded-full border border-line bg-white text-forest-900 active:bg-forest-50 disabled:opacity-40" aria-label={`${label}: one more`}>
        <Plus className="size-5" aria-hidden />
      </button>
    </div>
  );
}

export function LiveScorecard(p: Props) {
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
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
    setEditing((e) => ({ ...e, [k]: false }));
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
  // A team that pressed End match can't change its scores (until a change by
  // the other team clears its confirmation, or an admin reopens the match).
  const lockedA = p.confirmedA && !p.isAdmin;
  const lockedB = p.confirmedB && !p.isAdmin;
  const canA = open && p.canEditA && !lockedA;
  const canB = open && p.canEditB && !lockedB;
  const mySide: Side | null = p.viewerSide;
  const mine = (r: (typeof rows)[number]) => (mySide === "team_a" ? r.ga : mySide === "team_b" ? r.gb : null);
  const currentSeq = mySide ? rows.find((r) => r.h.sequence <= total && mine(r) === null)?.h.sequence ?? null : null;
  const myMissing = mySide ? rows.filter((r) => r.h.sequence <= total && mine(r) === null).length : 0;
  const otherName = mySide === "team_a" ? p.nameB : p.nameA;
  const otherMissing = mySide ? rows.filter((r) => r.h.sequence <= total && (mySide === "team_a" ? r.gb : r.ga) === null) : [];
  const myConfirmed = mySide === "team_a" ? p.confirmedA : mySide === "team_b" ? p.confirmedB : false;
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
            <li key={r.h.sequence} className={`rounded-xl border bg-white ${currentSeq === r.h.sequence && open ? "border-gold-500 ring-2 ring-gold-500/30" : "border-line"}`}>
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
                const editable = isA ? canA : canB;
                const k = `${r.h.sequence}:${side}`;
                const entering = editable && (g === null || editing[k]);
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
                    {entering ? (
                      <ScoreEntry key={`${k}:${g ?? "new"}`} initial={g ?? r.h.par ?? 4} disabled={pending} onEnter={(v) => save(r.h, side, v)} label={`${isA ? p.nameA : p.nameB}, hole ${r.h.courseHoleNumber}`} />
                    ) : (
                      <span className="flex items-center gap-2">
                        {editable && g !== null && (
                          <button type="button" onClick={() => setEditing((e) => ({ ...e, [k]: true }))} className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-forest-700 hover:bg-forest-50" aria-label={`Edit ${isA ? p.nameA : p.nameB} score on hole ${r.h.courseHoleNumber}`}>
                            <Pencil className="size-3.5" aria-hidden />Edit
                          </button>
                        )}
                        <span className={`tabular inline-flex size-11 items-center justify-center rounded-full text-xl font-semibold ${won ? "bg-forest-900 text-white" : "text-forest-900"}`}>{g ?? "–"}</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </li>
          );
        })}
      </ol>

      {/* End match: under the last hole, unlocked once every hole has both scores. */}
      {!final && open && mySide && (
        <div className="rounded-2xl border border-line bg-white px-4 py-4 text-center sm:px-5">
          {myConfirmed ? (
            <>
              <p className="flex items-center justify-center gap-2 font-semibold text-forest-900"><Lock className="size-4" aria-hidden />You ended the match. Your scores are locked.</p>
              <p className="mt-1 text-sm text-muted">{(mySide === "team_a" ? p.confirmedB : p.confirmedA) ? "Both teams are done." : `Waiting for ${otherName} to end the match too. If they change a score, you'll be asked to end it again.`}</p>
            </>
          ) : suddenDeath ? (
            <>
              <p className="font-semibold text-forest-900">All square: sudden death</p>
              <p className="mt-1 text-sm text-muted">A playoff match needs a winner. Add a hole: it replays the nine from its first hole with the same strokes.</p>
              <div className="mt-3"><ActionForm action={addPlayoffHole} hidden={{ match_id: p.matchId }} submitLabel="Add a sudden-death hole" variant="gold" /></div>
            </>
          ) : (
            <>
              <ActionForm
                action={confirmScorecard}
                hidden={{ match_id: p.matchId, side: mySide }}
                submitLabel={missing === 0 ? "End match" : "End match 🔒"}
                variant={missing === 0 ? "gold" : "secondary"}
                confirm={missing === 0 ? "End the match? Your team's scores will be locked." : undefined}
                disabled={missing > 0}
                buttonClassName="min-h-14 w-full text-base"
                pendingLabel="Ending…"
              />
              <p className="mt-2 text-sm text-muted">
                {myMissing > 0
                  ? `Enter all ${total} holes to end the match (${myMissing} to go).`
                  : otherMissing.length > 0
                    ? `Waiting for ${otherName} to enter hole ${otherMissing[0].h.courseHoleNumber}.`
                    : p.requireConfirmation
                      ? `Once both teams end the match, the result is final and the standings update.`
                      : "Ending the match makes the result final."}
              </p>
            </>
          )}
        </div>
      )}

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
        <h3 className="text-sm font-semibold uppercase tracking-wider text-forest-900">{final ? "Official result" : "Match status"}</h3>
        {final ? (
          <p className="mt-2 text-sm text-muted">This scorecard is final and counts in the standings.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-1.5 text-sm">
              {[{ name: p.nameA, done: p.confirmedA }, { name: p.nameB, done: p.confirmedB }].map((t) => (
                <li key={t.name} className="flex items-center gap-2">
                  {t.done ? <Check className="size-4 text-win" aria-hidden /> : <span className="size-4 rounded-full border border-line" aria-hidden />}
                  <span className={t.done ? "text-ink" : "text-muted"}>{t.name} {t.done ? "ended the match" : "hasn't ended the match"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">
              {missing > 0
                ? `${missing} hole${missing === 1 ? "" : "s"} still need${missing === 1 ? "s" : ""} a score. The match can end once both teams have a score on every hole.`
                : suddenDeath
                  ? "A playoff match needs a winner. Add a sudden-death hole: it replays the nine from its first hole with the same strokes, until a team wins a hole."
                  : p.requireConfirmation
                  ? "Both teams press End match, then the result is official. Changing any score means both teams end it again."
                  : "One team ending the match makes the result official."}
            </p>
            {open && suddenDeath && !mySide && p.isAdmin && (
              <div className="mt-3">
                <ActionForm action={addPlayoffHole} hidden={{ match_id: p.matchId }} submitLabel="Add a sudden-death hole" variant="gold" />
              </div>
            )}
            {open && missing === 0 && !suddenDeath && (
              <div className="mt-3 flex flex-wrap gap-3">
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

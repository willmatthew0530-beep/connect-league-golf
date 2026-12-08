"use client";

import { useEffect, useRef, useState } from "react";

// Small SVG and HTML charts, drawn at the real pixel width of their box so
// text stays a readable size on phones and desktops alike.
//
// Colours: one validated categorical order (green, gold, slate), always in
// that order. Context series are grey. Text always uses the text colours,
// never a series colour. Every chart has a table view beside it.

export const SERIES = ["#1d7a52", "#c8941c", "#5b6bb5"] as const;
const CONTEXT = "#c3cac5";
const GRID = "#e2e5e0";
const INK = "#17201b";
const MUTED = "#5e6b63";

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    setWidth(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** "Show as table" disclosure under a chart. */
export function TableView({ children }: { children: React.ReactNode }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-forest-700 hover:text-forest-900">Show as table</summary>
      <div className="mt-1 overflow-x-auto">{children}</div>
    </details>
  );
}

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className={i.line ? "h-0.5 w-4 rounded-full" : "size-2.5 rounded-sm"} style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ x, width, children }: { x: number; width: number; children: React.ReactNode }) {
  const left = Math.min(Math.max(x + 12, 0), Math.max(0, width - 180));
  return (
    <div className="pointer-events-none absolute top-1 z-10 w-[170px] rounded-md border border-line bg-white px-2.5 py-2 text-xs text-ink shadow-md" style={{ left }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Standings progression (bump chart)
// ---------------------------------------------------------------------------

export function BumpChart({
  rounds, teams, highlight, ariaLabel,
}: {
  rounds: number[];
  teams: { teamId: string; name: string; ranks: number[] }[];
  /** Up to three team ids drawn in colour, in this order. */
  highlight: string[];
  ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = teams.length;
  const labelW = width < 480 ? 96 : 140;
  const m = { top: 14, right: labelW, bottom: 28, left: 30 };
  const rowH = width < 480 ? 26 : 30;
  const height = m.top + m.bottom + Math.max(1, n - 1) * rowH;
  const plotW = Math.max(40, width - m.left - m.right);
  const x = (i: number) => m.left + (rounds.length === 1 ? plotW / 2 : (i / (rounds.length - 1)) * plotW);
  const y = (rank: number) => m.top + (rank - 1) * rowH;
  const colorOf = (id: string) => {
    const i = highlight.indexOf(id);
    return i >= 0 && i < SERIES.length ? SERIES[i] : null;
  };
  const ordered = [...teams].sort((a, b) => Number(colorOf(a.teamId) !== null) - Number(colorOf(b.teamId) !== null));
  const last = rounds.length - 1;

  function move(e: React.PointerEvent<SVGRectElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left + m.left;
    let best = 0;
    rounds.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    setHover(best);
  }

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block select-none">
          {Array.from({ length: n }, (_, i) => (
            <g key={i}>
              <line x1={m.left} x2={m.left + plotW} y1={y(i + 1)} y2={y(i + 1)} stroke={GRID} strokeWidth={1} />
              <text x={m.left - 10} y={y(i + 1)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED}>{i + 1}</text>
            </g>
          ))}
          {rounds.map((r, i) => (
            <text key={r} x={x(i)} y={height - 8} textAnchor="middle" fontSize={11} fill={MUTED}>
              {rounds.length > 8 && i % 2 === 1 && i !== last ? "" : `R${r}`}
            </text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.top - 8} y2={height - m.bottom + 6} stroke={MUTED} strokeWidth={1} />}
          {ordered.map((t) => {
            const c = colorOf(t.teamId);
            const d = t.ranks.map((rk, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(rk)}`).join(" ");
            return (
              <g key={t.teamId}>
                <path d={d} fill="none" stroke={c ?? CONTEXT} strokeWidth={c ? 2.5 : 1.5} strokeLinejoin="round" strokeLinecap="round" />
                {(c || rounds.length === 1) &&
                  t.ranks.map((rk, i) => (
                    <circle key={i} cx={x(i)} cy={y(rk)} r={c ? 4 : 3} fill={c ?? CONTEXT} stroke="#fff" strokeWidth={2} />
                  ))}
                <circle cx={x(last)} cy={y(t.ranks[last])} r={4} fill={c ?? CONTEXT} stroke="#fff" strokeWidth={2} />
                <text x={x(last) + 10} y={y(t.ranks[last])} dy="0.32em" fontSize={12} fontWeight={c ? 600 : 400} fill={c ? INK : MUTED}>
                  {t.name.length > (width < 480 ? 11 : 18) ? `${t.name.slice(0, width < 480 ? 10 : 17)}…` : t.name}
                </text>
              </g>
            );
          })}
          <rect x={m.left - 12} y={0} width={plotW + 24} height={height - m.bottom + 8} fill="transparent" onPointerMove={move} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {hover !== null && (
        <Tooltip x={x(hover)} width={width}>
          <p className="mb-1 font-semibold">After round {rounds[hover]}</p>
          <ol className="space-y-0.5">
            {[...teams].sort((a, b) => a.ranks[hover] - b.ranks[hover] || a.name.localeCompare(b.name)).map((t) => (
              <li key={t.teamId} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: colorOf(t.teamId) ?? CONTEXT }} />
                  <span className="truncate">{t.name}</span>
                </span>
                <span className="tabular text-muted">{t.ranks[hover]}</span>
              </li>
            ))}
          </ol>
        </Tooltip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Handicap progression (step line: an index holds until the next revision)
// ---------------------------------------------------------------------------

const day = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const shortDate = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "short", day: "numeric" }).format(t);

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = Math.max(max - min, 1);
  const raw = span / count;
  const step = [0.5, 1, 2, 5, 10].find((s) => s >= raw) ?? 10;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 10) / 10);
  return out;
}

export function StepLineChart({
  series, period, ariaLabel,
}: {
  series: { name: string; points: { date: string; index: number }[] }[];
  period: { start: string; end: string };
  ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return null;
  const t0 = Math.min(day(period.start), ...all.map((p) => day(p.date)));
  const t1 = Math.max(day(period.end), ...all.map((p) => day(p.date)));
  const ticks = niceTicks(Math.min(...all.map((p) => p.index)) - 0.5, Math.max(...all.map((p) => p.index)) + 0.5);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const m = { top: 12, right: width < 480 ? 44 : 56, bottom: 26, left: 36 };
  const height = 200;
  const plotW = Math.max(40, width - m.left - m.right);
  const plotH = height - m.top - m.bottom;
  const x = (t: number) => m.left + ((t - t0) / Math.max(1, t1 - t0)) * plotW;
  const y = (v: number) => m.top + (1 - (v - yMin) / Math.max(0.1, yMax - yMin)) * plotH;
  const valueAt = (pts: { date: string; index: number }[], t: number) => {
    let v: number | null = null;
    for (const p of pts) if (day(p.date) <= t) v = p.index;
    return v;
  };
  const xTicks = [t0, t0 + (t1 - t0) / 2, t1];

  function move(e: React.PointerEvent<SVGRectElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setHover(t0 + Math.min(1, Math.max(0, px / plotW)) * (t1 - t0));
  }

  return (
    <div ref={ref} className="relative">
      {series.length > 1 && <Legend items={series.map((s, i) => ({ label: s.name, color: SERIES[i], line: true }))} />}
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block select-none">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={m.left} x2={m.left + plotW} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
              <text x={m.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED}>{v}</text>
            </g>
          ))}
          {xTicks.map((t, i) => (
            <text key={i} x={x(t)} y={height - 6} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fontSize={11} fill={MUTED}>{shortDate(t)}</text>
          ))}
          {series.map((s, si) => {
            const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
            let d = "";
            pts.forEach((p, i) => {
              const px = x(day(p.date));
              d += i === 0 ? `M${px},${y(p.index)}` : `H${px}V${y(p.index)}`;
            });
            d += `H${x(t1)}`;
            const lastP = pts[pts.length - 1];
            return (
              <g key={s.name}>
                <path d={d} fill="none" stroke={SERIES[si]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {pts.map((p) => <circle key={p.date} cx={x(day(p.date))} cy={y(p.index)} r={4} fill={SERIES[si]} stroke="#fff" strokeWidth={2} />)}
                <text x={x(t1) + 6} y={y(lastP.index)} dy="0.32em" fontSize={12} fontWeight={600} fill={INK}>{lastP.index.toFixed(1)}</text>
              </g>
            );
          })}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + plotH} stroke={MUTED} strokeWidth={1} />}
          <rect x={m.left} y={m.top} width={plotW} height={plotH} fill="transparent" onPointerMove={move} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {hover !== null && (
        <Tooltip x={x(hover)} width={width}>
          <p className="mb-1 font-semibold">{shortDate(hover)}</p>
          {series.map((s, i) => {
            const v = valueAt([...s.points].sort((a, b) => a.date.localeCompare(b.date)), hover);
            return (
              <p key={s.name} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="h-0.5 w-3 shrink-0" style={{ background: SERIES[i] }} /><span className="truncate">{s.name}</span></span>
                <span className="tabular">{v === null ? "–" : v.toFixed(1)}</span>
              </p>
            );
          })}
        </Tooltip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Horizontal bars (HTML, so labels never clip)
// ---------------------------------------------------------------------------

export function BarList({
  rows, domain, highlightKey, valueLabel,
}: {
  rows: { key: string; label: string; value: number; display: string; note?: string }[];
  /** [min, max] of the axis; bars grow from min. */
  domain: [number, number];
  highlightKey?: string | null;
  valueLabel: string;
}) {
  const [lo, hi] = domain;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => {
        const pct = Math.max(2, ((r.value - lo) / Math.max(1e-9, hi - lo)) * 100);
        const mine = r.key === highlightKey;
        return (
          <li key={r.key} className={`grid grid-cols-[minmax(0,8.5rem)_1fr] items-center gap-3 rounded px-1 py-0.5 sm:grid-cols-[minmax(0,11rem)_1fr] ${mine ? "bg-gold-100" : ""}`} title={`${r.label}: ${r.display} ${valueLabel}${r.note ? ` (${r.note})` : ""}`}>
            <span className={`truncate text-sm ${mine ? "font-semibold text-ink" : "text-ink"}`}>{r.label}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block h-4 rounded-r-[4px]" style={{ width: `${Math.min(100, pct)}%`, background: SERIES[0] }} />
              </span>
              <span className="tabular w-10 shrink-0 text-xs font-medium text-ink">{r.display}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Wins, ties and losses per team as stacked bars on one count axis. */
export function ResultBars({ rows, highlightKey }: { rows: { key: string; label: string; wins: number; ties: number; losses: number }[]; highlightKey?: string | null }) {
  const max = Math.max(1, ...rows.map((r) => r.wins + r.ties + r.losses));
  const parts = [
    { k: "wins" as const, label: "Wins", color: SERIES[0] },
    { k: "ties" as const, label: "Ties", color: SERIES[1] },
    { k: "losses" as const, label: "Losses", color: SERIES[2] },
  ];
  return (
    <div>
      <Legend items={parts.map((p) => ({ label: p.label, color: p.color }))} />
      <ul className="space-y-1.5">
        {rows.map((r) => {
          const total = r.wins + r.ties + r.losses;
          const mine = r.key === highlightKey;
          return (
            <li key={r.key} className={`grid grid-cols-[minmax(0,8.5rem)_1fr] items-center gap-3 rounded px-1 py-0.5 sm:grid-cols-[minmax(0,11rem)_1fr] ${mine ? "bg-gold-100" : ""}`}>
              <span className={`truncate text-sm text-ink ${mine ? "font-semibold" : ""}`}>{r.label}</span>
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1">
                <span className="flex h-4 gap-[2px]" style={{ width: `${(total / max) * 100}%` }}>
                  {parts.map((p, i) =>
                    r[p.k] > 0 ? (
                      <span
                        key={p.k}
                        title={`${r.label}: ${r[p.k]} ${p.label.toLowerCase()}`}
                        className={i === parts.length - 1 || parts.slice(i + 1).every((q) => r[q.k] === 0) ? "rounded-r-[4px]" : ""}
                        style={{ flexGrow: r[p.k], background: p.color }}
                      />
                    ) : null,
                  )}
                </span>
                </span>
                <span className="tabular w-10 shrink-0 text-xs font-medium text-ink">{r.wins}-{r.losses}-{r.ties}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

import Link from "next/link";
import { BarChart3, Info, LineChart, Medal, Trophy, User, Users } from "lucide-react";
import { BarList, BumpChart, ResultBars, StepLineChart, TableView } from "@/components/charts";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getStatistics, getViewer } from "@/lib/data/league";
import { formatMatchDate, formatNumber, playerName } from "@/lib/league/dashboard";
import type { Leaderboard } from "@/lib/league/leaderboards";
import type { StatisticsView } from "@/lib/league/types";
import { StatsFilters } from "./stats-filters";

export const metadata = { title: "Statistics" };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

const BASIS: Record<Leaderboard["basis"], string> = {
  individual: "Individual scores",
  team_scramble: "Team scramble results",
  handicap: "Handicap index",
};

function boardValue(b: Leaderboard, v: number) {
  if (b.key === "match_record") return `${formatNumber(Math.round(v * 10) / 10)}%`;
  if (b.key === "most_improved") return `−${v.toFixed(1)}`;
  if (b.key === "low_handicap") return v.toFixed(1);
  return formatNumber(v);
}

function boardCount(b: Leaderboard, count: number) {
  if (b.basis === "team_scramble") return `${count} ${count === 1 ? "match" : "matches"}`;
  if (b.basis === "handicap") return b.key === "most_improved" ? `${count} ${count === 1 ? "revision" : "revisions"}` : null;
  return `${count} ${count === 1 ? "round" : "rounds"}`;
}

function LeaderboardCard({ board, names, focus }: { board: Leaderboard; names: Record<string, string>; focus: string[] }) {
  const top = board.entries.slice(0, 5);
  const rest = board.entries.slice(5);
  const row = (e: Leaderboard["entries"][number]) => (
    <li key={e.playerId} className={`flex items-center justify-between gap-3 px-4 py-2 text-sm sm:px-5 ${focus.includes(e.playerId) ? "bg-gold-100" : ""}`}>
      <span className="flex min-w-0 items-center gap-2.5">
        <span className={`tabular inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${e.rank === 1 ? "bg-gold-500 text-forest-950" : "text-muted"}`}>{e.rank}</span>
        <Link href={`/players/${e.playerId}`} className="truncate py-2.5 font-medium text-ink hover:text-forest-700">{names[e.playerId] ?? "Player"}</Link>
      </span>
      <span className="flex shrink-0 items-baseline gap-2">
        {boardCount(board, e.count) && <span className="text-xs text-muted">{boardCount(board, e.count)}</span>}
        <span className="tabular font-semibold text-forest-900">{boardValue(board, e.value)}</span>
      </span>
    </li>
  );
  return (
    <Card className="flex flex-col">
      <div className="border-b border-line px-4 py-3 sm:px-5">
        <h3 className="text-sm font-semibold text-forest-900">{board.title}</h3>
        <p className="mt-0.5 text-xs text-muted">
          {BASIS[board.basis]}
          {board.minimum && board.minimum > 1 ? ` · minimum ${board.minimum} ${board.basis === "team_scramble" ? "matches" : "rounds"}` : ""}
        </p>
      </div>
      {top.length ? (
        <>
          <ol className="divide-y divide-line">{top.map(row)}</ol>
          {rest.length > 0 && (
            <details className="border-t border-line">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 text-xs font-medium text-forest-700 sm:px-5">Show all {board.entries.length}</summary>
              <ol className="divide-y divide-line border-t border-line">{rest.map(row)}</ol>
            </details>
          )}
        </>
      ) : (
        <p className="px-4 py-6 text-center text-sm text-muted sm:px-5">{board.emptyNote}</p>
      )}
    </Card>
  );
}

function Section({ title, icon, note, children }: { title: string; icon: React.ReactNode; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900">
        <span className="text-gold-500">{icon}</span>{title}
      </h2>
      {note && <p className="mt-1 max-w-prose text-sm text-muted">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Num({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wider text-muted">{label}</dt>
      <dd className="tabular text-lg font-semibold text-forest-900">{value}</dd>
      {hint && <dd className="text-[11px] text-muted">{hint}</dd>}
    </div>
  );
}

function FocusCard({ focus, series, period }: { focus: NonNullable<StatisticsView["focus"]>; series: StatisticsView["handicapSeries"]; period: StatisticsView["period"] }) {
  const withIndex = series.filter((s) => s.points.length > 0);
  return (
    <Card>
      <CardHeader title={focus.title} icon={focus.players.length > 1 ? <Users className="size-4" /> : <User className="size-4" />} />
      <div className="grid gap-6 px-4 py-4 sm:px-5 lg:grid-cols-2">
        <div className="space-y-5">
          {focus.team && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-forest-900">Team scramble results</p>
              <dl className="mt-2 grid grid-cols-3 gap-3">
                <Num label="Record" value={`${focus.team.wins}-${focus.team.losses}-${focus.team.ties}`} hint="W-L-T" />
                <Num label="Team avg" value={focus.team.averageScore === null ? "–" : formatNumber(focus.team.averageScore)} hint="scramble gross" />
                <Num label="Team low" value={focus.team.lowestScore ?? "–"} hint="scramble gross" />
              </dl>
            </div>
          )}
          {focus.players.map((p) => (
            <div key={p.playerId} className="rounded-lg border border-line p-3">
              <Link href={`/players/${p.playerId}`} className="py-2.5 font-medium text-ink hover:text-forest-700">{p.name}</Link>
              {!focus.team && (
                <>
                  <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Team scramble results</p>
                  <dl className="mt-1 grid grid-cols-3 gap-3">
                    <Num label="Record" value={`${p.team.wins}-${p.team.losses}-${p.team.ties}`} hint="W-L-T" />
                    <Num label="Team avg" value={p.team.averageScore === null ? "–" : formatNumber(p.team.averageScore)} hint="scramble gross" />
                    <Num label="Matches" value={p.team.matchesPlayed} />
                  </dl>
                </>
              )}
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Individual scoring</p>
              {p.individual.rounds ? (
                <dl className="mt-1 grid grid-cols-3 gap-3">
                  <Num label="Avg gross" value={formatNumber(p.individual.averageGross as number)} hint={`${p.individual.rounds} ${p.individual.rounds === 1 ? "round" : "rounds"}`} />
                  <Num label="Avg net" value={p.individual.averageNet === null ? "–" : formatNumber(p.individual.averageNet)} hint={p.individual.netRounds ? `${p.individual.netRounds} ${p.individual.netRounds === 1 ? "round" : "rounds"}` : "no handicap"} />
                  <Num label="Low" value={p.individual.lowGross ?? "–"} hint="9-hole gross" />
                  <Num label="Birdies" value={p.individual.holeByHoleRounds ? p.individual.birdies : "–"} />
                  <Num label="Pars" value={p.individual.holeByHoleRounds ? p.individual.pars : "–"} />
                  <Num label="By hole" value={p.individual.holeByHoleRounds} hint="rounds" />
                </dl>
              ) : (
                <p className="mt-1 text-sm text-muted">No individual scores entered for this filter.</p>
              )}
            </div>
          ))}
        </div>
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-forest-900"><LineChart className="size-4 text-gold-500" />Handicap index</p>
          {withIndex.length ? (
            <>
              <StepLineChart series={withIndex} period={period} ariaLabel={`Handicap index over time for ${withIndex.map((s) => s.name).join(" and ")}`} />
              <TableView>
                <table className="tabular w-full text-sm">
                  <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-1.5 font-semibold">Player</th><th className="py-1.5 font-semibold">Effective</th><th className="py-1.5 text-right font-semibold">Index</th></tr></thead>
                  <tbody>
                    {withIndex.flatMap((s) => s.points.map((pt) => (
                      <tr key={`${s.playerId}${pt.date}`} className="border-b border-line last:border-0"><td className="py-1.5">{s.name}</td><td className="py-1.5">{formatMatchDate(pt.date, { year: true })}</td><td className="py-1.5 text-right">{pt.index.toFixed(1)}</td></tr>
                    )))}
                  </tbody>
                </table>
              </TableView>
            </>
          ) : (
            <p className="text-sm text-muted">No handicap index recorded for this period.</p>
          )}
        </div>
      </div>
    </Card>
  );
}

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const sp = await searchParams;
  const [viewer, s] = await Promise.all([
    getViewer(),
    getStatistics({ season: str(sp.season), player: str(sp.player), team: str(sp.team), course: str(sp.course) }),
  ]);

  if (!s.seasons.length) {
    return (
      <>
        <PageHeader title="Statistics" />
        <Card><EmptyState icon={<BarChart3 className="size-5" />} title="No season yet">Statistics appear once matches are played.</EmptyState></Card>
      </>
    );
  }

  const focusIds = s.focus?.players.map((p) => p.playerId) ?? [];
  const highlightTeam = s.scope.teamId ?? (viewer?.playerId ? s.options.teams.find((t) => t.playerIds.includes(viewer.playerId as string))?.id ?? null : null);
  const played = s.teamResults.filter((t) => t.line.matchesPlayed > 0);
  const scored = played.filter((t) => t.line.averageScore !== null).sort((a, b) => (a.line.averageScore as number) - (b.line.averageScore as number));
  const byPct = [...played].sort((a, b) => (b.winPct as number) - (a.winPct as number) || a.name.localeCompare(b.name));
  const avgBoard = s.individualBoards.find((b) => b.key === "avg_gross");
  const courseName = s.options.courses.find((c) => c.id === s.scope.courseId)?.name;
  const scopeLabel = `${s.season ? s.season.name : "All seasons"}${courseName ? ` · ${courseName}` : ""}`;
  const min = (xs: number[]) => Math.floor(Math.min(...xs)) - 1;
  const max = (xs: number[]) => Math.ceil(Math.max(...xs));

  return (
    <>
      <PageHeader eyebrow={scopeLabel} title="Statistics" description="Worked out automatically from confirmed matches, entered individual scores and handicap records." />

      <StatsFiltersBlock s={s} />

      <div className="mt-4 flex gap-3 rounded-lg border border-line bg-white px-4 py-3 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-forest-700" aria-hidden />
        <p>
          <span className="font-medium text-ink">Team results and individual scores are kept separate.</span> Matches are 2-player scrambles, so match results and team scores belong to the team and are shared by both partners. Individual scoring (averages, low round, birdies, pars) uses only individual rounds entered for a player.
        </p>
      </div>

      {s.focus && <div className="mt-6"><FocusCard focus={s.focus} series={s.handicapSeries} period={s.period} /></div>}

      <Section title="Team results" icon={<Trophy className="size-4" />} note={`2-player scramble matches${courseName ? ` at ${courseName}` : ""}, regular season and playoffs.`}>
        {played.length ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Team performance" />
              <div className="px-4 py-4 sm:px-5">
                <ResultBars rows={played.map((t) => ({ key: t.teamId, label: t.name, wins: t.line.wins, ties: t.line.ties, losses: t.line.losses })).sort((a, b) => b.wins - a.wins || a.losses - b.losses)} highlightKey={highlightTeam} />
                <TableView>
                  <table className="tabular w-full text-sm">
                    <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-1.5 font-semibold">Team</th><th className="text-center font-semibold">MP</th><th className="text-center font-semibold">W</th><th className="text-center font-semibold">L</th><th className="text-center font-semibold">T</th><th className="text-right font-semibold">Win %</th></tr></thead>
                    <tbody>{byPct.map((t) => <tr key={t.teamId} className="border-b border-line last:border-0"><td className="py-1.5">{t.name}</td><td className="text-center">{t.line.matchesPlayed}</td><td className="text-center">{t.line.wins}</td><td className="text-center">{t.line.losses}</td><td className="text-center">{t.line.ties}</td><td className="text-right">{formatNumber(Math.round((t.winPct as number) * 10) / 10)}%</td></tr>)}</tbody>
                  </table>
                </TableView>
              </div>
            </Card>
            <Card>
              <CardHeader title="Match win percentage" />
              <div className="px-4 py-4 sm:px-5">
                <p className="mb-3 text-xs text-muted">A tie counts as half a win.</p>
                <BarList rows={byPct.map((t) => ({ key: t.teamId, label: t.name, value: t.winPct as number, display: `${Math.round(t.winPct as number)}%` }))} domain={[0, 100]} highlightKey={highlightTeam} valueLabel="win percentage" />
              </div>
            </Card>
            <Card>
              <CardHeader title="Team scramble scoring average" />
              <div className="px-4 py-4 sm:px-5">
                <p className="mb-3 text-xs text-muted">Average 9-hole team gross from complete scramble cards. Lower is better. This is a team score, not either player&apos;s own score.</p>
                {scored.length ? (
                  <>
                    <BarList rows={scored.map((t) => ({ key: t.teamId, label: t.name, value: t.line.averageScore as number, display: formatNumber(t.line.averageScore as number), note: `${t.line.scoredRounds} cards` }))} domain={[min(scored.map((t) => t.line.averageScore as number)), max(scored.map((t) => t.line.averageScore as number))]} highlightKey={highlightTeam} valueLabel="average" />
                    <p className="mt-2 text-[11px] text-muted">Bars start at {min(scored.map((t) => t.line.averageScore as number))} to show the differences.</p>
                    <TableView>
                      <table className="tabular w-full text-sm">
                        <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-1.5 font-semibold">Team</th><th className="text-center font-semibold">Cards</th><th className="text-center font-semibold">Average</th><th className="text-right font-semibold">Low</th></tr></thead>
                        <tbody>{scored.map((t) => <tr key={t.teamId} className="border-b border-line last:border-0"><td className="py-1.5">{t.name}</td><td className="text-center">{t.line.scoredRounds}</td><td className="text-center">{formatNumber(t.line.averageScore as number)}</td><td className="text-right">{t.line.lowestScore}</td></tr>)}</tbody>
                      </table>
                    </TableView>
                  </>
                ) : <p className="text-sm text-muted">No complete scorecards yet.</p>}
              </div>
            </Card>
            {s.progression && (
              <Card>
                <CardHeader title="Standings by round" />
                <div className="px-4 py-4 sm:px-5">
                  <p className="mb-3 text-xs text-muted">Regular-season position after each round (all courses).</p>
                  <BumpChart
                    rounds={s.progression.rounds}
                    teams={s.progression.teams}
                    highlight={highlightTeam ? [highlightTeam] : [s.progression.teams.slice().sort((a, b) => (a.ranks.at(-1) as number) - (b.ranks.at(-1) as number))[0].teamId]}
                    ariaLabel="Standings position by round"
                  />
                  <TableView>
                    <table className="tabular w-full text-sm">
                      <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-1.5 font-semibold">Team</th>{s.progression.rounds.map((r) => <th key={r} className="text-center font-semibold">R{r}</th>)}</tr></thead>
                      <tbody>{s.progression.teams.map((t) => <tr key={t.teamId} className="border-b border-line last:border-0"><td className="py-1.5">{t.name}</td>{t.ranks.map((rk, i) => <td key={i} className="text-center">{rk}</td>)}</tr>)}</tbody>
                    </table>
                  </TableView>
                </div>
              </Card>
            )}
          </div>
        ) : (
          <Card><EmptyState icon={<Trophy className="size-5" />} title="No final matches for this filter">Team results appear once matches are confirmed.</EmptyState></Card>
        )}
      </Section>

      <Section title="Individual leaderboards" icon={<Medal className="size-4" />} note="Scoring boards use only individual rounds. Match boards credit both partners with their team's scramble results.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...s.individualBoards, ...s.matchBoards, ...s.handicapBoards].map((b) => (
            <LeaderboardCard key={b.key} board={b} names={s.playerNames} focus={focusIds} />
          ))}
        </div>
      </Section>

      {avgBoard && avgBoard.entries.length > 0 && (
        <Section title="Individual scoring averages" icon={<BarChart3 className="size-4" />} note="Average 9-hole gross from individual rounds. Lower is better.">
          <Card className="px-4 py-4 sm:px-5">
            <BarList
              rows={avgBoard.entries.map((e) => ({ key: e.playerId, label: s.playerNames[e.playerId] ?? "Player", value: e.value, display: formatNumber(e.value), note: `${e.count} rounds` }))}
              domain={[min(avgBoard.entries.map((e) => e.value)), max(avgBoard.entries.map((e) => e.value))]}
              highlightKey={focusIds[0] ?? null}
              valueLabel="average"
            />
            <p className="mt-2 text-[11px] text-muted">Bars start at {min(avgBoard.entries.map((e) => e.value))} to show the differences.</p>
          </Card>
        </Section>
      )}

      <Section title={s.focus ? "Individual rounds" : "Latest individual rounds"} icon={<User className="size-4" />}>
        <Card>
          {s.rounds.length ? (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                    <th className="py-2 pl-4 pr-2 font-semibold sm:pl-5">Date</th>
                    <th className="px-2 py-2 font-semibold">Player</th>
                    <th className="px-2 py-2 font-semibold">Course</th>
                    <th className="px-2 py-2 text-center font-semibold">Gross</th>
                    <th className="px-2 py-2 text-center font-semibold" title="9-hole course handicap">CH</th>
                    <th className="py-2 pl-2 pr-4 text-right font-semibold sm:pr-5">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rounds.map((r) => (
                    <tr key={r.id} className="border-b border-line last:border-0">
                      <td className="py-2 pl-4 pr-2 sm:pl-5">{formatMatchDate(r.date)}</td>
                      <td className="px-2 py-2"><Link href={`/players/${r.playerId}`} className="hover:text-forest-700">{r.playerName}</Link></td>
                      <td className="px-2 py-2 text-muted">{r.courseName} · {r.startHole === 1 ? "Front 9" : r.startHole === 10 ? "Back 9" : `From hole ${r.startHole}`}</td>
                      <td className="px-2 py-2 text-center font-medium">{r.gross}</td>
                      <td className="px-2 py-2 text-center text-muted">{r.courseHandicap ?? "–"}</td>
                      <td className="py-2 pl-2 pr-4 text-right sm:pr-5">{r.net ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<User className="size-5" />} title="No individual scores yet">
              Individual scoring statistics appear once the commissioner enters players&apos; own 9-hole scores. Scramble scores are never counted as individual scores.
            </EmptyState>
          )}
        </Card>
      </Section>
    </>
  );
}


function StatsFiltersBlock({ s }: { s: StatisticsView }) {
  return (
    <StatsFilters
      season={s.scope.seasonId ?? "all"}
      player={s.scope.playerId ?? ""}
      team={s.scope.teamId ?? ""}
      course={s.scope.courseId ?? ""}
      seasons={[...s.seasons.map((x) => ({ value: x.id, label: x.name })), { value: "all", label: "All seasons" }]}
      players={s.options.players.map((p) => ({ value: p.id, label: playerName(p) }))}
      teams={s.options.teams.map((t) => ({ value: t.id, label: t.name }))}
      courses={s.options.courses.map((c) => ({ value: c.id, label: c.name }))}
    />
  );
}

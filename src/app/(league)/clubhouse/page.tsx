import Link from "next/link";
import { ChevronRight, Flag, Megaphone, Newspaper, Pencil, Pin } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { HighlightCard, LikeButton, PostTeam } from "@/components/clubhouse-feed";
import { PhotoUploadForm } from "@/components/photo-upload";
import { Avatar, Card, EmptyState, PageHeader } from "@/components/ui";
import { getCurrentSeason, getSeasonData, getViewer } from "@/lib/data/league";
import { getWeekRecap } from "@/lib/data/recap";
import { getAnnouncements, getLeaguePhotos } from "@/lib/data/social";
import { deleteAnnouncement, postAnnouncement, removeLeaguePhoto, shareLeaguePhoto, toggleLike } from "@/lib/social-actions";

export const metadata = { title: "Clubhouse" };

const TZ = "America/Toronto";

function posted(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: TZ });
}

function when(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins >= 0 && mins < 60) return mins <= 1 ? "just now" : `${mins}m ago`;
  if (mins >= 60 && mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  return new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: TZ });
}

const split = (name: string) => { const [firstName = "", ...rest] = name.split(" "); return { firstName, lastName: rest.join(" ") }; };

function AnnouncementFields({ d }: { d?: { title: string; body: string; pinned: boolean } }) {
  return (
    <>
      <Field label="Title" name="title" defaultValue={d?.title} required />
      <div>
        <label className="mb-1 block text-sm font-medium text-ink" htmlFor={`body-${d?.title ?? "new"}`}>Message</label>
        <textarea id={`body-${d?.title ?? "new"}`} name="body" defaultValue={d?.body} required rows={5} maxLength={4000} className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm" />
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="pinned" defaultChecked={d?.pinned} className="size-4 accent-forest-700" />Pin to the top</label>
    </>
  );
}

export default async function ClubhousePage({ searchParams }: PageProps<"/clubhouse">) {
  const sp = await searchParams;
  const teamFilter = typeof sp.team === "string" ? sp.team : null;
  const [viewer, announcements, recap, posts, season] = await Promise.all([getViewer(), getAnnouncements(30), getWeekRecap(), getLeaguePhotos(null, 60), getCurrentSeason()]);
  const data = season ? await getSeasonData(season.id) : null;
  const isAdmin = Boolean(viewer?.isAdmin);
  const r = recap?.recap;
  const teams = data?.teams ?? [];
  const myTeam = viewer?.playerId ? teams.find((t) => t.players.some((p) => p.id === viewer.playerId)) : undefined;
  const myMatches = myTeam
    ? (data?.matches ?? [])
        .filter((m) => (m.teamA.id === myTeam.id || m.teamB.id === myTeam.id) && m.status !== "scheduled" && m.status !== "postponed" && m.status !== "cancelled")
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 8)
    : [];
  const shown = teamFilter ? posts.filter((p) => p.teamName === teamFilter) : posts;
  const pinned = announcements.filter((a) => a.pinned);
  const older = announcements.filter((a) => !a.pinned);
  const me = viewer ? posts.find((p) => p.playerId && p.playerId === viewer.playerId) : undefined;

  return (
    <>
      <PageHeader title="Clubhouse" description="Photos, highlights and trash talk from the league. Only league members can see it." />
      <div className="mx-auto max-w-xl space-y-4">
        {/* Commissioner news, kept short so the feed comes first. */}
        {pinned.map((a) => (
          <Card key={a.id} className="border-gold-500/60">
            <article id={`a-${a.id}`} className="px-4 py-3 sm:px-5">
              <p className="flex items-center gap-2 text-xs text-muted">
                <span className="inline-flex items-center gap-1 rounded-full bg-gold-100 px-2 py-0.5 font-semibold uppercase tracking-wide text-gold-600"><Pin className="size-3" aria-hidden />Commissioner</span>
                {posted(a.at)}{a.edited ? " · edited" : ""}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-forest-900">{a.title}</h2>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">{a.body}</p>
              {isAdmin && <AdminEdit a={a} />}
            </article>
          </Card>
        ))}

        {(older.length > 0 || isAdmin || (recap && r)) && (
          <Card>
            {recap && r && (
              <Link href={`/clubhouse/recap?season=${recap.season.id}&week=${r.week}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-surface sm:px-5">
                <Newspaper className="size-4 shrink-0 text-gold-500" aria-hidden />
                <span className="min-w-0 flex-1 text-sm"><span className="font-semibold text-forest-900">{recap.label} recap</span>{r.biggest && <span className="block truncate text-muted">{r.biggest.headline}</span>}</span>
                <ChevronRight className="size-4 text-muted" aria-hidden />
              </Link>
            )}
            {older.length > 0 && (
              <details className="border-t border-line first:border-t-0">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 text-sm font-semibold text-forest-900 sm:px-5"><Megaphone className="size-4 text-gold-500" aria-hidden />League news ({older.length})<ChevronRight className="ml-auto size-4 text-muted" aria-hidden /></summary>
                <ul className="divide-y divide-line border-t border-line">
                  {older.map((a) => (
                    <li key={a.id} id={`a-${a.id}`} className="px-4 py-3 sm:px-5">
                      <p className="text-xs text-muted">{posted(a.at)} · {a.author}{a.edited ? " · edited" : ""}</p>
                      <h3 className="font-semibold text-forest-900">{a.title}</h3>
                      <p className="mt-1 whitespace-pre-line text-sm text-ink">{a.body}</p>
                      {isAdmin && <AdminEdit a={a} />}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {isAdmin && (
              <details className="border-t border-line first:border-t-0">
                <summary className="flex min-h-12 cursor-pointer list-none items-center px-4 text-sm font-semibold text-forest-700 sm:px-5">Post an announcement</summary>
                <div className="border-t border-line px-4 py-4 sm:px-5">
                  <ActionForm action={postAnnouncement} submitLabel="Post and notify members" resetOnSuccess>
                    <AnnouncementFields />
                  </ActionForm>
                </div>
              </details>
            )}
          </Card>
        )}

        {/* Composer */}
        {viewer && (
          <Card>
            <details className="group" open={posts.length === 0}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 sm:px-5">
                <Avatar name={split(me?.uploader ?? viewer.name)} url={me?.uploaderPhoto} size="sm" />
                <span className="flex-1 rounded-full border border-line bg-surface px-4 py-2 text-sm text-muted">Share a photo or a highlight…</span>
              </summary>
              <div className="border-t border-line px-4 py-4 sm:px-5">
                <PhotoUploadForm action={shareLeaguePhoto} submitLabel="Post" optional chooseLabel="Add a photo (optional)">
                  <div>
                    <label htmlFor="post-caption" className="mb-1 block text-sm font-medium text-ink">What happened?</label>
                    <textarea id="post-caption" name="caption" rows={3} maxLength={500} placeholder="Birdie on 7 to go 2 up. Partner carried us on the back half." className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm" />
                  </div>
                  {myMatches.length > 0 && (
                    <div>
                      <label htmlFor="post-match" className="mb-1 block text-sm font-medium text-ink">From a match (optional)</label>
                      <select id="post-match" name="match_id" defaultValue="" className="block min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base sm:text-sm">
                        <option value="">No match</option>
                        {myMatches.map((m) => <option key={m.id} value={m.id}>{m.stage === "playoff" ? "Playoffs" : `Week ${m.weekNumber}`}: {m.teamA.name} vs {m.teamB.name}</option>)}
                      </select>
                    </div>
                  )}
                </PhotoUploadForm>
              </div>
            </details>
          </Card>
        )}

        {/* Team filter */}
        {teams.length > 0 && (
          <nav aria-label="Filter by team" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <Chip href="/clubhouse" active={!teamFilter}>All teams</Chip>
            {teams.map((t) => <Chip key={t.id} href={`/clubhouse?team=${encodeURIComponent(t.name)}`} active={teamFilter === t.name}>{t.name}</Chip>)}
          </nav>
        )}

        {shown.length === 0 ? (
          <Card><EmptyState icon={<Flag className="size-5" />} title={teamFilter ? `Nothing from ${teamFilter} yet` : "No posts yet"}>Be the first: share a photo from the course or a highlight from your match.</EmptyState></Card>
        ) : (
          <ol className="space-y-4">
            {shown.map((p) => (
              <li key={p.id}>
                <Card className="overflow-hidden">
                  <article aria-label={`Post by ${p.uploader}`}>
                    <header className="flex items-center gap-3 px-4 py-3">
                      <Avatar name={split(p.uploader)} url={p.uploaderPhoto} size="sm" />
                      <div className="min-w-0 flex-1 leading-tight">
                        {p.playerId ? <Link href={`/players/${p.playerId}`} className="text-sm font-semibold text-ink hover:text-forest-700">{p.uploader}</Link> : <span className="text-sm font-semibold text-ink">{p.uploader}</span>}
                        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                          {p.teamName && <PostTeam name={p.teamName} />}
                          {p.teamName && <span aria-hidden>·</span>}
                          <time dateTime={p.at}>{when(p.at)}</time>
                        </p>
                      </div>
                      {p.canRemove && (
                        <ActionForm action={removeLeaguePhoto} hidden={{ id: p.id }} submitLabel="Delete" variant="secondary" confirm="Delete this post?" buttonClassName="!min-h-9 !px-3 !text-xs" />
                      )}
                    </header>
                    {p.url
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs
                      ? <img src={p.url} alt={p.caption ?? `Photo shared by ${p.uploader}`} className="max-h-[36rem] w-full bg-surface object-cover" />
                      : <HighlightCard team={p.teamName} text={p.caption ?? ""} />}
                    <div className="space-y-1 px-4 pb-4 pt-1">
                      <div className="flex items-center gap-2">
                        {viewer ? <LikeButton id={p.id} likes={p.likes} liked={p.likedByMe} action={toggleLike} /> : null}
                        {p.matchId && (
                          <Link href={`/matches/${p.matchId}`} className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-full bg-forest-50 px-3 text-xs font-semibold text-forest-700 hover:bg-forest-100">
                            <Flag className="size-3" aria-hidden />{p.matchLabel ?? "Open the match"}
                          </Link>
                        )}
                      </div>
                      {p.url && p.caption && <p className="text-sm text-ink"><span className="font-semibold">{p.uploader.split(" ")[0]}</span> {p.caption}</p>}
                    </div>
                  </article>
                </Card>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-semibold ${active ? "border-forest-700 bg-forest-700 text-white" : "border-line bg-white text-forest-900 hover:bg-forest-50"}`}
    >
      {children}
    </Link>
  );
}

function AdminEdit({ a }: { a: { id: string; title: string; body: string; pinned: boolean } }) {
  return (
    <details className="mt-2 rounded-lg border border-line">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 px-3 text-xs font-semibold text-forest-700"><Pencil className="size-3" aria-hidden />Edit or delete</summary>
      <div className="space-y-4 border-t border-line px-3 py-3">
        <ActionForm action={postAnnouncement} hidden={{ id: a.id }} submitLabel="Save changes">
          <AnnouncementFields d={a} />
        </ActionForm>
        <ActionForm action={deleteAnnouncement} hidden={{ id: a.id }} submitLabel="Delete announcement" variant="danger" confirm="Delete this announcement?" />
      </div>
    </details>
  );
}

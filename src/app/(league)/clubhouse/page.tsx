import Link from "next/link";
import { ChevronRight, Images, Megaphone, Newspaper, Pin, Zap } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { PhotoUploadForm } from "@/components/photo-upload";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/data/league";
import { getWeekRecap } from "@/lib/data/recap";
import { getAnnouncements, getLeaguePhotos } from "@/lib/data/social";
import { deleteAnnouncement, postAnnouncement, removeLeaguePhoto, shareLeaguePhoto } from "@/lib/social-actions";

export const metadata = { title: "Clubhouse" };

function posted(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Toronto" });
}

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

export default async function ClubhousePage() {
  const [viewer, announcements, recap, photos] = await Promise.all([getViewer(), getAnnouncements(30), getWeekRecap(), getLeaguePhotos(null, 12)]);
  const isAdmin = Boolean(viewer?.isAdmin);
  const r = recap?.recap;

  return (
    <>
      <PageHeader title="Clubhouse" description="League news from the commissioner, the weekly recap and photos from the course." />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <section aria-labelledby="board" className="min-w-0 space-y-4">
          <h2 id="board" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-forest-900"><Megaphone className="size-4 text-gold-500" aria-hidden />Announcements</h2>
          {isAdmin && (
            <Card>
              <details>
                <summary className="flex min-h-12 cursor-pointer list-none items-center px-4 text-sm font-semibold text-forest-700 sm:px-5">Post an announcement</summary>
                <div className="border-t border-line px-4 py-4 sm:px-5">
                  <ActionForm action={postAnnouncement} submitLabel="Post and notify members" resetOnSuccess>
                    <AnnouncementFields />
                  </ActionForm>
                </div>
              </details>
            </Card>
          )}
          {announcements.length === 0 ? (
            <Card><EmptyState icon={<Megaphone className="size-5" />} title="No announcements yet">News from the commissioner will appear here.</EmptyState></Card>
          ) : announcements.map((a) => (
            <Card key={a.id} className={a.pinned ? "border-gold-500/60" : ""}>
              <article id={`a-${a.id}`} className="px-4 py-4 sm:px-5">
                <p className="flex items-center gap-2 text-xs text-muted">
                  {a.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-gold-100 px-2 py-0.5 font-semibold uppercase tracking-wide text-gold-600"><Pin className="size-3" aria-hidden />Pinned</span>}
                  {posted(a.at)} · {a.author}{a.edited ? " · edited" : ""}
                </p>
                <h3 className="mt-1 font-display text-xl text-forest-900">{a.title}</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{a.body}</p>
                {isAdmin && (
                  <details className="mt-3 rounded-lg border border-line">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium text-forest-700">Edit</summary>
                    <div className="space-y-4 border-t border-line px-3 py-3">
                      <ActionForm action={postAnnouncement} hidden={{ id: a.id }} submitLabel="Save changes">
                        <AnnouncementFields d={a} />
                      </ActionForm>
                      <ActionForm action={deleteAnnouncement} hidden={{ id: a.id }} submitLabel="Delete announcement" variant="danger" confirm="Delete this announcement?" />
                    </div>
                  </details>
                )}
              </article>
            </Card>
          ))}
        </section>

        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Weekly recap" icon={<Newspaper className="size-4" />} />
            {recap && r ? (
              <div className="space-y-3 px-4 py-4 sm:px-5">
                <p className="font-display text-xl text-forest-900">{recap.label}</p>
                {r.biggest && <p className="text-sm"><span className="block text-xs font-semibold uppercase tracking-wider text-muted">Biggest result</span>{r.biggest.headline}</p>}
                {r.upset && <p className="text-sm"><span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-gold-600"><Zap className="size-3" aria-hidden />Upset</span>{r.upset.headline}</p>}
                <Link href={`/clubhouse/recap?season=${recap.season.id}&week=${r.week}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-forest-700 hover:text-forest-900">Read the recap<ChevronRight className="size-4" aria-hidden /></Link>
              </div>
            ) : (
              <p className="px-4 py-6 text-sm text-muted sm:px-5">The first recap appears after the first week of results.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Photos" icon={<Images className="size-4" />} />
            <div className="space-y-4 px-4 py-4 sm:px-5">
              {photos.length === 0 ? (
                <p className="text-sm text-muted">No photos yet. Share one from the course; only league members can see them.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2">
                  {photos.map((p) => (
                    <li key={p.id} className="group relative overflow-hidden rounded-lg bg-surface">
                      {p.url
                        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs
                        ? <img src={p.url} alt={p.caption ?? `Photo shared by ${p.uploader}`} className="aspect-square w-full object-cover" />
                        : <div className="aspect-square" />}
                      <p className="truncate px-2 py-1 text-xs text-muted">{p.caption ?? p.uploader}</p>
                      {p.matchId && <Link href={`/matches/${p.matchId}`} className="absolute inset-x-0 top-0 h-3/4" aria-label="Open the match" />}
                      {p.canRemove && <div className="px-2 pb-2"><ActionForm action={removeLeaguePhoto} hidden={{ id: p.id }} submitLabel="Remove" variant="danger" confirm="Remove this photo?" /></div>}
                    </li>
                  ))}
                </ul>
              )}
              <details className="rounded-lg border border-line">
                <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium text-forest-700">Share a photo</summary>
                <div className="border-t border-line px-3 py-3">
                  <PhotoUploadForm action={shareLeaguePhoto} submitLabel="Share photo">
                    <Field label="Caption (optional)" name="caption" placeholder="Sunset on 9" />
                  </PhotoUploadForm>
                </div>
              </details>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

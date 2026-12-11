import Link from "next/link";
import { Images, MessageSquare } from "lucide-react";
import { ActionForm, Field } from "@/components/admin-forms";
import { PhotoUploadForm } from "@/components/photo-upload";
import { Avatar, Card, CardHeader } from "@/components/ui";
import type { CommentView, PhotoView } from "@/lib/data/social";
import { addComment, editComment, removeComment, removeLeaguePhoto, shareLeaguePhoto } from "@/lib/social-actions";

const when = (iso: string) => new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" }).format(new Date(iso));
const split = (name: string) => { const [firstName = "", ...rest] = name.split(" "); return { firstName, lastName: rest.join(" ") }; };

function CommentBox({ id, defaultValue }: { id: string; defaultValue?: string }) {
  return (
    <div>
      <label htmlFor={id} className="sr-only">Comment</label>
      <textarea id={id} name="body" required rows={3} maxLength={1000} defaultValue={defaultValue} placeholder="Say something about the match"
        className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm" />
    </div>
  );
}

export function MatchComments({ matchId, comments, canPost }: { matchId: string; comments: CommentView[]; canPost: boolean }) {
  return (
    <Card>
      <div id="comments" className="scroll-mt-20" />
      <CardHeader title={`Comments${comments.length ? ` (${comments.filter((c) => !c.removed).length})` : ""}`} icon={<MessageSquare className="size-4" />} />
      {comments.length > 0 && (
        <ol className="divide-y divide-line">
          {comments.map((c) => (
            <li key={c.id} id={`c-${c.id}`} className="flex gap-3 px-4 py-3 sm:px-5">
              <Avatar name={split(c.author)} url={c.authorPhotoUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
                  {c.authorPlayerId ? <Link href={`/players/${c.authorPlayerId}`} className="text-sm font-semibold text-ink hover:text-forest-700">{c.author}</Link> : <span className="text-sm font-semibold text-ink">{c.author}</span>}
                  {c.authorIsAdmin && <span className="rounded-full bg-forest-50 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-forest-700">Commissioner</span>}
                  <span>{when(c.at)}{c.edited && !c.removed ? " · edited" : ""}</span>
                </p>
                {c.removed
                  ? <p className="mt-1 text-sm italic text-muted">Comment removed.</p>
                  : <p className="mt-1 whitespace-pre-line break-words text-sm text-ink">{c.body}</p>}
                {!c.removed && (c.mine || c.canRemove) && (
                  <details className="mt-2">
                    <summary className="inline-flex min-h-9 cursor-pointer list-none items-center text-xs font-medium text-forest-700">{c.mine ? "Edit or remove" : "Remove"}</summary>
                    <div className="mt-2 space-y-3">
                      {c.mine && (
                        <ActionForm action={editComment} hidden={{ id: c.id, match_id: matchId }} submitLabel="Save">
                          <CommentBox id={`edit-${c.id}`} defaultValue={c.body ?? ""} />
                        </ActionForm>
                      )}
                      {c.canRemove && <ActionForm action={removeComment} hidden={{ id: c.id, match_id: matchId }} submitLabel="Remove comment" variant="danger" confirm="Remove this comment?" />}
                    </div>
                  </details>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className={`px-4 py-4 sm:px-5 ${comments.length ? "border-t border-line" : ""}`}>
        {canPost ? (
          <ActionForm action={addComment} hidden={{ match_id: matchId }} submitLabel="Post comment" resetOnSuccess>
            <CommentBox id="new-comment" />
          </ActionForm>
        ) : (
          <p className="text-sm text-muted">Sign in to join the conversation.</p>
        )}
      </div>
    </Card>
  );
}

export function MatchPhotos({ matchId, photos, canPost }: { matchId: string; photos: PhotoView[]; canPost: boolean }) {
  if (!canPost && photos.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Photos" icon={<Images className="size-4" />} />
      <div className="space-y-4 px-4 py-4 sm:px-5">
        {photos.length === 0 ? (
          <p className="text-sm text-muted">No photos from this match yet. Only league members can see shared photos.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map((p) => (
              <li key={p.id} className="min-w-0 overflow-hidden rounded-lg bg-surface">
                {p.url
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs
                  ? <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.caption ?? `Photo shared by ${p.uploader}`} className="aspect-square w-full object-cover" /></a>
                  : <p className="flex aspect-square items-center overflow-hidden bg-forest-900 p-3 text-sm font-medium leading-snug text-white">“{p.caption}”</p>}
                <p className="truncate px-2 py-1 text-xs text-muted">{p.url ? p.caption ?? p.uploader : p.uploader}</p>
                {p.canRemove && <div className="px-2 pb-2"><ActionForm action={removeLeaguePhoto} hidden={{ id: p.id }} submitLabel="Remove" variant="danger" confirm="Remove this photo?" /></div>}
              </li>
            ))}
          </ul>
        )}
        {canPost && (
          <details className="rounded-lg border border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium text-forest-700">Share a photo from this match</summary>
            <div className="border-t border-line px-3 py-3">
              <PhotoUploadForm action={shareLeaguePhoto} hidden={{ match_id: matchId }} submitLabel="Share photo">
                <Field label="Caption (optional)" name="caption" />
              </PhotoUploadForm>
            </div>
          </details>
        )}
      </div>
    </Card>
  );
}

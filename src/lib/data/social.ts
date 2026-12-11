import "server-only";
import { cache } from "react";
import { emailConfigured } from "@/lib/email";
import { effectivePreferences, KIND_INFO, type NotificationKind, type Preference } from "@/lib/notifications";
import { getCurrentSeason, getSeasonData, getSource, getViewer } from "./league";

// Notifications, announcements, comments and photos. Only names are ever
// shown for other members; email addresses are never read here.

/** Display name for every account: the player's name when linked, else the account name. */
const getMemberNames = cache(async () => {
  const src = await getSource();
  const [profiles, players] = await Promise.all([src.profiles(), src.players()]);
  const byUser = new Map(players.filter((p) => p.user_id).map((p) => [p.user_id as string, { name: `${p.first_name} ${p.last_name}`, playerId: p.id, photo: p.photo_path }]));
  const photoUrls = await src.photoUrls(players.map((p) => p.photo_path ?? "").filter(Boolean));
  const names = new Map<string, { name: string; playerId: string | null; photoUrl: string | null; isAdmin: boolean }>();
  for (const pr of profiles) {
    const player = byUser.get(pr.id);
    names.set(pr.id, {
      name: player?.name ?? (pr.full_name || "League member"),
      playerId: player?.playerId ?? null,
      photoUrl: player?.photo ? photoUrls.get(player.photo) ?? null : null,
      isAdmin: pr.role === "admin",
    });
  }
  for (const [userId, p] of byUser) if (!names.has(userId)) names.set(userId, { name: p.name, playerId: p.playerId, photoUrl: p.photo ? photoUrls.get(p.photo) ?? null : null, isAdmin: false });
  return (id: string | null) => (id && names.get(id)) || { name: "League member", playerId: null, photoUrl: null, isAdmin: false };
});

export interface InboxItem { id: number; kind: NotificationKind; kindLabel: string; title: string; body: string | null; link: string | null; read: boolean; at: string }

export const getUnreadCount = cache(async () => (await getSource()).unreadCount().catch(() => 0));

export const getInbox = cache(async (limit = 60): Promise<InboxItem[]> => {
  const rows = await (await getSource()).notifications(limit);
  return rows.map((n) => ({
    id: n.id, kind: n.kind as NotificationKind, kindLabel: KIND_INFO[n.kind as NotificationKind]?.label ?? "Notification",
    title: n.title, body: n.body, link: n.link, read: Boolean(n.read_at), at: n.created_at,
  }));
});

export const getPreferences = cache(async (): Promise<{ preferences: Preference[]; emailReady: boolean; hasAccount: boolean }> => {
  const [rows, viewer] = await Promise.all([(await getSource()).notificationPreferences(), getViewer()]);
  return { preferences: effectivePreferences(rows), emailReady: emailConfigured(), hasAccount: Boolean(viewer?.playerId) };
});

export interface AnnouncementView { id: string; title: string; body: string; pinned: boolean; author: string; at: string; edited: boolean }

export const getAnnouncements = cache(async (limit = 20): Promise<AnnouncementView[]> => {
  const [rows, name] = await Promise.all([(await getSource()).announcements(limit), getMemberNames()]);
  return rows.map((a) => ({
    id: a.id, title: a.title, body: a.body, pinned: a.pinned, author: name(a.author_id).name, at: a.created_at,
    edited: new Date(a.updated_at).getTime() - new Date(a.created_at).getTime() > 60_000,
  }));
});

export interface CommentView {
  id: string; author: string; authorPlayerId: string | null; authorPhotoUrl: string | null; authorIsAdmin: boolean;
  body: string | null; at: string; edited: boolean; removed: boolean; mine: boolean; canRemove: boolean;
}

export const getMatchComments = cache(async (matchId: string): Promise<CommentView[]> => {
  const [rows, name, viewer] = await Promise.all([(await getSource()).matchComments(matchId), getMemberNames(), getViewer()]);
  return rows.map((c) => {
    const who = name(c.author_id);
    const mine = c.author_id === viewer?.userId;
    return {
      id: c.id, author: who.name, authorPlayerId: who.playerId, authorPhotoUrl: who.photoUrl, authorIsAdmin: who.isAdmin,
      body: c.removed_at ? null : c.body, at: c.created_at, edited: Boolean(c.edited_at), removed: Boolean(c.removed_at),
      mine, canRemove: !c.removed_at && (mine || Boolean(viewer?.isAdmin)),
    };
  });
});

export interface PhotoView {
  id: string; url: string | null; caption: string | null; uploader: string; uploaderPhoto: string | null; playerId: string | null;
  teamName: string | null; matchId: string | null; matchLabel: string | null; at: string; canRemove: boolean; likes: number; likedByMe: boolean;
}

/** Clubhouse posts (photos and text highlights), newest first. */
export const getLeaguePhotos = cache(async (matchId: string | null, limit = 24): Promise<PhotoView[]> => {
  const src = await getSource();
  const [rows, name, viewer, season] = await Promise.all([src.leaguePhotos({ matchId: matchId ?? undefined, limit }), getMemberNames(), getViewer(), getCurrentSeason()]);
  const [urls, likes, data] = await Promise.all([
    src.leaguePhotoUrls(rows.map((r) => r.path ?? "").filter(Boolean)),
    src.clubhouseLikes(rows.map((r) => r.id)),
    season ? getSeasonData(season.id) : Promise.resolve(null),
  ]);
  const teamOf = (playerId: string | null) => (playerId ? data?.teams.find((t) => t.players.some((p) => p.id === playerId))?.name ?? null : null);
  const matchOf = new Map((data?.matches ?? []).map((m) => [m.id, `${m.stage === "playoff" ? "Playoffs" : `Week ${m.weekNumber}`}: ${m.teamA.name} vs ${m.teamB.name}`]));
  return rows.map((p) => {
    const who = name(p.uploader_id);
    const mine = likes.filter((l) => l.photo_id === p.id);
    return {
      id: p.id, url: p.path ? urls.get(p.path) ?? null : null, caption: p.caption, uploader: who.name, uploaderPhoto: who.photoUrl, playerId: who.playerId,
      teamName: teamOf(who.playerId), matchId: p.match_id, matchLabel: p.match_id ? matchOf.get(p.match_id) ?? null : null, at: p.created_at,
      canRemove: p.uploader_id === viewer?.userId || Boolean(viewer?.isAdmin),
      likes: mine.length, likedByMe: Boolean(viewer && mine.some((l) => l.user_id === viewer.userId)),
    };
  });
});

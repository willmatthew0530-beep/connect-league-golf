"use client";

import { startTransition, useActionState, useOptimistic } from "react";
import { Heart } from "lucide-react";
import type { ActionState } from "@/lib/admin/helpers";
import { useTeamColor } from "@/components/team-colors";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/** A heart that fills in straight away; the server catches up. */
export function LikeButton({ id, likes, liked, action }: { id: string; likes: number; liked: boolean; action: Action }) {
  const [, formAction] = useActionState<ActionState, FormData>(action, {});
  const [state, flip] = useOptimistic({ likes, liked }, (s) => ({ liked: !s.liked, likes: s.likes + (s.liked ? -1 : 1) }));
  return (
    <form
      action={(data) => {
        startTransition(() => {
          flip(null);
          formAction(data);
        });
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        aria-pressed={state.liked}
        aria-label={state.liked ? "Unlike" : "Like"}
        className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink hover:bg-surface"
      >
        <Heart className={`size-6 transition ${state.liked ? "fill-loss text-loss" : "text-ink"}`} aria-hidden />
        {state.likes > 0 && <span>{state.likes}</span>}
      </button>
    </form>
  );
}

/** The team's name in its colour, for the line under a poster's name. */
export function PostTeam({ name }: { name: string }) {
  const c = useTeamColor(name);
  return (
    <span className="inline-flex items-center gap-1 font-semibold" style={{ color: c.bg }}>
      <span className="size-2 rounded-full" style={{ backgroundColor: c.bg }} aria-hidden />
      {name}
    </span>
  );
}

/** A big text highlight, on the poster's team colour. */
export function HighlightCard({ team, text }: { team: string | null; text: string }) {
  const c = useTeamColor(team ?? "League");
  const bg = team ? c.bg : "#173d2b";
  const fg = team ? c.text : "#ffffff";
  const size = text.length < 90 ? "text-2xl" : text.length < 200 ? "text-xl" : "text-base";
  return (
    <div className="flex min-h-56 items-center px-6 py-8" style={{ backgroundColor: bg, color: fg }}>
      <p className={`font-semibold leading-snug ${size} whitespace-pre-line`}>{text}</p>
    </div>
  );
}

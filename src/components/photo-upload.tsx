"use client";

import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import type { ActionState } from "@/lib/admin/helpers";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/** Shrinks a phone photo to at most `max` pixels on its long side, as a JPEG. */
async function shrink(file: File, max: number): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/**
 * A photo upload form. Photos are resized in the browser first, so a large
 * phone photo uploads quickly and fits the server's size limit.
 */
export function PhotoUploadForm({
  action, hidden, children, submitLabel, maxSide = 1600, optional = false, chooseLabel = "Choose a photo",
}: {
  action: Action; hidden?: Record<string, string>; children?: ReactNode; submitLabel: string; maxSide?: number;
  /** The photo can be left out (a text-only post). */
  optional?: boolean;
  chooseLabel?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={ref}
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const file = data.get("photo");
        if (file instanceof File && file.size > 0) {
          setBusy(true);
          data.set("photo", await shrink(file, maxSide));
          setBusy(false);
        }
        startTransition(() => formAction(data));
        ref.current?.reset();
        setName(null);
      }}
    >
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line bg-surface px-3 text-sm text-forest-700 hover:border-forest-600">
        <ImagePlus className="size-4" aria-hidden />
        <span className="truncate">{name ?? chooseLabel}</span>
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required={!optional} className="sr-only" onChange={(e) => setName(e.target.files?.[0]?.name ?? null)} />
      </label>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || busy} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-forest-700 px-4 text-sm font-semibold text-white hover:bg-forest-900 disabled:opacity-60">
          {busy ? "Preparing…" : pending ? "Posting…" : submitLabel}
        </button>
        {state.ok && !pending && <p role="status" className="text-sm text-win">{state.ok}</p>}
      </div>
      {state.error && !pending && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
    </form>
  );
}

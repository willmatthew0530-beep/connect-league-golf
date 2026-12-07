import type { ReactNode } from "react";

/** The dark green framed card used by sign-in and account pages. */
export function AuthShell({ title, children, footer }: { title?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-forest-900">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-8 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-gold-500/60 font-display text-2xl text-gold-500">C</span>
          <h1 className="mt-4 font-display text-3xl text-white">Connect League Golf</h1>
          <p className="mt-1 text-sm uppercase tracking-[0.2em] text-gold-500">Hidden Lake Golf Club</p>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          {title && <h2 className="mb-4 font-display text-xl text-forest-900">{title}</h2>}
          {children}
        </div>
        {footer && <p className="mt-6 text-center text-sm text-forest-100/70">{footer}</p>}
      </div>
    </div>
  );
}

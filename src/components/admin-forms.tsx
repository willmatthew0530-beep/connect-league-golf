"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { ActionState } from "@/lib/admin/actions";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

const BUTTON = {
  primary: "bg-forest-700 text-white hover:bg-forest-900",
  secondary: "border border-line bg-white text-forest-900 hover:bg-forest-50",
  danger: "border border-loss/30 bg-white text-loss hover:bg-loss/5",
  gold: "bg-gold-500 text-forest-950 hover:bg-gold-600 hover:text-white",
};

/**
 * A form wired to a server action. Shows the action's message underneath and
 * disables the button while it runs. `confirm` asks before submitting.
 * `typeToConfirm` adds a box the admin must type that word into; the server
 * checks the same word, so the safeguard can't be skipped.
 */
export function ActionForm({
  action, children, submitLabel, pendingLabel, variant = "primary", confirm, resetOnSuccess, className = "", hidden, typeToConfirm, warning, disabled = false, buttonClassName = "",
}: {
  action: Action;
  children?: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  variant?: keyof typeof BUTTON;
  confirm?: string;
  resetOnSuccess?: boolean;
  className?: string;
  hidden?: Record<string, string>;
  typeToConfirm?: string;
  warning?: ReactNode;
  disabled?: boolean;
  /** Extra classes for the submit button, e.g. to make it full width. */
  buttonClassName?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});
  const [typed, setTyped] = useState("");
  const confirmId = useId();
  const locked = Boolean(typeToConfirm) && typed.trim().toUpperCase() !== typeToConfirm!.toUpperCase();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      action={formAction}
      className={`space-y-3 ${className}`}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {warning && <div className="rounded-lg border border-loss/30 bg-loss/5 px-3 py-2 text-sm text-ink">{warning}</div>}
      {typeToConfirm && (
        <div>
          <label htmlFor={confirmId} className="mb-1 block text-sm font-medium text-ink">Type <span className="font-mono font-semibold text-loss">{typeToConfirm}</span> to confirm</label>
          <input id={confirmId} name="confirm_text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} required
            className="block min-h-11 w-full max-w-xs rounded-lg border border-line bg-white px-3 font-mono text-base uppercase outline-none focus:border-loss focus:ring-2 focus:ring-loss/20 sm:text-sm" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || locked || disabled}
          className={`inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60 ${BUTTON[variant]} ${buttonClassName}`}
        >
          {pending ? pendingLabel ?? "Saving…" : submitLabel}
        </button>
        {state.ok && !pending && <p role="status" className="text-sm text-win">{state.ok}</p>}
      </div>
      {state.error && !pending && <p role="alert" className="rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">{state.error}</p>}
    </form>
  );
}

const INPUT = "block min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base outline-none focus:border-forest-600 focus:ring-2 focus:ring-forest-100 sm:text-sm";

export function Field({
  label, name, type = "text", defaultValue, required, hint, placeholder, inputMode, accept, autoComplete,
}: {
  label: string; name: string; type?: string; defaultValue?: string; required?: boolean; hint?: string; placeholder?: string;
  inputMode?: "decimal" | "email" | "text"; accept?: string; autoComplete?: string;
}) {
  const id = `f-${name}-${useId()}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">{label}</label>
      <input
        id={id} name={name} type={type} defaultValue={defaultValue} required={required} placeholder={placeholder}
        inputMode={inputMode} accept={accept} autoComplete={autoComplete ?? "off"}
        className={type === "file" ? "block w-full text-sm text-muted file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-forest-50 file:px-4 file:text-sm file:font-semibold file:text-forest-900" : INPUT}
      />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function SelectField({
  label, name, options, defaultValue, required, placeholder, hint, disabled,
}: {
  label: string; name: string; options: { value: string; label: string }[]; defaultValue?: string; required?: boolean; placeholder?: string; hint?: string; disabled?: boolean;
}) {
  const id = `f-${name}-${useId()}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">{label}</label>
      <select id={id} name={disabled ? undefined : name} defaultValue={defaultValue ?? ""} required={required} disabled={disabled} className={`${INPUT} disabled:bg-surface disabled:text-muted`}>
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

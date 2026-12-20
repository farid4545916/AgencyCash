"use client";
import { createContext, useContext, useActionState, useId, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/action";

const Ctx = createContext<FormState>({});

function Submit({ label, className = "btn primary", pendingLabel }: { label: string; className?: string; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? pendingLabel ?? "Saving…" : label}
    </button>
  );
}

export function ActionForm({
  action, children, submit, pendingLabel, className, secondary, encType,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  children: ReactNode; submit: string; pendingLabel?: string; className?: string; secondary?: ReactNode; encType?: string;
}) {
  const [state, formAction] = useActionState(action, {} as FormState);
  return (
    <Ctx.Provider value={state}>
      <form action={formAction} noValidate className={className} encType={encType}>
        {state.error && <div role="alert" className="alert error">{state.error}</div>}
        {state.notice && <div role="status" className="alert ok">{state.notice}</div>}
        {children}
        <div className="actions">
          <Submit label={submit} pendingLabel={pendingLabel} />
          {secondary}
        </div>
      </form>
    </Ctx.Provider>
  );
}

interface FieldProps {
  name: string; label: string; type?: string; defaultValue?: string; hint?: string; required?: boolean;
  autoComplete?: string; placeholder?: string; inputMode?: "text" | "decimal" | "email" | "numeric" | "tel";
  as?: "input" | "textarea"; maxLength?: number; accept?: string; rows?: number;
}

export function Field({ name, label, type = "text", defaultValue = "", hint, required, autoComplete, placeholder, inputMode, as = "input", maxLength, accept, rows }: FieldProps) {
  const s = useContext(Ctx);
  const id = useId();
  const err = s.fieldErrors?.[name];
  const value = s.values?.[name] ?? defaultValue;
  const common = {
    id, name, className: "input", "aria-invalid": err ? true : undefined, "aria-describedby": err ? `${id}-e` : hint ? `${id}-h` : undefined,
    required, autoComplete, placeholder, maxLength,
  } as const;
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required ? "" : <span className="muted small"> (optional)</span>}</label>
      {as === "textarea" ? (
        <textarea {...common} rows={rows} defaultValue={value} />
      ) : type === "file" ? (
        <input {...common} type="file" accept={accept} />
      ) : (
        <input {...common} type={type} inputMode={inputMode} defaultValue={type === "password" ? undefined : value} />
      )}
      {err ? <span id={`${id}-e`} className="err">{err}</span> : hint ? <span id={`${id}-h`} className="hint">{hint}</span> : null}
    </div>
  );
}

export function SelectField({ name, label, options, defaultValue = "", hint, required = true, placeholder }: {
  name: string; label: string; options: { value: string; label: string }[]; defaultValue?: string; hint?: string; required?: boolean; placeholder?: string;
}) {
  const s = useContext(Ctx);
  const id = useId();
  const err = s.fieldErrors?.[name];
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} className="input" defaultValue={s.values?.[name] ?? defaultValue} aria-invalid={err ? true : undefined} required={required}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {err ? <span className="err">{err}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/** Bouton de formulaire serveur avec confirmation du navigateur (suppressions). */
export function ConfirmButton({ action, label, confirm, className = "btn danger sm", hidden }: {
  action: () => Promise<void>; label: string; confirm: string; className?: string; hidden?: Record<string, string>;
}) {
  void hidden;
  return (
    <form action={action}>
      <button type="submit" className={className} onClick={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>{label}</button>
    </form>
  );
}

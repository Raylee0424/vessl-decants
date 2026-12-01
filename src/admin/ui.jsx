import { useId } from 'react';

export const inputCls =
  'block w-full min-h-11 rounded border border-line bg-white px-3 py-2 text-ink placeholder:text-slate/70';
export const btnPrimary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded bg-leaf px-5 py-2 font-medium text-white disabled:opacity-50';
export const btnSecondary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded border border-line bg-white px-4 py-2 text-ink disabled:opacity-50';
export const btnDanger =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded border border-danger bg-white px-4 py-2 text-danger disabled:opacity-50';

export function Field({ label, error, hint, children, className = '' }) {
  const id = useId();
  const describedBy = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">{label}</label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-slate">{hint}</p>}
      {error && <p id={`${id}-err`} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

export function Switch({ label, checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 items-center gap-2 text-sm text-ink disabled:opacity-60"
    >
      <span className={`relative inline-block h-6 w-10 shrink-0 rounded-full ${checked ? 'bg-leaf' : 'bg-line'}`}>
        <span className={`absolute top-1 h-4 w-4 rounded-full bg-white ${checked ? 'left-5' : 'left-1'}`} />
      </span>
      <span>{label}</span>
    </button>
  );
}

export function ErrorBox({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded border border-danger bg-white px-3 py-2 text-sm text-danger">
      {children}
    </p>
  );
}

export function Loading({ children = 'Loading' }) {
  return <p role="status" className="py-8 text-slate">{children}</p>;
}

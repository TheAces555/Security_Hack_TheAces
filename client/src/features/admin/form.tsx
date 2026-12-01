import { useState, type FormEvent, type ReactNode } from "react";

export const inputCls = "h-9 rounded-md border border-line-strong bg-surface px-3 text-ink focus:border-green-ink focus:outline-none";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-ink-2">{label}</span>
      {children}
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export function useSubmit(fn: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "הפעולה נכשלה");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

export function FormError({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-status-down">
      {error}
    </p>
  ) : null;
}

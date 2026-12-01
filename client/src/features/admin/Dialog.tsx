import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "../../app/ui.tsx";

/** Modal built on the native <dialog>: focus trap, Escape and inert background come from the browser. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-ink shadow-[0_12px_40px_rgb(38_51_45/0.25)] backdrop:bg-ink/40"
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

/** Asks before an irreversible action. The server's refusal (e.g. "not empty") is shown in place. */
export function ConfirmDelete({ title, children, onConfirm, onClose }: { title: string; children: ReactNode; onConfirm: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="text-sm text-ink-2">{children}</div>
      {error && (
        <p role="alert" className="text-sm text-status-down">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button autoFocus onClick={onClose}>
          ביטול
        </Button>
        <Button
          variant="primary"
          className="!bg-status-down"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
              onClose();
            } catch (e) {
              setError(e instanceof Error ? e.message : "המחיקה נכשלה");
              setBusy(false);
            }
          }}
        >
          {busy ? "מוחק…" : "מחיקה לצמיתות"}
        </Button>
      </div>
    </Dialog>
  );
}

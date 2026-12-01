import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../app/ui';
import type { CrisisEvent } from '../types';

/** Closing an incident requires a summary note (server rule), so the table asks for it first. */
export function ResolveDialog({ event, onCancel, onConfirm }: { event: CrisisEvent; onCancel: () => void; onConfirm: (note: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="resolve-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-lg border border-line bg-white p-0 text-ink backdrop:bg-forest/40"
    >
      <form
        className="flex flex-col gap-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim()) onConfirm(note.trim());
        }}
      >
        <h2 id="resolve-title" className="text-lg font-semibold">
          סגירת אירוע
        </h2>
        <p className="text-sm text-muted">{event.title}</p>
        <label className="flex flex-col gap-1.5 text-sm">
          הערת סיכום: מה נעשה
          <textarea
            autoFocus
            required
            maxLength={1000}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-md border border-line px-3 py-2 focus:border-sky-ink focus:outline-none"
          />
        </label>
        <p className="text-xs text-muted">האירוע יירד מטבלת האירועים הפעילים.</p>
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel}>ביטול</Button>
          <Button type="submit" variant="primary" disabled={!note.trim()}>
            סימון כטופל
          </Button>
        </div>
      </form>
    </dialog>
  );
}

import clsx from "clsx";
import { create } from "zustand";

type Tone = "info" | "success" | "error";
interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

const useToasts = create<{ items: Toast[] }>()(() => ({ items: [] }));
let nextId = 1;

/** Shows a short message at the bottom of the screen. Errors stay longer. */
export function toast(message: string, opts: { tone?: Tone; durationMs?: number } = {}) {
  const tone = opts.tone ?? "info";
  const id = nextId++;
  useToasts.setState((s) => ({ items: [...s.items, { id, message, tone }].slice(-4) }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), opts.durationMs ?? (tone === "error" ? 8000 : 4000));
}

export function ToastContainer() {
  const items = useToasts((s) => s.items);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[2000] flex flex-col items-center gap-2">
      {items.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className={clsx(
            "toast-in pointer-events-auto rounded-md border px-4 py-2.5 text-sm shadow-[0_4px_16px_rgb(38_51_45/0.12)]",
            t.tone === "error" && "border-status-down/30 bg-surface text-status-down",
            t.tone === "success" && "border-green/40 bg-green-wash text-ink",
            t.tone === "info" && "border-line bg-surface text-ink",
          )}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

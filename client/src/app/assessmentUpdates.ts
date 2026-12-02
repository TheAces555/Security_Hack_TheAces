import { useCityStore } from "./store.ts";

const REFRESH_MS = 30_000;
const COALESCE_MS = 500;

/** Watches assessment inputs and coalesces bursts without postponing an in-progress refresh. */
export function watchAssessmentInputs(load: () => Promise<void>, includeAllocation = false) {
  let stopped = false;
  let pending = false;
  let changedWhileLoading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    if (pending) {
      changedWhileLoading = true;
      return;
    }
    if (timer !== undefined) return;
    timer = setTimeout(async () => {
      timer = undefined;
      pending = true;
      changedWhileLoading = false;
      try {
        await load();
      } finally {
        pending = false;
        if (!stopped && changedWhileLoading) schedule();
      }
    }, COALESCE_MS);
  };

  const unsubscribe = useCityStore.subscribe((next, previous) => {
    if (next.incidents !== previous.incidents || next.reports !== previous.reports || next.timeline !== previous.timeline
      || next.serviceNodes !== previous.serviceNodes || next.riskRefresh !== previous.riskRefresh
      || (includeAllocation && (next.tasks !== previous.tasks || next.resources !== previous.resources))) schedule();
  });
  schedule();
  const interval = setInterval(() => {
    if (!pending) schedule();
  }, REFRESH_MS);

  return () => {
    stopped = true;
    unsubscribe();
    clearTimeout(timer);
    clearInterval(interval);
  };
}

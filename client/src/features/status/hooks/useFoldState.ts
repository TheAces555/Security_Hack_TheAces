import { useCallback, useState } from 'react';

const STORAGE_KEY = 'status.folded.v1';

function readFolded(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeFolded(id: string, folded: boolean) {
  try {
    const set = new Set(readFolded());
    if (folded) set.add(id);
    else set.delete(id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // Storage unavailable (private mode): the fold still works for this visit.
  }
}

/** Fold state of one section, remembered across visits. */
export function useFoldState(id: string) {
  const [folded, setFoldedState] = useState(() => readFolded().includes(id));

  const setFolded = useCallback(
    (next: boolean) => {
      setFoldedState(next);
      writeFolded(id, next);
    },
    [id],
  );
  const toggle = useCallback(() => {
    setFoldedState((f) => {
      writeFolded(id, !f);
      return !f;
    });
  }, [id]);

  return { folded, toggle, setFolded };
}

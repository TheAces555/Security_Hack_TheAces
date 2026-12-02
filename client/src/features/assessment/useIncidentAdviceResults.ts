import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api.ts";

/** Polls the result of the independent worker. The browser never runs a generation. */
export function useIncidentAdviceResults<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let disposed = false;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const next = await api.get<T>(path);
        if (!disposed) { setData(next); setFailed(false); setErrorCode(null); }
      } catch (error) {
        if (!disposed) {
          setFailed(true);
          setErrorCode(error instanceof ApiError ? error.code : null);
        }
      } finally { pending = false; }
    };
    void refresh();
    const interval = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [path, revision]);
  return { data, failed, errorCode, refresh: () => setRevision((version) => version + 1) };
}

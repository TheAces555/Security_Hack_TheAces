import type { ApiErrorBody } from "@ccc/shared";
import { supabase } from "./supabase.ts";

const BASE = import.meta.env.VITE_API_URL || "/api";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const headers: Record<string, string> = {};
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "NETWORK", "אין חיבור לשרת");
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as ApiErrorBody | null;
    if (err?.error?.code) throw new ApiError(res.status, err.error.code, err.error.message, err.error.details);
    if ([502, 503, 504].includes(res.status)) {
      // Vite's proxy can return a gateway error without the API's JSON error body.
      throw new ApiError(res.status, "SERVER_DOWN", "שרת המערכת לא פועל. בטרמינל של npm run dev חפשו את השגיאה בשורות [server]");
    }
    throw new ApiError(res.status, "HTTP_ERROR", `השרת החזיר שגיאה ${res.status}`);
  }
  return (await res.json()) as T;
}

/** Server calls with the user's Supabase JWT attached. Throws ApiError with the server's message. */
export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
};

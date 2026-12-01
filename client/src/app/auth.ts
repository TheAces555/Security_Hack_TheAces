import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import type { MeResponse } from "@ccc/shared";
import { api, ApiError } from "../lib/api.ts";
import { supabase, supabaseConfigured } from "../lib/supabase.ts";

interface AuthState {
  status: "loading" | "signed-out" | "signed-in" | "error";
  session: Session | null;
  me: MeResponse | null;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

/** Session + profile (from GET /api/me). Initialised once by initAuth(). */
export const useAuth = create<AuthState>()((set) => ({
  status: "loading",
  session: null,
  me: null,
  error: null,
  async signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "אימייל או סיסמה שגויים" : error.message);
  },
  async signOut() {
    await supabase.auth.signOut();
    set({ status: "signed-out", session: null, me: null });
  },
}));

async function loadMe(session: Session | null) {
  if (!session) {
    useAuth.setState({ status: "signed-out", session: null, me: null, error: null });
    return;
  }
  try {
    const me = await api.get<MeResponse>("/me");
    useAuth.setState({ status: "signed-in", session, me, error: null });
  } catch (e) {
    const message = e instanceof ApiError && e.status === 403 ? "החשבון לא משויך לעירייה או לגוף מורשה" : e instanceof Error ? e.message : "שגיאה בטעינת המשתמש";
    useAuth.setState({ status: "error", session, me: null, error: message });
  }
}

let started = false;
export function initAuth() {
  if (started) return;
  started = true;
  if (!supabaseConfigured) {
    useAuth.setState({ status: "error", error: "חסרים VITE_SUPABASE_URL ו-VITE_SUPABASE_ANON_KEY בקובץ ‎.env" });
    return;
  }
  void supabase.auth.getSession().then(({ data }) => loadMe(data.session));
  supabase.auth.onAuthStateChange((event, session) => {
    // Supabase repeats SIGNED_IN whenever the tab becomes visible again. For the user who is
    // already loaded that is only a session update: reloading would restart every screen.
    const { status, me } = useAuth.getState();
    const sameUser = status === "signed-in" && session?.user.id === me?.profile.user_id;
    if (event === "TOKEN_REFRESHED" || (event === "SIGNED_IN" && sameUser)) useAuth.setState({ session });
    else if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void loadMe(session);
  });
}

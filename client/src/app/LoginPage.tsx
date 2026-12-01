import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { HOME_ROUTE } from "@ccc/shared";
import { useAuth } from "./auth.ts";
import { Button } from "./ui.tsx";

export function LoginPage() {
  const { status, me, signIn, error: configError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "signed-in" && me) return <Navigate to={HOME_ROUTE[me.profile.role]} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "הכניסה נכשלה");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-ink">מרכז שליטה עירוני</h1>
        <p className="mt-1 text-sm text-ink-2">כניסה לעובדי העירייה ולגופים המדווחים</p>

        <form onSubmit={submit} className="mt-8 flex flex-col gap-4 rounded-lg border border-line bg-surface p-6">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-2">אימייל</span>
            <input
              type="email"
              dir="ltr"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 rounded-md border border-line-strong bg-surface px-3 text-start text-ink focus:border-green-ink focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-2">סיסמה</span>
            <input
              type="password"
              dir="ltr"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 rounded-md border border-line-strong bg-surface px-3 text-start text-ink focus:border-green-ink focus:outline-none"
            />
          </label>
          {status === "error" && configError && !error && (
            <p role="alert" className="text-sm text-status-down">
              {configError}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-status-down">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={busy} className="mt-2 h-10">
            {busy ? "נכנס…" : "כניסה"}
          </Button>
        </form>
        <p className="mt-4 text-xs text-ink-3">סביבת הדגמה. כל הנתונים במערכת בדויים.</p>
      </div>
    </div>
  );
}

/**
 * One environment loader for the server, the scripts and Vite.
 * Forgiving on purpose, so a teammate's setup works without hand-editing:
 *   - reads .env from the repo root, and also from server/ or client/ if someone put it there
 *   - accepts older names (NEXT_PUBLIC_SUPABASE_URL, VITE_*, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 *   - turns a dashboard link (supabase.com/dashboard/project/<ref>) into the API URL
 * Values already set in the process environment always win.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CANDIDATES = [".env", ".env.local", "server/.env", "client/.env"];

function parse(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).replace(/^export\s+/, "").trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    out[key] = value;
  }
  return out;
}

/** Normalises a Supabase URL: dashboard link → https://<ref>.supabase.co, trailing slashes removed. */
export function normaliseSupabaseUrl(url) {
  if (!url) return url;
  const dash = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dash) return `https://${dash[1]}.supabase.co`;
  return url.trim().replace(/\/(rest|auth)\/v1\/?$/, "").replace(/\/+$/, "");
}

/**
 * Loads and normalises the environment. Returns { env, files } where files are the .env files read.
 * Mutates process.env (without overriding existing values) when `apply` is true.
 */
export function loadEnv({ apply = true } = {}) {
  const files = [];
  const fromFiles = {};
  for (const rel of CANDIDATES) {
    const p = join(ROOT, rel);
    if (!existsSync(p)) continue;
    files.push(rel);
    for (const [k, v] of Object.entries(parse(readFileSync(p, "utf8")))) if (v !== "" && fromFiles[k] === undefined) fromFiles[k] = v;
  }
  const env = { ...fromFiles };
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && v !== "") env[k] = v;

  const first = (...keys) => keys.map((k) => env[k]).find((v) => v && v.length > 0);
  const url = normaliseSupabaseUrl(first("SUPABASE_URL", "VITE_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"));
  const anon = first("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const secret = first("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY");

  if (url) env.SUPABASE_URL = env.VITE_SUPABASE_URL = url;
  if (anon) env.SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY = anon;
  if (secret) env.SUPABASE_SERVICE_ROLE_KEY = secret;

  if (apply) for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined || process.env[k] === "") process.env[k] = v;
  return { env, files };
}

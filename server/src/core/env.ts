import { z } from "zod";
// Shared loader (also used by Vite and npm run doctor): finds .env and accepts older variable names.
import { loadEnv } from "../../../tools/env.mjs";

loadEnv();

/** Validated server configuration. Fails fast with a readable message when .env is incomplete. */
const Env = z.object({
  SUPABASE_URL: z.url({ message: "SUPABASE_URL is missing or not a URL (see .env.example)" }),
  SUPABASE_ANON_KEY: z.string().min(20, "SUPABASE_ANON_KEY is missing (see .env.example)"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, "SUPABASE_SERVICE_ROLE_KEY is missing (see .env.example)"),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-5-5"),
  // Set once the Colab AI engine is ported into server/src/ai/gemini.ts. Until then the
  // deterministic fallback runs, so the rest of the app never depends on this being set.
  GEMINI_API_KEY: z.string().optional().default(""),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
});

export type ServerEnv = z.infer<typeof Env>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = Env.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.message}`).join("\n");
    const legacy = Object.keys(process.env).filter((k) => k.startsWith("NEXT_PUBLIC_"));
    const hint = legacy.length ? `\nFound old variable names (${legacy.join(", ")}): this project uses the names in .env.example.` : "";
    throw new Error(`Server configuration is incomplete:\n${lines}${hint}\nCopy .env.example to .env in the repo root (next to package.json) and fill it in.`);
  }
  cached = parsed.data;
  return cached;
}

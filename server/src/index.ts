import { pathToFileURL } from "node:url";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { adminRouter } from "./admin/router.ts";
import { aiRouter } from "./ai/router.ts";
import { analysisRouter } from "./analysis/router.ts";
import { env } from "./core/env.ts";
import { errorHandler, notFound } from "./core/errors.ts";
import { meRouter } from "./core/meRoute.ts";
import { publicRateLimit } from "./core/rateLimit.ts";
import { handlingRouter } from "./handling/router.ts";
import { ingestionRouter } from "./ingestion/router.ts";

export function createApp() {
  const config = env();
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", false); // set to 1 behind a single reverse proxy so req.ip is the client
  app.use(helmet());
  app.use(
    cors({
      origin: config.CORS_ORIGINS.split(",").map((o) => o.trim()),
      allowedHeaders: ["Authorization", "Content-Type", "X-Agency-Key"],
      methods: ["GET", "POST"],
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", publicRateLimit, (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.use("/api", meRouter);
  app.use("/api", adminRouter); // foundation: system administration
  // Team routers. Each team defines full paths and its own auth inside (see shared/contracts.md).
  app.use("/api", ingestionRouter); // Team A
  app.use("/api", handlingRouter); // Team B
  app.use("/api", analysisRouter); // Team C
  app.use("/api", aiRouter); // Team C

  app.use("/api", (_req, _res, next) => next(notFound("No such API route")));
  app.use(errorHandler);
  return app;
}

// pathToFileURL handles Windows drive letters, backslashes and non-ASCII folders (e.g. "מסמכים");
// a hand-built `file://${argv[1]}` never matches there, so the server silently never listened.
const isEntryPoint = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  try {
    const { PORT } = env();
    createApp().listen(PORT, () => console.log(`[server] listening on http://localhost:${PORT}`));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

import { ipKeyGenerator, rateLimit } from "express-rate-limit";

/** External agencies: 60 submissions per minute per key/user (falls back to IP). */
export const agencyRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.agency ? `agency:${req.agency.keyId ?? req.agency.userId}` : `ip:${ipKeyGenerator(req.ip ?? "unknown")}`),
  message: { error: { code: "RATE_LIMITED", message: "Too many requests, slow down" } },
});

/** City users: generous limit per user to stop runaway clients. */
export const cityRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.city ? `city-user:${req.city.userId}` : `ip:${ipKeyGenerator(req.ip ?? "unknown")}`),
  message: { error: { code: "RATE_LIMITED", message: "Too many requests, slow down" } },
});

/** Unauthenticated endpoints (login-adjacent, health): per IP. */
export const publicRateLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false });

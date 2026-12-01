// Vercel serverless entry point. Vercel calls this function for every request to /api/* (see
// the rewrite in vercel.json); the Express app itself still does the real routing by path.
import { createApp } from "../server/src/index.ts";

export default createApp();

import { pathToFileURL } from "node:url";
import { runIncidentWorkflowWorker } from "./incidentWorkflowWorker.ts";
import { getPythonServiceSettings } from "./pythonClient.ts";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.CRISISMIND_AI_WORKER_ENABLED !== "true" || !getPythonServiceSettings()) {
    console.error("[incident-ai-worker] explicitly enable the worker and configure the private AI service before starting");
    process.exitCode = 1;
  } else {
    const stop = new AbortController();
    process.once("SIGINT", () => stop.abort());
    process.once("SIGTERM", () => stop.abort());
    console.log("[incident-ai-worker] polling the incident queue every 30 seconds");
    await runIncidentWorkflowWorker(stop.signal);
  }
}

import { HttpError } from "../core/errors.ts";
import type { ExerciseBriefingData } from "@ccc/shared";
import type { DecisionCase } from "./decisionAdapter.ts";
import { validateDecisionResponse } from "./decisionResponse.ts";
import { AiResponseValidationError, pythonValidationRejection, typescriptValidationRejection } from "./responseErrors.ts";

const MAX_REPLY_BYTES = 150_000;
const MAX_REQUEST_BYTES = 150_000;
interface ServiceSettings { url: string; token: string; timeoutMs: number }

export function getPythonServiceSettings(): ServiceSettings | null {
  const token = process.env.CRISISMIND_AI_SERVICE_TOKEN?.trim() ?? "";
  const timeoutMs = Number(process.env.CRISISMIND_AI_HTTP_TIMEOUT_MS ?? "20000");
  if (token.length < 32 || /\s/.test(token) || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 185_000) return null;
  try {
    const address = new URL(process.env.CRISISMIND_AI_SERVICE_URL ?? "");
    if (address.username || address.password || address.search || address.hash || address.pathname !== "/") return null;
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(address.hostname);
    if (address.protocol !== "https:" && !(loopback && address.protocol === "http:")) return null;
    return { url: new URL("/v1/decide", address).href, token, timeoutMs };
  } catch {
    return null;
  }
}

const unavailable = () => new HttpError(503, "AI_UNAVAILABLE", "The exercise AI service is unavailable");
const deadline = () => new HttpError(504, "AI_TIMEOUT", "The exercise AI service exceeded its deadline");

async function readReply(reply: Response): Promise<unknown> {
  const reader = reply.body?.getReader();
  if (!reader) throw typescriptValidationRejection("TS_RESPONSE_BODY_MISSING");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const decode = (bytes?: Uint8Array) => {
    try {
      return decoder.decode(bytes, { stream: bytes !== undefined });
    } catch {
      throw typescriptValidationRejection("TS_RESPONSE_INVALID_UTF8");
    }
  };
  let body = "";
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_REPLY_BYTES) {
        void reader.cancel().catch(() => {});
        throw typescriptValidationRejection("TS_RESPONSE_TOO_LARGE");
      }
      body += decode(part.value);
    }
    body += decode();
    try {
      return JSON.parse(body) as unknown;
    } catch {
      throw typescriptValidationRejection("TS_RESPONSE_INVALID_JSON");
    }
  } finally {
    reader.releaseLock();
  }
}

async function requestService(payload: unknown, settings: ServiceSettings | null, send: typeof fetch) {
  if (!settings) throw unavailable();
  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body) > MAX_REQUEST_BYTES) {
    throw new HttpError(413, "AI_INPUT_TOO_LARGE", "The exercise exceeds the AI request size limit");
  }
  const signal = AbortSignal.timeout(settings.timeoutMs);
  try {
    const reply = await send(settings.url, {
      method: "POST", headers: { Authorization: `Bearer ${settings.token}`, "Content-Type": "application/json" },
      body, redirect: "error", signal,
    });
    if (reply.status === 504) throw deadline();
    if (reply.status === 502) {
      const body = await readReply(reply).catch((error: unknown) => {
        if (error instanceof AiResponseValidationError) return null;
        throw error;
      });
      const rejection = pythonValidationRejection(body);
      if (rejection) throw rejection;
    }
    if (!reply.ok) throw unavailable();
    return await readReply(reply);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (signal.aborted) throw deadline();
    throw unavailable();
  }
}

export async function requestDecision(input: DecisionCase, settings = getPythonServiceSettings(), send = fetch) {
  return validateDecisionResponse(await requestService(input.request, settings, send), input);
}

export async function revalidateDecisionEvidence(input: DecisionCase, previous: ExerciseBriefingData, settings = getPythonServiceSettings(), send = fetch) {
  const reply = await requestService({
    case: input.request,
    review: {
      draft: {
        status: previous.status, missing_information: previous.missingInformation,
        recommendations: previous.recommendations.map(({ candidateId, rationaleHe, citations }) => ({
          candidate_id: candidateId, rationale: rationaleHe,
          evidence: citations.map(({ chunkId, quote }) => ({ chunk_id: chunkId, quote })),
        })),
      },
      ineligible_candidate_ids: previous.coverage?.withoutEvidence.map(({ candidateId }) => candidateId) ?? [],
    },
  }, settings && { ...settings, url: new URL("/v1/revalidate", settings.url).href, timeoutMs: Math.min(5_000, settings.timeoutMs) }, send);
  if (!reply || typeof reply !== "object" || !("valid" in reply) || typeof reply.valid !== "boolean") throw unavailable();
  return reply.valid;
}

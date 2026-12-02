import { z } from "zod";
import { HttpError } from "../core/errors.ts";

// Accept only diagnostic codes defined by the Python decision service.
const pythonRejection = z.strictObject({ detail: z.discriminatedUnion("stage", [
  z.strictObject({
    code: z.literal("AI_RESPONSE_INVALID"), stage: z.literal("python_schema_validation"),
    rule: z.enum([
      "PY_SCHEMA_EMPTY_RESPONSE", "PY_SCHEMA_INVALID_JSON", "PY_SCHEMA_REQUIRED_FIELD",
      "PY_SCHEMA_UNEXPECTED_FIELD", "PY_SCHEMA_INVALID_ENUM", "PY_SCHEMA_MIN_LENGTH",
      "PY_SCHEMA_MAX_LENGTH", "PY_SCHEMA_WRONG_TYPE", "PY_SCHEMA_INVALID",
    ]),
  }),
  z.strictObject({
    code: z.literal("AI_RESPONSE_INVALID"), stage: z.literal("python_output_validation"),
    rule: z.enum([
      "PY_OUTPUT_CANDIDATE_DUPLICATE", "PY_OUTPUT_CANDIDATE_UNKNOWN", "PY_OUTPUT_MISSING_INFORMATION_BLANK",
      "PY_OUTPUT_ABSTENTION_WITH_RECOMMENDATIONS", "PY_OUTPUT_ABSTENTION_WITHOUT_MISSING_INFORMATION",
      "PY_OUTPUT_RECOMMENDATIONS_REQUIRED", "PY_OUTPUT_SUPPORTED_WITH_GAPS", "PY_OUTPUT_PARTIAL_WITHOUT_GAPS",
      "PY_OUTPUT_RATIONALE_BLANK", "PY_OUTPUT_CITATION_SOURCE_NOT_RETRIEVED",
      "PY_OUTPUT_CITATION_QUOTE_LENGTH", "PY_OUTPUT_CITATION_QUOTE_NOT_LITERAL",
      "PY_OUTPUT_EVIDENCE_ID_UNKNOWN",
      "PY_OUTPUT_CANDIDATE_NOT_ELIGIBLE", "PY_OUTPUT_EVIDENCE_NOT_ELIGIBLE",
    ]),
  }),
]) });

type DiagnosticStage = z.infer<typeof pythonRejection>["detail"]["stage"] | "typescript_response_validation";

export class AiResponseValidationError extends HttpError {
  constructor(readonly stage: DiagnosticStage, readonly rule: string) {
    super(502, "AI_RESPONSE_INVALID", "The AI response did not pass the decision contract", { stage, rule });
  }
}

export function pythonValidationRejection(raw: unknown): AiResponseValidationError | null {
  const parsed = pythonRejection.safeParse(raw);
  if (!parsed.success) return null;
  const { stage, rule } = parsed.data.detail;
  return new AiResponseValidationError(stage, rule);
}

export function typescriptValidationRejection(rule: string) {
  return new AiResponseValidationError("typescript_response_validation", rule);
}

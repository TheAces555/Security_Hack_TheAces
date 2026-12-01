from pydantic import ValidationError


class DecisionValidationError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


class DraftSchemaError(DecisionValidationError):
    stage = "schema_validation"


class DraftOutputError(DecisionValidationError):
    stage = "output_validation"


_SCHEMA_RULES = {
    "json_invalid": "PY_SCHEMA_INVALID_JSON",
    "missing": "PY_SCHEMA_REQUIRED_FIELD",
    "extra_forbidden": "PY_SCHEMA_UNEXPECTED_FIELD",
    "literal_error": "PY_SCHEMA_INVALID_ENUM",
    "too_short": "PY_SCHEMA_MIN_LENGTH",
    "too_long": "PY_SCHEMA_MAX_LENGTH",
    "model_type": "PY_SCHEMA_WRONG_TYPE",
    "list_type": "PY_SCHEMA_WRONG_TYPE",
    "string_type": "PY_SCHEMA_WRONG_TYPE",
}


def schema_error(exc: ValidationError) -> DraftSchemaError:
    # Error kinds come from Pydantic. Field paths, raw inputs and messages may contain model output.
    issues = exc.errors(include_input=False, include_context=False, include_url=False)
    kind = issues[0]["type"] if issues else ""
    return DraftSchemaError(_SCHEMA_RULES.get(kind, "PY_SCHEMA_INVALID"), "Invalid decision draft schema")

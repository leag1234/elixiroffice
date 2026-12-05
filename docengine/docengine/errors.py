"""Engine error type and code table (spec section 3.4)."""


class EngineError(Exception):
    """An error with a stable machine-readable code.

    code: one of the spec 3.4 codes (bad_request, unauthorized,
    file_too_large, unsupported_format, encrypted_input, corrupt_input,
    limit_exceeded, conversion_timeout, script_error, busy, internal_error).
    x2t_code: raw x2t exit code when relevant.
    http: HTTP status to use when served over the API.
    retryable: whether a client may retry the same request.
    """

    def __init__(self, code, message, x2t_code=None, http=None, retryable=False):
        super().__init__(message)
        self.code = code
        self.message = message
        self.x2t_code = x2t_code
        self.http = http if http is not None else _DEFAULT_HTTP.get(code, 500)
        self.retryable = retryable

    def to_dict(self):
        d = {"code": self.code, "message": self.message}
        if self.x2t_code is not None:
            d["x2t_code"] = self.x2t_code
        if self.retryable:
            d["retryable"] = True
        return d


_DEFAULT_HTTP = {
    "bad_request": 400,
    "unauthorized": 401,
    "file_too_large": 413,
    "unsupported_format": 415,
    "encrypted_input": 422,
    "corrupt_input": 422,
    "limit_exceeded": 422,
    "conversion_timeout": 422,
    "script_error": 422,
    "busy": 503,
    "internal_error": 500,
}

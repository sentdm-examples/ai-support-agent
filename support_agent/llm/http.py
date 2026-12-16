"""Shared HTTP plumbing for the two model clients. No request or answer text is ever logged or put in an error."""

from __future__ import annotations

import json
from typing import Any

import httpx

from .types import ModelError

MAX_RESPONSE_BYTES = 1_000_000


class HttpModel:
    def __init__(self, base_url: str, timeout: float, client: httpx.Client | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self._client = client or httpx.Client(timeout=httpx.Timeout(timeout), follow_redirects=False)
        self._owns_client = client is None

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def _post(self, path: str, headers: dict[str, str], body: dict[str, Any]) -> dict[str, Any]:
        try:
            response = self._client.post(self.base_url + path, headers=headers, content=json.dumps(body))
        except httpx.TimeoutException:
            raise ModelError("timeout") from None
        except httpx.HTTPError:
            raise ModelError("unreachable") from None
        status = response.status_code
        if status in (401, 403):
            raise ModelError("auth", f"HTTP {status}")
        if status == 429:
            raise ModelError("rate_limited", "HTTP 429")
        if status >= 500:
            raise ModelError("server", f"HTTP {status}")
        if status >= 400:
            raise ModelError("bad_response", f"HTTP {status}")
        if len(response.content) > MAX_RESPONSE_BYTES:
            raise ModelError("bad_response", "the answer is too large")
        try:
            document = response.json()
        except ValueError:
            raise ModelError("bad_response", "the answer is not JSON") from None
        if not isinstance(document, dict):
            raise ModelError("bad_response", "the answer is not a JSON object")
        return document


def arguments_object(raw: object) -> dict[str, Any] | None:
    """The tool arguments as an object, or None when the model sent anything else."""
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw) if raw.strip() else {}
        except ValueError:
            return None
        return parsed if isinstance(parsed, dict) else None
    return None


def count(value: object) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0

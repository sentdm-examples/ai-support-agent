"""Chat completions client for OpenAI and for any compatible server, such as OpenRouter or a local one."""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any

import httpx

from .http import HttpModel, arguments_object, count
from .types import ModelError, ModelMessage, ModelReply, ToolCall, ToolSpec

DEFAULT_BASE_URL = "https://api.openai.com/v1"


def _wire_messages(system: str, messages: Sequence[ModelMessage]) -> list[dict[str, Any]]:
    wire: list[dict[str, Any]] = [{"role": "system", "content": system}]
    for message in messages:
        if message.role == "tool":
            wire.append({"role": "tool", "tool_call_id": message.tool_call_id, "content": message.content})
        elif message.role == "assistant" and message.tool_calls:
            wire.append(
                {
                    "role": "assistant",
                    "content": message.content or None,
                    "tool_calls": [
                        {
                            "id": call.id,
                            "type": "function",
                            "function": {"name": call.name, "arguments": json.dumps(call.arguments or {})},
                        }
                        for call in message.tool_calls
                    ],
                }
            )
        else:
            wire.append({"role": message.role, "content": message.content})
    return wire


class OpenAIModel(HttpModel):
    is_language_model = True

    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        base_url: str = "",
        timeout: float = 8.0,
        client: httpx.Client | None = None,
    ) -> None:
        super().__init__(base_url or DEFAULT_BASE_URL, timeout, client)
        self._api_key = api_key
        self.model = model
        self.label = f"openai/{model}" if "/" not in model else model

    def complete(
        self, system: str, messages: Sequence[ModelMessage], tools: Sequence[ToolSpec], *, max_tokens: int
    ) -> ModelReply:
        body: dict[str, Any] = {
            "model": self.model,
            "max_tokens": max_tokens,
            "messages": _wire_messages(system, messages),
        }
        if tools:
            body["tools"] = [
                {
                    "type": "function",
                    "function": {"name": tool.name, "description": tool.description, "parameters": tool.parameters},
                }
                for tool in tools
            ]
        headers = {"authorization": f"Bearer {self._api_key}", "content-type": "application/json"}
        document = self._post("/chat/completions", headers, body)
        choices = document.get("choices")
        first = choices[0] if isinstance(choices, list) and choices else None
        message = first.get("message") if isinstance(first, dict) else None
        if not isinstance(message, dict):
            raise ModelError("bad_response", "no message")
        text = message.get("content")
        calls: list[ToolCall] = []
        raw_calls = message.get("tool_calls")
        for raw in raw_calls if isinstance(raw_calls, list) else []:
            function = raw.get("function") if isinstance(raw, dict) else None
            if not isinstance(function, dict):
                continue
            call_id, name = raw.get("id"), function.get("name")
            if isinstance(call_id, str) and isinstance(name, str):
                calls.append(ToolCall(call_id, name, arguments_object(function.get("arguments"))))
        usage = document.get("usage")
        usage = usage if isinstance(usage, dict) else {}
        return ModelReply(
            text.strip() if isinstance(text, str) else "",
            tuple(calls),
            count(usage.get("prompt_tokens")),
            count(usage.get("completion_tokens")),
        )

"""Anthropic Messages API client, over plain HTTP so there is no extra dependency."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import httpx

from .http import HttpModel, arguments_object, count
from .types import ModelError, ModelMessage, ModelReply, ToolCall, ToolSpec

DEFAULT_BASE_URL = "https://api.anthropic.com"
API_VERSION = "2023-06-01"


def _wire_messages(messages: Sequence[ModelMessage]) -> list[dict[str, Any]]:
    wire: list[dict[str, Any]] = []
    for message in messages:
        if message.role == "tool":
            block = {"type": "tool_result", "tool_use_id": message.tool_call_id, "content": message.content}
            if wire and wire[-1]["role"] == "user" and isinstance(wire[-1]["content"], list):
                wire[-1]["content"].append(block)
            else:
                wire.append({"role": "user", "content": [block]})
        elif message.role == "assistant" and message.tool_calls:
            blocks: list[dict[str, Any]] = [{"type": "text", "text": message.content}] if message.content else []
            blocks += [
                {"type": "tool_use", "id": call.id, "name": call.name, "input": call.arguments or {}}
                for call in message.tool_calls
            ]
            wire.append({"role": "assistant", "content": blocks})
        else:
            wire.append({"role": message.role, "content": message.content})
    return wire


class AnthropicModel(HttpModel):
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
        self.label = f"anthropic/{model}"

    def complete(
        self, system: str, messages: Sequence[ModelMessage], tools: Sequence[ToolSpec], *, max_tokens: int
    ) -> ModelReply:
        body: dict[str, Any] = {
            "model": self.model,
            "max_tokens": max_tokens,
            "system": system,
            "messages": _wire_messages(messages),
        }
        if tools:
            body["tools"] = [
                {"name": tool.name, "description": tool.description, "input_schema": tool.parameters} for tool in tools
            ]
        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": API_VERSION,
            "content-type": "application/json",
        }
        document = self._post("/v1/messages", headers, body)
        content = document.get("content")
        if not isinstance(content, list):
            raise ModelError("bad_response", "no content")
        texts: list[str] = []
        calls: list[ToolCall] = []
        for block in content:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "text" and isinstance(block.get("text"), str):
                texts.append(block["text"])
            elif block.get("type") == "tool_use":
                call_id, name = block.get("id"), block.get("name")
                if isinstance(call_id, str) and isinstance(name, str):
                    calls.append(ToolCall(call_id, name, arguments_object(block.get("input"))))
        usage = document.get("usage")
        usage = usage if isinstance(usage, dict) else {}
        return ModelReply(
            "\n".join(texts).strip(),
            tuple(calls),
            count(usage.get("input_tokens")),
            count(usage.get("output_tokens")),
        )

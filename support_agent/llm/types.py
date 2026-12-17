"""What the agent needs from a model, and nothing provider specific."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

ErrorKind = Literal["timeout", "unreachable", "auth", "rate_limited", "server", "bad_response", "not_configured"]


class ModelError(Exception):
    """A model call failed. The message never holds the request, the answer or a key, only the kind."""

    def __init__(self, kind: ErrorKind, detail: str = "") -> None:
        super().__init__(f"model call failed: {kind}" + (f" ({detail})" if detail else ""))
        self.kind: ErrorKind = kind


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    #: A JSON schema object for the arguments.
    parameters: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    #: The arguments the model sent. `None` when they were not a JSON object.
    arguments: dict[str, Any] | None


@dataclass(frozen=True)
class ModelMessage:
    """One turn. `assistant` may carry tool calls, `tool` answers one call by id."""

    role: Literal["user", "assistant", "tool"]
    content: str = ""
    tool_calls: tuple[ToolCall, ...] = ()
    tool_call_id: str | None = None


@dataclass(frozen=True)
class ModelReply:
    text: str
    tool_calls: tuple[ToolCall, ...] = ()
    input_tokens: int = 0
    output_tokens: int = 0
    extras: dict[str, Any] = field(default_factory=dict)


class ChatModel(Protocol):
    #: Provider and model as shown in the console, for example `openai/gpt-4.1`.
    label: str
    #: False for the offline stand in, so the console never presents it as a language model.
    is_language_model: bool

    def complete(
        self, system: str, messages: Sequence[ModelMessage], tools: Sequence[ToolSpec], *, max_tokens: int
    ) -> ModelReply: ...

    def close(self) -> None: ...

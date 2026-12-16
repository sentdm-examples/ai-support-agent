"""Stand ins for a language model. They are fakes: a run that uses them says nothing about a real model."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

from support_agent.llm.types import ModelError, ModelMessage, ModelReply, ToolCall, ToolSpec

Step = ModelReply | ModelError | Callable[[str, Sequence[ModelMessage]], ModelReply]


@dataclass
class ScriptedModel:
    """Returns the scripted steps in order and records every call. The last step repeats when `repeat` is set."""

    steps: list[Step]
    repeat: bool = False
    label: str = "fake/scripted"
    is_language_model: bool = True
    calls: list[list[ModelMessage]] = field(default_factory=list)
    systems: list[str] = field(default_factory=list)
    tools_seen: list[tuple[str, ...]] = field(default_factory=list)

    def complete(
        self, system: str, messages: Sequence[ModelMessage], tools: Sequence[ToolSpec], *, max_tokens: int
    ) -> ModelReply:
        self.calls.append(list(messages))
        self.systems.append(system)
        self.tools_seen.append(tuple(tool.name for tool in tools))
        index = len(self.calls) - 1
        if index >= len(self.steps):
            if not (self.repeat and self.steps):
                raise AssertionError("the scripted model was called more often than scripted")
            index = len(self.steps) - 1
        step = self.steps[index]
        if isinstance(step, ModelError):
            raise step
        if isinstance(step, ModelReply):
            return step
        return step(system, messages)

    def close(self) -> None:
        return None


def say(text: str) -> ModelReply:
    return ModelReply(text)


def call(name: str, **arguments: object) -> ModelReply:
    return ModelReply("", (ToolCall(f"call-{name}", name, dict(arguments)),))


def calls(*items: tuple[str, dict[str, object]]) -> ModelReply:
    return ModelReply(
        "", tuple(ToolCall(f"call-{index}", name, arguments) for index, (name, arguments) in enumerate(items))
    )


def answering(answers: dict[str, str]) -> ScriptedModel:
    """A model that answers a text containing a key with the matching text, and says nothing for any other text."""

    def respond(_system: str, messages: Sequence[ModelMessage]) -> ModelReply:
        last = messages[-1].content.lower()
        return ModelReply(next((text for key, text in answers.items() if key in last), ""))

    return ScriptedModel([respond], repeat=True, label="fake/answering")


def silent() -> ScriptedModel:
    """A model that always returns an empty answer, so every turn is a miss."""
    return answering({})

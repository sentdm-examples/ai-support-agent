"""Builds the model named by the settings."""

from __future__ import annotations

from collections.abc import Sequence

from ..config import Settings
from ..knowledge import Knowledge, render
from .anthropic import AnthropicModel
from .offline import OfflineModel
from .openai import OpenAIModel
from .types import ChatModel, ModelError, ModelMessage, ModelReply, ToolSpec


def build_model(settings: Settings, knowledge: Knowledge) -> ChatModel:
    """The model for `settings`. A missing key raises `ModelError("not_configured")` at the first call, not here."""
    provider = settings.llm_provider
    if provider == "offline":
        values = {"business_name": settings.business_name, "support_hours": settings.support_hours}
        facts = [(fact.title, render(fact.text, **values)) for fact in knowledge.facts]
        return OfflineModel(facts, knowledge.order_prefix)
    if not settings.llm_api_key:
        return MissingKeyModel(provider)
    model = settings.resolved_llm_model
    timeout = settings.llm_timeout_seconds
    if provider == "openai":
        return OpenAIModel(settings.llm_api_key, model, base_url=settings.llm_base_url, timeout=timeout)
    return AnthropicModel(settings.llm_api_key, model, base_url=settings.llm_base_url, timeout=timeout)


class MissingKeyModel:
    """Stands in when LLM_API_KEY is empty. Every call fails, so every customer text goes to a person."""

    is_language_model = True

    def __init__(self, provider: str) -> None:
        self.label = f"{provider} (no key set)"

    def complete(
        self, system: str, messages: Sequence[ModelMessage], tools: Sequence[ToolSpec], *, max_tokens: int
    ) -> ModelReply:
        raise ModelError("not_configured")

    def close(self) -> None:
        return None

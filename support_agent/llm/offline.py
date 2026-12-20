"""A rule based stand in for a model, so the demo and the tests run with no key. It is not a language model.

It looks for an order number and calls the order tool, picks the fact that shares the most words with the text, and
calls the hand off tool when no fact fits. The console says so wherever it names the model.
"""

from __future__ import annotations

import json
import re
from collections.abc import Sequence

from .types import ModelMessage, ModelReply, ToolCall, ToolSpec

STOP_WORDS = frozenset(
    [
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "can",
        "could",
        "do",
        "does",
        "for",
        "from",
        "have",
        "how",
        "i",
        "if",
        "in",
        "is",
        "it",
        "me",
        "my",
        "of",
        "on",
        "or",
        "our",
        "please",
        "so",
        "that",
        "the",
        "their",
        "there",
        "this",
        "to",
        "us",
        "was",
        "we",
        "what",
        "when",
        "where",
        "which",
        "who",
        "will",
        "with",
        "would",
        "you",
        "your",
    ]
)
ORDER_WORDS = frozenset({"order", "orders", "tracking", "track", "package", "parcel"})
MIN_SCORE = 2


def _stem(word: str) -> str:
    return word[:-1] if len(word) > 3 and word.endswith("s") else word


def _words(text: str) -> set[str]:
    return {_stem(word) for word in re.findall(r"[a-z0-9]+", text.lower()) if word not in STOP_WORDS}


class OfflineModel:
    is_language_model = False

    def __init__(self, facts: Sequence[tuple[str, str]], order_prefix: str) -> None:
        self.label = "offline stand in (rules, not a language model)"
        self._facts = [(_words(title), _words(text), text) for title, text in facts]
        self._order = re.compile(rf"(?<![A-Za-z0-9]){re.escape(order_prefix)}[\s-]?(\d{{3,6}})(?![A-Za-z0-9])", re.I)
        self._prefix = order_prefix.upper()

    def close(self) -> None:
        return None

    def complete(
        self, system: str, messages: Sequence[ModelMessage], tools: Sequence[ToolSpec], *, max_tokens: int
    ) -> ModelReply:
        last = messages[-1]
        if last.role == "tool":
            return ModelReply(self._after_order(last.content))
        # Customer texts that follow each other reach the model as one turn, a text a line. The newest is the question.
        text = last.content.rsplit("\n", 1)[-1]
        match = self._order.search(text)
        if match:
            number = f"{self._prefix}-{match.group(1)}"
            return ModelReply("", (ToolCall("offline-1", "lookup_order", {"order_number": number}),))
        words = _words(text)
        if words & ORDER_WORDS:
            return ModelReply(
                f"Send the order number from your confirmation, like {self._prefix}-1234, and I will check it."
            )
        best, best_score = "", 0
        for title_words, text_words, fact in self._facts:
            # A word in the title counts double, so a plain question such as "what are your hours" finds its fact.
            score = 2 * len(words & title_words) + len(words & text_words - title_words)
            if score > best_score:
                best, best_score = fact, score
        if best_score >= MIN_SCORE:
            return ModelReply(best)
        note = "The offline stand in found no fact that fits."
        return ModelReply("", (ToolCall("offline-2", "hand_off", {"reason": "unsure", "note": note}),))

    @staticmethod
    def _after_order(content: str) -> str:
        try:
            result = json.loads(content)
        except ValueError:
            return "I could not read the order result."
        if not isinstance(result, dict) or not result.get("found"):
            return "No order matches that number for this phone number. Check the number in your confirmation text."
        eta = result.get("expected_delivery")
        later = f" Expected delivery: {eta}." if isinstance(eta, str) and eta else ""
        return f"Order {result['order_number']} is {result['status']}. Items: {result['items']}.{later}"

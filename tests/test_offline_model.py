from __future__ import annotations

import pytest

from support_agent.llm.offline import OfflineModel
from support_agent.llm.types import ModelMessage

from .agenthelp import OTHER, OWNER, STRANGER, make_rig


def rig():  # type: ignore[no-untyped-def]
    from support_agent.config import REPO_ROOT, Settings
    from support_agent.knowledge import load_knowledge, render

    settings = Settings.model_validate({"host": "127.0.0.1", "llm_provider": "offline"})
    knowledge = load_knowledge(REPO_ROOT / "knowledge" / "harbor.yaml", max_chars=1000)
    values = {"business_name": settings.business_name, "support_hours": settings.support_hours}
    return make_rig(OfflineModel([(f.title, render(f.text, **values)) for f in knowledge.facts], "HC"))


@pytest.fixture(scope="module")
def offline():  # type: ignore[no-untyped-def]
    return rig()


def test_it_says_plainly_that_it_is_not_a_language_model(offline) -> None:  # type: ignore[no-untyped-def]
    assert offline.model.is_language_model is False
    assert "not a language model" in offline.model.label


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("what are your opening hours", "7am to 4pm"),
        ("how much is shipping", "$5"),
        ("what is your return policy", "30 days"),
        ("can I pause my subscription", "Pause, skip or change"),
        ("which grind for french press", "coarse for French press"),
    ],
)
def test_it_answers_with_the_fact_that_shares_the_most_words(offline, text: str, expected: str) -> None:  # type: ignore[no-untyped-def]
    decision = offline.ask(text)
    assert decision.kind == "reply"
    assert expected in (decision.reply or "")


def test_it_looks_an_order_up_with_the_tool_for_the_sender(offline) -> None:  # type: ignore[no-untyped-def]
    decision = offline.ask("where is my order hc 1001", OWNER)
    assert decision.intent == "order_status"
    assert "Order HC-1001 is on its way" in (decision.reply or "")
    assert "Expected delivery" in (decision.reply or "")


def test_it_cannot_show_another_numbers_order(offline) -> None:  # type: ignore[no-untyped-def]
    decision = offline.ask("where is my order HC-1002", OWNER)
    assert decision.kind == "miss"
    assert "Lighthouse" not in (decision.reply or "")
    assert offline.ask("where is my order HC-1002", OTHER).kind == "reply"


def test_it_asks_for_the_order_number_when_there_is_none(offline) -> None:  # type: ignore[no-untyped-def]
    assert "order number" in (offline.ask("where is my package").reply or "")


@pytest.mark.parametrize("text", ["Do you sell espresso machines?", "what is the weather", "zzz"])
def test_it_hands_off_when_no_fact_fits(offline, text: str) -> None:  # type: ignore[no-untyped-def]
    decision = offline.ask(text, STRANGER)
    assert (decision.kind, decision.reason) == ("handoff", "ai_unsure")


def test_it_reads_a_broken_tool_result_without_failing(offline) -> None:  # type: ignore[no-untyped-def]
    reply = offline.model.complete(
        "S", [ModelMessage("user", "x"), ModelMessage("tool", "not json")], [], max_tokens=10
    )
    assert reply.text


def test_it_answers_the_latest_text_when_earlier_customer_texts_were_merged_into_it(offline) -> None:  # type: ignore[no-untyped-def]
    """Texts held for quiet hours are not in the history, so the customer's texts reach the model as one merged turn."""
    merged = "Where is my order HC-1003?\nWhere is order HC-1001?"
    reply = offline.model.complete("S", [ModelMessage("user", merged)], [], max_tokens=10)
    assert reply.tool_calls[0].arguments == {"order_number": "HC-1001"}

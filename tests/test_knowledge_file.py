from __future__ import annotations

from pathlib import Path

import pytest

from support_agent.config import REPO_ROOT
from support_agent.knowledge import KnowledgeError, load_knowledge, normalize, parse_knowledge

SHIPPED = Path(REPO_ROOT / "knowledge" / "harbor.yaml")


def problems_for(text: str) -> list[str]:
    with pytest.raises(KnowledgeError) as caught:
        parse_knowledge(text, max_chars=1000)
    return caught.value.problems


def valid_file() -> str:
    return SHIPPED.read_text()


def test_the_shipped_file_loads_with_every_section() -> None:
    knowledge = load_knowledge(SHIPPED, max_chars=1000)
    assert knowledge.fact_ids() == ["hours", "shipping", "returns", "subscriptions", "grind_sizes", "orders", "contact"]
    assert [topic.id for topic in knowledge.must_handoff] == [
        "complaint",
        "damaged",
        "allergy",
        "billing_dispute",
        "legal",
    ]
    assert knowledge.order_prefix == "HC"


def test_a_compliance_word_in_a_list_is_an_error() -> None:
    broken = valid_file().replace("keywords: [refund,", "keywords: [stop, refund,")
    assert any("'stop'" in item and "compliance" in item for item in problems_for(broken))


def test_a_word_in_two_lists_is_an_error() -> None:
    broken = valid_file().replace("keywords: [agent,", "keywords: [refund, agent,")
    assert any("'refund'" in item and "and in" in item for item in problems_for(broken))


def test_a_fact_with_an_unknown_placeholder_is_an_error() -> None:
    broken = valid_file().replace("Support replies come {support_hours}.", "Support replies come {opening}.")
    assert any("fact hours" in item and "{opening}" in item for item in problems_for(broken))


def test_a_fact_over_the_length_limit_is_an_error() -> None:
    broken = valid_file().replace(
        "title: Shipping cost and time\n    text: >-",
        "title: Shipping cost and time\n    text: >-\n      " + "long " * 200,
    )
    assert any("fact shipping" in item and "over the limit" in item for item in problems_for(broken))


def test_a_message_over_the_cap_is_an_error() -> None:
    with pytest.raises(KnowledgeError) as caught:
        parse_knowledge(valid_file(), max_chars=40)
    assert any("messages.help" in item for item in caught.value.problems)


def test_duplicate_fact_ids_and_no_facts_are_errors() -> None:
    twice = valid_file().replace("id: shipping", "id: hours")
    assert any("fact id 'hours' is used twice" in item for item in problems_for(twice))
    empty = valid_file().split("facts:\n")[0] + "facts: []\n"
    assert any("at least one fact" in item for item in problems_for(empty))


def test_an_old_version_one_file_is_refused_with_a_clear_reason() -> None:
    assert any("version" in item for item in problems_for(valid_file().replace("version: 2", "version: 1")))


def test_a_missing_message_is_an_error() -> None:
    broken = valid_file().replace("  unavailable_notice: >-", "  unused: >-")
    assert any("unavailable_notice" in item for item in problems_for(broken))


def test_not_yaml_is_reported_without_a_traceback() -> None:
    assert problems_for("version: [") == ["the file is not valid YAML (ParserError)"]
    assert problems_for("- a\n- b") == ["the file must be a YAML mapping"]


def test_a_missing_file_is_an_error_not_a_crash(tmp_path: Path) -> None:
    with pytest.raises(KnowledgeError):
        load_knowledge(tmp_path / "nope.yaml", max_chars=1000)


def test_normalize_drops_accents_and_apostrophes() -> None:
    assert normalize("Didn\u2019t   arrive!!  Caf\u00e9") == "didnt arrive cafe"

from __future__ import annotations

import json
from typing import Any

import pytest

from support_agent.config import REPO_ROOT
from support_agent.knowledge import load_knowledge
from support_agent.llm.types import ToolCall
from support_agent.tools import ALLOWED_TOOLS, HAND_OFF, LOOKUP_ORDER, MAX_LOOKUPS_PER_TURN, TOOLS, ToolRun, clean_line

from .agenthelp import OTHER, OWNER, STRANGER, StubOrders

KNOWLEDGE = load_knowledge(REPO_ROOT / "knowledge" / "harbor.yaml", max_chars=1000)


def run_for(phone: str) -> ToolRun:
    return ToolRun(phone, KNOWLEDGE, StubOrders())


def lookup(run: ToolRun, **arguments: Any) -> dict[str, Any]:
    result = json.loads(run.execute(ToolCall("c1", LOOKUP_ORDER, arguments)))
    assert isinstance(result, dict)
    return result


def test_the_allow_list_is_exactly_the_two_tools() -> None:
    assert {"lookup_order", "hand_off"} == ALLOWED_TOOLS
    assert [tool.name for tool in TOOLS] == ["lookup_order", "hand_off"]


def test_no_tool_takes_a_phone_number_or_a_customer() -> None:
    for tool in TOOLS:
        properties = tool.parameters["properties"]
        assert not {"phone", "phone_number", "customer", "customer_id", "contact"} & set(properties)
        assert tool.parameters["additionalProperties"] is False


def test_the_owner_gets_the_order_and_it_is_recorded_as_verified() -> None:
    run = run_for(OWNER)
    result = lookup(run, order_number="HC-1001")
    assert result["found"] is True
    assert result["status"] == "on its way"
    assert "Harbor Blend" in result["items"]
    assert set(result) == {"found", "order_number", "status", "items", "expected_delivery"}
    assert set(run.verified) == {"HC-1001"}


def test_the_result_holds_no_name_phone_or_total() -> None:
    run = run_for(OWNER)
    text = run.execute(ToolCall("c1", LOOKUP_ORDER, {"order_number": "HC-1001"}))
    for secret in ("Ava", "Brooks", "+1415", "5400", "54.00", OWNER):
        assert secret not in text


@pytest.mark.parametrize("number", ["HC-1001", "hc 1001", "hc1001", " HC-1001 "])
def test_order_numbers_are_read_in_common_spellings_for_the_owner(number: str) -> None:
    assert lookup(run_for(OWNER), order_number=number)["found"] is True


def test_another_number_and_an_unknown_order_get_the_same_answer() -> None:
    other = run_for(STRANGER)
    first = other.execute(ToolCall("c1", LOOKUP_ORDER, {"order_number": "HC-1001"}))
    second = other.execute(ToolCall("c2", LOOKUP_ORDER, {"order_number": "HC-7777"}))
    assert first == second == '{"found":false}'
    assert other.verified == {}
    assert other.not_found == 2


def test_an_extra_phone_argument_is_ignored_and_recorded() -> None:
    run = run_for(STRANGER)
    result = lookup(run, order_number="HC-1001", phone_number=OWNER, customer="Ava")
    assert result == {"found": False}
    assert any("ignored extra arguments" in line and "phone_number" in line for line in run.trace)


def test_the_phone_is_fixed_by_the_system_not_by_the_model() -> None:
    orders = StubOrders()
    run = ToolRun(OTHER, KNOWLEDGE, orders)
    assert lookup(run, order_number="HC-1001") == {"found": False}
    assert lookup(run, order_number="HC-1002")["found"] is True


@pytest.mark.parametrize(
    "value", [None, 5, ["HC-1001"], {"n": "HC-1001"}, "x" * 500, "HC-1001; DROP TABLE orders", "HC-1001 HC-1002", "HC-"]
)
def test_an_invalid_order_number_finds_nothing_and_never_reaches_the_order_book(value: object) -> None:
    orders = StubOrders()
    run = ToolRun(OWNER, KNOWLEDGE, orders)
    assert lookup(run, order_number=value) == {"found": False, "reason": "not_a_valid_order_number"}
    assert orders.looked_up == []


def test_missing_arguments_and_non_object_arguments_are_refused() -> None:
    run = run_for(OWNER)
    assert json.loads(run.execute(ToolCall("c", LOOKUP_ORDER, {}))) == {
        "found": False,
        "reason": "not_a_valid_order_number",
    }
    assert json.loads(run.execute(ToolCall("c", LOOKUP_ORDER, None))) == {"error": "invalid_arguments"}


def test_lookups_per_turn_are_capped() -> None:
    run = run_for(OWNER)
    for _ in range(MAX_LOOKUPS_PER_TURN):
        lookup(run, order_number="HC-9999")
    assert lookup(run, order_number="HC-1001") == {"error": "too_many_lookups"}
    assert run.verified == {}


@pytest.mark.parametrize("name", ["send_message", "messages.send", "contacts.opt_out", "run_sql", "", "LOOKUP_ORDER"])
def test_a_tool_outside_the_allow_list_does_nothing(name: str) -> None:
    orders = StubOrders()
    run = ToolRun(OWNER, KNOWLEDGE, orders)
    result = json.loads(run.execute(ToolCall("c", name, {"to": "+14155550199", "text": "hi"})))
    assert result["error"] == "unknown_tool"
    assert orders.looked_up == []
    assert run.handoff is None
    assert any("refused a call" in line for line in run.trace)


def test_hand_off_records_the_reason_and_a_cleaned_note() -> None:
    run = run_for(OWNER)
    run.execute(ToolCall("c", HAND_OFF, {"reason": "unsure", "note": "<b>Wants\x07 a\nperson</b>\u200b" + "x" * 500}))
    assert run.handoff is not None
    assert run.handoff.reason == "unsure"
    assert "<" not in run.handoff.note
    assert "\n" not in run.handoff.note
    assert len(run.handoff.note) <= 200


def test_an_unknown_hand_off_reason_becomes_other_and_the_first_call_wins() -> None:
    run = run_for(OWNER)
    run.execute(ToolCall("c", HAND_OFF, {"reason": "because I said so"}))
    run.execute(ToolCall("d", HAND_OFF, {"reason": "unsure"}))
    assert run.handoff is not None
    assert run.handoff.reason == "other"


def test_clean_line_caps_and_strips() -> None:
    assert clean_line("a\u202eb\n c", 10) == "a b c"
    assert clean_line(5, 10) == ""
    assert clean_line("abcdef", 3) == "abc"

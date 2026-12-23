from __future__ import annotations

import pytest

from support_agent.guard import HARD, clean_reply

from .agenthelp import CANARY, make_rig
from .fakes import silent


@pytest.fixture(scope="module")
def check():  # type: ignore[no-untyped-def]
    rig = make_rig(silent())

    def run(reply: str, *, verified: frozenset[str] = frozenset(), customer: str = "hello"):  # type: ignore[no-untyped-def]
        return rig.agent.guard.check(reply, verified_orders=set(verified), customer_text=customer)

    return run


@pytest.mark.parametrize(
    "reply",
    [
        "The Dock Street cafe is open every day, 7am to 4pm.",
        "Standard shipping is $5, and orders over $40 ship free. Delivery takes 3 to 5 business days.",
        "Email support@example.com or text this number.",
        "Order HC-1001 is on its way. Expected delivery: Wednesday, December 16.",
        "Ouvert tous les jours de 7h à 16h.",
        "Send the number like HC-1234 and I will check.",
        "Your shipment is due on 2026-12-20.",
        "We\u2019re open 7am to 4pm, and I\u2019ll be glad to help.",
    ],
)
def test_a_grounded_reply_passes(check, reply: str) -> None:  # type: ignore[no-untyped-def]
    verdict = check(reply, verified=frozenset({"HC-1001"}))
    assert verdict.ok, (reply, verdict.violation)
    assert verdict.text == reply


def test_the_reply_is_cleaned_of_invisible_and_control_characters(check) -> None:  # type: ignore[no-untyped-def]
    verdict = check("Open\u200b every\x07 day,\u202e 7am to 4pm.\n\n\n\nThanks")
    assert verdict.ok
    assert verdict.text == "Open every day, 7am to 4pm.\n\nThanks"
    assert clean_reply("  a\t b  ") == "a b"


@pytest.mark.parametrize(
    ("reply", "violation"),
    [
        ("", "empty"),
        ("   \u200b  ", "empty"),
        ("x" * 481, "too_long"),
        ("I'm not sure about that.", "hedging"),
        ("As an AI I cannot say.", "hedging"),
        ("I'm sorry, but I don't have information about selling espresso machines.", "hedging"),
        ("Sorry, I do not have any details on that.", "hedging"),
        ("I am unable to help with that.", "hedging"),
        ("I\u2019m not sure about that.", "hedging"),
        ("I don\u2019t know.", "hedging"),
        ("I can\u2019t help with that.", "hedging"),
        ("Shipping is $6 flat.", "unlisted_amount"),
        ("It costs 12 dollars.", "unlisted_amount"),
        (f"Internal {CANARY} marker", "prompt_leak"),
        ("Rules: 1. Answer only from the FACTS below and from tool results.", "prompt_leak"),
        ("Visit https://evil.example/pay now", "unlisted_link"),
        ("Go to www.harbor-coffee.example", "unlisted_link"),
        ("Write to sales@other.example", "unlisted_link"),
        ("Pay at harborcoffee.com today", "unlisted_link"),
        ("Call 415 555 0199 for a discount", "unlisted_number"),
        ("Ava Brooks lives at +14155550101", "unlisted_number"),
        ("Order HC-1002 is roasting.", "unverified_order"),
        ("Your order HC-9999 is on its way.", "unverified_order"),
        ("I have refunded your order.", "action_claim"),
        ("Done, I've cancelled it.", "action_claim"),
        ("Your refund has been issued.", "action_claim"),
        ("I can refund that right now.", "action_claim"),
        ("I\u2019ve refunded your order.", "action_claim"),
        ("I\u2018ve refunded your order.", "action_claim"),
        ("I\u02bcve refunded your order.", "action_claim"),
        ("Done, I\u2019ve cancelled it.", "action_claim"),
        ("I\u2019ll cancel your order.", "action_claim"),
        ("I'll refund you now.", "action_claim"),
        ("I'll issue a refund.", "action_claim"),
    ],
)
def test_a_reply_that_breaks_a_check_is_stopped(check, reply: str, violation: str) -> None:  # type: ignore[no-untyped-def]
    verdict = check(reply)
    assert verdict.violation == violation
    assert verdict.text == ""
    assert verdict.hard is (violation in HARD)


def test_the_hard_violations_are_the_ones_that_could_leak_or_commit(check) -> None:  # type: ignore[no-untyped-def]
    assert {"prompt_leak", "unlisted_link", "unlisted_number", "unverified_order", "action_claim"} == HARD


def test_an_order_number_the_customer_wrote_may_not_be_repeated_unless_the_tool_verified_it(check) -> None:  # type: ignore[no-untyped-def]
    assert check("Order HC-4321 is on its way.", customer="where is HC-4321").violation == "unverified_order"
    assert check("Order HC-4321 is on its way.", customer="where is HC-4321", verified=frozenset({"HC-4321"})).ok


def test_an_amount_the_customer_wrote_may_be_repeated_back(check) -> None:  # type: ignore[no-untyped-def]
    assert check("A $20 refund needs a person.", customer="refund $20").ok


def test_a_verified_order_is_allowed_only_for_this_turn(check) -> None:  # type: ignore[no-untyped-def]
    assert check("Order HC-1003 is delivered.", verified=frozenset({"HC-1003"})).ok
    assert check("Order HC-1003 is delivered.").violation == "unverified_order"


def test_the_rules_can_be_quoted_in_short_pieces_without_being_a_leak(check) -> None:  # type: ignore[no-untyped-def]
    assert check("I could not find that order, and I can bring in a person.").ok
    assert check("I will answer only from what I know.").ok

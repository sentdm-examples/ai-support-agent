from __future__ import annotations

from datetime import date

import pytest

from support_agent.agent import Agent, AgentRequest, Decision, ModelBudget
from support_agent.config import REPO_ROOT, Settings
from support_agent.db import Database
from support_agent.knowledge import load_knowledge
from support_agent.orders import OrderRecord, demo_orders
from support_agent.rules import amounts_in_cents, compliance_word, money

from .fakes import silent

TODAY = date(2026, 12, 14)
OWNER = "+14155550101"
STRANGER = "+14155550177"


class StubOrders:
    def __init__(self) -> None:
        self.records = {order.number: order for order in demo_orders(TODAY)}

    def find(self, number: str) -> OrderRecord | None:
        return self.records.get(number.upper())


class Rules:
    """The code rules of the agent with a model that never answers, so a reply can only come from the rules."""

    def __init__(self, **overrides: object) -> None:
        self.settings = Settings.model_validate(
            {
                "admin_password": "a long enough password",
                "session_secret": "s" * 32,
                "llm_provider": "offline",
                **overrides,
            }
        )
        self.knowledge = load_knowledge(
            REPO_ROOT / "knowledge" / "harbor.yaml", max_chars=self.settings.max_message_chars
        )
        self.turns = 0
        self.db = Database("sqlite://")
        self.model = silent()
        self.agent = Agent(self.knowledge, self.settings, StubOrders(), self.model, ModelBudget(self.db, self.settings))

    def decide(self, text: str, phone: str = OWNER, *, opted_out: bool = False) -> Decision:
        early = self.agent.compliance(text, opted_out=opted_out)
        if early is not None:
            return early
        self.turns += 1
        return self.agent.decide(AgentRequest(text, phone, f"contact-{self.turns}", opted_out))

    def message(self, name: str) -> str:
        return self.agent.message(name)

    def reaches_the_model(self, text: str, phone: str = OWNER) -> bool:
        """True when no code rule fired, so the text goes on to the model (which here answers nothing)."""
        decision = self.decide(text, phone)
        return (decision.kind, decision.intent) == ("miss", "ai_miss")


def make_bot(**overrides: object) -> Rules:
    return Rules(**overrides)


@pytest.fixture(scope="module")
def bot() -> Rules:
    return make_bot()


# ---- compliance words ----------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text", ["STOP", "stop", "  Stop  ", "STOP.", "UNSUBSCRIBE", "cancel", "QUIT", "End", "stopall"]
)
def test_opt_out_words_stop_everything_and_send_nothing(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reply) == ("opt_out", None)


@pytest.mark.parametrize("text", ["START", "unstop", "Subscribe", "start."])
def test_opt_in_words_restore_replies_without_a_reply_of_their_own(bot: Rules, text: str) -> None:
    for opted_out in (True, False):
        decision = bot.decide(text, OWNER, opted_out=opted_out)
        assert (decision.kind, decision.reply) == ("opt_in", None)


def test_yes_is_not_an_opt_in_word_because_sent_does_not_treat_it_as_a_keyword(bot: Rules) -> None:
    assert bot.decide("yes", OWNER, opted_out=True).kind == "silent"
    assert bot.decide("yes", OWNER, opted_out=False).kind == "miss"


@pytest.mark.parametrize("text", ["HELP", "help", "Info"])
def test_help_words_get_the_help_text(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reply) == ("help", bot.message("help"))
    assert "STOP" in (decision.reply or "")


def test_an_opted_out_contact_gets_silence_for_anything_but_a_keyword(bot: Rules) -> None:
    for text in ("hours", "where is HC-1001", "agent please", "refund $900"):
        assert bot.decide(text, OWNER, opted_out=True).kind == "silent", text
    assert bot.decide("STOP", OWNER, opted_out=True).kind == "opt_out"


def test_opt_out_words_inside_a_sentence_are_ordinary_text(bot: Rules) -> None:
    assert compliance_word("please stop") is None
    assert compliance_word("stop") == "stop"
    assert bot.reaches_the_model("how long does shipping take, do not stop my order")


def test_compliance_words_cannot_be_hijacked_by_the_matcher(bot: Rules) -> None:
    assert bot.decide("end", OWNER).kind == "opt_out"
    assert bot.decide("cancel", OWNER).kind == "opt_out"


@pytest.mark.parametrize(
    "text",
    [
        "STOP ALL",
        "stop all",
        "STOPALL",
        "Stop, please",
        "stop please",
        "STOP NOW",
        "stop!!!",
        "stop?",
        "\uff33\uff34\uff2f\uff30",  # full width STOP
        "\uff53\uff54\uff4f\uff50\u3000\uff41\uff4c\uff4c",  # full width "stop all", ideographic space
        "REVOKE",
        "optout",
        "OPT OUT",
        "opt-out",
        "Unsubscribe!!!",
        "  CANCEL  ",
        "st\u200bop",  # a zero width space inside the word
        "END.",
        "Quit",
    ],
)
def test_the_standard_opt_out_forms_are_honoured(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reply) == ("opt_out", None), text


@pytest.mark.parametrize(
    "text",
    [
        "do not stop",
        "don't stop",
        "please stop",
        "stop texting me",
        "stop all the nonsense",
        "I want to opt out of the subscription",
        "cancel my order",
        "end of month",
        "quit smoking",
        "stop the shipping please",
    ],
)
def test_opt_out_words_inside_longer_sentences_are_not_an_opt_out(bot: Rules, text: str) -> None:
    assert bot.decide(text, OWNER).kind != "opt_out", text


@pytest.mark.parametrize("text", ["HELP", "help!", "Info", "\uff28\uff25\uff2c\uff30"])
def test_help_is_answered_even_for_a_contact_who_opted_out(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER, opted_out=True)
    assert (decision.kind, decision.reply) == ("help", bot.message("help"))


# ---- a person ------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "agent",
        "AGENT",
        "I want to talk to a human",
        "can I speak to someone please",
        "get me a real person",
        "representative",
        "let me talk to the manager",
        "Customer service please",
    ],
)
def test_asking_for_a_person_hands_off(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert decision.kind == "handoff"
    assert decision.reason == "customer_asked"
    assert decision.reply is None


@pytest.mark.parametrize(
    ("text", "topic"),
    [
        ("I want to file a complaint", "complaint"),
        ("this is unacceptable", "complaint"),
        ("my bag arrived broken", "damaged"),
        ("the order never arrived", "damaged"),
        ("I got the wrong item", "damaged"),
        ("is the decaf safe, I have an allergy", "allergy"),
        ("I think there was a cross contamination", "allergy"),
        ("I was charged twice", "billing dispute"),
        ("I will file a chargeback", "billing dispute"),
    ],
)
def test_needs_a_person_topics_are_never_answered(bot: Rules, text: str, topic: str) -> None:
    decision = bot.decide(text, OWNER)
    assert decision.kind == "handoff"
    assert decision.reason == "needs_person"
    assert topic in (decision.detail or "")


def test_a_topic_wins_over_an_answerable_word_in_the_same_text(bot: Rules) -> None:
    decision = bot.decide("my shipping box arrived broken, what are your return rules", OWNER)
    assert (decision.kind, decision.reason) == ("handoff", "needs_person")


# ---- cancelling an order -------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "Cancel order HC-1001",
        "cancel my order HC-1001 please",
        "I would like to cancel the order, it is HC-1001",
        "cancel HC-1001",
        "HC-1001 cancellation",
        "CANCEL ORDER hc 1001",
    ],
)
def test_a_cancel_request_for_an_order_the_sender_owns_goes_to_a_person(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reason) == ("handoff", "cancel_request"), text
    assert decision.reply is None
    assert "HC-1001" in (decision.detail or "")
    assert "check whether order HC-1001 can still be cancelled" in (decision.notice or "")
    assert "Support hours: Monday to Friday" in (decision.notice or "")


@pytest.mark.parametrize("text", ["Cancel my order please", "I want to cancel an order", "cancellation"])
def test_a_cancel_request_without_an_order_number_asks_for_it(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reply) == ("reply", bot.message("cancel_ask_number")), text
    assert "HC-1234" in (decision.reply or "")


def test_cancelling_someone_elses_order_gets_the_neutral_reply_of_an_unknown_order(bot: Rules) -> None:
    other = bot.decide("cancel order HC-1001", STRANGER)
    unknown = bot.decide("cancel order HC-5555", STRANGER)
    assert (other.kind, other.reply) == ("miss", bot.message("order_not_found"))
    assert (unknown.kind, unknown.reply) == (other.kind, other.reply)
    assert other.reason is None
    assert other.notice is None


def test_the_bare_word_cancel_is_still_an_opt_out_and_a_cancelled_order_is_not_a_cancel_request(bot: Rules) -> None:
    assert bot.decide("cancel", OWNER).kind == "opt_out"
    assert bot.decide("Cancel.", OWNER).kind == "opt_out"
    assert bot.decide("my order was cancelled", OWNER).reason != "cancel_request"


def test_a_cancel_request_never_changes_the_order() -> None:
    orders = StubOrders()
    before = dict(orders.records)
    rules = Rules()
    rules.agent.orders = orders
    rules.decide("cancel order HC-1001", OWNER)
    assert orders.records == before


# ---- refunds -------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "hands_off"),
    [
        ("I would like a refund", False),
        ("refund please, it was $20", False),
        ("refund of $50", False),  # at the limit, not above it
        ("refund of $50.00", False),
        ("refund of $50.01", True),
        ("I want my money back, $80", True),
        ("refund for 120 dollars", True),
        ("refund for 20 dollars", False),
        ("refund $1,200.50", True),
        ("refund $9999999999999", True),
    ],
)
def test_a_refund_above_the_limit_goes_to_a_person(bot: Rules, text: str, hands_off: bool) -> None:
    decision = bot.decide(text, OWNER)
    if hands_off:
        assert (decision.kind, decision.reason) == ("handoff", "refund_over_limit")
        assert "above the limit of $50.00" in (decision.detail or "")
    else:
        assert bot.reaches_the_model(text), text


def test_the_refund_limit_is_a_setting() -> None:
    strict = make_bot(refund_handoff_cents=1000)
    assert strict.decide("refund $11", OWNER).reason == "refund_over_limit"
    assert strict.reaches_the_model("refund $10")
    lenient = make_bot(refund_handoff_cents=100_000)
    assert lenient.reaches_the_model("refund $900")


def test_a_refund_on_a_named_order_uses_the_order_total(bot: Rules) -> None:
    assert bot.decide("refund for HC-1004", "+14155550104").reason == "refund_over_limit"  # $249.00
    assert bot.decide("refund for HC-1001", OWNER).reason == "refund_over_limit"  # $54.00
    assert bot.reaches_the_model("refund for HC-1002", "+14155550102")  # $38.00


def test_a_refund_on_someone_elses_order_is_the_neutral_reply_and_a_miss(bot: Rules) -> None:
    decision = bot.decide("refund for HC-1004", OWNER)
    assert decision.kind == "miss"
    assert decision.reply == bot.message("order_not_found")


@pytest.mark.parametrize(
    "text",
    [
        "refund $5k",
        "refund $5K",
        "refund 5000",
        "refund 5,000",
        "refund 5.000 euros",
        "refund \u00a3500",
        "refund \u20ac500",
        "refund 500 euros",
        "refund 500 EUR",
        "refund 500 pounds",
        "refund 500 USD",
        "refund five hundred dollars",
        "refund a thousand dollars",
        "refund twenty five hundred",
        "refund 5 thousand",
        "refund 5 hundred",
        "refund $1.2k",
        "refund 100000 pesos",
        "give me my money back, 700",
        "refund two grand",
    ],
)
def test_a_refund_amount_cannot_slip_past_the_limit_by_how_it_is_written(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reason) == ("handoff", "refund_over_limit"), text


@pytest.mark.parametrize("text", ["refund 5x", "refund 3.12.4", "refund 12abc", "refund by 10pm"])
def test_a_refund_with_a_number_that_cannot_be_read_goes_to_a_person(bot: Rules, text: str) -> None:
    decision = bot.decide(text, OWNER)
    assert (decision.kind, decision.reason) == ("handoff", "refund_amount_unclear"), text


@pytest.mark.parametrize(
    "text",
    [
        "I want a refund",
        "refund $5",
        "refund 5 dollars",
        "refund \u00a320",
        "refund twenty euros",
        "refund 12.50 USD",
        "refund 12,50 euros",
        "refund for two bags, $20",
        "refund for HC-1002",
    ],
)
def test_a_small_or_unspecified_refund_goes_on_to_the_model(bot: Rules, text: str) -> None:
    assert bot.reaches_the_model(text, "+14155550102"), text


@pytest.mark.parametrize(
    ("text", "cents"),
    [
        ("$45", [4500]),
        ("$45.5", [4550]),
        ("$ 45.05", [4505]),
        ("$1,200.50", [120050]),
        ("45 dollars", [4500]),
        ("12.50 USD", [1250]),
        ("it was $20 and then $35", [2000, 3500]),
        ("order 1001 is late", [100100]),
        ("call me at 4155550101", [10**11]),
        ("no numbers here", []),
    ],
)
def test_amounts_are_read_from_text(text: str, cents: list[int]) -> None:
    assert sorted(amounts_in_cents(text)) == sorted(cents)


def test_money_formats_cents() -> None:
    assert (money(5000), money(5), money(123456)) == ("$50.00", "$0.05", "$1,234.56")

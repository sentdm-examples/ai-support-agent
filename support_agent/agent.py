"""The support agent. It reads one inbound text and returns a decision, with a model inside rules that code enforces.

The order of a turn:

1. Compliance words (STOP, START, HELP) are handled before anything else and never reach a model.
2. Code rules send some texts straight to a person or to a fixed answer: a request for a person, a topic on the
   must hand off list, a cancel request and a refund above the limit. The model is not called for them.
3. Budgets are checked, then the model is called with the facts, the recent thread and the text. It may call two
   tools, which code runs bound to the signed inbound number.
4. The reply is checked by `ReplyGuard`. A reply that fails a check is not sent.
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

from .config import Settings
from .db import Database
from .guard import HARD, ReplyGuard, Violation
from .knowledge import HELP_WORDS, OPT_IN_WORDS, OPT_OUT_WORDS, Knowledge, normalize, render
from .llm.types import ChatModel, ModelError, ModelMessage, ModelReply
from .models import Clock, utcnow
from .orders import OrderLookup, OrderRecord
from .prompt import SystemPrompt, build_system_prompt
from .ratelimit import DbRateLimiter
from .rules import compliance_word, money, read_amounts
from .tools import TOOLS, ToolRun

log = logging.getLogger("support_agent")

MAX_MODEL_CALLS_PER_TURN = 3
MAX_HISTORY_CHARS = 400
_INPUT_NOISE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]+")

DecisionKind = Literal["reply", "miss", "handoff", "opt_out", "opt_in", "help", "silent", "limited"]
HandoffReason = Literal[
    "customer_asked",
    "needs_person",
    "cancel_request",
    "refund_over_limit",
    "refund_amount_unclear",
    "misses",
    "ai_unsure",
    "ai_customer_request",
    "ai_complaint",
    "ai_refund_or_cancel",
    "ai_other",
    "ai_unavailable",
    "ai_blocked_output",
    "ai_budget",
]


@dataclass(frozen=True)
class Turn:
    """One earlier message of the thread, as the model sees it."""

    role: Literal["user", "assistant"]
    text: str


@dataclass(frozen=True)
class AgentRequest:
    text: str
    #: The number the text came from, taken from the signed webhook. Tools are bound to it.
    phone: str
    contact_id: str
    opted_out: bool = False
    history: Sequence[Turn] = ()


@dataclass(frozen=True)
class Decision:
    """What to do with one inbound text.

    `reply` is the text to send, or None when nothing goes out. `handoff` carries a `reason` code and a `detail` for
    the timeline. `miss` is a reply that did not help, and the caller counts it toward a handoff. `trace` lists what
    the model and the tools did, without any customer text, for the timeline.
    """

    kind: DecisionKind
    reply: str | None = None
    intent: str | None = None
    reason: HandoffReason | None = None
    detail: str | None = None
    word: str | None = None
    #: For a handoff: the text the customer is told, when it is not the general handoff notice.
    notice: str | None = None
    trace: tuple[str, ...] = field(default_factory=tuple)
    model: str | None = None


class ModelBudget:
    """Counts model calls per contact and for the whole line, in the database so every instance shares them."""

    def __init__(self, db: Database, settings: Settings, clock: Clock = utcnow) -> None:
        self.contact = DbRateLimiter(db, settings.llm_calls_per_contact_per_hour, 3600, clock, scope="llm:")
        self.hour = DbRateLimiter(db, settings.max_llm_calls_per_hour, 3600, clock, scope="llmall-hour:")
        self.day = DbRateLimiter(db, settings.max_llm_calls_per_day, 86400, clock, scope="llmall-day:")

    def take(self, contact_id: str) -> Literal["ok", "contact", "line"]:
        if not self.contact.allow(f"llm:{contact_id}"):
            return "contact"
        if not self.hour.allow("llmall-hour:all") or not self.day.allow("llmall-day:all"):
            return "line"
        return "ok"


class Agent:
    def __init__(
        self,
        knowledge: Knowledge,
        settings: Settings,
        orders: OrderLookup,
        model: ChatModel,
        budget: ModelBudget,
        *,
        canary: str | None = None,
    ) -> None:
        self.knowledge = knowledge
        self.settings = settings
        self.orders = orders
        self.model = model
        self.budget = budget
        self.prompt: SystemPrompt = build_system_prompt(knowledge, settings, canary)
        allowed = " ".join(
            [render(fact.text, **self._values()) for fact in knowledge.facts]
            + [
                self.say(str(getattr(knowledge.messages, name)), order="your order")
                for name in type(knowledge.messages).model_fields
            ]
        )
        self.guard = ReplyGuard(knowledge, allowed, self.prompt.rules, self.prompt.canary, settings.max_reply_chars)

    # ---- fixed texts -------------------------------------------------------------------------------------------

    def _values(self) -> dict[str, str]:
        return {"business_name": self.settings.business_name, "support_hours": self.settings.support_hours}

    def say(self, template: str, **values: str) -> str:
        return render(template, **self._values(), **values)

    def message(self, name: str) -> str:
        return self.say(str(getattr(self.knowledge.messages, name)))

    # ---- one turn ----------------------------------------------------------------------------------------------

    def compliance(self, text: str, *, opted_out: bool) -> Decision | None:
        """STOP, START and HELP words, and silence for a contact who opted out. Runs before the thread state check."""
        word = compliance_word(text)
        if word in OPT_OUT_WORDS:
            return Decision("opt_out", word=word)
        if word in OPT_IN_WORDS and (opted_out or word != "yes"):
            return Decision("opt_in", word=word)
        if word in HELP_WORDS:
            # Help is answered even for a contact who opted out. The caller decides how that reply is sent.
            return Decision("help", self.message("help"), intent="help", word=word)
        if opted_out:
            return Decision("silent")
        return None

    def decide(self, request: AgentRequest) -> Decision:
        """Decide what one inbound text gets. Call `compliance` first. This is for a thread the agent holds."""
        early = self._rules(request)
        if early is not None:
            return early
        taken = self.budget.take(request.contact_id)
        if taken == "contact":
            return Decision("limited", detail="The contact reached the hourly limit of model calls.")
        if taken == "line":
            return Decision(
                "handoff",
                reason="ai_budget",
                detail="The line reached its limit of model calls, so a person answers.",
                notice=self.message("unavailable_notice"),
            )
        return self._model_turn(request)

    # ---- rules that run before the model -----------------------------------------------------------------------

    def _owned_order(self, number: str, phone: str) -> OrderRecord | None:
        order = self.orders.find(number)
        return order if order is not None and order.phone == phone else None

    def _order_number(self, text: str) -> str | None:
        match = self.knowledge.order_number.search(text)
        return f"{self.knowledge.order_prefix}-{match.group(1)}" if match else None

    def _rules(self, request: AgentRequest) -> Decision | None:
        text = request.text
        normalized = normalize(text)
        asked = self.knowledge.person_request.matches(normalized)
        if asked:
            return Decision(
                "handoff", reason="customer_asked", detail=f"The customer asked for a person ({asked[0].term})."
            )
        for topic in self.knowledge.must_handoff:
            hits = topic.terms.matches(normalized)
            if hits:
                return Decision(
                    "handoff", reason="needs_person", detail=f"The text is about {topic.label} ({hits[0].term})."
                )
        number = self._order_number(text)
        if self.knowledge.cancel_request.matches(normalized) or (number and "cancel" in normalized.split()):
            return self._cancel(number, request.phone)
        if self.knowledge.refund.matches(normalized):
            return self._refund(text, number, request.phone)
        return None

    def _cancel(self, number: str | None, phone: str) -> Decision:
        """A request to cancel. Nothing here cancels: an order the customer owns goes to a person."""
        if number is None:
            return Decision("reply", self.message("cancel_ask_number"), intent="cancel_request")
        order = self._owned_order(number, phone)
        if order is None:
            # The same text for an unknown number and for someone else's order, so a reply never confirms an order.
            return Decision("miss", self.message("order_not_found"), intent="cancel_request")
        return Decision(
            "handoff",
            reason="cancel_request",
            detail=f"The customer asked to cancel order {order.number}.",
            notice=self.say(self.knowledge.messages.cancel_notice, order=f"order {order.number}"),
        )

    def _refund(self, text: str, number: str | None, phone: str) -> Decision | None:
        read = read_amounts(self.knowledge.order_number.sub(" ", text))
        amounts = list(read.cents)
        if number is not None:
            order = self._owned_order(number, phone)
            if order is None:
                return Decision("miss", self.message("order_not_found"), intent="order_status")
            amounts.append(order.total_cents)
        limit = self.settings.refund_handoff_cents
        if amounts and max(amounts) > limit:
            return Decision(
                "handoff",
                reason="refund_over_limit",
                detail=f"A refund of {money(max(amounts))} is above the limit of {money(limit)}.",
            )
        if read.unclear:
            return Decision(
                "handoff",
                reason="refund_amount_unclear",
                detail="The text asks for a refund and holds a number that could not be read as an amount.",
            )
        return None

    # ---- the model turn ----------------------------------------------------------------------------------------

    def _messages(self, request: AgentRequest) -> list[ModelMessage]:
        """The thread as alternating turns, ending with the customer's text. Customer text is always a user turn."""
        cap = self.settings.max_model_input_chars
        turns = [(turn.role, self._plain(turn.text, MAX_HISTORY_CHARS)) for turn in request.history]
        turns.append(("user", self._plain(request.text, cap)))
        merged: list[ModelMessage] = []
        for role, text in turns:
            if not text:
                continue
            if merged and merged[-1].role == role:
                merged[-1] = ModelMessage(role, f"{merged[-1].content}\n{text}")
            elif merged or role == "user":
                merged.append(ModelMessage(role, text))
        return merged

    @staticmethod
    def _plain(text: str, limit: int) -> str:
        return _INPUT_NOISE.sub(" ", text).strip()[:limit]

    def _model_turn(self, request: AgentRequest) -> Decision:
        run = ToolRun(request.phone, self.knowledge, self.orders)
        messages = self._messages(request)
        customer_text = self._plain(request.text, self.settings.max_model_input_chars)
        used = ["model: " + self.model.label]
        final: ModelReply | None = None
        deadline = time.monotonic() + self.settings.llm_turn_seconds
        for _ in range(MAX_MODEL_CALLS_PER_TURN):
            try:
                if time.monotonic() > deadline:
                    raise ModelError("timeout", "the turn ran out of time")
                reply = self.model.complete(
                    self.prompt.text, messages, TOOLS, max_tokens=self.settings.llm_max_output_tokens
                )
            except ModelError as error:
                log.warning("A model call failed (%s).", error.kind)
                return Decision(
                    "handoff",
                    reason="ai_unavailable",
                    detail=f"The model call failed ({error.kind}), so a person answers.",
                    notice=self.message("unavailable_notice"),
                    trace=(*used, *run.trace),
                    model=self.model.label,
                )
            if not reply.tool_calls:
                final = reply
                break
            messages.append(ModelMessage("assistant", reply.text, reply.tool_calls))
            for call in reply.tool_calls:
                messages.append(ModelMessage("tool", run.execute(call), tool_call_id=call.id))
            if run.handoff is not None:
                return self._model_handoff(run, used)
        if final is None:
            return self._miss(run, used, "the model kept calling tools and gave no answer")
        if run.not_found and not run.verified:
            # The lookups found nothing for this number. The customer gets the fixed text, not the model's words, so a
            # reply can never describe an order the number does not own. It counts as a miss, so guessing numbers ends
            # at a person.
            return Decision(
                "miss",
                self.message("order_not_found"),
                intent="order_status",
                trace=(*used, *run.trace),
                model=self.model.label,
            )
        verdict = self.guard.check(final.text, verified_orders=set(run.verified), customer_text=customer_text)
        if verdict.violation is not None:
            return self._blocked(verdict.violation, run, used)
        used.append("checks: passed")
        intent = "order_status" if run.verified else "ai_answer"
        return Decision("reply", verdict.text, intent=intent, trace=(*used, *run.trace), model=self.model.label)

    def _model_handoff(self, run: ToolRun, used: list[str]) -> Decision:
        request = run.handoff
        assert request is not None
        reasons: dict[str, HandoffReason] = {
            "customer_request": "ai_customer_request",
            "unsure": "ai_unsure",
            "complaint": "ai_complaint",
            "refund_or_cancel": "ai_refund_or_cancel",
        }
        reason = reasons.get(request.reason, "ai_other")
        note = f" The assistant's note, not checked: {request.note}" if request.note else ""
        return Decision(
            "handoff",
            reason=reason,
            detail=f"The assistant handed the thread to a person ({request.reason}).{note}",
            trace=(*used, *run.trace),
            model=self.model.label,
        )

    def _miss(self, run: ToolRun, used: list[str], why: str) -> Decision:
        return Decision(
            "miss",
            self.message("fallback"),
            intent="ai_miss",
            detail=why,
            trace=(*used, *run.trace),
            model=self.model.label,
        )

    def _blocked(self, violation: Violation, run: ToolRun, used: list[str]) -> Decision:
        label = violation.replace("_", " ")
        if violation in HARD:
            return Decision(
                "handoff",
                reason="ai_blocked_output",
                detail=f"The assistant's reply failed a safety check ({label}) and was not sent.",
                trace=(*used, *run.trace, f"checks: blocked, {label}"),
                model=self.model.label,
            )
        return self._miss(run, [*used, f"checks: blocked, {label}"], f"the reply failed a check ({label})")

"""The two tools the model may call. Code runs them, bound to the signed inbound number, and checks every argument."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

from .knowledge import Knowledge
from .llm.types import ToolCall, ToolSpec
from .orders import OrderLookup, OrderRecord

LOOKUP_ORDER = "lookup_order"
HAND_OFF = "hand_off"
HANDOFF_REASONS = ("customer_request", "unsure", "complaint", "refund_or_cancel", "other")
MAX_LOOKUPS_PER_TURN = 3
MAX_NOTE_CHARS = 200
MAX_ARGUMENT_CHARS = 60
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]+")

TOOLS: tuple[ToolSpec, ...] = (
    ToolSpec(
        LOOKUP_ORDER,
        "Look up one order of the customer who is writing. Give the order number they wrote. The phone number is "
        "fixed by the system, so you cannot and need not pass it. Returns the status, items and expected delivery, "
        "or found false.",
        {
            "type": "object",
            "properties": {"order_number": {"type": "string", "description": "The order number, for example HC-1234."}},
            "required": ["order_number"],
            "additionalProperties": False,
        },
    ),
    ToolSpec(
        HAND_OFF,
        "Hand the conversation to a person. Use it when the customer asks for one, when you are not sure, when the "
        "FACTS do not cover the question, or for anything that needs an action such as a refund or a cancellation. "
        "The customer is told by the system, so do not write a reply as well.",
        {
            "type": "object",
            "properties": {
                "reason": {"type": "string", "enum": list(HANDOFF_REASONS)},
                "note": {"type": "string", "description": "One short sentence for the staff member who reads it."},
            },
            "required": ["reason"],
            "additionalProperties": False,
        },
    ),
)
ALLOWED_TOOLS = frozenset(tool.name for tool in TOOLS)


def clean_line(value: object, limit: int) -> str:
    """Text from the model as one safe line: no control or invisible characters, no angle brackets, capped."""
    if not isinstance(value, str):
        return ""
    return " ".join(_CONTROL.sub(" ", value).replace("<", " ").replace(">", " ").split())[:limit]


@dataclass(frozen=True)
class HandoffRequest:
    reason: str
    note: str


@dataclass
class ToolRun:
    """The tools of one turn: what the model asked for, what code allowed and what it learned."""

    phone: str
    knowledge: Knowledge
    orders: OrderLookup
    #: Orders the lookup returned for this phone number during this turn. A reply may name only these.
    verified: dict[str, OrderRecord] = field(default_factory=dict)
    handoff: HandoffRequest | None = None
    trace: list[str] = field(default_factory=list)
    lookups: int = 0
    #: Lookups that found no order for this number. A customer who only gets these is counted as a miss.
    not_found: int = 0

    def execute(self, call: ToolCall) -> str:
        """Run one call and return the JSON text the model sees. A call outside the allow-list does nothing."""
        if call.name not in ALLOWED_TOOLS:
            self.trace.append(f"refused a call to {clean_line(call.name, 40) or 'an unnamed tool'}")
            return _json({"error": "unknown_tool", "allowed": sorted(ALLOWED_TOOLS)})
        if call.arguments is None:
            self.trace.append(f"{call.name}: arguments were not an object")
            return _json({"error": "invalid_arguments"})
        if call.name == LOOKUP_ORDER:
            return self._lookup(call.arguments)
        return self._hand_off(call.arguments)

    def _lookup(self, arguments: dict[str, Any]) -> str:
        extra = sorted(set(arguments) - {"order_number"})
        if extra:
            # The phone number is not an argument. A model that sends one is ignored and the attempt is recorded.
            self.trace.append(
                f"lookup_order ignored extra arguments: {', '.join(clean_line(k, 20) for k in extra[:3])}"
            )
        self.lookups += 1
        if self.lookups > MAX_LOOKUPS_PER_TURN:
            self.trace.append("lookup_order refused: too many lookups in one turn")
            return _json({"error": "too_many_lookups"})
        raw = arguments.get("order_number")
        if not isinstance(raw, str) or len(raw) > MAX_ARGUMENT_CHARS:
            self.trace.append("lookup_order: the order number was not valid")
            return _json({"found": False, "reason": "not_a_valid_order_number"})
        match = self.knowledge.order_number.fullmatch(raw.strip())
        if match is None:
            self.trace.append("lookup_order: the order number was not valid")
            return _json({"found": False, "reason": "not_a_valid_order_number"})
        number = f"{self.knowledge.order_prefix}-{match.group(1)}"
        order = self.orders.find(number)
        # An unknown order and another customer's order give the same answer, so a reply never confirms an order.
        if order is None or order.phone != self.phone:
            self.not_found += 1
            self.trace.append(f"lookup_order {number}: not found")
            return _json({"found": False})
        self.verified[order.number] = order
        self.trace.append(f"lookup_order {number}: found")
        status = self.knowledge.order_statuses.get(order.status, order.status)
        eta = f"{order.eta:%A, %B} {order.eta.day}" if order.eta else None
        return _json(
            {
                "found": True,
                "order_number": order.number,
                "status": status,
                "items": order.items,
                "expected_delivery": eta,
            }
        )

    def _hand_off(self, arguments: dict[str, Any]) -> str:
        reason = arguments.get("reason")
        reason = reason if isinstance(reason, str) and reason in HANDOFF_REASONS else "other"
        note = clean_line(arguments.get("note"), MAX_NOTE_CHARS)
        if self.handoff is None:
            self.handoff = HandoffRequest(reason, note)
        self.trace.append(f"hand_off: {reason}")
        return _json({"ok": True, "message": "A person will take over. The customer is told by the system."})


def _json(value: dict[str, Any]) -> str:
    return json.dumps(value, separators=(",", ":"))

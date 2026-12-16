"""Builds an `Agent` over the demo orders and a scripted model, with no Sent and no HTTP."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from itertools import count

from support_agent.agent import Agent, AgentRequest, Decision, ModelBudget, Turn
from support_agent.config import REPO_ROOT, Settings
from support_agent.db import Database
from support_agent.knowledge import load_knowledge
from support_agent.llm.types import ChatModel
from support_agent.orders import OrderRecord, demo_orders

TODAY = date(2026, 12, 14)
OWNER = "+14155550101"  # owns HC-1001, shipped
OTHER = "+14155550102"  # owns HC-1002, roasting
STRANGER = "+14155550177"  # owns no order
CANARY = "MARK-test-canary-0001"


class StubOrders:
    def __init__(self) -> None:
        self.records = {order.number: order for order in demo_orders(TODAY)}
        self.looked_up: list[str] = []

    def find(self, number: str) -> OrderRecord | None:
        self.looked_up.append(number)
        return self.records.get(number.upper())


@dataclass
class Rig:
    agent: Agent
    model: ChatModel
    orders: StubOrders
    _ids: count[int] = field(default_factory=lambda: count(1))

    def ask(
        self, text: str, phone: str = OWNER, *, history: tuple[Turn, ...] = (), contact_id: str | None = None
    ) -> Decision:
        contact = contact_id or f"contact-{next(self._ids)}"
        return self.agent.decide(AgentRequest(text, phone, contact, False, history))


def make_rig(model: ChatModel, **overrides: object) -> Rig:
    settings = Settings.model_validate(
        {"admin_password": "a long enough password", "session_secret": "s" * 32, "llm_provider": "offline", **overrides}
    )
    knowledge = load_knowledge(REPO_ROOT / "knowledge" / "harbor.yaml", max_chars=settings.max_message_chars)
    orders = StubOrders()
    agent = Agent(knowledge, settings, orders, model, ModelBudget(Database("sqlite://"), settings), canary=CANARY)
    return Rig(agent, model, orders)

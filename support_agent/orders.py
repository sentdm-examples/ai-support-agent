"""Orders the agent may read. The lookup tool shows an order only to the phone number that owns it."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Protocol

from sqlalchemy import select

from .db import Database
from .models import Order, utcnow


@dataclass(frozen=True)
class OrderRecord:
    number: str
    phone: str
    customer_name: str
    status: str
    items: str
    eta: date | None
    total_cents: int


class OrderLookup(Protocol):
    def find(self, number: str) -> OrderRecord | None: ...


class OrderBook:
    """Demo orders in the database. The agent reads them, the demo and the tests write them."""

    def __init__(self, db: Database) -> None:
        self.db = db

    def find(self, number: str) -> OrderRecord | None:
        with self.db.session() as session:
            row = session.scalar(select(Order).where(Order.number == number.upper()))
            if row is None:
                return None
            return OrderRecord(
                row.number, row.phone, row.customer_name, row.status, row.items, row.eta, row.total_cents
            )

    def add(self, record: OrderRecord) -> None:
        with self.db.session() as session:
            session.add(
                Order(
                    number=record.number.upper(),
                    phone=record.phone,
                    customer_name=record.customer_name,
                    status=record.status,
                    items=record.items,
                    eta=record.eta,
                    total_cents=record.total_cents,
                    created_at=utcnow(),
                )
            )
            session.commit()

    def seed_demo(self, today: date | None = None) -> int:
        """Insert the fictional demo orders that are missing. Returns how many were added."""
        base = today or utcnow().date()
        added = 0
        for record in demo_orders(base):
            if self.find(record.number) is None:
                self.add(record)
                added += 1
        return added


def demo_orders(today: date) -> list[OrderRecord]:
    return [
        OrderRecord(
            "HC-1001",
            "+14155550101",
            "Ava Brooks",
            "shipped",
            "2 bags Harbor Blend 12 oz, 1 bag Dock Street Decaf 12 oz",
            today + timedelta(days=2),
            5400,
        ),
        OrderRecord("HC-1002", "+14155550102", "Marcus Lee", "roasting", "1 bag Lighthouse Espresso 2 lb", None, 3800),
        OrderRecord(
            "HC-1003",
            "+14155550103",
            "Sofia Rossi",
            "delivered",
            "3 bags Tidewater Light Roast 12 oz",
            today - timedelta(days=3),
            6100,
        ),
        OrderRecord(
            "HC-1004",
            "+14155550104",
            "Daniel Novak",
            "placed",
            "A 12 week subscription box, medium grind",
            today + timedelta(days=5),
            24900,
        ),
    ]

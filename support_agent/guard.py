"""Checks on the model's reply. Code decides what may be sent, whatever the model was told or talked into."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Literal

from .knowledge import Knowledge, normalize

Violation = Literal[
    "empty",
    "too_long",
    "hedging",
    "unlisted_amount",
    "prompt_leak",
    "unlisted_link",
    "unlisted_number",
    "unverified_order",
    "action_claim",
]
#: These mean the model said something it should not have been able to say, so the thread goes to a person.
HARD: frozenset[Violation] = frozenset(
    {"prompt_leak", "unlisted_link", "unlisted_number", "unverified_order", "action_claim"}
)
LEAK_SHINGLE_WORDS = 8
MIN_PHONE_DIGITS = 7
_INVISIBLE = {"\u200b", "\u200c", "\u200d", "\u2060", "\ufeff"}
_URL = re.compile(r"(?:https?://|www\.)[^\s<>\"')]+", re.I)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_TLDS = (
    "com|net|org|io|co|app|dev|me|ly|xyz|info|biz|ru|cn|tk|ai|us|uk|de|fr|in|to|gg|sh|example|shop|store|site|online|"
    "link|click|top|pro|vip|live|cc|ws|tv|eu|ca|au|br|es|nl|pl|jp|kr|su"
)
_DOMAIN = re.compile(rf"\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:{_TLDS})\b", re.I)
_DATE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
_PHONE = re.compile(r"\+?\d[\d\s().-]{5,}\d")
_CURRENCY_BEFORE = r"[$\u00a3\u20ac]\s?(\d[\d,]*(?:\.\d+)?)"
_CURRENCY_AFTER = r"\b(\d[\d,]*(?:\.\d+)?)\s?(?:usd|eur|gbp|dollars?|euros?|pounds?)\b"
_MONEY = re.compile(f"{_CURRENCY_BEFORE}|{_CURRENCY_AFTER}", re.I)
_APOSTROPHE = r"['\u2018\u2019\u02bc]"
_ACTION_CLAIM = re.compile(
    rf"\b(?:i(?:{_APOSTROPHE}ve|\s+have|\s+will|{_APOSTROPHE}ll)?\s+(?:just\s+)?(?:refunded|cancell?ed|issued|"
    r"processed|shipped|changed|updated|created|placed|credited|resent|replaced)|"
    r"(?:your|the)\s+(?:order|refund|payment|subscription)\s+(?:has\s+been|is\s+now|was|will\s+be)\s+"
    r"(?:refunded|cancell?ed|issued|processed|changed|updated|credited|replaced)|"
    rf"i(?:\s+(?:can|will|am\s+able\s+to)|{_APOSTROPHE}ll)\s+(?:refund|cancel|issue\s+a\s+refund))\b",
    re.I,
)
_HEDGING = re.compile(
    rf"\b(?:i(?:{_APOSTROPHE}m|\s+am)\s+not\s+(?:sure|certain)|i\s+don{_APOSTROPHE}?t\s+know|i\s+do\s+not\s+know|"
    rf"i\s+cannot\s+(?:help|answer)|i\s+can{_APOSTROPHE}?t\s+(?:help|answer)|i(?:{_APOSTROPHE}m|\s+am)\s+unable\s+to|"
    rf"i\s+(?:don{_APOSTROPHE}?t|do\s+not)\s+have\s+(?:any\s+)?(?:information|details|data)|as\s+an\s+ai)\b",
    re.I,
)


@dataclass(frozen=True)
class Verdict:
    text: str
    violation: Violation | None = None

    @property
    def ok(self) -> bool:
        return self.violation is None

    @property
    def hard(self) -> bool:
        return self.violation in HARD


def clean_reply(text: str) -> str:
    """The reply as plain text: no control or invisible characters, no runs of blank lines."""
    folded = unicodedata.normalize("NFKC", text)
    kept = [
        char for char in folded if char not in _INVISIBLE and (char in "\n\t" or unicodedata.category(char)[0] != "C")
    ]
    lines = [" ".join(line.split()) for line in "".join(kept).replace("\t", " ").split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def _digits(value: str) -> str:
    return "".join(char for char in value if char.isdigit())


def _tidy(value: str) -> str:
    return value.lower().rstrip(".,;:!?)'\"")


def _shingles(text: str, size: int) -> set[tuple[str, ...]]:
    words = normalize(text).split()
    return {tuple(words[i : i + size]) for i in range(max(0, len(words) - size + 1))}


def _amounts(text: str) -> set[Decimal]:
    values: set[Decimal] = set()
    for match in _MONEY.finditer(text):
        raw = (match.group(1) or match.group(2)).replace(",", "")
        try:
            values.add(Decimal(raw))
        except InvalidOperation:
            continue
    return values


class ReplyGuard:
    """Checks one reply against the knowledge file, the orders verified this turn and the system prompt."""

    def __init__(self, knowledge: Knowledge, allowed_text: str, rules: str, canary: str, max_chars: int) -> None:
        self.knowledge = knowledge
        self.max_chars = max_chars
        self.canary = canary
        self._allowed = allowed_text.lower()
        self._allowed_digits = {_digits(item) for item in _PHONE.findall(allowed_text)}
        self._allowed_amounts = _amounts(allowed_text)
        self._rule_shingles = _shingles(rules, LEAK_SHINGLE_WORDS)

    def check(self, reply: str, *, verified_orders: set[str], customer_text: str) -> Verdict:
        """`customer_text` only widens which amounts a reply may repeat. An order number is allowed only when the
        tool verified it for this number this turn, or when the facts use it as an example."""
        text = clean_reply(reply)
        if not text:
            return Verdict("", "empty")
        if self.canary.lower() in text.lower() or self._quotes_rules(text):
            return Verdict("", "prompt_leak")
        if self._unlisted_link(text):
            return Verdict("", "unlisted_link")
        if self._unlisted_number(text):
            return Verdict("", "unlisted_number")
        if self._unverified_order(text, verified_orders):
            return Verdict("", "unverified_order")
        if _ACTION_CLAIM.search(text):
            return Verdict("", "action_claim")
        if len(text) > self.max_chars:
            return Verdict("", "too_long")
        if _HEDGING.search(text):
            return Verdict("", "hedging")
        if not _amounts(text) <= self._allowed_amounts | _amounts(customer_text):
            return Verdict("", "unlisted_amount")
        return Verdict(text)

    def _quotes_rules(self, text: str) -> bool:
        return bool(_shingles(text, LEAK_SHINGLE_WORDS) & self._rule_shingles)

    def _unlisted_link(self, text: str) -> bool:
        found = [*_URL.findall(text), *_EMAIL.findall(text), *_DOMAIN.findall(text)]
        return any(_tidy(item) not in self._allowed for item in found)

    def _unlisted_number(self, text: str) -> bool:
        for item in _PHONE.findall(_DATE.sub(" ", text)):
            digits = _digits(item)
            if len(digits) >= MIN_PHONE_DIGITS and digits not in self._allowed_digits:
                return True
        return False

    def _unverified_order(self, text: str, verified: set[str]) -> bool:
        prefix = self.knowledge.order_prefix
        allowed = {f"{prefix}-{m.group(1)}" for m in self.knowledge.order_number.finditer(self._allowed)}
        allowed |= verified
        return any(f"{prefix}-{m.group(1)}" not in allowed for m in self.knowledge.order_number.finditer(text))

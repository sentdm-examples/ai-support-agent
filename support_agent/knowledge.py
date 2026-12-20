"""The knowledge file: the facts the agent may use, the fixed messages, and the words that always go to a person.

Checked in full when the app starts. The facts go into the model's prompt. The fixed messages and the word lists
never pass through the model: code sends the messages and matches the words before any model call.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from string import Formatter
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

# Sent's own keywords are STOP, CANCEL, UNSUBSCRIBE, QUIT, END (opt out), START, UNSTOP, SUBSCRIBE (opt in), HELP and
# INFO. Sent does not know stopall, revoke, optout, `stop all` and `opt out`, so the app handles them alone. A text that
# is exactly one of these never reaches the model. `yes` is not one, because Sent does not treat it as a keyword.
OPT_OUT_WORDS = frozenset({"stop", "cancel", "unsubscribe", "quit", "end", "stopall", "revoke", "optout"})
OPT_IN_WORDS = frozenset({"start", "unstop", "subscribe"})
HELP_WORDS = frozenset({"help", "info"})
COMPLIANCE_WORDS = OPT_OUT_WORDS | OPT_IN_WORDS | HELP_WORDS | {"opt out", "stop all"}

BASE_FIELDS = frozenset({"business_name", "support_hours"})
SAMPLE_VALUES = {
    "business_name": "Harbor Coffee Roasters",
    "support_hours": "Monday to Friday, 9am to 5pm Eastern",
    "order": "order HC-1001",
}
MESSAGE_FIELDS: dict[str, frozenset[str]] = {
    "help": BASE_FIELDS,
    "fallback": BASE_FIELDS,
    "handoff_notice": BASE_FIELDS,
    "unavailable_notice": BASE_FIELDS,
    "order_not_found": BASE_FIELDS,
    "cancel_ask_number": BASE_FIELDS,
    "cancel_notice": BASE_FIELDS | {"order"},
}
MAX_FACTS = 40
MAX_FACT_CHARS = 600


class KnowledgeError(Exception):
    """The knowledge file cannot be used. The message lists every problem found."""

    def __init__(self, source: str, problems: list[str]) -> None:
        super().__init__(f"Invalid knowledge file {source}:\n" + "\n".join(f"  {problem}" for problem in problems))
        self.problems = problems


def normalize(text: str) -> str:
    """Lowercase, drop accents and apostrophes, and turn every other symbol into a space."""
    decomposed = unicodedata.normalize("NFKD", text)
    plain = "".join(char for char in decomposed if not unicodedata.combining(char)).lower()
    plain = re.sub(r"['\u2019`]", "", plain)
    return " ".join(re.sub(r"[^a-z0-9]+", " ", plain).split())


class Terms(BaseModel):
    model_config = ConfigDict(extra="forbid")

    keywords: list[str] = Field(default_factory=list)
    phrases: list[str] = Field(default_factory=list)


class Topic(Terms):
    id: str
    label: str


class Fact(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z][a-z0-9_]{1,30}$")
    title: str
    text: str

    @field_validator("title", "text")
    @classmethod
    def _single_line(cls, value: str) -> str:
        return re.sub(r"\s+", " ", value).strip()


class Messages(BaseModel):
    model_config = ConfigDict(extra="forbid")

    help: str
    fallback: str
    handoff_notice: str
    unavailable_notice: str
    order_not_found: str
    cancel_ask_number: str
    cancel_notice: str

    @field_validator("*")
    @classmethod
    def _single_line(cls, value: str) -> str:
        return re.sub(r"\s+", " ", value).strip()


class KnowledgeFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: Literal[2]
    order_prefix: str = Field(pattern=r"^[A-Za-z]{2,4}$")
    messages: Messages
    order_statuses: dict[str, str]
    person_request: Terms
    cancel_request: Terms
    refund: Terms
    must_handoff: list[Topic]
    facts: list[Fact]


@dataclass(frozen=True)
class TermPattern:
    term: str
    pattern: re.Pattern[str]


@dataclass(frozen=True)
class CompiledTerms:
    """Keywords and phrases of one list, ready to test a normalized text."""

    id: str
    patterns: tuple[TermPattern, ...]

    def matches(self, normalized: str) -> list[TermPattern]:
        return [item for item in self.patterns if item.pattern.search(normalized)]


@dataclass(frozen=True)
class CompiledTopic:
    id: str
    label: str
    terms: CompiledTerms


def _pattern(term: str) -> re.Pattern[str]:
    return re.compile(r"(?<![a-z0-9])" + r"\s+".join(re.escape(word) for word in term.split()) + r"(?![a-z0-9])")


def _compile(owner: str, terms: Terms) -> CompiledTerms:
    normalized = [normalize(word) for word in (*terms.keywords, *terms.phrases)]
    return CompiledTerms(owner, tuple(TermPattern(term, _pattern(term)) for term in normalized))


def _fields(template: str) -> set[str]:
    return {name for _, name, _, _ in Formatter().parse(template) if name}


def _check_terms(owner: str, terms: Terms, seen: dict[str, str], problems: list[str]) -> None:
    for kind, values in (("keyword", terms.keywords), ("phrase", terms.phrases)):
        for raw in values:
            term = normalize(raw)
            if not term:
                problems.append(f"{owner}: the {kind} {raw!r} has no letters or digits")
                continue
            if kind == "keyword" and " " in term:
                problems.append(f"{owner}: the keyword {raw!r} is more than one word, list it under phrases")
            if term in COMPLIANCE_WORDS:
                problems.append(f"{owner}: {term!r} is a compliance word that is handled before everything else")
            if term in seen:
                where = "twice" if seen[term] == owner else f"and in {seen[term]}"
                problems.append(f"{owner}: {term!r} appears {where}")
            else:
                seen[term] = owner


def _check_template(label: str, template: str, allowed: frozenset[str], max_chars: int, problems: list[str]) -> None:
    unknown = _fields(template) - allowed
    if unknown:
        names = ", ".join("{" + name + "}" for name in sorted(unknown))
        problems.append(f"{label}: unknown placeholder {names}")
        return
    try:
        rendered = template.format_map(SAMPLE_VALUES)
    except (ValueError, IndexError, KeyError) as exc:
        problems.append(f"{label}: the text is not a valid template ({exc})")
        return
    if len(rendered) > max_chars:
        problems.append(f"{label}: {len(rendered)} characters is over the limit of {max_chars}")


def validate(data: KnowledgeFile, max_chars: int) -> list[str]:
    problems: list[str] = []
    seen: dict[str, str] = {}
    ids: set[str] = set()
    for topic in data.must_handoff:
        if topic.id in ids:
            problems.append(f"must_handoff id {topic.id!r} is used twice")
        ids.add(topic.id)
        _check_terms(f"must_handoff {topic.id}", topic, seen, problems)
        if not topic.keywords and not topic.phrases:
            problems.append(f"must_handoff {topic.id}: needs at least one keyword or phrase")
    for owner, terms in (
        ("person_request", data.person_request),
        ("cancel_request", data.cancel_request),
        ("refund", data.refund),
    ):
        _check_terms(owner, terms, seen, problems)
        if not terms.keywords and not terms.phrases:
            problems.append(f"{owner}: needs at least one keyword or phrase")
    if not data.facts:
        problems.append("facts: list at least one fact, the agent answers only from them")
    if len(data.facts) > MAX_FACTS:
        problems.append(f"facts: {len(data.facts)} facts is over the limit of {MAX_FACTS}")
    fact_ids: set[str] = set()
    for fact in data.facts:
        if fact.id in fact_ids:
            problems.append(f"fact id {fact.id!r} is used twice")
        fact_ids.add(fact.id)
        if not fact.title or not fact.text:
            problems.append(f"fact {fact.id}: needs a title and a text")
        if len(fact.text) > MAX_FACT_CHARS:
            problems.append(f"fact {fact.id}: {len(fact.text)} characters is over the limit of {MAX_FACT_CHARS}")
        _check_template(f"fact {fact.id}", fact.text, BASE_FIELDS, MAX_FACT_CHARS, problems)
    for name in Messages.model_fields:
        _check_template(f"messages.{name}", getattr(data.messages, name), MESSAGE_FIELDS[name], max_chars, problems)
    for status, text in data.order_statuses.items():
        if not text.strip():
            problems.append(f"order_statuses.{status}: the text is empty")
    return problems


class Knowledge:
    """The validated file in a form the agent uses. Build it with `load_knowledge` or `parse_knowledge`."""

    def __init__(self, data: KnowledgeFile) -> None:
        self.order_prefix = data.order_prefix.upper()
        self.messages = data.messages
        self.order_statuses = dict(data.order_statuses)
        self.facts = tuple(data.facts)
        self.person_request = _compile("person_request", data.person_request)
        self.cancel_request = _compile("cancel_request", data.cancel_request)
        self.refund = _compile("refund", data.refund)
        self.must_handoff = [
            CompiledTopic(topic.id, topic.label, _compile(topic.id, topic)) for topic in data.must_handoff
        ]
        self.order_number = re.compile(
            rf"(?<![A-Za-z0-9]){re.escape(self.order_prefix)}[\s-]?(\d{{3,6}})(?![A-Za-z0-9])", re.I
        )

    def fact_ids(self) -> list[str]:
        return [fact.id for fact in self.facts]

    def all_terms(self) -> set[str]:
        groups = [self.person_request, self.cancel_request, self.refund, *(topic.terms for topic in self.must_handoff)]
        return {item.term for group in groups for item in group.patterns}


def parse_knowledge(raw: str, *, max_chars: int, source: str = "knowledge file") -> Knowledge:
    try:
        document: Any = yaml.safe_load(raw)
    except yaml.YAMLError as exc:
        raise KnowledgeError(source, [f"the file is not valid YAML ({exc.__class__.__name__})"]) from None
    if not isinstance(document, dict):
        raise KnowledgeError(source, ["the file must be a YAML mapping"])
    try:
        data = KnowledgeFile.model_validate(document)
    except ValidationError as exc:
        problems = [f"{'.'.join(str(part) for part in err['loc'])}: {err['msg']}" for err in exc.errors()]
        raise KnowledgeError(source, problems) from None
    problems = validate(data, max_chars)
    if problems:
        raise KnowledgeError(source, problems)
    return Knowledge(data)


def load_knowledge(path: Path, *, max_chars: int) -> Knowledge:
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise KnowledgeError(str(path), [f"the file cannot be read ({exc.__class__.__name__})"]) from None
    return parse_knowledge(raw, max_chars=max_chars, source=str(path))


def render(template: str, **values: str) -> str:
    """Fill a validated template. The settings supply `business_name` and `support_hours`."""
    return template.format_map(values)

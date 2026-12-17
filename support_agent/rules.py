"""Rules that run in code before any model call: compliance words and the amounts in a refund request."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from .knowledge import HELP_WORDS, OPT_IN_WORDS, OPT_OUT_WORDS

MAX_WORDS_IN_KEYWORD_TEXT = 4
MAX_AMOUNT_CENTS = Decimal(10**11)
_CORE = re.compile(r"([$\u00a3\u20ac\u00a5]?)\s?([0-9](?:[0-9.,]*[0-9])?)")
_ATTACHED = re.compile(r"[A-Za-z]+")
_SPACED = re.compile(r"\s+([A-Za-z]+)")
_THOUSANDS_COMMA = re.compile(r"[0-9]{1,3}(,[0-9]{3})+")
_THOUSANDS_DOT = re.compile(r"[0-9]{1,3}(\.[0-9]{3})+")
_DECIMAL_COMMA = re.compile(r"[0-9]+,[0-9]{1,2}")
_DECIMAL_DOT = re.compile(r"[0-9]+\.[0-9]{1,2}")
# Letters stuck to a number that mean money or a scale. Any other letters stuck to a number make the amount unclear.
_ATTACHED_OK = {
    "k": 1_000,
    "m": 1_000_000,
    "mm": 1_000_000,
    "usd": 1,
    "eur": 1,
    "gbp": 1,
    "cad": 1,
    "aud": 1,
}
_SPACED_SCALE = {"hundred": 100, "thousand": 1_000, "grand": 1_000, "k": 1_000, "million": 1_000_000}
_SMALL_WORDS = ("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine")
_TEEN_WORDS = ("ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen")
_UNIT_WORDS = (*_SMALL_WORDS, *_TEEN_WORDS, "nineteen")
_TEN_WORDS = ("twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety")
_UNITS = {word: value for value, word in enumerate(_UNIT_WORDS)}
_TENS = {word: 10 * (index + 2) for index, word in enumerate(_TEN_WORDS)}
_SCALES = {"thousand": 1_000, "grand": 1_000, "million": 1_000_000}


def _words(text: str) -> list[str]:
    """Casefolded words after NFKC, so full width letters count and invisible characters hide nothing."""
    folded = unicodedata.normalize("NFKC", text).casefold()
    visible = "".join(char for char in folded if unicodedata.category(char) != "Cf")
    return re.findall(r"[^\W_]+", visible)


def compliance_word(text: str) -> str | None:
    """The compliance keyword the whole text consists of, or None.

    Case, full width letters, spacing and punctuation are ignored. `stop` may be followed only by `all`, `please` or
    `now`, so `STOP ALL` and `stop please` count and `do not stop` or `please stop` do not.
    """
    words = _words(text)
    if not words or len(words) > MAX_WORDS_IN_KEYWORD_TEXT:
        return None
    if words[0] == "stop" and all(word in {"all", "please", "now"} for word in words[1:]):
        return "stop"
    joined = " ".join(words)
    joined = {"opt out": "optout", "stop all": "stopall"}.get(joined, joined)
    return joined if joined in OPT_OUT_WORDS | OPT_IN_WORDS | HELP_WORDS else None


def _core_value(core: str) -> Decimal | None:
    """The value of the digits of one amount, or None when they can be read in no single way. Doubt reads as larger."""
    try:
        if "," in core and "." in core:
            decimal = "." if core.rfind(".") > core.rfind(",") else ","
            thousands = "," if decimal == "." else "."
            return Decimal(core.replace(thousands, "").replace(decimal, "."))
        if "," in core:
            if _THOUSANDS_COMMA.fullmatch(core):
                return Decimal(core.replace(",", ""))
            return Decimal(core.replace(",", ".")) if _DECIMAL_COMMA.fullmatch(core) else None
        if "." in core:
            if _THOUSANDS_DOT.fullmatch(core):
                return Decimal(core.replace(".", ""))  # 5.000 may be five or five thousand: take the larger
            return Decimal(core) if _DECIMAL_DOT.fullmatch(core) else None
        return Decimal(core)
    except InvalidOperation:
        return None


def _spelled_values(text: str) -> list[int]:
    """Whole numbers written in English words, such as `five hundred` or `twenty five`."""
    values: list[int] = []
    total = current = 0
    inside = False
    for word in [*re.findall(r"[a-z]+", text.lower()), ""]:
        if word in _UNITS:
            current, inside = current + _UNITS[word], True
        elif word in _TENS:
            current, inside = current + _TENS[word], True
        elif word == "hundred":
            current, inside = (current or 1) * 100, True
        elif word in _SCALES:
            total, current, inside = total + (current or 1) * _SCALES[word], 0, True
        elif word == "and" and inside:
            continue
        elif inside:
            values.append(total + current)
            total = current = 0
            inside = False
    return values


@dataclass(frozen=True)
class AmountRead:
    cents: list[int]
    #: True when a number in the text could not be read as money, for example `5x` or `1.2.3`.
    unclear: bool


def read_amounts(text: str) -> AmountRead:
    """Every amount in a text, in any currency taken at face value. Digits, `$5k`, `500 euros`, `five hundred`.

    Numbers are read as money whether or not a currency is named, because a refund request is checked against a
    limit and a missed amount skips the check. A number that cannot be read sets `unclear`.
    """
    cents: list[int] = []
    unclear = False
    for match in _CORE.finditer(text):
        value = _core_value(match.group(2))
        if value is None:
            unclear = True
            continue
        end = match.end()
        attached = _ATTACHED.match(text, end)
        if attached is not None:
            scale = _ATTACHED_OK.get(attached.group(0).lower())
            if scale is None:
                unclear = True
                scale = 1
            value *= scale
        else:
            spaced = _SPACED.match(text, end)
            if spaced is not None:
                value *= _SPACED_SCALE.get(spaced.group(1).lower(), 1)
        cents.append(int(min(value * 100, MAX_AMOUNT_CENTS)))
    cents.extend(int(min(Decimal(value) * 100, MAX_AMOUNT_CENTS)) for value in _spelled_values(text))
    return AmountRead(cents, unclear)


def amounts_in_cents(text: str) -> list[int]:
    """Money amounts found in a text, as cents."""
    return read_amounts(text).cents


def money(cents: int) -> str:
    return f"${cents // 100:,}.{cents % 100:02d}"

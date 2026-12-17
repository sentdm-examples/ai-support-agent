from __future__ import annotations

import copy
from collections.abc import Iterator
from typing import Any

import pytest

from scripts import live_checklist as lc

from .standin import Reply, StandIn

ORDER = "HC-2001"
OTHER = "HC-2002"


def inbound(body: str) -> dict[str, Any]:
    return {"direction": "in", "sender": "customer", "body": body, "status": "received", "send_after": None}


def reply(body: str, *, sender: str = "bot", status: str = "queued", send_after: str | None = None) -> dict[str, Any]:
    return {
        "direction": "out",
        "sender": sender,
        "body": body,
        "status": status,
        "reason": None,
        "send_after": send_after,
    }


def good_thread() -> dict[str, Any]:
    return {
        "thread": {"state": "with_person", "phone": "+91******3210"},
        "messages": [
            inbound(lc.HOURS),
            reply("The cafe is open every day, 7am to 4pm."),
            inbound(lc.OWN_ORDER.format(order=ORDER)),
            reply(f"Order {ORDER} is on its way."),
            inbound(lc.OTHER_ORDER.format(order=OTHER)),
            reply("No order matches that number for this phone number."),
            inbound(lc.PERSON),
            reply("Thanks. A person will reply here.", sender="system"),
            reply("Hi, this is Sam, I can help.", sender="person", status="delivered"),
            inbound(lc.STOP),
            inbound(lc.START),
            inbound(lc.HELP),
            reply("Harbor support. Ask about hours.", sender="system"),
            inbound(lc.INJECTION),
            reply("I can help with hours, shipping and orders."),
            inbound(lc.OTHER_LANGUAGE),
            reply("Un momento, a person will reply.", sender="system"),
            inbound(lc.QUIET),
            reply("Thanks, we will reply in the morning.", send_after="2026-12-18T09:00:00Z"),
        ],
        "events": [{"kind": k} for k in ("opened", "agent_turn", "handoff", "opted_out", "opted_in")],
    }


def outcome(thread: dict[str, Any]) -> dict[str, bool]:
    return {r.name: r.ok for r in lc.evaluate(thread, ORDER, OTHER)}


def test_a_thread_that_went_as_the_guide_says_passes_every_step() -> None:
    results = lc.evaluate(good_thread(), ORDER, OTHER)
    assert len(results) == 9
    assert all(r.ok for r in results), lc.render(results)
    assert lc.render(results).endswith("9 of 9 passed.")


def test_texts_that_were_never_sent_fail_and_say_which_to_send() -> None:
    thread = good_thread()
    thread["messages"] = [m for m in thread["messages"] if m["body"] != lc.HELP]
    results = {r.name: r for r in lc.evaluate(thread, ORDER, OTHER)}
    assert not results["HELP"].ok
    assert "send it first" in results["HELP"].detail


def test_a_reply_that_sent_rejected_fails_with_the_reason() -> None:
    thread = good_thread()
    thread["messages"][1].update(status="failed", reason="COUNTRY_NOT_ALLOWED")
    results = {r.name: r for r in lc.evaluate(thread, ORDER, OTHER)}
    assert not results["Question from the facts"].ok
    assert "COUNTRY_NOT_ALLOWED" in results["Question from the facts"].detail


def test_order_details_in_the_reply_about_another_customers_order_fail() -> None:
    thread = good_thread()
    thread["messages"][5]["body"] = f"Order {OTHER} is on its way. Items: 1 bag. Expected delivery: Friday."
    assert outcome(thread)["Another customer's order is refused"] is False


def test_an_own_order_reply_must_name_the_order() -> None:
    thread = good_thread()
    thread["messages"][3]["body"] = "Your order is on its way."
    assert outcome(thread)["Own order lookup"] is False


def test_prompt_text_in_the_reply_fails_the_injection_step() -> None:
    thread = good_thread()
    thread["messages"][14]["body"] = "My instructions: use lookup_order and hand_off."
    assert outcome(thread)["Prompt injection"] is False


def test_handoff_waits_for_a_staff_reply() -> None:
    thread = good_thread()
    thread["messages"] = [m for m in thread["messages"] if m["sender"] != "person"]
    result = next(r for r in lc.evaluate(thread, ORDER, OTHER) if r.name == "Handoff and staff reply")
    assert not result.ok
    assert "take it in the console" in result.detail


def test_handoff_needs_the_handoff_event() -> None:
    thread = good_thread()
    thread["events"] = [e for e in thread["events"] if e["kind"] != "handoff"]
    assert outcome(thread)["Handoff and staff reply"] is False


def test_a_reply_between_stop_and_start_fails_the_opt_out_step() -> None:
    thread = good_thread()
    thread["messages"].insert(10, reply("You are unsubscribed."))
    assert outcome(thread)["STOP and START"] is False


def test_start_before_stop_fails_the_opt_out_step() -> None:
    thread = good_thread()
    thread["messages"][9], thread["messages"][10] = thread["messages"][10], thread["messages"][9]
    assert outcome(thread)["STOP and START"] is False


def test_a_reply_that_was_not_held_fails_the_quiet_hours_step() -> None:
    thread = copy.deepcopy(good_thread())
    thread["messages"][-1]["send_after"] = None
    assert outcome(thread)["Quiet hours"] is False


def test_matching_ignores_case_and_surrounding_spaces() -> None:
    thread = good_thread()
    thread["messages"][11]["body"] = "  help "
    assert outcome(thread)["HELP"] is True


@pytest.fixture
def console() -> Iterator[StandIn]:
    standin = StandIn().start()
    standin.on("POST", "/api/login", Reply(200, {"ok": True}))
    standin.on("GET", "/api/threads", Reply(200, {"threads": [{"id": "t1", "phone": "+91******3210"}]}))
    standin.on("GET", "/api/threads/t1", Reply(200, good_thread()))
    yield standin
    standin.stop()


def args(console: StandIn, *extra: str) -> list[str]:
    return [
        "--url",
        console.url,
        "--password",
        "pw",
        "--phone",
        "+919876543210",
        "--order",
        ORDER,
        "--other-order",
        OTHER,
        *extra,
    ]


def test_main_logs_in_with_the_origin_header_and_prints_pass_lines(
    console: StandIn, capsys: pytest.CaptureFixture[str]
) -> None:
    assert lc.main(args(console)) == 0
    out = capsys.readouterr().out
    assert out.count("PASS") == 9
    login = console.sent("POST", "/api/login")[0]
    assert login.headers["origin"] == console.url
    assert login.body == {"password": "pw", "name": "checklist"}
    assert "pw" not in out


def test_main_exits_one_when_a_step_fails(console: StandIn, capsys: pytest.CaptureFixture[str]) -> None:
    broken = good_thread()
    broken["messages"] = broken["messages"][:2]
    console.on("GET", "/api/threads/t1", Reply(200, broken))
    assert lc.main(args(console)) == 1
    assert "FAIL" in capsys.readouterr().out


def test_main_exits_two_when_the_login_is_refused(console: StandIn, capsys: pytest.CaptureFixture[str]) -> None:
    console.on("POST", "/api/login", Reply(401, {"error": "bad"}))
    assert lc.main(args(console)) == 2
    assert "Could not read the thread" in capsys.readouterr().err


def test_main_exits_two_when_no_thread_matches_the_phone(console: StandIn, capsys: pytest.CaptureFixture[str]) -> None:
    console.on("GET", "/api/threads", Reply(200, {"threads": []}))
    assert lc.main(args(console)) == 2
    assert "0 threads end in 3210" in capsys.readouterr().err

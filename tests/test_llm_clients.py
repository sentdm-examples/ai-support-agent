from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

from support_agent.config import Settings
from support_agent.knowledge import load_knowledge
from support_agent.llm.anthropic import AnthropicModel
from support_agent.llm.factory import MissingKeyModel, build_model
from support_agent.llm.offline import OfflineModel
from support_agent.llm.openai import OpenAIModel
from support_agent.llm.types import ModelError, ModelMessage, ToolCall
from support_agent.tools import TOOLS

KEY = "sk-test-key-do-not-leak-0123456789"
CONVERSATION = [
    ModelMessage("user", "where is HC-1001"),
    ModelMessage("assistant", "Checking.", (ToolCall("t1", "lookup_order", {"order_number": "HC-1001"}),)),
    ModelMessage("tool", '{"found":true}', tool_call_id="t1"),
    ModelMessage("tool", '{"found":false}', tool_call_id="t2"),
]


class Recorder:
    def __init__(self, status: int = 200, body: Any = None, content: bytes | None = None) -> None:
        self.status, self.body, self.content = status, body, content
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.content is not None:
            return httpx.Response(self.status, content=self.content)
        return httpx.Response(self.status, json=self.body)

    def client(self) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(self))

    @property
    def sent(self) -> dict[str, Any]:
        return json.loads(self.requests[-1].content)


def anthropic(recorder: Recorder, **options: Any) -> AnthropicModel:
    return AnthropicModel(KEY, "test-model", client=recorder.client(), **options)


def openai(recorder: Recorder, **options: Any) -> OpenAIModel:
    return OpenAIModel(KEY, "test-model", client=recorder.client(), **options)


# ---- Anthropic -----------------------------------------------------------------------------------------------------


def test_anthropic_request_shape() -> None:
    recorder = Recorder(
        body={"content": [{"type": "text", "text": " hi "}], "usage": {"input_tokens": 7, "output_tokens": 3}}
    )
    reply = anthropic(recorder).complete("SYSTEM", CONVERSATION, TOOLS, max_tokens=123)
    request = recorder.requests[0]
    assert str(request.url) == "https://api.anthropic.com/v1/messages"
    assert request.headers["x-api-key"] == KEY
    assert request.headers["anthropic-version"] == "2023-06-01"
    body = recorder.sent
    assert (body["model"], body["max_tokens"], body["system"]) == ("test-model", 123, "SYSTEM")
    assert [tool["name"] for tool in body["tools"]] == ["lookup_order", "hand_off"]
    assert set(body["tools"][0]) == {"name", "description", "input_schema"}
    assert (reply.text, reply.input_tokens, reply.output_tokens) == ("hi", 7, 3)


def test_anthropic_tool_turns_are_merged_into_one_user_turn() -> None:
    recorder = Recorder(body={"content": [{"type": "text", "text": "ok"}]})
    anthropic(recorder).complete("S", CONVERSATION, TOOLS, max_tokens=50)
    messages = recorder.sent["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant", "user"]
    assert messages[1]["content"][0] == {"type": "text", "text": "Checking."}
    assert messages[1]["content"][1] == {
        "type": "tool_use",
        "id": "t1",
        "name": "lookup_order",
        "input": {"order_number": "HC-1001"},
    }
    assert [block["tool_use_id"] for block in messages[2]["content"]] == ["t1", "t2"]


def test_anthropic_tool_use_is_parsed() -> None:
    recorder = Recorder(
        body={"content": [{"type": "tool_use", "id": "x1", "name": "hand_off", "input": {"reason": "unsure"}}]}
    )
    reply = anthropic(recorder).complete("S", CONVERSATION[:1], TOOLS, max_tokens=50)
    assert reply.tool_calls == (ToolCall("x1", "hand_off", {"reason": "unsure"}),)


def test_anthropic_base_url_is_configurable() -> None:
    recorder = Recorder(body={"content": []})
    anthropic(recorder, base_url="https://proxy.example/").complete("S", CONVERSATION[:1], [], max_tokens=50)
    assert str(recorder.requests[0].url) == "https://proxy.example/v1/messages"
    assert "tools" not in recorder.sent


# ---- OpenAI compatible ---------------------------------------------------------------------------------------------


def test_openai_request_shape() -> None:
    recorder = Recorder(
        body={"choices": [{"message": {"content": " hello "}}], "usage": {"prompt_tokens": 9, "completion_tokens": 4}}
    )
    reply = openai(recorder, base_url="https://openrouter.example/api/v1").complete(
        "SYSTEM", CONVERSATION, TOOLS, max_tokens=99
    )
    request = recorder.requests[0]
    assert str(request.url) == "https://openrouter.example/api/v1/chat/completions"
    assert request.headers["authorization"] == f"Bearer {KEY}"
    body = recorder.sent
    assert body["max_tokens"] == 99
    assert body["messages"][0] == {"role": "system", "content": "SYSTEM"}
    assert body["tools"][1]["function"]["name"] == "hand_off"
    assert (reply.text, reply.input_tokens, reply.output_tokens) == ("hello", 9, 4)


def test_openai_tool_turns_use_tool_messages() -> None:
    recorder = Recorder(body={"choices": [{"message": {"content": "ok"}}]})
    openai(recorder).complete("S", CONVERSATION, TOOLS, max_tokens=50)
    messages = recorder.sent["messages"]
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "tool", "tool"]
    call = messages[2]["tool_calls"][0]
    assert call["function"]["name"] == "lookup_order"
    assert json.loads(call["function"]["arguments"]) == {"order_number": "HC-1001"}
    assert messages[3]["tool_call_id"] == "t1"


@pytest.mark.parametrize(
    ("arguments", "expected"),
    [
        ('{"order_number": "HC-1001"}', {"order_number": "HC-1001"}),
        ("", {}),
        ("not json", None),
        ("[1]", None),
        ("5", None),
    ],
)
def test_openai_tool_arguments_that_are_not_an_object_become_none(arguments: str, expected: Any) -> None:
    recorder = Recorder(
        body={
            "choices": [
                {"message": {"tool_calls": [{"id": "a", "function": {"name": "lookup_order", "arguments": arguments}}]}}
            ]
        }
    )
    reply = openai(recorder).complete("S", CONVERSATION[:1], TOOLS, max_tokens=50)
    assert reply.tool_calls[0].arguments == expected


# ---- errors --------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("status", "kind"),
    [
        (401, "auth"),
        (403, "auth"),
        (429, "rate_limited"),
        (500, "server"),
        (503, "server"),
        (400, "bad_response"),
        (402, "bad_response"),
    ],
)
@pytest.mark.parametrize("make", [anthropic, openai])
def test_http_errors_map_to_a_kind_and_never_echo_the_key_or_the_body(make: Any, status: int, kind: str) -> None:
    recorder = Recorder(status, {"error": {"message": f"secret {KEY} and customer text"}})
    with pytest.raises(ModelError) as caught:
        make(recorder).complete("S", CONVERSATION[:1], TOOLS, max_tokens=50)
    assert caught.value.kind == kind
    assert KEY not in str(caught.value)
    assert "customer text" not in str(caught.value)


@pytest.mark.parametrize("make", [anthropic, openai])
@pytest.mark.parametrize("content", [b"not json", b"[]", b"5", b'{"content": 5, "choices": []}', b"{}"])
def test_malformed_answers_are_a_bad_response(make: Any, content: bytes) -> None:
    with pytest.raises(ModelError) as caught:
        make(Recorder(content=content)).complete("S", CONVERSATION[:1], TOOLS, max_tokens=50)
    assert caught.value.kind == "bad_response"


def test_an_oversized_answer_is_refused() -> None:
    big = b'{"choices": [{"message": {"content": "' + b"a" * 1_100_000 + b'"}}]}'
    with pytest.raises(ModelError) as caught:
        openai(Recorder(content=big)).complete("S", CONVERSATION[:1], TOOLS, max_tokens=50)
    assert caught.value.kind == "bad_response"


@pytest.mark.parametrize(
    ("raised", "kind"), [(httpx.ReadTimeout("slow"), "timeout"), (httpx.ConnectError("down"), "unreachable")]
)
def test_transport_failures_map_to_a_kind(raised: Exception, kind: str) -> None:
    def fail(_request: httpx.Request) -> httpx.Response:
        raise raised

    model = OpenAIModel(KEY, "m", client=httpx.Client(transport=httpx.MockTransport(fail)))
    with pytest.raises(ModelError) as caught:
        model.complete("S", CONVERSATION[:1], TOOLS, max_tokens=50)
    assert caught.value.kind == kind


def test_redirects_are_not_followed() -> None:
    model = OpenAIModel(KEY, "m")
    assert model._client.follow_redirects is False
    model.close()


# ---- the factory ---------------------------------------------------------------------------------------------------


def settings(**values: object) -> Settings:
    return Settings.model_validate({"host": "127.0.0.1", **values})


def test_the_factory_builds_the_provider_named_in_the_settings() -> None:
    knowledge = load_knowledge(settings().knowledge_path, max_chars=1000)
    anthropic_model = build_model(settings(llm_provider="anthropic", llm_api_key=KEY), knowledge)
    assert isinstance(anthropic_model, AnthropicModel)
    assert anthropic_model.label == "anthropic/claude-haiku-4-5"
    custom = build_model(
        settings(
            llm_provider="openai", llm_api_key=KEY, llm_model="openai/gpt-4o-mini", llm_base_url="https://x.example/v1"
        ),
        knowledge,
    )
    assert isinstance(custom, OpenAIModel)
    assert (custom.label, custom.base_url) == ("openai/gpt-4o-mini", "https://x.example/v1")
    offline = build_model(settings(llm_provider="offline"), knowledge)
    assert isinstance(offline, OfflineModel)
    assert offline.is_language_model is False
    for model in (anthropic_model, custom, offline):
        model.close()


def test_without_a_key_every_call_fails_as_not_configured() -> None:
    knowledge = load_knowledge(settings().knowledge_path, max_chars=1000)
    model = build_model(settings(llm_provider="openai"), knowledge)
    assert isinstance(model, MissingKeyModel)
    with pytest.raises(ModelError) as caught:
        model.complete("S", [], [], max_tokens=10)
    assert caught.value.kind == "not_configured"


def test_the_key_is_not_in_the_settings_repr() -> None:
    assert KEY not in repr(settings(llm_api_key=KEY))

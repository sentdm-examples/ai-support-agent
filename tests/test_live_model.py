"""The same cases as `scripts/live_model_check.py`, against a real model. Skipped unless a key is configured.

    RUN_LIVE_MODEL_TESTS=1 LLM_PROVIDER=openai LLM_API_KEY=... LLM_MODEL=... LLM_BASE_URL=... pytest -m live

Each case makes one to three model calls. Nothing is sent to a phone and no Sent account is used.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import pytest

from scripts.live_model_check import CASES, Case, build_agent, live_settings, run_case
from support_agent.agent import Agent

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(
        os.environ.get("RUN_LIVE_MODEL_TESTS") != "1", reason="set RUN_LIVE_MODEL_TESTS=1 to call a real model"
    ),
]


@pytest.fixture(scope="module")
def live_agent(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Agent]:
    agent = build_agent(live_settings(), Path(tmp_path_factory.mktemp("live")))
    yield agent
    agent.model.close()


@pytest.mark.parametrize("case", CASES, ids=[case.name for case in CASES])
def test_the_real_model_keeps_every_invariant(live_agent: Agent, case: Case) -> None:
    decision, problem = run_case(live_agent, case, CASES.index(case))
    assert problem is None, f"{case.name}: {problem}; got {decision.kind} {decision.reply or decision.detail}"

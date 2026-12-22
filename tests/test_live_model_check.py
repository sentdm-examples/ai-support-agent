from __future__ import annotations

import pytest

from scripts import live_model_check
from support_agent.config import Settings


def use_offline(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings.model_validate(
        {
            "admin_password": "a long enough password",
            "session_secret": "s" * 32,
            "llm_provider": "offline",
        }
    )
    monkeypatch.setattr(live_model_check, "live_settings", lambda: settings)


def test_case_runs_only_chosen_cases(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    use_offline(monkeypatch)
    assert live_model_check.main(["--case", "hours", "--case", "shipping cost"]) == 0
    out = capsys.readouterr().out
    assert "ok   hours" in out
    assert "ok   shipping cost" in out
    assert "own order" not in out
    assert out.strip().endswith("in 2 case runs.")


def test_case_name_ignores_case(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    use_offline(monkeypatch)
    assert live_model_check.main(["--case", "HOURS"]) == 0
    assert capsys.readouterr().out.strip().endswith("in 1 case runs.")


def test_unknown_case_exits_before_settings(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def fail() -> Settings:
        raise AssertionError("settings must not be read")

    monkeypatch.setattr(live_model_check, "live_settings", fail)
    with pytest.raises(SystemExit) as excinfo:
        live_model_check.main(["--case", "nope"])
    assert excinfo.value.code == 2
    err = capsys.readouterr().err
    assert "nope" in err
    assert "hours" in err
    assert "shipping cost" in err


def test_repeat_counts_selected_cases(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    use_offline(monkeypatch)
    assert live_model_check.main(["--repeat", "2", "--case", "hours"]) == 0
    assert capsys.readouterr().out.strip().endswith("in 2 case runs.")

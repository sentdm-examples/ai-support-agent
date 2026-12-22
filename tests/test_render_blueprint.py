from __future__ import annotations

from typing import Any

import yaml

from support_agent.config import REPO_ROOT, Settings

SECRETS = {"SENT_DM_API_KEY", "WEBHOOK_SECRET", "ADMIN_PASSWORD", "SESSION_SECRET", "LLM_API_KEY"}


def blueprint() -> dict[str, Any]:
    loaded = yaml.safe_load((REPO_ROOT / "render.yaml").read_text())
    assert isinstance(loaded, dict)
    return loaded


def test_the_blueprint_describes_one_docker_web_service_with_a_health_check_and_a_disk() -> None:
    services = blueprint()["services"]
    assert len(services) == 1
    service = services[0]
    assert service["type"] == "web"
    assert service["runtime"] == "docker"
    assert service["healthCheckPath"] == "/healthz"
    assert service["disk"]["mountPath"] == "/app/data"


def test_the_blueprint_asks_for_the_secrets_and_never_holds_one() -> None:
    env = {entry["key"]: entry for entry in blueprint()["services"][0]["envVars"]}
    assert set(env) >= SECRETS
    for name in SECRETS:
        assert env[name] == {"key": name, "sync": False}


def test_every_setting_the_blueprint_names_is_a_setting_of_the_app() -> None:
    known = {name.upper() for name in Settings.model_fields}
    for entry in blueprint()["services"][0]["envVars"]:
        assert entry["key"] in known, entry["key"]


def test_the_blueprint_binds_the_port_and_address_the_image_listens_on() -> None:
    env = {entry["key"]: entry.get("value") for entry in blueprint()["services"][0]["envVars"]}
    assert env["HOST"] == "0.0.0.0"  # noqa: S104
    assert env["PORT"] == "8080"
    assert env["TRUST_PROXY"] == "1"
    assert "EXPOSE 8080" in (REPO_ROOT / "Dockerfile").read_text()

"""Run the whole support line on your machine: the app, a mock Sent, an offline stand in model and eight seeded threads.

    python scripts/demo.py

It prints the address and the demo password. Nothing is sent to a phone and no Sent account is needed. Stop it with
Ctrl+C, or pass `--seconds 5` to stop it after five seconds.
"""

from __future__ import annotations

import argparse
import base64
import socket
import sys
import tempfile
import threading
import time
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from types import TracebackType

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import uvicorn  # noqa: E402

from scripts.mock_sent import MockSent, start_mock_sent  # noqa: E402
from scripts.seed_demo import STAFF, DemoClock, Seeded, seed_demo  # noqa: E402
from support_agent.config import Settings  # noqa: E402
from support_agent.main import create_app  # noqa: E402
from support_agent.sentclient import build_messenger  # noqa: E402
from support_agent.state import AppState, build_state  # noqa: E402

HOST = "127.0.0.1"
# A throwaway key for the demo only. It signs the mock's webhooks and is worth nothing anywhere else.
DEMO_WEBHOOK_SECRET = "whsec_" + base64.b64encode(b"demo-webhook-signing-key-0123456789").decode()
START_TIMEOUT_SECONDS = 20.0


def free_socket() -> socket.socket:
    """A listening socket on a free local port. The server takes it over, so the port cannot be lost in between."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((HOST, 0))
    sock.listen(128)
    return sock


@dataclass
class Demo:
    url: str
    state: AppState
    mock: MockSent
    clock: DemoClock
    seeded: Seeded | None
    _server: uvicorn.Server
    _thread: threading.Thread

    def close(self) -> None:
        self._server.should_exit = True
        self._thread.join(timeout=10)
        self.state.close()
        self.mock.close()

    def __enter__(self) -> Demo:
        return self

    def __exit__(
        self, *_exc: tuple[type[BaseException], BaseException, TracebackType] | tuple[None, None, None]
    ) -> None:
        self.close()


def start_demo(directory: Path, *, port: int | None = None, seed: bool = True) -> Demo:
    """Start the mock, the app on a free port (or `port`) and, unless `seed` is false, the eight threads."""
    clock = DemoClock()
    mock = start_mock_sent(clock=clock.seconds, sent_after=0.0, delivered_after=1.0)
    mock.add_template("support_follow_up", "APPROVED")
    sock = free_socket() if port is None else None
    if sock is None:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((HOST, port))
        sock.listen(128)
    actual = int(sock.getsockname()[1])
    url = f"http://{HOST}:{actual}"
    settings = Settings(
        host=HOST,
        port=actual,
        admin_password="demo-passphrase-2026",  # noqa: S106
        session_secret="demo-session-secret-for-the-local-demo",  # noqa: S106
        staff_name=STAFF,
        webhook_secret=DEMO_WEBHOOK_SECRET,
        sent_dm_api_key=mock.api_key,
        sent_base_url=mock.base_url,
        database_path=str(directory / "demo.db"),
        quiet_hours="off",
        llm_provider="offline",
        public_base_url=url,
    )
    state = build_state(settings, build_messenger(mock.api_key, False, mock.base_url), clock)
    state.orders.seed_demo(clock().date())
    mock.register_webhook(f"{url}/webhooks/sent", DEMO_WEBHOOK_SECRET)
    app = create_app(settings, state, account=None, warn=False, stable_staff_ids=True)
    server = uvicorn.Server(
        uvicorn.Config(app, log_level="warning", proxy_headers=False, server_header=False, lifespan="on")
    )
    thread = threading.Thread(target=lambda: server.run(sockets=[sock]), daemon=True)
    thread.start()
    deadline = time.monotonic() + START_TIMEOUT_SECONDS
    while not server.started:
        if not thread.is_alive() or time.monotonic() > deadline:
            sock.close()
            mock.close()
            state.close()
            raise RuntimeError("The demo server did not start.")
        time.sleep(0.02)
    demo = Demo(url, state, mock, clock, None, server, thread)
    if seed:
        try:
            demo.seeded = seed_demo(state, mock, clock)
        except Exception:
            demo.close()
            raise
    return demo


def banner(demo: Demo) -> None:
    print("Harbor Coffee Roasters AI support agent, demo mode")
    print()
    print(f"  Console:    {demo.url}")
    print("  Password:   demo-passphrase-2026")
    print(f"  Your name:  {STAFF} is filled in on the sign in page. Any name works.")
    print(f"  Mock Sent:  {demo.mock.base_url} stands in for Sent. Nothing reaches a phone.")
    print("  Model:      a rule based offline stand in answers. It is not a language model and no key is used.")
    print()
    if demo.seeded:
        print(
            "Eight threads are ready: an answer from the facts and an order lookup, a refund request that waits for a"
        )
        print("person, a thread a person is answering, a WhatsApp thread whose 24 hour window closed (the template is")
        print(
            "offered), a customer who sent STOP, a closed thread with a note, a customer who asked for someone else's"
        )
        print("order, and a question the assistant was not sure about.")
        print()
    print("Play a customer from another terminal. The app answers through the mock:")
    print()
    # The secret itself is not printed: the command computes it from this file, from the repository root.
    print(
        "  HOST=127.0.0.1 "
        "WEBHOOK_SECRET=$(python -c 'from scripts.demo import DEMO_WEBHOOK_SECRET as s; print(s)') "
        'python -m support_agent.cli simulate --from +14155550142 --text "what are your opening hours" '
        f"--url {demo.url}"
    )
    print()
    print("Press Ctrl+C to stop.", flush=True)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run the support line with a mock Sent and seeded threads.")
    parser.add_argument("--port", type=int, default=None, help="port for the console (default: a free one)")
    parser.add_argument("--seconds", type=float, default=None, help="stop after this many seconds")
    parser.add_argument("--no-seed", action="store_true", help="start with no threads")
    args = parser.parse_args(sys.argv[1:] if argv is None else list(argv))
    with tempfile.TemporaryDirectory(prefix="support-demo-") as directory:
        demo = start_demo(Path(directory), port=args.port, seed=not args.no_seed)
        try:
            banner(demo)
            deadline = None if args.seconds is None else time.monotonic() + args.seconds
            while deadline is None or time.monotonic() < deadline:
                time.sleep(0.2)
        except KeyboardInterrupt:
            print("\nStopping.")
        finally:
            demo.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

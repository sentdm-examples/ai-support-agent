# Notes for AI coding agents

This is a Python 3.12 FastAPI app that answers customer texts with a language model inside rules that code enforces. Read [docs/architecture.md](docs/architecture.md) and [docs/prompt-injection.md](docs/prompt-injection.md) before you change `support_agent/agent.py`, `tools.py`, `guard.py` or `prompt.py`.

## Rules that must keep holding

- The model never gets a phone number, a name, an order total or a way to send. A tool that takes a phone number or a customer id as an argument is a bug.
- The phone a tool compares against comes from the signed webhook. Keep it out of the arguments.
- Text a customer reads on a handoff, a help request, a cancel request or an outage is a fixed text from `knowledge/harbor.yaml`. The model never writes it.
- A model reply is sent only after `ReplyGuard.check` passes it. Do not add a path that sends model text around it.
- STOP, START, HELP, opt outs, quiet hours, the WhatsApp window and the send limits stay in code, in `rules.py`, `windows.py` and `outbound.py`. Do not move them into the prompt.
- Customer text is a user message. Never put it in the system prompt or in a fact.
- Do not log a phone number, a message text, a prompt or a model answer. Do not put the model key in an error.
- `support_agent/sentclient.py` is the only file that imports the Sent SDK. The model clients use `httpx` directly.

## Before you finish

Run these from the repository root with the virtualenv active. CI runs the same.

```bash
ruff check . && ruff format --check .
mypy support_agent scripts
python scripts/lint_prose.py
pytest
(cd mcp-example && npm test)
(cd e2e && npm ci && npx playwright install chromium && E2E_PYTHON=$(which python) npm run e2e)
```

A change to the `Dockerfile` needs a real build and a run of `/healthz`, because a checkout with restrictive file modes once produced an image that could not start.

`pytest` uses a scripted fake model and the offline stand in, so it needs no key. `pytest -m live` calls a real model and needs `RUN_LIVE_MODEL_TESTS=1`, `LLM_API_KEY` and the other `LLM_*` variables. Never run it with a key you were not given for that.

## Browser tests

`e2e/` holds the Playwright suite. `playwright.config.ts` starts seven copies of `python scripts/demo.py` (`e2e/support/servers.ts` lists them and their settings: one for the desktop project, one for the phone project, and `quiet`, `caps`, `global`, `nokey` and `lockout` for the specs that need other settings). Each starts empty of state. `tests/seed` reads the seeded demo in order and runs first in each project, `tests/main` runs in both projects, and `tests/special` runs in desktop Chromium against the demo that fits it. The main suite runs on Chrome (Chromium). Firefox, WebKit and WebKit with an iPhone 13 profile run only the short smoke subset in `tests/smoke`, from `playwright.smoke.config.ts` (`npm run e2e:smoke`, CI job `e2e (firefox and webkit smoke)`, three more demos, no retries). Do not add the engines to `playwright.config.ts`. A smoke test that an engine cannot run is skipped with a comment that says why. `tests/seed/accessibility.spec.ts` holds the axe scans and ARIA snapshots of the seeded threads.

- Make your own customers: `world.phone()` gives a number no other test uses, `world.say(phone, text)` posts a signed text through the mock. Never assert a global count outside `tests/seed`.
- Find things by role, label or text, scoped to the card or list you mean (`row(page, phone)`, `bubbles(page, 'Assistant')`). Never a page wide `div`. Wait for state with `expect`, never with a sleep.
- Every test fails on a console error. A test that expects a refused request calls `world.allowConsole(/status of 409/)`.
- A new page or state gets an `expectAccessible(page)` check. It fails on serious or critical axe findings. Fix the page. If an exclusion is truly needed, pass its selector and write the reason beside it.
- A new demo option goes into `scripts/demo.py` and `e2e/support/servers.ts`. Do not weaken the app for a test.
- The reports are in `e2e/playwright-report`, and failed tests keep a trace in `e2e/test-results`. Open one with `npx playwright show-trace`.

## Images

`docs/banner.svg`, `docs/social-preview.svg`, `docs/text-handling.svg` and `docs/flow.svg` are one version each, in Sent's light brand style (values and sources are in the comment at the top of `docs/banner.svg`). Each has its own solid rounded background, so it reads the same on GitHub in light and dark mode, and all text is converted to outlines, because GitHub does not load web fonts in an SVG. A hand edit of the text is therefore not possible: regenerate the image. After you change one, render it in a browser at its own size and look at it, and check it on a light and on a dark page. Export `docs/social-preview.png` from `social-preview.svg` when it changes. Screenshots come from `python scripts/demo.py`.

## Style

- Typed Python that passes `mypy --strict`. No comments unless they are needed.
- Plain wording in docs and UI text. The prose check rejects dashes, stock marketing words and bold label bullets. Pages in `docs/` may have question headings.
- When you add or remove tests, update the count in the README. When you add a setting, add it to `support_agent/config.py`, `.env.example` and the table in `docs/features.md`.
- No contiguous `whsec_` literals in tracked files: secret scanners flag them even when they are test values. Build them at run time (`tests.helpers.fake_whsec`, and a `base64` expression in `scripts/demo.py`). `tests/test_no_secret_literals.py` fails if one appears.
- Never commit `.env`, real order files or real phone numbers. The demo numbers are fictional 555 numbers.
- A fact about another product (Twilio, Intercom, Telnyx or any other) needs a link and the date you read it, in the text. Re-read the page before you change the sentence, and do not state a price or a feature you did not read. Twilio AI Assistants is described as discontinued per Twilio's error page 99002, not as retiring.
- Do not claim a model, a deploy or a message was tested unless it was. Say what ran in `docs/going-live.md` with the date.

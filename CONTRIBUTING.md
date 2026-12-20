# Contributing

## Setup

1. Install Python 3.12 or newer.
2. Run `python3 -m venv .venv` and `source .venv/bin/activate`.
3. Run `pip install -e ".[dev]"`.
4. Run `cp .env.example .env` and fill in your values.
5. Run `python -m support_agent`. The console is at http://127.0.0.1:8080.

To try the app without a Sent account or a model key, run `python scripts/demo.py` instead of steps 4 and 5. It starts the app with a stand in for Sent and a rule based stand in for the model, and prints the address and a password.

## Checks

Run these before you open a pull request. CI runs the same steps.

```bash
ruff check .
ruff format --check .
mypy support_agent scripts
python scripts/lint_prose.py
pytest
pip-audit
(cd mcp-example && npm install && npm test)
(cd e2e && npm ci && npx playwright install chromium firefox webkit && E2E_PYTHON=$(which python) npm run e2e)
```

`pytest` runs on SQLite with a scripted fake model, so it needs no key. To try the hostile cases on a real model, set `LLM_PROVIDER`, `LLM_API_KEY` and the other `LLM_*` variables in `.env` and run `python scripts/live_model_check.py`, or `RUN_LIVE_MODEL_TESTS=1 pytest -m live`. Each run makes a few dozen model calls that you pay for. To run the same tests on Postgres, start a database and set `TEST_DATABASE_URL`, for example `TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/support_test pytest`. The tests drop and recreate the app tables in that database.

The prose check fails on dashes, stock marketing words, "not just X but Y" phrasing, placeholder names and bold-label bullets. It also rejects a question as a heading, except in `docs/`, where pages are titled with the question a developer types. It is a local pattern check and not a statistical AI detector, so it catches the habits that make text read as machine-written. Add `lint-prose: ignore` to a line that has to stay as it is.

## Pull requests

- Make one change per pull request.
- Explain why the change is needed, not only what it does.
- Keep the existing style: typed Python that passes `mypy --strict`, no comments unless they are needed, and plain wording in docs and UI text.
- A change to the prompt, a tool or a reply check needs a test with a scripted fake model that shows the hostile case, see `tests/test_injection.py`. Say in the pull request whether you also ran it against a real model.
- When you add or remove tests, update the test count in the README. `pytest -q` prints it.
- When you add a setting, add it to `support_agent/config.py`, `.env.example` and the table in `docs/features.md`.

## Reporting security issues

Open a private security advisory on GitHub. Do not file a public issue that contains credentials or phone numbers.

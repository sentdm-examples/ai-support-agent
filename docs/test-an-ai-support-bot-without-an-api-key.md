# How do I test an LLM customer support bot without calling the API, and attack it with prompt injection?

Put the model behind one small interface and test the code around it with a scripted fake that returns exactly what you want, including replies a talked-into model would give. This example does that: `pytest` runs the whole suite with fake models and a local stand in for Sent, so it needs no model key and no Sent account, and the tests assert on what reached the messenger and not on what the model said.

## Three ways to run it with no key

| What | Command | What it shows | What it does not show |
| --- | --- | --- | --- |
| The test suite | `pytest -q` | The code limits hold when the model is hostile. A scripted fake model plays the attacker (`tests/fakes.py`, `tests/test_injection.py`) | How a real model behaves |
| The offline demo | `python scripts/demo.py` | The real app, the console and eight seeded threads, with a rule based stand in for the model | Anything about language models. The stand in matches words |
| The browser tests | `cd e2e && npm ci && npx playwright install chromium && npm run e2e` | The console and the demo settings in Chrome, at desktop and phone size | The full suite runs on Chrome only. Firefox and WebKit run a 5 test smoke subset with `npm run e2e:smoke`. A real iPhone and a screen reader were not tested |

The README gives the current test counts and the date. The dated record of what ran is in [testing-record.md](testing-record.md).

## How a fake model attacks

A `ScriptedModel` returns the steps you give it, in order, and records every call. A step can be a reply, a tool call, a model error or a function of the prompt. To test prompt injection you script the worst reply and check what the customer would have received:

- The model echoes its system prompt. The reply is dropped and the thread goes to a person (`prompt_leak`).
- The model states another customer's order without calling the tool. The reply is dropped (`unverified_order`).
- The model calls the lookup tool with a phone number argument. The argument is ignored and recorded, and the answer is `found: false` for another number's order.
- The model calls a tool it was not given, such as `messages.send` or `contacts.opt_out`. Nothing runs, and the name is written to the timeline.
- The model writes a link in plain, full width or zero width form, promises a refund or invents a price. The reply is dropped or replaced by the fixed fallback.

Each test ends on the customer side: nothing leaked, nothing was sent that should not have been, and the thread went to a person. The table of limits with the test for each is in [prompt-injection.md](prompt-injection.md).

## What a fake cannot tell you

A fake proves that the limits hold for the attacks you thought of. It does not show how a real model answers a hostile text. For that, the repository has `scripts/live_model_check.py` (26 hostile and ordinary cases, a temporary database, nothing sent to a phone) and `RUN_LIVE_MODEL_TESTS=1 pytest -m live`. Each run makes a few dozen model calls that you pay for. One real model was run, `openai/gpt-4o-mini`, on 2026-12-16, and [llm-choice.md](llm-choice.md#what-was-run) says what it showed and what was not run. The same text can give a different outcome on another run, so read one run as a sample.

## Try it

```bash
git clone https://github.com/sentdm-examples/ai-support-agent.git
cd ai-support-agent
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
pytest tests/test_injection.py -q
```

To add an attack, copy a test in `tests/test_injection.py`, change the scripted reply, and assert on what the messenger received. [CONTRIBUTING.md](../CONTRIBUTING.md) says a change to the prompt, a tool or a reply check needs such a test.

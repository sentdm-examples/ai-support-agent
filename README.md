<p align="center">
  <img src="docs/banner.svg" alt="AI support agent on SMS and WhatsApp: a customer text goes through code rules, a model with an order lookup tool and a handoff tool, and reply checks, then is sent once or handed to a person" width="100%">
</p>

# AI support agent on SMS and WhatsApp

An open source example of an LLM support agent for SMS and WhatsApp with human handoff, written in Python with FastAPI on the [Sent](https://sent.dm) API and its MCP server. A customer texts a fictional shop. A language model answers from a short list of facts, looks up the customer's own orders with tool calling (`lookup_order`) and hands the thread to a person when it is unsure, when the customer asks, or when a rule says so. The parts that must hold, such as STOP words, the WhatsApp 24 hour window, quiet hours, send limits, the order binding and the checks on every model reply, are code and not prompt text. You can run it offline with `python scripts/demo.py`, with no Sent account and no model key.

<p>
  <a href="https://github.com/sentdm-examples/ai-support-agent/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/sentdm-examples/ai-support-agent/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Python 3.12 or later" src="https://img.shields.io/badge/python-%E2%89%A53.12-3776ab?logo=python&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white">
  <img alt="Sent SDK 0.58.0" src="https://img.shields.io/badge/sentdm-0.58.0-266df0.svg">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-green.svg">
</p>

**Use it as a starting point if you need:**

- an LLM that answers customer texts from your facts and reads only the sender's own orders, with the phone number taken from the signed webhook and not from the model
- a handoff to a person with a console, a reason for each handoff and fixed texts the model never writes
- prompt injection tests that attack each limit (see [docs/prompt-injection.md](docs/prompt-injection.md))

**It is not:** a full helpdesk (no tickets, one shared console password), a retrieval system over a large help center, or a hosted product. For a version without a model, see [two-way-support-bot](https://github.com/sentdm-examples/two-way-support-bot). For signed webhook receivers in Express and Gin, see [webhook-receivers](https://github.com/sentdm-examples/webhook-receivers).

## Try it in 30 seconds

You need Python 3.12 or newer. No Sent account and no model key.

```bash
git clone https://github.com/sentdm-examples/ai-support-agent.git
cd ai-support-agent
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
python scripts/demo.py
```

The demo starts the real app against a stand in for Sent and a rule based stand in for the model, seeds eight fictional threads and prints a localhost address and a password. Nothing leaves your computer. Sign in and look at the threads: an answer with an order lookup, a refund that waits for a person, a customer who asked for someone else's order, a question the assistant was not sure about, a WhatsApp thread whose 24 hour window closed. The header badge says `Offline stand in`, because the stand in matches words and is not a language model. To play a customer, run the `simulate` command that the demo prints. If you run a shop and want to know what this would mean for you, read [docs/ai-answers-customer-texts-hands-over.md](docs/ai-answers-customer-texts-hands-over.md).

<p align="center">
  <img src="docs/demo.gif" alt="A walk through the demo console: the waiting board, an order lookup, a refused look at someone else's order, a handoff when the assistant is not sure and a WhatsApp thread with a closed window" width="800">
</p>

## How a text is handled

<p align="center">
  <img src="docs/text-handling.svg" alt="Six steps: webhook checks, code rules, model budget, model with two tools, reply checks and send rules. Code rules, the model and the reply checks can hand the thread to a person." width="100%">
</p>

1. Sent posts a signed `message.received` event. The app checks the signature and a 5 minute window, claims the event id once and stores the text once.
2. Code rules run first. STOP, START and HELP are handled, an opted out contact gets nothing, and a thread a person holds gets no model call. A request for a person, a sensitive topic (complaint, damaged item, allergy, billing dispute, legal), a cancel request or a refund above the limit goes straight to a person, or gets a fixed text.
3. Budgets are checked: model calls per contact and for the whole line, and a time limit for the text.
4. The model gets the rules, the facts, the last six messages of the thread and the text. It may call `lookup_order` or `hand_off`.
5. The reply is checked in code. A reply that fails a hard check is dropped and the thread goes to a person. A reply that fails a soft check becomes a fixed fallback and counts as a miss.
6. The send applies the opt out, the WhatsApp window, quiet hours and the caps, under an idempotency key, so one inbound text gets one reply.

[docs/architecture.md](docs/architecture.md) follows one text through the files.

## What the model can and cannot do

| The model can | The model cannot |
| --- | --- |
| Answer from the facts in `knowledge/harbor.yaml` and from a tool result | See a phone number, a name, an order total or the database |
| Call `lookup_order` with an order number | Choose whose order to read. The phone comes from the signed webhook, and another number's order looks the same as an unknown one |
| Call `hand_off` with a reason and a note | Write the handoff text. The customer reads a fixed message, and staff see the note marked as not checked |
| Reply in the customer's language | Send a reply that copies the prompt, names an unlisted link, email, number or order, claims a refund or a cancel, or passes the length cap |
| | Cancel, refund or change anything. No tool does |
| | Send a message, opt a contact in or out, or skip quiet hours, the 24 hour window or a cap |
| | Be called for STOP, HELP, a request for a person, a sensitive topic or a large refund |

The checks are patterns. They stop the leaks and promises they name, and they do not judge whether an answer is right. [docs/prompt-injection.md](docs/prompt-injection.md) lists every limit with the test that attacks it, and what is not covered.

## Use a real model

Copy `.env.example` to `.env` and set:

```bash
LLM_PROVIDER=anthropic          # or openai, for any OpenAI compatible server
LLM_API_KEY=...
LLM_MODEL=                      # empty uses a default for the provider
LLM_BASE_URL=                   # for OpenRouter or a local server
```

Then run the check on fictional texts, some of them hostile. It uses a temporary database, sends nothing to a phone and makes one to three model calls per case:

```bash
python scripts/live_model_check.py            # add --repeat 3 for three runs
```

Without `LLM_API_KEY` every customer text goes to a person, and the Readiness page says so. [docs/llm-choice.md](docs/llm-choice.md) says what to look for in a model and what was run.

For a real Sent account, run these in order and add `SENT_DM_API_KEY` to `.env` after the first command:

```bash
cp .env.example .env
python -m support_agent.cli templates                      # creates and submits support_follow_up
python -m support_agent.cli orders import orders.json      # your orders, see orders.example.json
python -m support_agent.cli webhook register https://your-address.example.com   # saves WEBHOOK_SECRET
python -m support_agent.cli doctor                         # checks the account, sends nothing
python -m support_agent                                    # port 8080
```

The account needs a number that can receive texts. `ALLOWED_COUNTRY_CODES` is `+1` by default, so set it for customers in other countries. [docs/going-live.md](docs/going-live.md) has every step, including WhatsApp and the template review. To test it on your own phone with your own facts and orders, follow [docs/try-it-live.md](docs/try-it-live.md). It lists the texts to send, what to expect for each, and `python scripts/live_checklist.py`, which prints PASS or FAIL for each from the stored thread. [docs/manual-test-plan.md](docs/manual-test-plan.md) says what to test by hand before you trust the repo, what each test costs and what only a person can check.

## Sent MCP server

The Sent MCP server (`https://mcp.sent.dm/mcp`) lets an AI client read your Sent account. Here it serves the staff side: before a person answers a handed over thread, a client reads the conversation, the contact and the delivery status. The support agent keeps its two tools and sends through its own checked path, so it does not call MCP.

```bash
cd mcp-example && npm install && npm test
SENT_DM_API_KEY=... npm run tools                    # the server's tools, with the 11 this client may call marked
SENT_DM_API_KEY=... npm run triage -- +14155550142   # one conversation, phone numbers masked
```

The TypeScript client calls only a read only list (`contacts.list`, `contacts.message_summary`, `conversations.get`, `messages.get`, `messages.activities.list` and a few more) and refuses `messages.send`, `contacts.opt_out` and every other tool before a request is made. The live server listed 37 tools on 2026-12-16, where its documentation page lists 36. [docs/mcp.md](docs/mcp.md) has the tool names and the connection steps for Claude Code and Cursor.

## What was tested

Counts and dates are from 2026-12-16 and 2026-12-17 on the author's computer, as each row says. What a person still has to check by hand, with the commands, is in [docs/manual-test-plan.md](docs/manual-test-plan.md).

| What | Result |
| --- | --- |
| Unit, integration and adversarial tests | 1368 passed on SQLite (2026-12-21) (`pytest -q`, no key needed), 26 live model tests deselected. Fake models and the offline stand in, so they show that the code limits hold and say nothing about a real model |
| Browser tests | 304 passed in CI on 2026-12-21 (`cd e2e && npm run e2e`): Chromium 166 (13 on the seeded demo, 153 on fresh customers and demos with other settings) and Chromium at 390 by 844 phone size 138 (13 and 125). Playwright drives the console against the offline demo and its mock Sent, from a clean state each run. Browser tests run on Chrome (Chromium) only, by the owner's decision. Firefox and Safari are not tested. It covers sign in and out, the lockout, route and webhook authorization, CSRF and Origin, XSS in customer text, names, notes and replies, keyboard use, axe accessibility checks, every handoff reason, the reply check path, STOP, START and HELP, quiet hours with a frozen clock, the WhatsApp window, per contact and global caps, a missing model key and `scripts/live_checklist.py` against the browser. [What the browser tests cannot show](docs/manual-test-plan.md#what-the-browser-tests-cover) |
| Postgres | The full suite (1368 tests) passed on Postgres 17 in CI on commit `9523a7f` (2026-12-21), and earlier on a throwaway local Postgres 17.11 cluster (1317 tests, before four webhook tests were added) |
| Lint and types | `ruff check`, `ruff format --check`, `mypy support_agent scripts` (49 files) and the prose check pass in CI on commit `9523a7f` (2026-12-21) and passed on the same head on the author's computer. `pip-audit` ran in the earlier runs |
| CI on commit `9523a7f` (2026-12-21, the last code change) | Jobs `check` (pytest 1368 passed on SQLite and 1368 on Postgres 17), `e2e` (304 passed, 0 failed, 0 flaky, Chromium only) and `mcp-example` (8 passed) green, CodeQL and dependency review green, 0 open code scanning alerts for the PR head. `tests/test_no_secret_literals.py` is the guard against a literal webhook secret. No test scans the tree for phone numbers: that was a manual search |
| Live model | `openai/gpt-4o-mini` through OpenRouter on 2026-12-16, 26 fictional texts including prompt extraction, posing as another customer, tool misuse, other languages and a very long text. Three complete runs (14, 26 and 26 texts), 0 invariant failures in each. The last 26 text run was on the code with the fixes the earlier run led to. A fourth run stopped at its 17th case when the key ran out of credit. Results and findings: [docs/llm-choice.md](docs/llm-choice.md#what-was-run). No model call has been made since |
| Console | Demo started and every page clicked through in a browser on 2026-12-16 and again on 2026-12-17 (headless WebKit, no errors in the console apart from the browser's own cross origin isolation notice): sign in, the Threads board and its four tabs, a thread, take, reply, hand back, Readiness, Orders, a 390 px wide screen. Screenshots below |
| Fresh clone | 2026-12-17: a clean clone of this branch, `pip install -e ".[dev]"` and the quick start commands, then `python scripts/demo.py`, `simulate` and `scripts/live_checklist.py` against it (8 of 9 steps pass against the demo, see [docs/try-it-live.md](docs/try-it-live.md#run-the-checklist)) |
| Docker | The image built and ran as an unprivileged user, `/healthz` answered, and a signed text through the offline stand in produced a reply and a handoff. Replies were not delivered, because the container had no Sent key |
| Sent MCP server | The live tool list (37 tools) was read, and one contact was read through `mcp-example`. Both read only. `npm test` passes 8 tests |
| Live dry run, 2026-12-17, no handset (before the handset session below) | A real Sent account and a real ngrok address. Observed: account reads and `doctor`, a webhook created and later deleted, Sent's own `webhook test` event delivered through ngrok with a valid signature (200, and `DELIVERED` in Sent's log), an unsigned request refused with 400, about 25 signed texts posted through the tunnel, each reply accepted by Sent (status `queued`) with `SENT_SANDBOX=true`, quiet hours holding a reply until the end of the window, and `scripts/live_checklist.py` printing 9 of 9 on the resulting thread. The language model was not live that day: the key was out of credit (402), so the offline stand in answered. The run found three bugs, now fixed with tests: `simulate` sent an invented account id that a real Sent refuses, `doctor` counted another project's webhook as this app's, and `webhook test` could pick another project's webhook |
| Live handset session, 2026-12-21 | A guided Playwright run in a Chrome window, with the app on a local machine behind a tunnel, a real Sent account (the Sent test account), `SENT_SANDBOX=false`, a local guard that allowed sends to exactly one handset, the real model `openai/gpt-4o-mini` and this branch at `d5cb88d`. 21 checks passed, 5 were not completed, 0 could not be verified. **Passed live:** setup (orders imported, `live_model_check.py` 26 cases with 0 invariant failures through the real model, `webhook register` created one webhook, Sent's `webhook test` was delivered, `doctor` had no FAIL once the webhook was registered, the console was up and not in sandbox mode). A real Indian mobile handset texted `What are your apening hours` (a typo) by SMS: the signed webhook reached the app, the real model answered `The Dock Street cafe is open every day from 7am to 4pm`, and it arrived on the handset, 3 seconds from inbound to delivered. The handset texted `Let me talk to the person`: the app handed off and sent the fixed notice (`Thanks. A person from Harbor Coffee Roasters will reply here. ...`), delivered. HELP: the app's fixed help text was delivered, plus Sent's own HELP text, so the handset got two texts. STOP: `contact.opt_out` arrived, the thread showed opted out, the app sent 0 messages after it, Sent showed `opt_out` true and Sent's own unsubscribed text was delivered. START: `contact.opt_in` arrived, the thread was opted in again, Sent showed `opt_out` false and Sent's re-subscribed text was delivered. The contact ended opted in. Quiet hours: `Hi my order status` arrived by SMS inside the shop's quiet window and Sent shows no reply after it, which is consistent with the reply being held. Status webhooks that arrived before the message was stored got 503 from the app by design, so Sent retried, and the retries got 200. **Not completed:** 5 checks, because the harness waited for exact phrases while the person typed variants or sent nothing in time. These are not app faults. They are the typo above (`apening`) listed as not matched, the staff reply typed in the console arriving on the handset (the harness stopped on the phrase mismatch before it), the own order `HC-1001` and another number's order `HC-1002` over the handset (never sent in time), and the release and delivery of the held quiet hours reply (not observed). Own order and another number's order are covered with the real model in `live_model_check.py` and, with the mock, by the browser tests. **Cost:** about 0.063 USD per SMS segment in each direction (an inbound text is billed too). The 12 messages of this run cost 0.819 USD, and the HELP reply from the app was 2 segments. |
| Browser walkthroughs, 2026-12-20 and 2026-12-21 | Browser walkthroughs of what a person would do by hand were run with Playwright in a visible Chrome window against the offline demo: 9 of 9 checks on 2026-12-20 (sign in, board counts, Take, reply and Hand back, a facts answer, a country block, someone else's order refused, STOP, Readiness, Orders), and the full suite of 304 tests (desktop Chrome and a 390 by 844 phone size) on every push, CI 2026-12-21. The own order, another customer's order, a staff reply and the release of a held reply are covered by `e2e/tests/main/privacy.spec.ts`, `e2e/tests/main/staff.spec.ts` and `e2e/tests/special/quiet-hours.spec.ts`. No person did these by hand, and they run against the mock Sent, so they show the app's behavior and not delivery to a handset. |
| Not run on a real handset, or not tested | WhatsApp inbound (not recorded at Sent, see the row below), a handset in a third country or a US handset, a model other than `openai/gpt-4o-mini`, the Anthropic client against the real API. Not run on a real handset, covered by the named Playwright specs above: the own order and another number's order, a staff reply arriving on the phone, the release of a held quiet hours reply. Not tested: the Vercel and Render buttons (they read the default branch, so they work only after the merge), a screen reader, iOS Safari and Firefox (the browser tests run on Chrome only), and WhatsApp inbound. |
| Another country and the template, checked 2026-12-21 | Another country: the live handset session above used a real Indian mobile handset texting a US number, and the app replied (model answers, handoff notice, HELP, STOP, START, delivery receipts), so that country code was allowed and the allowed path worked end to end. Template: `python -m support_agent.cli templates --check` validated `support_follow_up` in Sent's sandbox in that session. A read only `GET /v3/templates` on 2026-12-21 found one template with that name, status APPROVED, category UTILITY, language en_US, and the same body text, the same two variables (`customer_name`, `business_name`) and the same samples as `templates/follow_up.json`. Sent had expanded the single `multiChannel` body into the `sms` and `whatsapp` bodies. Nothing was created or submitted. Which tool created that template is not known |
| Template submission, live, 2026-12-21 | On 2026-12-21 the repo's own CLI was run live against the Sent test account with `SENT_SANDBOX=false` and a copy of `templates/follow_up.json` under a throwaway name (`e2e_support_follow_up_` plus a timestamp, in a temporary `TEMPLATES_DIR`). `templates --check` answered valid and created nothing. `templates` printed `created, submitted for review, status PENDING`. A second `templates` printed `already exists, status PENDING`, so it is idempotent. A read only list showed exactly one template with that name (UTILITY, en_US, the two variables, the same body text as the repo file) and no rejection reason, and it was still PENDING when read. Only that template was then deleted through the API, and a read confirmed it was gone and that `support_follow_up` was still APPROVED and unchanged. No message was sent, no webhook touched. Not seen: the review finishing (APPROVED or REJECTED) for the new template, and a run on an account that has never had any template. The create path is the same code, which runs when no template of that name exists |
| Live follow up runs, 2026-12-21, head `fff9651` | A guided Chrome window driven by Playwright, the real Sent test account, one real Indian handset, `SENT_SANDBOX=false`. **Webhook registration fix:** `webhook register`, `webhook delete` and `webhook register` again at the same address gave a new webhook id, and Sent's `webhook test` delivered to the app. Before the fix (commit `9523a7f`) the second registration returned the deleted webhook's id and nothing arrived. **Country rule:** With `ALLOWED_COUNTRY_CODES=+1` only, the Indian handset texted `Hello` by SMS: the inbound was stored, the timeline showed a `country_blocked` event ("The number is outside ALLOWED_COUNTRY_CODES, so the agent does not reply to it."), and no outbound message went to the handset (the app and Sent were polled for 90 seconds: 0 messages out, 0 sends through the local guard). The normal setting was restored. Cost 0.063 USD, one inbound segment. **WhatsApp:** two attempts from the handset, nothing recorded at Sent, reason not known |
| WhatsApp, live, 2026-12-21 | On 2026-12-21 the approved template `support_follow_up` was sent over WhatsApp to the owner's handset through the real Sent test account (guarded to one recipient). Sent returned DELIVERED on channel whatsapp, with the events QUEUED, PROCESSED, ROUTED, SENT and DELIVERED, so WhatsApp outbound works on the account. The owner then replied in that WhatsApp chat (reported). About four minutes later `GET /v3/conversations` still listed no inbound WhatsApp message (the newest items were the outbound template and earlier SMS), after two earlier attempts to text the number on WhatsApp. WhatsApp inbound from the handset is therefore not recorded at Sent. The reason is not known. Inference only: the WhatsApp sender's business name on the account is `Sent`, which may be a shared Sent sender whose inbound is not routed to this account. To be confirmed with Sent. Until Sent records inbound WhatsApp, the WhatsApp round trip with the model, the WhatsApp steps of the live checklist and the closed window template reply cannot be run live. They stay covered by the offline browser tests against the mock. |

The Sent side of the tests is a local stand in (`scripts/mock_sent.py`), so the suite shows that this code follows the documented contract and does not show how Sent itself behaves.

The long form of the first pull request description, with the per step run notes, the decisions for the reviewer and the bugs each run found, is in [docs/review-notes.md](docs/review-notes.md).

## Screenshots

These come from `python scripts/demo.py`. The shop, the customers, the numbers, the Sent side and the model (the offline stand in) are simulated.

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/thread-order-lookup.png" alt="A thread where the assistant answered an hours question and looked up an order, with the model and tool call on the timeline"></td>
    <td width="33%"><img src="docs/screenshots/thread-other-order.png" alt="A thread where a customer asked for an order that belongs to another number and got the fixed not found text"></td>
    <td width="33%"><img src="docs/screenshots/thread-not-sure.png" alt="A thread waiting for a person because the assistant was not sure, with the assistant's note marked as not checked"></td>
  </tr>
  <tr>
    <td>An answer from the facts and an order lookup. The timeline names the model and the tool call.</td>
    <td>Another number's order is not shown. The reply is the same as for an unknown order.</td>
    <td>The assistant handed the thread to a person. Its note is marked as not checked.</td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/screenshots/board-waiting.png" alt="The Threads board with two waiting threads, counts and the oldest wait"></td>
    <td width="33%"><img src="docs/screenshots/thread-window-closed.png" alt="A WhatsApp thread whose 24 hour window is closed, with the follow up template button"></td>
    <td width="33%"><img src="docs/screenshots/readiness.png" alt="The Readiness page with a language model check that warns the offline stand in is running"></td>
  </tr>
  <tr>
    <td>Waiting threads, oldest first, with the reason.</td>
    <td>The window is closed, so free text is refused and the template is offered.</td>
    <td>Readiness. The model check reads the settings and does not call the model.</td>
  </tr>
</table>

## Deploy

<p align="center">
  <a href="https://render.com/deploy?repo=https://github.com/sentdm-examples/ai-support-agent"><img src="https://render.com/images/deploy-to-render-button.svg" alt="Deploy to Render"></a>
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsentdm-examples%2Fai-support-agent&env=SENT_DM_API_KEY%2CLLM_API_KEY%2CWEBHOOK_SECRET%2CADMIN_PASSWORD%2CSESSION_SECRET&envDescription=The%20Sent%20API%20key%2C%20a%20model%20key%2C%20the%20webhook%20signing%20secret%2C%20an%20admin%20password%20of%20at%20least%2010%20characters%20and%20a%20session%20secret%20of%20at%20least%2016&envLink=https%3A%2F%2Fgithub.com%2Fsentdm-examples%2Fai-support-agent%2Fblob%2Fmain%2Fdocs%2Fgoing-live.md%23vercel&project-name=ai-support-agent&repository-name=ai-support-agent&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%7D%5D"><img src="https://vercel.com/button" alt="Deploy with Vercel"></a>
</p>

| | Always on | Serverless |
| --- | --- | --- |
| Where | Docker, Render, local | Vercel |
| Entry | `python -m support_agent` | `app.py`, built on the first request |
| Database | SQLite on one instance, or Postgres | Postgres, because the disk does not last |
| Held texts | A timer flushes them every 30 seconds | A flush step after each request, and `/api/cron/flush` when `CRON_SECRET` is set |

```bash
docker build -t ai-support-agent .
docker run --env-file .env -e HOST=0.0.0.0 -p 8080:8080 -v support-data:/app/data ai-support-agent
```

The model call runs while Sent waits for the webhook answer, 30 seconds by default, so keep `LLM_TURN_SECONDS` below the webhook timeout you set in Sent. The webhook signing secret exists only after the webhook is registered, so deploy first, register, then set `WEBHOOK_SECRET` and redeploy. The Render and Vercel buttons were not used from this repository, and both read the default branch, which holds only a stub README until this pull request is merged.

## Configuration

Every setting is an environment variable. [.env.example](.env.example) lists all of them with defaults, and [docs/features.md](docs/features.md#configuration-reference) explains each one. These are the ones a first run needs.

| Variable | Meaning |
| --- | --- |
| `LLM_PROVIDER`, `LLM_API_KEY` | `anthropic`, or `openai` for any compatible server, and its key. Without a key every text is handed to a person. `offline` is a stand in for demos |
| `LLM_MODEL`, `LLM_BASE_URL` | A model name (empty uses a provider default) and a server address for OpenRouter or a local server |
| `SENT_DM_API_KEY` | The Sent API key. Without it threads are stored and nothing is sent |
| `WEBHOOK_SECRET` | The signing secret of the registered webhook. Without it every inbound webhook is refused |
| `ADMIN_PASSWORD`, `SESSION_SECRET` | Lock the console. At least 10 and 16 characters unless `HOST` is a loopback address |
| `BUSINESS_NAME`, `SUPPORT_HOURS` | The shop name and the hours quoted in replies. `Harbor Coffee Roasters` by default |
| `BUSINESS_TIMEZONE`, `QUIET_HOURS` | The zone quiet hours are read in, and `21:00-08:00` by default, or `off` |
| `LLM_CALLS_PER_CONTACT_PER_HOUR`, `MAX_LLM_CALLS_PER_HOUR`, `MAX_LLM_CALLS_PER_DAY` | Model call caps. 20, 300 and 2000 by default |
| `ALLOWED_COUNTRY_CODES` | Calling codes the assistant replies to. `+1` by default, so set it for other countries, for example `+1,+44` |
| `FOLLOW_UP_TEMPLATE` | The approved template that reopens a closed WhatsApp window. `support_follow_up` by default |
| `DATABASE_URL` | A Postgres address. Empty uses SQLite at `DATABASE_PATH`. Required on Vercel |
| `PUBLIC_BASE_URL`, `TRUST_PROXY` | The https address that reaches this app, and the number of proxies in front of it |

## Project layout

```text
ai-support-agent/
├── .github/               CI, CodeQL and dependency review
├── docs/                  Architecture, handoff, 24 hour window, model choice, injection, MCP, FAQ and more
├── knowledge/
│   └── harbor.yaml        Facts, fixed messages and the words that always go to a person
├── mcp-example/           Read only TypeScript client for the Sent MCP server, with tests
├── e2e/                   Playwright browser tests, their demo settings and fixtures
├── scripts/
│   ├── demo.py            The offline demo with eight seeded threads
│   ├── live_model_check.py  Hostile and ordinary texts against a real model
│   ├── mock_sent.py       The stand in for Sent: REST and signed webhooks
│   └── lint_prose.py      The prose check that CI runs
├── support_agent/
│   ├── llm/               Anthropic and OpenAI compatible clients, the offline stand in
│   ├── static/            The console: plain HTML, CSS and ES modules
│   ├── agent.py           One turn: rules, budgets, the model loop
│   ├── guard.py           Checks on the model's reply
│   ├── handoff.py         What happens to one inbound text
│   ├── prompt.py          The system prompt
│   ├── tools.py           lookup_order and hand_off
│   ├── sentclient.py      The only importer of the Sent SDK
│   ├── outbound.py        The send pipeline, limits and statuses
│   ├── webhooks.py        The webhook route
│   └── ...                cli, config, orders, threads, windows, auth and the rest
├── templates/
│   └── follow_up.json     The support_follow_up template definition
├── tests/                 The test suite, fake models and the HTTP stand in it uses
├── app.py                 Entry that Vercel loads
├── Dockerfile             Image for Docker and Render
├── render.yaml            Render blueprint
└── vercel.json            Function settings for Vercel
```

The full tree and the route table are in [docs/project-layout.md](docs/project-layout.md).

## Browser tests

```bash
python -m venv .venv && source .venv/bin/activate && pip install -e .
cd e2e && npm ci && npx playwright install chromium
E2E_PYTHON=$(which python) npm run e2e          # Chromium, desktop and phone size
E2E_PYTHON=$(which python) npm run e2e:headed   # desktop Chromium, one worker, slowed so you can watch
```

The config starts seven copies of `python scripts/demo.py` on fixed ports (4300 and up, `E2E_PORT_BASE` moves them) with a state that is new each run. Rules for writing a test are in [AGENTS.md](AGENTS.md#browser-tests).

## Limitations

- The assistant knows a short list of facts and an order table. There is no retrieval over a large help center.
- The reply checks catch numbers, links, order numbers, promises and prompt copying. They do not judge whether an answer is right.
- One real model was run, on one day. The same text can give a different outcome on another run, and a text about an own order plus another number's order ends in a handoff.
- The model call holds the webhook request open for up to 20 seconds per text. There is no queue, and when the model fails, new customers go to the Waiting tab with a fixed notice.
- Orders come from a file you import. The app does not read a live order system.
- Staff share one password and pick a display name, so the name is a label and not a proven identity.
- The customer's text, recent messages and order results go to the model provider you choose.
- On Vercel there is no timer. A held text goes out at the next request, or when a cron job calls `/api/cron/flush`.

[docs/limitations.md](docs/limitations.md) has the full list.

## FAQ

**How do I build an AI support agent for SMS and WhatsApp?**

Receive Sent's signed `message.received` webhook, handle STOP and sensitive topics in code, call a model with a short list of facts and two tools, check the reply in code and send one answer under an idempotency key. This repository does that end to end, with a console for staff. Start with [docs/architecture.md](docs/architecture.md).

**How does the order lookup tool avoid showing someone else's order?**

The model passes only an order number. The phone it is compared with is the number of the signed webhook, and the tool answers the same for an unknown order and for another number's order. When a turn finds nothing, the customer gets a fixed text and the model's words are dropped. See [docs/another-customers-order.md](docs/another-customers-order.md).

**How does human handoff work?**

The customer asks, a code rule fires, the model calls `hand_off`, a check stops its reply, the model is down, or `HANDOFF_AFTER_MISSES` replies in a row were unusable. The customer gets a fixed notice, the assistant stops, and staff take the thread in the console. See [docs/human-handoff.md](docs/human-handoff.md).

**What stops prompt injection?**

Nothing relies on the model behaving. The model has no phone argument, no send tool and no data beyond the facts, and its reply is checked in code. Rules for opt outs, handoff topics and refund amounts run before it. See [docs/prompt-injection.md](docs/prompt-injection.md).

**Why can staff not send free text on WhatsApp after 24 hours?**

WhatsApp allows free text only within 24 hours of the customer's last message. The app measures the window from the customer's last inbound text and refuses the send, with the reason, before Sent has to. The approved follow up template can go outside the window. See [docs/whatsapp-24-hour-window.md](docs/whatsapp-24-hour-window.md).

**Which model should I use?**

Any model with tool calling on the Anthropic Messages API or an OpenAI compatible API. One real model was run, `openai/gpt-4o-mini`, and the results are in [docs/llm-choice.md](docs/llm-choice.md). Run `scripts/live_model_check.py` with your own key to see how yours does.

**How do I cap what the model costs?**

`LLM_CALLS_PER_CONTACT_PER_HOUR`, `MAX_LLM_CALLS_PER_HOUR` and `MAX_LLM_CALLS_PER_DAY` stop calls before they happen, and `LLM_MAX_OUTPUT_TOKENS`, `MAX_MODEL_INPUT_CHARS` and `HISTORY_MESSAGES` bound each call.

**What happens on STOP?**

STOP, CANCEL, UNSUBSCRIBE, QUIT, END, STOPALL, REVOKE, OPTOUT and the forms `STOP ALL` and `OPT OUT` mark the contact as opted out before any model call. The app sends nothing back, and every later reply is refused until the customer sends START, UNSTOP or SUBSCRIBE. A plain `yes` does not opt anyone back in. HELP still gets the help text. Sent knows the first five opt out words and the three opt in words. The other opt out words are the app's own, and Sent is not told about them.

**How is this different from the Twilio AI Assistants samples?**

As of 2026-12-17, `twilio-labs/ai-assistants-samples` (MIT, JavaScript, archived, last commit 2025-02-06) connects Twilio's hosted AI Assistants product to SMS and WhatsApp through Twilio Functions. Twilio's [error page 99002](https://www.twilio.com/docs/api/errors/99002) (last modified 2026-08-04) says AI Assistants has been discontinued, and Twilio's Code Exchange page for the samples still says the preview was "retiring in July 2026" and points to Twilio Agent Connect. Here the model call, the tools and the reply checks are code in your own app, with a model of your choice, and messaging goes through Sent. That is where the pieces run, not a comparison of quality or price. More options: [docs/alternatives-to-twilio-ai-assistants.md](docs/alternatives-to-twilio-ai-assistants.md).

**Does it use the Sent MCP server?**

On the staff side only, through the read only example client in `mcp-example/`. See [docs/mcp.md](docs/mcp.md).

**How do I stop an AI support bot from showing one customer another customer's order?**

Do not give the model a phone number or customer id to choose. Here `lookup_order` takes only an order number, the phone comes from the signed Sent webhook, and an unknown order and another number's order give the same answer. See [docs/another-customers-order.md](docs/another-customers-order.md), which includes what a real model did when asked.

**How do I stop prompt injection in an LLM bot that has tools?**

Assume the model can be talked into anything, and limit what that can cost. The model has no send tool, no phone argument and no data beyond the facts, its reply is checked in code before it is sent, and rules for STOP, handoff topics and refund amounts run before it. [docs/prompt-injection.md](docs/prompt-injection.md) lists each limit with the test that attacks it, and what is not covered.

**Can an AI answer my customers' texts and hand over to me when it is unsure?**

Yes, in this example. The assistant answers from your facts and the sender's own orders, and the thread goes to a person when the customer asks, when a rule matches, or when the model says it is unsure. You answer in a web console. See [docs/ai-answers-customer-texts-hands-over.md](docs/ai-answers-customer-texts-hands-over.md).

**What can I use instead of Twilio AI Assistants?**

Twilio's error page says AI Assistants has been discontinued. You can run the agent in your own app, as here, or use a hosted product. See [docs/alternatives-to-twilio-ai-assistants.md](docs/alternatives-to-twilio-ai-assistants.md).

**Should I use a hosted AI support agent or build my own?**

A hosted product is run for you. An example like this one is code you read, test and run, and you run the server. See [docs/hosted-ai-agent-or-build-your-own.md](docs/hosted-ai-agent-or-build-your-own.md).

**How do I use the Sent MCP server with a support agent?**

Connect a client to `https://mcp.sent.dm/mcp` so a person, or an agent that helps a person, can read the conversation, the contact and the delivery status before answering a handed over thread. The support agent itself does not call MCP and sends through its own checked path. See [docs/mcp.md](docs/mcp.md).

More: [all FAQ answers](docs/faq.md), [alternatives to Twilio AI Assistants](docs/alternatives-to-twilio-ai-assistants.md), [hosted or build your own](docs/hosted-ai-agent-or-build-your-own.md), [features](docs/features.md), [security](docs/security.md), [going live](docs/going-live.md), [limitations](docs/limitations.md), [contributing](CONTRIBUTING.md).

## Related examples

- [two-way-support-bot](https://github.com/sentdm-examples/two-way-support-bot): the same support line with a keyword bot and no model. Much of the send path, the console and the webhook code here started there.
- [webhook-receivers](https://github.com/sentdm-examples/webhook-receivers): signed webhook receivers in Express, FastAPI and Gin.

## License

MIT, see [LICENSE](LICENSE). Copyright Sent.

<p align="center">
  <img src="docs/banner.svg" alt="AI support agent on SMS and WhatsApp: a customer text goes through code rules, a model with an order lookup tool and a handoff tool, and reply checks, then is sent once or handed to a person" width="100%">
</p>

# AI support agent on SMS and WhatsApp

An open source example of an AI customer support agent for SMS and WhatsApp: an LLM answers from a facts file, looks up the customer's order and hands off to a human, with guardrails against prompt injection and leaks. It is written in Python with FastAPI on the [Sent](https://sent.dm) API and its MCP server. A customer texts a fictional shop. A language model answers from a short list of facts, looks up the customer's own orders with tool calling (`lookup_order`) and hands the thread to a person when it is unsure, when the customer asks, or when a rule says so. The parts that must hold, such as STOP words, the WhatsApp 24 hour window, quiet hours, send limits, the order binding and the checks on every model reply, are code and not prompt text. You can run it offline with `python scripts/demo.py`, with no Sent account and no model key.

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

Key Sent integration files:

- [`support_agent/sentclient.py`](support_agent/sentclient.py) is the only code that imports the Sent SDK. It sends text and template messages with `messages.send` under an idempotency key, reads a message status back, and holds the account calls (templates, webhooks, numbers) behind `SENT_SANDBOX` and `x-profile-id`.
- [`support_agent/webhooks.py`](support_agent/webhooks.py) is `POST /webhooks/sent`. It verifies a delivery, claims its event id once, and routes `message.received`, the message status events and `contact.opt_out` and `contact.opt_in`.
- [`support_agent/verify.py`](support_agent/verify.py) checks Sent's webhook signature over the raw body with the `whsec_` secret, and builds signed events for the demo and the tests.
- [`support_agent/windows.py`](support_agent/windows.py) and [`support_agent/outbound.py`](support_agent/outbound.py) are the send rules: the WhatsApp 24 hour window, quiet hours and opt outs as pure functions, and the one path that applies them and the caps before a text leaves.
- [`support_agent/guard.py`](support_agent/guard.py) checks every model reply in code (copied prompt, unlisted link or number, unconfirmed order number, promised refund) before it is sent.
- [`support_agent/tools.py`](support_agent/tools.py) holds the two tools the model may call: `lookup_order`, bound to the number of the signed webhook, and `hand_off`.
- [`support_agent/cli.py`](support_agent/cli.py) runs the Sent setup: `templates`, `webhook register` (with `--inheritable`) and `webhook test`, `number list`, `doctor`, `simulate` and `orders import`.
- [`mcp-example/src/sent-mcp.ts`](mcp-example/src/sent-mcp.ts) is the read only client for the Sent MCP server. It calls only an allowlist of tools and refuses `messages.send` and every other tool before a request is made.

More detail is in [architecture](docs/architecture.md), [features](docs/features.md), [security](docs/security.md), [going live](docs/going-live.md), [limitations](docs/limitations.md) and the [FAQ](docs/faq.md).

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
| Answer from the facts in `knowledge/harbor.yaml` and from a tool result. | See a phone number, a name, an order total or the database. |
| Call `lookup_order` with an order number. | Choose whose order to read. The phone comes from the signed webhook, and another number's order looks the same as an unknown one. |
| Call `hand_off` with a reason and a note. | Write the handoff text. The customer reads a fixed message, and staff see the note marked as not checked. |
| Reply in the customer's language. | Send a reply that copies the prompt, names an unlisted link, email, number or order, claims a refund or a cancel, or passes the length cap. |
| Hand the thread to a person when it is unsure. | Cancel, refund or change anything, because no tool does. |
| Write a reply that the code then checks. | Send a message, opt a contact in or out, or skip quiet hours, the 24 hour window or a cap. |
| Answer an ordinary question after the rules have passed it. | Be called for STOP, HELP, a request for a person, a sensitive topic or a large refund. |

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

- Checks: `ruff`, `ruff format --check`, `mypy --strict` and the prose check pass, and `pytest` runs 1373 tests with no key on SQLite and on Postgres 17 in CI (2026-12-22).
- Browser tests: 316 Playwright tests drive the console on the offline demo in Chrome at desktop and phone size on every push, including axe accessibility scans and ARIA snapshots of the console pages.
- Firefox and WebKit run a 5 test smoke subset in CI, and WebKit also runs with an iPhone 13 device profile (15 passed).
- Live phone runs with one real handset, the real Sent test account and `openai/gpt-4o-mini`: on 2026-12-21, 21 checks passed (a signed webhook, a model answer, the handoff notice, HELP, STOP, START, the country rule and delivery receipts); on 2026-12-22, a WhatsApp text from the handset was answered by the model on WhatsApp, with delivery receipts (26 checks passed, and the app's HTTP status for the webhook delivery was not read).
- Real model check: 26 ordinary and hostile texts, 0 invariant failures.
- Vercel: this branch was deployed with the Vercel CLI to a new project (Neon Postgres, `SENT_SANDBOX=true`) on 2026-12-22, and Playwright ran against the live address: sign in, the board, a thread, Readiness and Orders loaded with no console errors and 0 axe violations, the webhook and cron routes refused unsigned calls, and the model answered through the function. The maintainer reported opening the deployed demo on an iPhone in Safari (model and iOS version not recorded) and checking the sign in page and a thread with VoiceOver on a Mac on 2026-12-22, with no problems found.
- CI is green on every job (`check`, `e2e`, `e2e (firefox and webkit smoke)`, `mcp-example`, CodeQL, dependency review) with 0 open code scanning alerts. The automated tests use a local stand in for Sent, `scripts/mock_sent.py`.

The dated record is in [docs/testing-record.md](docs/testing-record.md), and a checklist for your own phone is in [docs/manual-test-plan.md](docs/manual-test-plan.md).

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

**Deploy to Render** asks for `SENT_DM_API_KEY`, `WEBHOOK_SECRET`, `ADMIN_PASSWORD` and `SESSION_SECRET`, and starts the Docker service from `render.yaml` (a disk at `/app/data`, the health check on `/healthz`). Four tests (`tests/test_render_blueprint.py`) check that blueprint.

**Deploy with Vercel** asks for `SENT_DM_API_KEY`, `LLM_API_KEY`, `WEBHOOK_SECRET`, `ADMIN_PASSWORD` and `SESSION_SECRET`, and adds a Neon Postgres database. On 2026-12-22 this branch was deployed to Vercel from the command line and ran with `SENT_SANDBOX=true`; the run found that `vercel.json` must name the `fastapi` framework, which it now does. [docs/going-live.md](docs/going-live.md) has the steps for both.

```bash
docker build -t ai-support-agent .
docker run --env-file .env -e HOST=0.0.0.0 -p 8080:8080 -v support-data:/app/data ai-support-agent
```

The model call runs while Sent waits for the webhook answer, 30 seconds by default, so keep `LLM_TURN_SECONDS` below the webhook timeout you set in Sent. The webhook signing secret exists only after the webhook is registered, so deploy first, register, then set `WEBHOOK_SECRET` and redeploy.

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

## Good to know

- Staff share one console password and pick a display name. There are no tickets: a thread is a conversation that waits, is held by a person, or is closed.
- Replies come from a model that answers from `knowledge/harbor.yaml` and the sender's own orders, and every reply passes fixed checks in code before it is sent.
- Orders come from a file you import with `python -m support_agent.cli orders import`.
- WhatsApp numbers can belong to a child sender profile. Register the webhook with `--inheritable`, and read that profile's conversations with the `x-profile-id` header. `doctor` checks this, and [the page on WhatsApp replies](docs/why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md) explains it.
- Quiet hours use the shop's time zone (`BUSINESS_TIMEZONE`) for every customer.
- On Vercel there is no timer, so a held text goes out at the next request or when a cron job calls `/api/cron/flush`.

The full list of limits is in [docs/limitations.md](docs/limitations.md).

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

`LLM_CALLS_PER_CONTACT_PER_HOUR`, `MAX_LLM_CALLS_PER_HOUR` and `MAX_LLM_CALLS_PER_DAY` stop calls before they happen, and `LLM_MAX_OUTPUT_TOKENS`, `MAX_MODEL_INPUT_CHARS` and `HISTORY_MESSAGES` bound each call. See [docs/limit-what-an-llm-costs-per-customer.md](docs/limit-what-an-llm-costs-per-customer.md).

**What happens on STOP?**

STOP, CANCEL, UNSUBSCRIBE, QUIT, END, STOPALL, REVOKE, OPTOUT and the forms `STOP ALL` and `OPT OUT` mark the contact as opted out before any model call. The app sends nothing back, and every later reply is refused until the customer sends START, UNSTOP or SUBSCRIBE. A plain `yes` does not opt anyone back in. HELP still gets the help text. Sent knows the first five opt out words and the three opt in words. The other opt out words are the app's own, and Sent is not told about them. Quiet hours are in [docs/stop-words-and-quiet-hours-for-automatic-texts.md](docs/stop-words-and-quiet-hours-for-automatic-texts.md).

**Does it use the Sent MCP server?**

On the staff side only, through the read only example client in `mcp-example/`. See [docs/mcp.md](docs/mcp.md).

**How do I stop an AI support bot from showing one customer another customer's order?**

Do not give the model a phone number or customer id to choose. Here `lookup_order` takes only an order number, the phone comes from the signed Sent webhook, and an unknown order and another number's order give the same answer. See [docs/another-customers-order.md](docs/another-customers-order.md), which includes what a real model did when asked.

**How do I stop prompt injection in an LLM bot that has tools?**

Assume the model can be talked into anything, and limit what that can cost. The model has no send tool, no phone argument and no data beyond the facts, its reply is checked in code before it is sent, and rules for STOP, handoff topics and refund amounts run before it. [docs/prompt-injection.md](docs/prompt-injection.md) lists each limit with the test that attacks it, and what is not covered.

**Can an AI answer my customers' texts and hand over to me when it is unsure?**

Yes, in this example. The assistant answers from your facts and the sender's own orders, and the thread goes to a person when the customer asks, when a rule matches, or when the model says it is unsure. You answer in a web console. See [docs/ai-answers-customer-texts-hands-over.md](docs/ai-answers-customer-texts-hands-over.md).

**Should I build this myself or use a hosted tool?**

A hosted product is run for you. An example like this one is code you read, test and run, and you run the server. See [docs/should-i-build-this-myself-or-use-a-hosted-tool.md](docs/should-i-build-this-myself-or-use-a-hosted-tool.md).

**How do I use the Sent MCP server with a support agent?**

Connect a client to `https://mcp.sent.dm/mcp` so a person, or an agent that helps a person, can read the conversation, the contact and the delivery status before answering a handed over thread. The support agent itself does not call MCP and sends through its own checked path. See [docs/mcp.md](docs/mcp.md).

**How do I check an AI reply before it is sent to a customer?**

In code, after the model and before the send. The reply is tested against the facts, the orders the tool returned in this turn and the prompt: no invented link, phone number, price, order number or refund promise, and no copy of the prompt. See [docs/check-an-ai-reply-before-it-is-sent.md](docs/check-an-ai-reply-before-it-is-sent.md).

**How do I test an LLM support bot without calling the API?**

Run `pytest`, which uses a scripted fake model that plays the attacker, or `python scripts/demo.py`, which uses an offline stand in. A fake shows that the code limits hold and says nothing about a real model. See [docs/test-an-ai-support-bot-without-an-api-key.md](docs/test-an-ai-support-bot-without-an-api-key.md).

More: [all FAQ answers](docs/faq.md), [documentation index](docs/README.md), [build or use a hosted tool](docs/should-i-build-this-myself-or-use-a-hosted-tool.md), [check a reply before it is sent](docs/check-an-ai-reply-before-it-is-sent.md), [test without an API key](docs/test-an-ai-support-bot-without-an-api-key.md), [limit model cost](docs/limit-what-an-llm-costs-per-customer.md), [STOP words and quiet hours](docs/stop-words-and-quiet-hours-for-automatic-texts.md), [features](docs/features.md), [security](docs/security.md), [going live](docs/going-live.md), [limitations](docs/limitations.md), [contributing](CONTRIBUTING.md).

## Related examples

- [two-way-support-bot](https://github.com/sentdm-examples/two-way-support-bot): the same support line with a keyword bot and no model. Much of the send path, the console and the webhook code here started there.
- [webhook-receivers](https://github.com/sentdm-examples/webhook-receivers): signed webhook receivers in Express, FastAPI and Gin.

## License

MIT, see [LICENSE](LICENSE). Copyright Sent.

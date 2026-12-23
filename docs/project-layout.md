# Project layout

```text
ai-support-agent/
├── .github/
│   ├── codeql/codeql-config.yml     Leaves tests out of the CodeQL scan
│   ├── workflows/
│   │   ├── ci.yml                   Lint, types, prose check, tests on SQLite and Postgres, pip-audit, MCP example tests
│   │   ├── codeql.yml               CodeQL scan on push, on pull requests and weekly
│   │   └── dependency-review.yml    Fails a pull request that adds a package with a high severity advisory
│   └── dependabot.yml               Weekly updates for pip, npm, GitHub Actions and Docker
├── docs/
│   ├── screenshots/                 Six 1280 by 800 console images, made by `npm run screenshots` in e2e/ (the GIF by `npm run record`)
│   ├── ai-answers-customer-texts-hands-over.md  For a shop owner: what customers and staff see
│   ├── another-customers-order.md   Why the model cannot read another customer's order, with live results
│   ├── architecture.md              One text from webhook to reply
│   ├── check-an-ai-reply-before-it-is-sent.md  The reply checks, what they catch and what they miss
│   ├── banner.svg                   Header image of the README, in Sent's light style, text outlined
│   ├── demo.gif                     A walk through the demo console
│   ├── faq.md                       The longer FAQ
│   ├── features.md                  States, handoff reasons, the turn, tools, checks, limits, every setting
│   ├── flow.svg                     One conversation as swim lanes
│   ├── flow-narrow.svg              The same, stacked for a phone
│   ├── going-live.md                Setup order, deploy steps, troubleshooting, what has been verified
│   ├── try-it-live.md               Guide to testing on your own phone, with nine test texts
│   ├── manual-test-plan.md          What to test by hand before you trust the repo, and what it costs
│   ├── human-handoff.md             When and how a thread moves to a person
│   ├── limitations.md               What the agent does not do and what was not tested
│   ├── limit-what-an-llm-costs-per-customer.md  The model call caps, what a text costs, what happens at a limit
│   ├── llm-choice.md                Choosing a model, settings, the live run
│   ├── mcp.md                       The Sent MCP server and the example client
│   ├── project-layout.md            This file
│   ├── prompt-injection.md          The limits on the model and the tests that attack them
│   ├── security.md                  Threat model, rules and known limits
│   ├── README.md                    Index of the docs pages by the question each answers
│   ├── social-preview.png           The repository card image, exported from the SVG
│   ├── social-preview.svg           The repository card image source
│   ├── text-handling.svg            How one text is handled, as swim lanes
│   ├── text-handling-narrow.svg     The same, stacked for a phone
│   ├── stop-words-and-quiet-hours-for-automatic-texts.md  Opt out words and quiet hours as code
│   ├── should-i-build-this-myself-or-use-a-hosted-tool.md  Questions that decide between building and a hosted tool
│   ├── test-an-ai-support-bot-without-an-api-key.md  Fake models, the offline demo, attacking with prompt injection
│   ├── whatsapp-24-hour-window.md   The window rule and what the app enforces
│   └── why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md   Sender profiles, x-profile-id and inheritable webhooks
├── knowledge/
│   └── harbor.yaml                  Facts, fixed messages and the words that always go to a person
├── mcp-example/                     A read only TypeScript client for the Sent MCP server, with tests
│   ├── src/                         sent-mcp.ts, triage.ts, cli.ts
│   └── test/triage.test.ts          Runs against a local fake MCP server
├── e2e/                             Playwright browser tests of the console against the offline demo
│   ├── playwright.config.ts         Projects for four browsers, and the demos it starts
│   ├── screenshots.mjs              Takes the README screenshots from the offline demo (npm run screenshots)
│   ├── record-demo.mjs              Records docs/demo.gif from the same demo (npm run record, needs ffmpeg)
│   ├── support/                     Servers, fixtures, console helpers, the mock and CLI helpers
│   ├── fixtures/test-orders.json         Orders the tests own, some with text a reply must not repeat
│   └── tests/                       seed (the untouched demo), main (every browser), special (one demo each)
├── scripts/
│   ├── __init__.py                  Lets the tests import the scripts
│   ├── demo.py                      Runs the app, the stand in for Sent and the offline model with eight seeded threads
│   ├── lint_prose.py                The prose check that CI runs
│   ├── live_model_check.py          Runs hostile and ordinary texts against a real model
│   ├── live_checklist.py            PASS or FAIL for each test text of try-it-live, from the stored thread
│   ├── mock_sent.py                 The stand in for Sent: REST calls and signed webhooks
│   └── seed_demo.py                 Makes the eight demo threads through the real paths
├── support_agent/
│   ├── llm/                         The model layer
│   │   ├── anthropic.py             Anthropic Messages API client
│   │   ├── factory.py               Builds the model named by the settings
│   │   ├── http.py                  Shared HTTP plumbing and error mapping
│   │   ├── offline.py               The rule based stand in, not a language model
│   │   ├── openai.py                Chat completions client for OpenAI and compatible servers
│   │   └── types.py                 ChatModel, tool and message types, ModelError
│   ├── static/                      The console: plain HTML, CSS and ES modules
│   ├── agent.py                     One turn: compliance words, code rules, budgets, the model loop
│   ├── api.py                       Console routes
│   ├── auth.py                      scrypt login, sessions, lockout, origin check, staff ids
│   ├── cli.py                       templates, orders, webhook, number, doctor, simulate
│   ├── config.py                    Settings read from the environment
│   ├── db.py                        Engine, schema creation, event claims
│   ├── errors.py                    API errors and the wording of every refusal
│   ├── flusher.py                   Sends held texts from a timer or after a request
│   ├── guard.py                     The checks on the model's reply
│   ├── handoff.py                   What happens to one inbound text
│   ├── knowledge.py                 Loads and validates the knowledge file
│   ├── main.py                      The FastAPI app and the server entry
│   ├── messenger_types.py           The messenger interface and its error type
│   ├── middleware.py                Security headers, body size cap, origin check
│   ├── models.py                    Tables
│   ├── orderimport.py               Loads orders from a JSON or CSV file, all or nothing
│   ├── orders.py                    Order records and the order table
│   ├── outbound.py                  The send pipeline, limits, retries, statuses
│   ├── phone.py                     E.164 and masking
│   ├── prompt.py                    The system prompt
│   ├── ratelimit.py                 Counters and limiters kept in the database
│   ├── readiness.py                 The setup checks
│   ├── retention.py                 Removes rows that have no further use
│   ├── rules.py                     Compliance words and refund amounts
│   ├── schemas.py                   Request bodies and masked responses
│   ├── sentclient.py                The only importer of the Sent SDK
│   ├── state.py                     The services of one running app
│   ├── threads.py                   States, timeline, inbound recording, history, views
│   ├── tools.py                     lookup_order and hand_off, bound to the signed number
│   ├── vercel.py                    The lazy app for Vercel
│   ├── verify.py                    Webhook signature, replay window, event builders
│   ├── webhooks.py                  `POST /webhooks/sent`
│   └── windows.py                   WhatsApp window, quiet hours, opt outs
├── templates/
│   └── follow_up.json               The support_follow_up template definition
├── tests/                           The test suite and its shared fixtures
│   ├── fakes.py                     Scripted fake models
│   ├── agenthelp.py                 An agent over the demo orders with a fake model
│   ├── test_agent.py                The model loop, history, budgets, failures
│   ├── test_agent_flow.py           The agent inside the inbound pipeline
│   ├── test_guard.py                The reply checks
│   ├── test_injection.py            Hostile fake model and hostile texts
│   ├── test_live_model.py           The same cases against a real model, marked live
│   ├── test_llm_clients.py          Both HTTP clients against a mock transport
│   ├── test_offline_model.py        The stand in
│   ├── test_rules.py                Compliance words, person requests, topics, cancels, refund amounts
│   ├── test_tools.py                The tool binding and allow-list
│   └── ...                          The shared suite: webhooks, outbound, threads, auth, API, console, CLI, demo, Vercel
├── .dockerignore                    Keeps secrets and tests out of the image
├── .env.example                     Every setting with its default
├── .gitignore                       Ignored files, including real order files
├── .vercelignore                    Files Vercel does not upload
├── AGENTS.md                        Notes for AI coding agents that work in this repository
├── app.py                           Entry that Vercel and `uvicorn app:app` load
├── CONTRIBUTING.md                  Setup and checks for changes
├── docker-entrypoint.sh             Fixes volume ownership, runs as an unprivileged user
├── Dockerfile                       Image for Docker and Render
├── LICENSE                          MIT
├── orders.example.json              The shape of an orders file for `orders import`
├── pyproject.toml                   Dependencies and tool settings
├── README.md                        The overview
├── render.yaml                      Render blueprint
├── SECURITY.md                      How to report a problem
└── vercel.json                      Function settings for Vercel
```

## API routes

| Route | Purpose |
| --- | --- |
| `POST /webhooks/sent` | Signed Sent events. `message.received` stores a text and runs the assistant. Other `message.*` events update a delivery status. Opt in and opt out events change the opt flag. Anything else is ignored. |
| `GET /healthz` | `{"ok": true}` after a database ping, or 503. |
| `GET /`, `GET /login` | The console and its sign in page. |
| `GET /static/...` | The console's files. |
| `GET /api/session` | Whether a password is needed, whether the browser is signed in, the business name and the limits the page needs. |
| `POST /api/login`, `POST /api/logout` | Start a session with a password and a display name, or end it. A failed login answers 401 or 429 with `Retry-After`. |
| `GET /api/summary` | Counts by state, the longest wait, assistant replies today, failed sends in 24 hours and held texts. |
| `GET /api/threads` | The board. `state` is `bot`, `waiting`, `with_person`, `closed` or `all`, with `limit` up to 200 and `offset`. The Waiting list is oldest first. |
| `GET /api/threads/{id}` | One thread: the newest messages (100 by default, 500 at most) and events, the send check, the WhatsApp window and whether the signed in member may reply. `before` pages back. |
| `POST /api/threads/{id}/take` | Take a thread from `bot` or `waiting`. 409 when it is not in a state that allows it. |
| `POST /api/threads/{id}/release` | Hand the thread back to the assistant. |
| `POST /api/threads/{id}/close` | Close the thread with an optional note. |
| `POST /api/threads/{id}/reply` | A staff reply: `text` and an optional `client_key`. Answers `sent`, `held` or `duplicate`, or a refusal with its reason and fix. |
| `POST /api/threads/{id}/follow-up` | Send the follow up template, with an optional `client_key`. |
| `POST /api/flush` | Send held texts that are due and retry unconfirmed ones. |
| `GET /api/cron/flush` | The same, for a caller with `Authorization: Bearer <CRON_SECRET>`. 404 when `CRON_SECRET` is empty. |
| `GET /api/readiness` | The setup checks. Cached for 30 seconds, and `refresh=true` runs them again. |
| `GET /api/orders` | The orders in the table, with masked numbers. |

Every route under `/api` needs a console session, except `/api/session`, `/api/login`, `/api/logout` and `/api/cron/flush`. Writes also need a matching `Origin`. The webhook needs a valid signature. No route sends a text to an arbitrary number: a send always names a thread.

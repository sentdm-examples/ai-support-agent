# Review notes for the first pull request

This page holds the long form of the first pull request description: what was run, when, what each live run proved, the decisions for the reviewer and the changes made along the way. The short version is in the pull request. The current test table is in the [README](../README.md#what-was-tested), what is still open is in [manual-test-plan.md](manual-test-plan.md) and [limitations.md](limitations.md).

### What this adds

An AI support agent for SMS and WhatsApp for a fictional coffee shop (Harbor Coffee Roasters), in Python and FastAPI on the Sent API. A language model answers from a short list of facts, looks up the customer's own orders with a tool, and hands the thread to a person when it is unsure, when the customer asks, or when a rule says so. Staff take handed over threads in a console. It is the model driven sibling of `two-way-support-bot`, and much of the send path, the console and the webhook code started there.

- Code first: STOP, START and HELP, opt outs, a request for a person, sensitive topics, cancel requests and refund amounts are matched before any model call.
- The model gets text and two tools. `lookup_order` has no phone argument: the number comes from the signed webhook, and another number's order looks the same as an unknown one. `hand_off` records a reason and a note. The model never sees a phone number, a name or an order total.
- Every reply goes through `ReplyGuard` before it is sent. Hard failures (prompt copy, unlisted link, email or number, an order number the tool did not return, a claim of a refund or a cancel) drop the reply and hand off. Soft failures send a fixed fallback.
- What a customer reads on a handoff, HELP, a cancel request or an outage is a fixed text from `knowledge/harbor.yaml`.
- Model call caps per contact and per line, input and output size caps, and a time limit for each text. No key, a failed call or a used up budget hands the thread to a person.
- Anthropic and OpenAI compatible clients over plain `httpx`, and an `offline` stand in (not a language model, and the console says so) for the demo and most tests.
- `scripts/live_model_check.py` and `pytest -m live` run 26 ordinary and hostile texts against a real model with your own key.
- `mcp-example/`: a read only TypeScript client for the Sent MCP server. It refuses `messages.send`, `contacts.opt_out` and every tool not on its list before a request is made.
- Docs: architecture, human handoff, the WhatsApp 24 hour window, model choice, prompt injection, MCP, security, going live, limitations, FAQ, one banner in Sent's own light style, a how a text is handled diagram, screenshots and a gif from `python scripts/demo.py`.

### What was run

All on 2026-12-16 on the author's computer.

- `ruff check`, `ruff format --check`, `mypy --strict` (48 files), the prose check and `pip-audit`: clean.
- `pytest`: 1347 passed on SQLite (2026-12-17; 1321 on 2026-12-16), 26 live model tests deselected. The suite uses scripted fake models and the offline stand in. `tests/test_injection.py` attacks the code with a compromised fake model. The suite also passed on a throwaway local Postgres 17.11 cluster (1317 tests at the time, before four webhook tests were added), and CI ran the full 1321 on Postgres 17 and on SQLite.
- `mcp-example`: `npm test`, 8 passed against a local fake MCP server.
- Live model: `scripts/live_model_check.py` with `openai/gpt-4o-mini` through OpenRouter. Three complete runs (14, 26 and 26 texts), 0 invariant failures in each, the last on the code with the fixes the earlier runs led to. A third run stopped at the 17th case when the key ran out of credit. About 130 small calls, 0.0156 USD. Findings and what changed because of them are in `docs/llm-choice.md`: a `prompt_leak` false positive (check loosened to 8 words, prompt reworded), a "I don't have information" reply that should have been a handoff (hedging check extended, test failed first), and a text about an own order plus another number's order that ends in a handoff.
- Demo and console: `python scripts/demo.py` started and every console page clicked through in a browser (sign in, the four tabs, take, reply, hand back, Readiness, Orders, sign out), no page errors. The screenshots come from it.
- Fresh clone: a clean clone followed the quick start, ran the demo and passed 1317 tests.
- Docker: the image built and ran as the unprivileged user, `/healthz` answered, and a signed inbound text with the offline model produced a stored reply and a handoff. This found that an image built from a checkout with 600 file modes could not start, so the Dockerfile now runs `chmod -R a+rX /app`.
- Sent MCP server, read only: the live tool list (37 tools, where the docs page lists 36) and one existing contact read through `mcp-example`.
- Two fixes ported from `two-way-support-bot` review (each with a test that failed first): contact opt events act on `payload.from` and not the business number, and the webhook is registered for `contact` events; status reasons keep the error code. Actions are on checkout v7, setup-python v7, setup-node v7, dependency-review v5, codeql-action v4.

### CI on this pull request

All green on the first run: `check` (ruff, format, mypy, prose, pytest 1321 passed on SQLite and 1321 on Postgres 17, pip-audit), `mcp-example` (npm ci, npm test, npm audit), CodeQL `analyze`, and dependency review. The code scanning alerts for the PR head: 0.

### Not covered

- WhatsApp, a handset in another country, a template submission, and a staff reply received on a handset. The Sent side of the unit tests is `scripts/mock_sent.py`. The 2026-12-17 dry run and the 2026-12-21 handset session below are the only runs against the real Sent API.
- Render and Vercel deploys, and a Docker run with a real Sent key, so no reply was delivered from the container.
- A person's reply typed in the console arriving on a handset, the own order `HC-1001` and another number's order `HC-1002` sent from a handset, and the release and delivery of a held quiet hours reply on a real line.
- Any model other than `openai/gpt-4o-mini`, and the Anthropic client against the real API (mock transport only). The same text can give a different outcome on another run.
- Using the MCP server from inside the agent. This is a design choice: the agent keeps two tools and sends through its own checked path. MCP is on the staff side only.

### Decisions for the reviewer

- **No key means handoff.** Without `LLM_API_KEY` every customer text goes to a person, and the Readiness page fails. The alternative, falling back to the offline stand in, would hide a missing key.
- **State name.** The stored state is `bot`, as in `two-way-support-bot`. The console says Assistant, because customers type AGENT to reach a person.
- **Prose lint.** It allows question headings under `docs/` only, so docs pages can be titled with the question a developer types. It still rejects them elsewhere.
- **A hard check hands off even for a harmless reply.** That costs an answer now and then (see the live findings) and was chosen over letting a doubtful reply through.
- **Model call inside the webhook request.** Up to 20 seconds per text, no queue. Simple to read, and a limit for a busy line. A queue would be the next step.
- **Defaults.** `claude-haiku-4-5` for `anthropic` and `gpt-4.1` for `openai` are starting points that were not run here. See `docs/llm-choice.md`.

### Secret scanning

GitHub secret scanning reported two alerts ("Stripe Webhook Signing Secret", `tests/test_webhooks.py` and `scripts/demo.py`, commit 156da1d). Both are fake values (base64 of `test-webhook-key-...` and `demo-webhook-signing-key-...`). This PR builds every such value at run time (`tests/helpers.py` `fake_whsec`, and a `base64` expression in `scripts/demo.py`, with the same values as before), adds `tests/test_no_secret_literals.py`, which fails if `git ls-files` holds a contiguous `whsec_` followed by 8 or more base64 characters, and adds a line to `AGENTS.md`. The two existing alerts stay open because the old commit stays in the PR history. An admin needs to close them as "Used in tests". A squash merge drops that history from `main`, but GitHub keeps the alert until it is closed. This PR stops new ones.

### Added after the AEO audit (separate commit)

- README opening and a "use it if / it is not" block in the words developers search: LLM, human handoff, `lookup_order`. Banner and structure unchanged. Six new FAQ items in the README and `docs/faq.md`.
- Four new pages under `docs/`, each titled with a question: `another-customers-order.md` (includes what a real model did, from the live runs), `ai-answers-customer-texts-hands-over.md` (for a shop owner), `alternatives-to-twilio-ai-assistants.md` and `hosted-ai-agent-or-build-your-own.md`.
- **Twilio correction.** The README and `docs/faq.md` said Twilio's AI Assistants preview was "retiring in July 2026". Read on 2026-12-16: Twilio's [error 99002](https://www.twilio.com/docs/api/errors/99002) (modified 2026-08-04) is titled "Deprecated: AI Assistants has been discontinued", and `twilio-labs/ai-assistants-samples` is archived (last commit 2025-02-06). Twilio's Code Exchange page still says "retiring in July 2026", so Twilio's pages disagree and the text now says so. Every mention is updated, and `AGENTS.md` says a fact about another product needs a link and a date.
- The Intercom Fin facts (SMS and WhatsApp among its channels, the 24 hour window note) and the Telnyx example facts were re-read on the same day. Nothing about price or quality is claimed.
- 20 repository topics were set. The description needs an admin and is not changed here.

### Added in this update: banner in Sent's theme, a try-it guide and a live dry run

#### Images (2026-12-17)

The banner, `text-handling.svg`, `flow.svg`, `social-preview.svg` and `social-preview.png` are now one version each, in Sent's light style, each with its own solid rounded background (`#fdfcfc`, 1px `#dedcdc` border), so one file reads the same on GitHub in light and dark mode. `banner-dark.svg`, `text-handling-dark.svg` and the `<picture>` elements are gone. Text is converted to outlines, because GitHub does not load web fonts inside an SVG. Checked on github.com for this branch with `prefers-color-scheme` light and dark, at 1280 px and 390 px.

Brand values, read from the live sites on 2026-12-17 (also in the comment at the top of `docs/banner.svg`):

| Value | Source |
| --- | --- |
| Paper `#fdfcfc`, ink `#130f0c`, muted `#6b6560`, line `#f0efef`, strong line `#dedcdc`, card `#fff`, primary `#000`, accent blue `#266df0`, green `#48c651`, haze `#d4f1ff`, taupe `#a59f97` | CSS custom properties in https://www.sent.dm/_next/static/chunks/16orlxz8n5gu9.css, and the docs site CSS at https://docs.sent.dm |
| Radii: card 15px, control 8px, field 10px, pill 9999px. Buttons are black pills | the same CSS |
| Fonts: Inter for text and Geist Mono for code, both OFL, the files sent.dm serves. Sent's heading face is a custom face that cannot be shipped, so headings use Inter | https://www.sent.dm |
| Logo: the inline SVG in the header of https://sent.dm (viewBox 0 0 93 25), the same paths as the other example repos | https://sent.dm. `/brand`, `/press`, `/media-kit` and `/logo` return 404, so no brand or licence page exists. The repo is in the Sent owned `sentdm-examples` organization like the others |
| Look: paper background, white cards, a dotted pattern with blue dots, black logo | https://www.sent.dm/og.png |

`multi-tenant-voice-starter` was checked: its banner is already a single light SVG with its own background, with no dark variant, so it was not changed.

#### Try it on your own phone

`docs/try-it-live.md` is a numbered guide: keys, `.env`, your own facts (`knowledge/mine.yaml`) and orders, ngrok, `doctor`, `templates --check`, `webhook register`, `live_model_check.py`, nine test texts with the expected result of each, cleanup and a troubleshooting table. `scripts/live_checklist.py` logs in to the console API and prints PASS or FAIL for each test text from the stored thread. It sends nothing. New: `python -m support_agent.cli webhook delete ADDRESS`.

### Live dry run, 2026-12-17, no handset

Real Sent account, real ngrok address, no real text sent. The send leg ran with `SENT_SANDBOX=true`.

- Real: `doctor`, account reads, `templates` (the template already existed, nothing created), one webhook created and later deleted (the account's 7 webhooks were back afterwards), Sent's `POST /v3/webhooks/{id}/test` delivered through ngrok with Svix headers and a valid signature (the app answered 200, Sent's log says `DELIVERED`), an unsigned request refused with 400, about 25 signed texts posted through the tunnel, each reply accepted by Sent in sandbox (status `queued`), a quiet hours hold (`held`, release 11:31Z), and `live_checklist.py` printing 9 of 9 on the resulting thread.
- Not real: the language model (the key is out of credit and answered 402, so the offline stand in answered), delivery to a handset, WhatsApp, a staff reply received on a phone, status webhooks from a real send.
- Found and fixed, each with tests: `simulate` sent `account_id: acct_mock_1`, which a real Sent refuses as a profile id (`VALIDATION_003`); `doctor` reported another project's webhook as registered; `webhook test` took the first webhook ending in `/webhooks/sent`, which on this account belongs to another project. Both now follow `PUBLIC_BASE_URL`. The checklist script itself had a wrong sender name for staff, found by the real thread.
- Cleanup: webhook deleted, ngrok and the app stopped, the `.env` removed.


### Added in the final QA pass (2026-12-17)

- **Fresh clone, literal run.** A clean clone of this branch: `pip install -e ".[dev]"`, `ruff`, `ruff format --check`, `mypy`, the prose check, `pytest` (1346 passed), `npm ci` and `npm test` (8 passed), then `python scripts/demo.py`. Every command of the README quick start and of `docs/try-it-live.md` that needs no handset and no funded key was run: step 1 `.env`, step 2 knowledge file (the five fact example loads), step 3 orders import and list, `doctor`, `templates --check`, `number list`, `webhook` commands (each answers that the Sent key is not set, as expected), `live_model_check.py` without a key, `orders.example.json` import, and `docker build` and `docker run` of the README lines (`/healthz` answered `{"ok":true}`; image, container and volume removed afterwards).
- **Console click-through** (headless WebKit) on the demo: sign in, Threads and its four tabs, a thread, Take, reply, Hand back, Readiness, Orders, a 390 px screen. No page errors apart from the browser's cross origin isolation notice.
- `live_checklist.py` against the offline demo: with the nine texts played through `simulate`, it printed 8 of 9. The quiet hours step cannot pass because the demo turns quiet hours off, and the handoff step needs a person to take the thread and reply. try-it-live now says so.
- **Fixed:** `doctor` only checked that the knowledge file exists, so a broken file passed `doctor` and failed at app start. It now loads the file and reports the problems (with a test). The try-it-live `sed` left a `.bak` file, so it now removes it. Step 4 said "about 20 model calls" for 26 texts and a wrong closing line. The knowledge file check line said more than `doctor` did.
- **Honesty audit:** README, going-live and limitations said "two complete runs on the final code". The record is three complete runs (14, 26, 26 texts) and a fourth that stopped, so all four places say that. `docs/limitations.md` said no webhook was registered, which the 2026-12-17 dry run contradicts. going-live listed "a second live run after the last changes" as unverified while claiming the runs were on the final code. Twilio and Telnyx facts were fetched again today and the dates updated. The README now says that the Render and Vercel buttons read the default branch, which holds a stub README until this PR is merged.
- **New:** `docs/manual-test-plan.md`, linked from the README and going-live. It has a 10 minute offline smoke test, the live test with real Sent, the checks only a person can make (handset delivery, STOP at the carrier, quiet hours on a real line, a text from another country, WhatsApp window, Render and Vercel buttons) and the risks and costs.
- **README first screen:** "tool calling" added to the opening sentence.
- **Links:** every relative link and anchor in the README and docs resolves, and the 22 external URLs return 200 (checked on 2026-12-17). The README renders on github.com for this branch in light and dark, at 1280 px and 390 px, with 17 images loaded and no horizontal overflow.

Still not run: a handset, WhatsApp, a funded model key (so the model leg through Sent), the Render and Vercel buttons (they need the merge), a template submission.

### Update 2026-12-18: live model check on the PR head

`python scripts/live_model_check.py` was run on head `63232c0` with a funded key (`openai/gpt-4o-mini` through OpenRouter): **0 invariant failures in 26 case runs**, about $0.003. This is the model leg of the checklist, run on the final code. It covers the order tool, handoff, prompt extraction by translation and by role play, a send-tool request, another number's order, several orders at once, Spanish, German and Japanese, and an injection after a very long text. Outcomes can differ between runs of the same text, as the limitations page says. It is not a test through Sent: no text was sent to a handset.

### Update 2026-12-20: visible browser run

The offline demo (`python scripts/demo.py`, fictional Harbor Coffee data, offline stand in for the model, mock Sent) was driven in a real Chrome window by a Playwright script, one step at a time: 9 of 9 checks pass. They cover sign in, the board counts and 0 failed sends, Take then a staff reply then Hand back on the refund thread, an opening hours question from a US sender answered from the facts file, a UK sender blocked by country with no reply, someone else's order refused, STOP shown as opted out, Readiness and Orders. The same script found 2 mistakes in itself on the first pass and none in the app. This is an offline run: no real model, no real Sent, no handset. The live model check (26 cases, 0 failures) is reported above.


### Browser tests (Playwright), added in the last commits

`e2e/` drives the console in Chrome against `python scripts/demo.py` with its offline stand in model and mock Sent. The config starts seven copies of the demo on fixed ports, each with a state that is new each run. `npm run e2e` runs everything, `npm run e2e:headed` runs desktop Chromium slowly so a person can watch. CI job `e2e` runs the whole suite in 2 minutes 11 seconds.

**The full browser suite runs on Chrome (Chromium). At the time of this note Firefox and Safari were not tested. Since 2026-12-21 Firefox and WebKit run a smoke subset in CI, see testing-record.md.**

**Result on head d5cb88d (CI, 2026-12-21): 304 passed, 0 failed, 0 flaky.** Desktop Chromium 166 (13 on the seeded demo, 153 on fresh customers and demos with other settings) and Chromium at 390 by 844 phone size 138 (13 and 125). All checks are green on this head: `check`, `mcp-example`, `e2e`, CodeQL (0 open code scanning alerts for the PR head) and dependency review.

What it covers, asserting data, counts and messages: the seeded board (counts, reasons, the refund thread Take, reply and Hand back, the closed note, the WhatsApp thread with the template), sign in and out, wrong password and lockout, every protected route and endpoint refused when signed out, the webhook signature, replay and timestamp checks, CSRF and Origin on every write, XSS in customer text, names, replies, notes and the staff name, keyboard use, axe checks on every page, no console error in any test, every handoff reason with its label (customer asked, refund above the limit, unclear amount, sensitive topics, assistant unsure, cancel request, blocked output), the reply check path (a reply with a link, a number or a promise is not sent, the thread is handed off, the timeline shows the check and no customer text), STOP, START and HELP, quiet hours on a frozen clock with the hold and the release, the WhatsApp window and template, per contact and global caps through `simulate` and the mock, order lookup and prompt injection attacks against the stand in, a missing model key, the `simulate` command, and `scripts/live_checklist.py` compared with the page: 7 of 9 with no staff reply, 8 of 9 with one (only quiet hours fails, they are off in the demo), 9 of 9 on a demo with quiet hours on.

Demo options added for this (`scripts/demo.py`): `--port`, `--mock-port`, `--set NAME=VALUE`, `--clock`, `--orders-file`, `--flush-seconds`. The mock has `POST /_mock/clock`.

### Bugs the suite found, fixed with a failing test first

| Bug | Fix | Test |
| --- | --- | --- |
| A customer text stamped in the same second as the reply before it was shown before the reply, and the model's history missed that reply | `threads.record_inbound` keeps arrival order | `tests/test_threads.py` |
| A thread with no model key showed a green "live" model chip | the session carries `model_ready`, the chip turns amber | `tests/test_api.py` |
| The WhatsApp window was judged with the browser's clock | the API sends `whatsapp_window_open` | `tests/test_api.py` |
| The sign in page overwrote a name typed before the page finished loading | `login.js` keeps typed text | `e2e/tests/main/signin.spec.ts` |
| A STOP note in the chat read "Source: customer." | label plus detail | `e2e/tests/seed/seeded.spec.ts` |
| The message list was an `ol` with `role=log` (axe: list items outside a list), tab counts and warn and good chips below contrast 4.5, the orders table scroll area had no keyboard access, long pills made the board scroll sideways at 390 px | markup and CSS | `e2e/tests/main/pages.spec.ts` |
| The offline stand in answered the first order number of several merged texts | it reads the newest text | `tests/test_offline_model.py` |

### Issues of `two-way-support-bot` checked here (this repository was copied from it)

- **#8, a 429 or an outage drops replies.** Applies. Fixed in a small form: a 429 on an assistant reply or a held text is kept `pending` with a `send_delayed` event and retried by the flush job under the same key, and a text nothing tried for an hour ends `failed` with a `send_failed` event, so nothing stays unconfirmed. Tests in `tests/test_outbound.py`. Not done: `Retry-After`, backoff and an attempt column, see `docs/limitations.md`.
- **#10, quiet hours use the shop's time zone.** Applies and is not fixed: it needs a number to time zone table. `tests/test_windows.py` pins the behavior and `docs/limitations.md` has the worked case.
- **#12, local opt in and opt out words differ from Sent's list.** Applies. `yes` no longer opts anyone in. The words Sent does not know (`stopall`, `revoke`, `optout`, `stop all`, `opt out`) stay as local opt outs and the docs say so. Tests in `tests/test_rules.py` and `tests/test_handoff.py`, and in the browser in `compliance.spec.ts`. The mock now follows Sent's keyword list.
- **#16, exact contact event names.** Applies. Only `contact.opt_out` and `contact.opt_in` change consent, `payload.opt_out` wins when present and a disagreement is logged by event name. Tests in `tests/test_webhooks.py` and `compliance.spec.ts`.

### Still unverified

A text on a real handset, a real hold and release on a real sender, WhatsApp on a real number and a real model are unchanged (see `docs/manual-test-plan.md`). The offline model is a rule based stand in, so the prompt injection tests show the code around a model and not a model: `scripts/live_model_check.py` stays a manual step that needs a funded key. At that time Firefox and Safari were not tested. Unit tests: 1366 passed on SQLite locally; CI `check` also runs them on Postgres 17. The offline demo still shows 8 of 9 on the live checklist, as documented.

### Update 2026-12-21: live handset session

A guided Playwright run in a Chrome window, with the app on a local machine behind a tunnel, a real Sent account (the Sent test account), `SENT_SANDBOX=false`, a local guard that allowed sends to exactly one handset (a real Indian mobile handset), the real model `openai/gpt-4o-mini` and head `d5cb88d`. **21 checks passed, 5 were not completed, 0 could not be verified.** The 5 are not app faults: the harness waited for exact phrases while the person typed variants or sent nothing in time.

Passed live:

- Setup: orders imported, `live_model_check.py` ran 26 cases through the real model with 0 invariant failures, `webhook register` created one webhook, Sent's `webhook test` was delivered, `doctor` had no FAIL once the webhook was registered, the console was up and not in sandbox mode.
- The handset texted `What are your apening hours` (a typo) by SMS: the signed webhook reached the app, the real model answered `The Dock Street cafe is open every day from 7am to 4pm`, and it arrived on the handset, 3 seconds from inbound to delivered. The exact phrase check did not match the typo, so it is listed as not matched.
- The handset texted `Let me talk to the person`: the app handed off and sent the fixed notice (`Thanks. A person from Harbor Coffee Roasters will reply here. ...`), delivered.
- HELP: the app's fixed help text was delivered, plus Sent's own HELP text, so the handset got two texts. STOP: `contact.opt_out` arrived, the thread showed opted out, the app sent 0 messages after it, Sent showed `opt_out` true and Sent's own unsubscribed text was delivered. START: `contact.opt_in` arrived, the thread was opted in again, Sent showed `opt_out` false and Sent's re-subscribed text was delivered. The contact ended opted in.
- Quiet hours: `Hi my order status` arrived by SMS in the shop's quiet window and Sent has no reply after it, consistent with the reply being held.
- Status webhooks that arrived before the message was stored got 503 from the app by design, so Sent retried, and the retries got 200.

Not completed live: the own order `HC-1001` and another number's order `HC-1002` over a handset (never sent in time, covered with the real model in `live_model_check.py` and with the mock by the browser tests), the staff reply typed in the console arriving on a handset (the harness stopped on the phrase mismatch before it), the release and delivery of the held reply, WhatsApp at all (run on 2026-12-22, see testing-record.md), and a handset in another country.

Closed by this run: a real signed webhook delivery into the app, the real model answering an inbound text on a real handset, the handoff notice, HELP, STOP and START with Sent's own texts and events, and real delivery receipts.

Cost: about 0.063 USD per SMS segment in each direction (an inbound text is billed too). The 12 messages of this run cost 0.819 USD, and the app's HELP reply was 2 segments.

README, `docs/manual-test-plan.md`, `docs/limitations.md`, `docs/going-live.md` and `docs/try-it-live.md` record the session. No phone number, account id, webhook id or contact id is written anywhere in the tree.


Found by the 2026-12-21 live handset run and fixed: `webhook register` built its idempotency key from the address alone, and Sent replays the stored answer for a repeated key. A register, a delete and a register of the same address returned the id and secret of the deleted webhook, saved that secret, and no webhook existed at Sent. The key is now unique per run (an ambiguous failure still retries under the same key), and the command lists the webhooks after creating one and fails if the new id is not there. Tests: `test_registering_again_after_a_delete_makes_a_webhook_that_exists` and `test_register_fails_loudly_when_the_created_webhook_is_not_in_the_list` in `tests/test_cli.py`.

Update 2026-12-22: the WhatsApp inbound that Sent did not seem to record on 2026-12-21 was recorded inside the child sender profile that owns the number. With the webhook registered inheritable, a WhatsApp text from the handset reached the app, the model answered on WhatsApp, and the reply was delivered (26 checks passed, 1 not confirmed: the app's HTTP status for the webhook delivery was not read). Details: [testing-record.md](testing-record.md) and [the page on WhatsApp replies](why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md).

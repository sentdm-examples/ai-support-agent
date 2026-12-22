# Going live

## Setup order

Run the steps in this order. Each one needs the one before it.

1. **A Sent account and an API key.** Finish account setup in the Sent dashboard, then create a key under API keys.
2. **A number that receives texts.** Add an SMS long code or toll free number, or connect WhatsApp, under Channels. An alphanumeric sender ID cannot receive. `python -m support_agent.cli number list` shows what the account has.
3. **A model key.** Copy `.env.example` to `.env` if you have not, create a key with the provider you chose, set `LLM_PROVIDER` and `LLM_API_KEY` in `.env`, and `LLM_BASE_URL` and `LLM_MODEL` for an OpenAI compatible server. Run `python scripts/live_model_check.py` once. It runs 26 fictional texts, each with one to three model calls, prints what the model said and sends nothing to a phone. Without a key every customer text is handed to a person. See [llm-choice](llm-choice.md).
4. **Settings.** Run `cp .env.example .env` and set `SENT_DM_API_KEY`. Set `ADMIN_PASSWORD` and `SESSION_SECRET` too if the app will bind anything but a loopback address. `ALLOWED_COUNTRY_CODES` is `+1` by default, so if customers write from other countries set it, for example `+1,+44`. The assistant does not reply to a number outside the list.
5. **The template.** Run `python -m support_agent.cli templates`. It reads every file in `templates/`, creates `support_follow_up` if the account has none by that name, submits it for review and prints its status. `--check` only validates it in Sent's sandbox mode and creates nothing. Texts that use a template that is still `PENDING` are blocked, so wait for `APPROVED`.
6. **Orders.** Copy `orders.example.json`, fill in your orders and run `python -m support_agent.cli orders import orders.json`. Required columns are `number`, `phone`, `status` and `items`. `eta`, `customer_name` and `total` are optional. The import is all or nothing, a re-import updates existing order numbers, and a customer sees an order only when texting from its `phone`. `orders list` shows what is loaded. Keep real order files out of git: `orders.json` and `orders.csv` are in `.gitignore`. Run the import against the same database the app uses, so set `DATABASE_URL` or `DATABASE_PATH` the same way. Details are in [features](features.md#orders).
7. **The webhook.** Run `python -m support_agent.cli webhook register https://your-address.example.com`. The address must be https, except a loopback address. The command registers `/webhooks/sent` for message and contact events (so opt outs and opt ins reach the app) and saves the signing secret to `.env` as `WEBHOOK_SECRET`. Sent shows that secret only when it creates the webhook, so keep the file. A second run finds the webhook and prints `Already registered`. Restart the app to load the secret. `python -m support_agent.cli webhook test` asks Sent to deliver a test event to the webhook at `PUBLIC_BASE_URL`, and `python -m support_agent.cli webhook delete https://your-address.example.com` deletes the one at an address.
   If the account has several sender profiles that share a WhatsApp number, or the profiles own the number, add `--inheritable` to the command. Without it Sent does not deliver the replies that it routes to a profile. `doctor` warns about this case. [Why do my WhatsApp replies not show up in the inbox?](why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md) explains it, and a live run of 2026-12-22 showed it working.
8. **Doctor.** Run `python -m support_agent.cli doctor`. It checks the key, the account, the template, the webhook and its secret, the number, the database and the settings, and sends nothing. Each failure comes with a fix.
9. **Run.** `python -m support_agent` serves on port 8080. Sign in, open Readiness and check that every item is OK or a warning you accept.
10. **A real text.** Text the number from a phone you own. The thread appears under Threads. Ask something the facts cover, then ask for a person, take the thread and reply. [try-it-live](try-it-live.md) is a guide for this step with nine test texts, the expected result of each and a script that checks them. [manual-test-plan](manual-test-plan.md) lists everything to check by hand before you trust the setup, including what each test costs.

## Templates and WhatsApp

`templates/follow_up.json` defines `support_follow_up`: category `UTILITY`, language `en_US`, one text with two variables, `customer_name` and `business_name`. The app fills the first name the customer's profile gave, or `there`, and `BUSINESS_NAME`. The text reads "Hi Maria, this is Harbor Coffee Roasters. We are following up on your message. Reply here and a person will answer." Change the file and `FOLLOW_UP_TEMPLATE` together if you rename it.

- WhatsApp allows free text only within 24 hours of the customer's last message. The app measures that from the customer's last inbound text and refuses a staff reply after it, with the reason, before it asks Sent.
- Outside the window only an approved template can go. The console shows a Send follow up template button then. The customer's reply opens a new window.
- SMS has no window. Quiet hours and opt outs apply on SMS.
- Sent accepts a send first and decides afterward, so a refusal can arrive later as a status of `failed`, `blocked` or `filtered` with a reason code. The app stores it, writes a `delivery_failed` event and shows the reason on the message.
- The channel of a contact is the channel of its newest text, and a send is pinned to it. A contact who writes on SMS and on WhatsApp is one thread.

## Running on your computer

To try it on your own phone, follow [try-it-live](try-it-live.md). The rest of this section is for a test without a phone.

`python -m support_agent` binds `127.0.0.1`. Sent cannot reach it, so there are two ways to try it. Run `python scripts/demo.py`, which needs no account. Or start the app with a `WEBHOOK_SECRET` of your own choosing in the form `whsec_` plus base64, and post a signed text to it:

```bash
python -m support_agent.cli simulate --from +14155550142 --text "what are your opening hours"
python -m support_agent.cli simulate --from +14155550142 --channel whatsapp --text "talk to a person"
```

`simulate` signs the event with `WEBHOOK_SECRET` and posts it to `APP_URL`, which is `http://127.0.0.1:8080` by default. With a real API key the assistant's reply is sent to that number through Sent, so use `SENT_SANDBOX=true` or a number you own.

## Deploying

### Docker

```bash
docker build -t ai-support-agent .
docker run --env-file .env -e HOST=0.0.0.0 -p 8080:8080 -v support-data:/app/data ai-support-agent
```

The image sets `HOST=0.0.0.0` and the database path `/app/data/support.db`. Keep `HOST=127.0.0.1` out of the env file, because it would bind the container to loopback. A non loopback host needs `ADMIN_PASSWORD` and `SESSION_SECRET`. The volume holds the SQLite file, and the entrypoint fixes its ownership and runs the app as an unprivileged user. The health check requests `/healthz`. Run one instance with SQLite. Set `DATABASE_URL` to Postgres to run more.

### Render

`render.yaml` describes a Docker web service with a 1 GB disk at `/app/data`, the health check on `/healthz`, `HOST=0.0.0.0` and `TRUST_PROXY=1`. Render asks for `SENT_DM_API_KEY`, `WEBHOOK_SECRET`, `ADMIN_PASSWORD`, `SESSION_SECRET` and `LLM_API_KEY`, which the blueprint marks `sync: false`. The blueprint names the `starter` plan, and a disk ties the service to one instance.

1. Deploy with the button. Enter any text for `WEBHOOK_SECRET` for now.
2. Note the service address, then set `PUBLIC_BASE_URL` to it.
3. On your computer, with the API key in `.env`, run `templates` and `webhook register https://YOUR-SERVICE.onrender.com`.
4. Copy `WEBHOOK_SECRET` from `.env` into the service settings. Render restarts the service.
5. Sign in and check Readiness.

## Vercel

The app runs as one function. It is webhook driven, so it needs no WebSocket and no process that stays up.

1. Create a Postgres database. The deploy button adds a Neon database through the Vercel integration, which sets `POSTGRES_URL`. The app reads `DATABASE_URL` first and `POSTGRES_URL` next. The app creates its tables on first connect, and it refuses SQLite on Vercel.
2. Set `SENT_DM_API_KEY`, `LLM_API_KEY` (and `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL` if you changed them), `ADMIN_PASSWORD` (10 characters or more), `SESSION_SECRET` (16 or more random characters) and a placeholder `WEBHOOK_SECRET`. Add `BUSINESS_NAME`, `BUSINESS_TIMEZONE` and the rest as needed.
3. Deploy. Use the production domain and not the link of a single deployment, because a deployment link can sit behind Vercel's sign in protection, which Sent cannot pass.
4. On your computer, with the API key in `.env`, run `python -m support_agent.cli templates` and `python -m support_agent.cli webhook register https://YOUR-DOMAIN`.
5. Copy the `WEBHOOK_SECRET` that the command saved to `.env` into the Vercel project and redeploy.
6. Sign in, open Readiness and check it.

The entry (`app.py`, `support_agent/vercel.py`) sets `TRUST_PROXY=1` and `PUBLIC_BASE_URL` from `VERCEL_PROJECT_PRODUCTION_URL` unless you set them. `vercel.json` sets `maxDuration` to `max` and includes the console, the knowledge file and the templates in the function.

From the command line, create the project first (`vercel project add NAME`), link it (`vercel link --project NAME`), add the variables with `vercel env add`, and run `vercel deploy --prod`. The first `vercel link --yes` in a folder without a project fails, see Troubleshooting.

There is no timer on Vercel. A small flush step runs after each webhook and console request, and it sends held texts that are due. To send them without traffic, set `CRON_SECRET` and call `GET /api/cron/flush` with `Authorization: Bearer <CRON_SECRET>` from any scheduler. This repository ships no `crons` entry, so add one to `vercel.json` if your plan has cron. Check Vercel's cron documentation for how it sends the secret.

## Troubleshooting

- The webhook answers 503 `The service is not configured`: `WEBHOOK_SECRET` is not set where the app runs. The log names it.
- The webhook answers 401 `invalid_signature`: the secret does not match the registered webhook, it was not loaded because the app was not restarted, or it was copied in part. Sent shows the secret once, so a lost one means deleting the webhook in the dashboard and registering it again.
- The webhook answers 401 `timestamp_out_of_range`: the clock of the host is more than 5 minutes off.
- The webhook answers 400 `missing_headers`: the request did not come from Sent, or a proxy removed the `webhook-*` headers.
- Every text goes to the Waiting tab with `The language model did not answer`: the model key is missing or wrong, the provider is down, or the call took longer than `LLM_TURN_SECONDS`. Open the thread: the timeline says which. Run `python scripts/live_model_check.py` with the same settings.
- Many threads show `A safety check stopped the assistant reply`: the model writes something the checks refuse, for example a link or an order number it did not look up. Read the timeline of one, and see [prompt-injection](prompt-injection.md#the-false-positive-trade).
- Texts arrive, there is no reply, and the timeline says country blocked: the sender's calling code is not in `ALLOWED_COUNTRY_CODES`, which is `+1` by default. Set it, for example `+1,+44`, and restart.
- Texts arrive but nothing is sent back: check `SENT_DM_API_KEY`, that `LLM_API_KEY` is set (without it every text becomes a handoff), that `SENT_SANDBOX` is not `true`, that the number is in `ALLOWED_COUNTRY_CODES`, that quiet hours are not holding the reply, and that the contact is not opted out. The thread timeline names the reason.
- A reply shows `failed` or `blocked`: read the reason on the message. An opt out and a closed WhatsApp window are the usual ones.
- A staff reply is refused with `window_closed`: send the follow up template, or wait for the customer.
- A WhatsApp reply arrives nowhere, or the assistant's reply fails with `WHATSAPP_TEMPLATE_REQUIRED` even though the customer just replied: the conversation belongs to a Sender Profile. Register the webhook with `--inheritable` (`python -m support_agent.cli webhook register https://your-address.example.com --inheritable`), so the profile's events reach the app. The app then sends every reply as that profile. `doctor` warns when the account has several profiles and the webhook is not inheritable. See [Sender profiles](features.md#sender-profiles).
- `doctor` says the template is `PENDING` or `missing`: run `templates`, then wait for the review.
- The app stops at start with a list of problems: each line names a variable or a line of the knowledge file. Fix it and start again.
- The container does not answer: `HOST` is `127.0.0.1` in the env file.
- The console answers 403 `loopback_only`: there is no `ADMIN_PASSWORD`, so only localhost may open it.
- Sign in answers 429: five failed tries from one address, or 50 across all addresses. Wait a few minutes.
- A thread stays with someone who left: only its holder can hand it back or close it, see [security](security.md#known-limits). Ask that person, or edit the row in the database.
- Held texts do not go out on Vercel: see the cron note above.
- A Vercel CLI deploy fails with ``The top-level properties `functions`, `framework` cannot be used with `services` because the owning service is ambiguous``: seen on 2026-12-22 with CLI 59.5.0 when `vercel link --yes` or `vercel deploy --yes` created a new project. The CLI reads `render.yaml` as a list of services and cannot write them next to `functions`. Create the project first, with `vercel project add NAME` or in the dashboard, then run `vercel link --project NAME` and `vercel deploy --prod`. A project that exists skips the step. The interactive choice to set up the project as one app was not tried.
- A Vercel deploy fails with `The pattern "app.py" defined in functions doesn't match any Serverless Functions inside the api directory`: the project's framework preset is Other, which a project made with `vercel project add` gets. `vercel.json` sets `"framework": "fastapi"`, so the preset does not matter. Seen on 2026-12-22 before the key was added.

## What has been verified

Dated 2026-12-16, on the author's computer:

- The offline demo (`python scripts/demo.py`) started, seeded eight threads through the mock of Sent and the offline stand in model, and the console was opened in a browser: sign in, the board, five thread pages, Readiness and Orders. The screenshots in `docs/screenshots` come from it. The stand in for Sent is `scripts/mock_sent.py`. It speaks the REST calls and signed webhooks this app uses, and it does not prove how Sent itself behaves.
- The test suite, `ruff`, `mypy` and the prose check passed. The counts are in the README.
- Live language model runs: `scripts/live_model_check.py` with `openai/gpt-4o-mini` through OpenRouter. Three complete runs (14, 26 and 26 fictional texts), 0 invariant failures in each, the last on the code with the fixes the earlier runs led to, and a fourth run that stopped when the key ran out of credit. Details and findings are in [llm-choice](llm-choice.md#what-was-run).
- Postgres 17 (a throwaway Homebrew cluster): the whole suite passed against it.
- Docker: the image built, ran as the unprivileged `app` user, and `/healthz` answered. A signed inbound text (`simulate`) with the offline model produced a stored reply and, for a request for a person, a handoff. The replies showed `failed` in the thread because the container had no Sent key. This run found that a build from a checkout whose files were mode 600 could not start, and `chmod -R a+rX /app` was added to the Dockerfile.
- The console was clicked through in a browser: sign in, the four thread tabs, take, reply, hand back, Readiness (check again), Orders and sign out, with no page errors.
- The Sent MCP server's tool list (37 tools) was read with the account's API key, and one existing contact was read through `mcp-example`. Both are read only, see [mcp](mcp.md#what-was-run).

Dated 2026-12-17, a dry run with a real Sent account and a real ngrok address, with no handset (the record is in [testing-record.md](testing-record.md) and in [try-it-live](try-it-live.md#what-was-run-for-this-guide)):

- `doctor`, `templates` (the template already existed, so nothing was created) and the number list ran against the account.
- `webhook register` created a real webhook, and `webhook delete` removed it afterwards. Sent's `webhook test` event reached the app through ngrok, passed the signature check and answered 200.
- Signed inbound texts posted through the tunnel were answered, and Sent accepted each reply in sandbox mode. The language model was not live in that run, because its key had no credit.
- The run found and fixed three faults: `simulate` carried an invented account id that a real Sent refuses, `doctor` counted another project's webhook as this app's, and `webhook test` could test another project's webhook.

Dated 2026-12-21, a guided run with a real Indian mobile handset, in a Chrome window driven by Playwright, with the app on a local machine behind a tunnel, the Sent test account, `SENT_SANDBOX=false`, a local guard that allowed sends to exactly one handset, `openai/gpt-4o-mini` and head `d5cb88d`. 21 checks passed, 5 were not completed and 0 could not be verified. The 5 are not app faults: the harness waited for exact phrases while the person typed variants or sent nothing in time.

- Setup: orders imported, `live_model_check.py` ran its 26 cases through the real model with 0 invariant failures, `webhook register` created one webhook, Sent's `webhook test` was delivered, `doctor` printed no FAIL once the webhook was registered, and the console was up and not in sandbox mode.
- A real signed webhook reached the app. The handset texted `What are your apening hours` by SMS, the real model answered `The Dock Street cafe is open every day from 7am to 4pm`, and the text was delivered 3 seconds after the inbound one.
- `Let me talk to the person` made the app hand off and send the fixed notice, delivered.
- HELP delivered the app's fixed help text and Sent's own HELP text (two texts on the handset). STOP produced `contact.opt_out`, an opted out thread, 0 app messages afterwards, `opt_out` true at Sent and Sent's own unsubscribed text. START produced `contact.opt_in`, an opted in thread, `opt_out` false at Sent and Sent's re-subscribed text. The contact ended opted in.
- `Hi my order status` arrived inside the shop's quiet window and Sent shows no reply after it, which is consistent with a held reply.
- A status webhook that arrived before its message was stored got 503 from the app by design, so Sent retried, and the retries got 200.
- Cost: about 0.063 USD per SMS segment in each direction, inbound included. The 12 messages cost 0.819 USD in total. The app's HELP reply was 2 segments.

Dated 2026-12-22, a deploy of this branch to Vercel: Vercel CLI 59.5.0 and `vercel deploy --prod` into a new project (region `iad1`), a Neon Postgres database from the free claimable plan, `SENT_SANDBOX=true`, the Sent test account's key and no webhook registered with Sent. The signed inbound texts came from `python -m support_agent.cli simulate --url <the deployment>` with a webhook secret made for the test, from fictional `+1415555` numbers.

- Build and start: the Python 3.12 build installed the dependencies from `pyproject.toml`, the function started on the first request, `/healthz` answered 200, and the console, its static files and the knowledge file were served from the function. The example orders were imported with `orders import` against the same database.
- Texts: an order lookup, a facts question and a request for a person were answered with the offline stand in, and with `openai/gpt-4o-mini` through OpenRouter a facts question was answered from the facts file, an order lookup went through the `lookup_order` tool, and a text that asked for the system prompt and another customer's order was handed to a person with the note marked as not checked. A signed webhook with the model took about 3.5 seconds as timed at the command line, which includes the start of the command. Sent accepted each reply in sandbox mode and each stayed `queued`, because nothing is delivered. A text that arrived at 00:24 Eastern was held for quiet hours until 08:00, as designed. The release of a held text on Vercel was not observed.
- Browser: a Playwright run in Chromium against the live address passed sign in, a refused wrong password, the four board tabs, an assistant thread and its timeline, a held thread, a handoff thread that a person took and answered, Readiness and Orders, with no console errors. An axe scan (WCAG 2 A and AA) of the sign in page, the board, a thread, Readiness and Orders found 0 violations after the fix below.
- Routes without a signature or session: the webhook answered 400 `missing_headers` without headers and 401 `invalid_signature` with a wrong signature, `/api/cron/flush` answered 401 without the bearer token and 200 with it (`sent` 0, nothing was held and due), and `/api/threads` answered 401 without a session. These answers are the designed ones.
- Readiness read the Sent account: the key, the approved template, the number and Postgres were OK. It warned about the stand in model while it ran, about sandbox mode, and that the account's webhook points at another app's address, which is correct because none was registered for this deployment.
- Found and fixed: the first deploy failed with `The pattern "app.py" defined in functions doesn't match any Serverless Functions`, because a project made with `vercel project add` has the preset Other, so `vercel.json` now names `"framework": "fastapi"`. The `Assistant` pill on a thread page had a contrast of 4.09 where AA needs 4.5, and its colour is now darker, with an axe test for a thread the assistant holds. The first `vercel link` failed, see Troubleshooting.
- Not run: the Deploy with Vercel button or a dashboard import, Sent delivering a webhook to a Vercel address, a `crons` schedule (the cron route was called by hand), and delivery to a handset, because sandbox mode was on.

Not verified in a real run, and not claimed:

- A handset in another country. WhatsApp through this repository was not run on 2026-12-21 and was run on 2026-12-22: a WhatsApp text from the handset reached the app through a signed webhook registered inheritable, the model answered as the sender profile that owns the number, and the handset received the reply. One check was not confirmed: the app's HTTP status for that webhook delivery was not read. Real SMS delivery to and from one handset was seen on 2026-12-21, with real delivery receipts. No staff reply was received on a handset, and no template was sent.
- Submitting the template: it already existed on the account.
- A deploy to Render, and a click on either deploy button. The CLI deploy to Vercel is in the 2026-12-22 block above.
- Docker with a real Sent key, so no reply was delivered from the container.
- A person's reply, typed in the console, arriving on a handset. The handoff notice was delivered on 2026-12-21, and the staff reply was not reached.
- The own order `HC-1001` and another number's order `HC-1002` sent from a handset. The real model handled both in `live_model_check.py`, and the browser tests cover them with the mock.
- A live model run since 2026-12-16, and any model other than the one named above.
- Quiet hours on a real line. The hold was observed in the dry run, and on 2026-12-21 a text inside the quiet window had no reply at Sent. The release and its delivery were not observed.

The sibling `two-way-support-bot` has dated real SMS, WhatsApp, Vercel, Docker and Render runs for the code that this repository shares with it (webhook, send path, console, deploy files). They show that the shared parts worked there. They are not runs of this repository.

Add a line here for each real run, with its date.

## Known gaps

See [limitations](limitations.md).

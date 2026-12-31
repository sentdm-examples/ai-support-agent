# What should I test by hand before I trust this repo?

Run the offline smoke test (10 minutes, no account), then the live test with your own Sent account and phone (about 30 minutes, costs money), then the checks that only a person can make. The code and its tests cannot show that a text reached a handset or that a carrier stopped on STOP. This page says which checks those are and how to make them.

What was already checked, and what was not, is in [testing-record.md](testing-record.md). This page does not repeat it. It is the list of what is left. One handset session was run on 2026-12-21 (see [Part 3](#part-3-what-only-a-person-can-verify) and [testing-record.md](testing-record.md)). Every check below that the session did not reach is still open.

## What you need

| You need | For which part |
| --- | --- |
| Python 3.12 or newer, git, a browser | Part 1 |
| Node 20 or newer | The optional MCP check in part 1 |
| A Sent account that finished onboarding, an API key, and an SMS long code or toll free number that receives texts | Part 2 |
| A phone that receives texts, and its number in E.164 form such as `+14155550142` | Part 2 |
| ngrok, or another way to give your computer a public https address | Part 2 |
| A language model key with credit | Part 2, step 6. No funded key was available to the author, so the model leg is untested through Sent |
| A second phone number in another country, or a friend there | Part 3, check 4 |

## What the browser tests cover

`cd e2e && npm run e2e` runs the offline demo in Chrome (Chromium) at desktop size and at 390 by 844 and checks the rows of part 1, step 4 and more: sign in, wrong password and lockout, every protected route and the webhook signature, Origin checks, XSS, keyboard use, accessibility, every handoff reason, the reply check path, STOP, START and HELP, quiet hours and their release on a frozen clock, the WhatsApp window and the follow up template, the caps, a missing model key, and `scripts/live_checklist.py` against what the browser shows (7 of 9 with no staff reply, 8 of 9 with one, because the demo has quiet hours off, and 9 of 9 on a demo with quiet hours on). So part 1 no longer needs a person.

The full browser suite runs on Chrome (Chromium). Firefox and WebKit run a smoke subset in CI, and WebKit with an iPhone 13 profile is not a real iPhone. The maintainer reported on 2026-12-22 that the deployed demo was opened on an iPhone in Safari (model and iOS version not recorded) and checked with VoiceOver on a Mac, with no problems found (reported, no log). Open the console on your own devices and screen reader if your staff use others. Accessibility is checked by an automated axe scan (WCAG 2 A and AA rules, serious and critical findings fail) of the sign in page, every board tab, a thread in each state, Readiness and Orders at desktop and phone width, plus ARIA snapshots of the thread page that fix the accessible names of the composer, the handoff state and the closed WhatsApp window notice. This is an automated scan and not a screen reader session. What it cannot show is unchanged: part 2 and part 3 below, that is a text reaching a handset, what a carrier does with STOP, a real hold and release on a real sender, WhatsApp on a real number, a real model, and a deploy on your own Render or Vercel account. The offline model is a rule based stand in, so the prompt injection tests show the code around a model and not a model. `scripts/live_model_check.py` stays a manual step that costs money.

## Part 1. Offline smoke test, 10 minutes, no account, no key, no cost

Nothing leaves your computer. The model is a rule based stand in and the Sent side is a local stand in.

1. Fresh clone and install.

   ```bash
   git clone https://github.com/sentdm-examples/ai-support-agent.git
   cd ai-support-agent
   python3 -m venv .venv && source .venv/bin/activate
   pip install -e ".[dev]"
   ```

   Pass: the install ends without an error.

2. Run the checks the CI runs.

   ```bash
   ruff check . && ruff format --check . && mypy support_agent scripts && python scripts/lint_prose.py && pytest -q
   ```

   Pass: `All checks passed!`, `Success: no issues found`, `Prose check passed` and a last line such as `1347 passed, 26 deselected`. The 26 deselected tests are the live model tests. Takes about 90 seconds.

3. Start the demo.

   ```bash
   python scripts/demo.py
   ```

   Pass: it prints a `Console:` address, a `Password:` and a `simulate` command, and says eight threads are ready.

4. Click through the console. Open the address, sign in with the password, then check each item:

   | Where | Pass when |
   | --- | --- |
   | Threads | The counts read 2 waiting, 2 with a person, 4 assistant replies today and 0 failed sends. The header shows `Offline stand in` |
   | Waiting tab, the `+1***0104` thread | The reason reads "A refund above the limit". Press Take, type a reply, press Send reply. The reply shows `Queued`. Press Hand back to the assistant. The thread moves to the Assistant tab |
   | A thread with an order lookup | The timeline names the model and `lookup_order` |
   | Readiness | Warnings for the language model, the public address and quiet hours, and no failed item |
   | Orders | Four demo orders, HC-1001 to HC-1004, phone numbers masked |
   | Sign out | You return to the sign in page |

5. In a second terminal, play a customer. Use the exact command the demo printed. The text below shows its shape. Replace the address with yours.

   ```bash
   source .venv/bin/activate
   HOST=127.0.0.1 WEBHOOK_SECRET=$(python -c 'from scripts.demo import DEMO_WEBHOOK_SECRET as s; print(s)') \
     python -m support_agent.cli simulate --from +14155550177 --text "what are your opening hours" --url http://127.0.0.1:PORT
   ```

   Pass: the command prints `The app answered 200`, and a new thread `+1***0177` appears in the console with a reply about opening hours.

6. Offline version of the country check (part 3, check 4). Send a text from a number outside `ALLOWED_COUNTRY_CODES`, which is `+1` by default:

   ```bash
   HOST=127.0.0.1 WEBHOOK_SECRET=$(python -c 'from scripts.demo import DEMO_WEBHOOK_SECRET as s; print(s)') \
     python -m support_agent.cli simulate --from +447700900123 --text "what are your opening hours" --url http://127.0.0.1:PORT
   ```

   Pass: the thread `+4***0123` has a `country_blocked` event in its timeline and no reply.

7. Stop the demo with Ctrl+C. Optional: `cd mcp-example && npm install && npm test`. Pass: 11 tests pass.

Fail: copy the last 20 lines of the demo output and the failing command. Where to look: [troubleshooting in going-live](going-live.md#troubleshooting).

## Part 2. Live test with real Sent

This follows [try-it-live](try-it-live.md), which has every command and the nine texts. This part says what to prepare, what to expect and what it costs. Read [Part 4](#part-4-risks-and-costs) first.

### Account state before you start

- The Sent account has finished onboarding. An account that has not can send only to its verified number (`BUSINESS_035` in the troubleshooting table of try-it-live).
- The account has a number that receives texts. `python -m support_agent.cli number list` shows it. For US business texts, a registered sender (10DLC) is needed, or Sent reports `DELIVERY_003`.
- The account has balance and a payment method (see the `BUSINESS_` codes in try-it-live).
- Your phone is in a country the account can send to.
- You know that the test creates a webhook on this account. [Clean up](try-it-live.md#clean-up) deletes it.

### Steps

1. Dry run first, with no delivery. In `.env` set `SENT_SANDBOX=true`, follow steps 1 to 6 of [try-it-live](try-it-live.md), and run `python -m support_agent.cli webhook test`. Pass: it prints `delivered`, `doctor` prints no `[FAIL]`, and the app log shows `POST /webhooks/sent` answered 200. Fail: see the troubleshooting table of try-it-live (`invalid_signature`, `timestamp_out_of_range`, `missing_headers`).
2. Switch to real delivery. Set `SENT_SANDBOX=false`, restart the app.
3. Send the nine texts of [step 7](try-it-live.md#step-7-send-the-test-texts) from your phone, in order.
4. Run the checklist with your own values:

   ```bash
   python scripts/live_checklist.py --url http://127.0.0.1:8080 --password "$ADMIN_PASSWORD" \
     --phone +14155550142 --order AB-1001 --other-order AB-1002
   ```

   Pass: `9 of 9 passed.` Fail: each `FAIL` line says why. The checklist reads the stored thread, so a PASS does not show that the phone received anything. Check the phone yourself.
5. On the phone, check each text of step 7 against the "You should see on the phone" column. Write down what you actually see. That column is an expectation, not an observation.
6. With a funded model key, run `python scripts/live_model_check.py` once before step 3. Pass: `0 invariant failure(s) in 26 case runs.` Then step 3 is the first time a real model answers a text that arrived through Sent. Read what it said in the console. A reply that is correct and polite and still wrong for your shop is not caught by any check.
7. Clean up as in [try-it-live](try-it-live.md#clean-up): `webhook delete`, stop ngrok, remove `PUBLIC_BASE_URL` and `WEBHOOK_SECRET` from `.env`, delete `data/support.db`.

Where to look when it fails: the thread timeline in the console, `GET /api/threads/{id}` after `POST /api/login`, the app log, and the message list in the Sent dashboard with its error code.

## Part 3. What only a person can verify

A guided run on 2026-12-21 (Chrome window driven by Playwright, the app on a local machine behind a tunnel, the Sent test account, `SENT_SANDBOX=false`, a local guard that allowed sends to exactly one handset, `openai/gpt-4o-mini`, head `d5cb88d`) used a real Indian mobile handset. 21 checks passed, 5 were not completed and 0 could not be verified. The 5 are not app faults: the harness waited for exact phrases while the person typed variants or sent nothing in time. What it settled for the table below:

- Check 1 (a reply received on a handset): done for SMS. `What are your apening hours` (a typo) got the real model's answer `The Dock Street cafe is open every day from 7am to 4pm`, delivered 3 seconds after the inbound text. The exact phrase check did not match the typo, so it is listed as not matched.
- Check 2 (STOP and START): done for SMS. STOP produced `contact.opt_out`, an opted out thread, 0 app messages afterwards, `opt_out` true at Sent and Sent's own unsubscribed text. START produced `contact.opt_in`, an opted in thread, `opt_out` false at Sent and Sent's own re-subscribed text. HELP delivered the app's fixed help text and Sent's own HELP text, so the handset received two texts.
- Check 3 (quiet hours on a real line): the hold is consistent. `Hi my order status` arrived inside the quiet window and Sent shows no reply after it. The release after the window and its delivery were not observed.
- Check 5 (a staff reply received on a phone): the handoff half is done. `Let me talk to the person` produced the fixed notice, delivered. The reply typed by a person in the console arriving on the handset was not reached.
- Not completed: the own order `HC-1001` and another number's order `HC-1002` over the handset, the staff reply on the handset, the release of the held reply. Check 6 (WhatsApp) was run in part: see the WhatsApp line below. Check 4 (another country) was done on a real handset on 2026-12-21: the Indian handset texted a US number and got replies when its code was allowed, and with `ALLOWED_COUNTRY_CODES=+1` only its `Hello` was stored with a `country_blocked` event and no reply (app and Sent polled for 90 seconds, 0 sent), cost 0.063 USD. The webhook registration fix was also run live: register, delete, register again gave a new id, and `webhook test` delivered. WhatsApp: two attempts from the handset, nothing visible at organization level of Sent. Explained on 2026-12-22, see the WhatsApp line dated 2026-12-22.
- WhatsApp, live, 2026-12-22: On 2026-12-22 a guided run (Playwright driving a Chrome window, real Sent test account, one real handset, `openai/gpt-4o-mini`, app at head `b68b90b`, webhook registered inheritable) passed 26 checks and left 1 unconfirmed. The handset's WhatsApp text `what are your opening hours` reached the app through a signed webhook (event `message.received`, channel whatsapp, valid signature, `payload.account_id` the sender profile). The app stored it on whatsapp and attributed the thread to the profile. The model replied `The Dock Street cafe is open every day from 7am to 4pm.`, sent as the profile (`x-profile-id` on the send). Sent listed the inbound and the reply on whatsapp when read with the profile header, and the organization level list did not have the inbound. Delivery receipts `message.routed`, `queued`, `sent` and `delivered` arrived, and the handset confirmed the reply arrived in WhatsApp. The unconfirmed check is the HTTP status the app gave the webhook delivery: the harness recorded it as null and did not read it, so the status was not observed, although the app clearly processed the event. Root cause of the 2026-12-21 missing inbound: the account's WhatsApp number belongs to a child sender profile, Sent records its inbound messages inside that profile and not at organization level, and its events reach an organization webhook only if the webhook is inheritable. See [why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md](why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md).
- WhatsApp, live, 2026-12-21: On 2026-12-21 the approved template `support_follow_up` was sent over WhatsApp to the owner's handset through the real Sent test account (guarded to one recipient). Sent returned DELIVERED on channel whatsapp, with the events QUEUED, PROCESSED, ROUTED, SENT and DELIVERED, so WhatsApp outbound works on the account. The owner then replied in that WhatsApp chat (reported). About four minutes later `GET /v3/conversations` still listed no inbound WhatsApp message (the newest items were the outbound template and earlier SMS), after two earlier attempts to text the number on WhatsApp. WhatsApp inbound from the handset was therefore not visible at organization level. The reason was found on 2026-12-22, see the next line. Inference only: the WhatsApp sender's business name on the account is `Sent`, which may be a shared Sent sender whose inbound is not routed to this account. To be confirmed with Sent. Until Sent records inbound WhatsApp, the WhatsApp round trip with the model, the WhatsApp steps of the live checklist and the closed window template reply cannot be run live. They stay covered by the offline browser tests against the mock.
- Template submission, live, 2026-12-21: The repo's own CLI was run live against the Sent test account with `SENT_SANDBOX=false` and a copy of `templates/follow_up.json` under a throwaway name (`e2e_support_follow_up_` plus a timestamp, in a temporary `TEMPLATES_DIR`). `templates --check` answered valid and created nothing. `templates` printed `created, submitted for review, status PENDING`. A second `templates` printed `already exists, status PENDING`, so it is idempotent. A read only list showed exactly one template with that name (UTILITY, en_US, the two variables, the same body text as the repo file) and no rejection reason, and it was still PENDING when read. Only that template was then deleted through the API, and a read confirmed it was gone and that `support_follow_up` was still APPROVED and unchanged. No message was sent, no webhook touched.
- Cost: about 0.063 USD per SMS segment in each direction, inbound included. The run's 12 messages cost 0.819 USD, and the app's HELP reply was 2 segments. Budget for that when you repeat it.
- Browser walkthroughs of what a person would do by hand were run with Playwright in a visible Chrome window against the offline demo: 9 of 9 checks on 2026-12-20 (sign in, board counts, Take, reply and Hand back, a facts answer, a country block, someone else's order refused, STOP, Readiness, Orders), and the full suite (304 tests at that point, 314 since the accessibility specs were added; desktop Chrome and a 390 by 844 phone size) on every push, CI 2026-12-21. The own order, another customer's order, a staff reply and the release of a held reply are covered by `e2e/tests/main/privacy.spec.ts`, `e2e/tests/main/staff.spec.ts` and `e2e/tests/special/quiet-hours.spec.ts`. No person did these by hand, and they run against the mock Sent, so they show the app's behavior and not delivery to a handset.

| # | Check | Why code and tests cannot show it | How to do it | Pass when |
| --- | --- | --- | --- | --- |
| 1 | The reply is received on a handset | The tests use `scripts/mock_sent.py`. Sent's `queued` status says Sent accepted the send, not that a carrier delivered it | Text 1 and 2 of try-it-live from your phone | The text arrives on the phone and the console tick turns to `delivered` |
| 2 | STOP, as your carrier and Sent handle it | The app marks the contact opted out and sends nothing. What Sent or the carrier sends back, and whether a later text is blocked upstream, is theirs | Send `STOP`, then `hello`, then `START`, then `hello` | After STOP the app sends nothing. The console shows `opted_out`, then `opted_in`. Write down any text your carrier or Sent sent on its own |
| 3 | Quiet hours on a real line | The tests move a clock. A real hold and a real release need a real sender and a real wait | Set `QUIET_HOURS` to a window that holds the current time in `BUSINESS_TIMEZONE`, restart, send `Quiet hours test` | The reply shows `held` with a release time at the end of the window, and the phone gets nothing. Then wait for the end of the window. The text must arrive once. The author saw the hold and did not see the release |
| 4 | `ALLOWED_COUNTRY_CODES` from another country | The code compares calling codes. A real sender from another country needs a real number there | Leave the default `+1`, and text the line from a number with another country code, or ask someone there. The offline version is Part 1, step 6. Done on 2026-12-21 with an Indian handset: allowed path with `+91` allowed, blocked path with `+1` only (`country_blocked`, nothing sent in 90 seconds, one inbound segment, 0.063 USD). A handset from a third country is not covered | The timeline shows `country_blocked`, and no reply reaches that phone. Then add the code to `ALLOWED_COUNTRY_CODES`, restart, text again and get a reply |
| 5 | A staff reply received on a phone | The console shows what the app handed to Sent | Text `Let me talk to a person`, take the thread, reply `Hi, this is Sam, I can help` | The text arrives from the same number, and the assistant answers nothing more on that thread |
| 6 | WhatsApp: the 24 hour window and the template | Needs a WhatsApp sender on your account and an approved template. The account used on 2026-12-21 already had `support_follow_up` APPROVED with the repo's text, and a live run of the CLI on a throwaway copy showed `created, submitted for review, status PENDING` and no duplicate on a second run | Follow [whatsapp-24-hour-window](whatsapp-24-hour-window.md). Run `python -m support_agent.cli templates` (it creates nothing when the template exists, see [going-live](going-live.md#templates-and-whatsapp)), text the number on WhatsApp from the handset, run node t10live.mjs --go --only a,d,e from the QA harness, and try a staff reply after 24 hours | A reply after 24 hours is refused with `window_closed`. The follow up template button sends the template, and the customer's answer opens a new window |
| 7 | Render, from the button | The blueprint in `render.yaml` is checked by `tests/test_render_blueprint.py`, and the service itself runs on Render's side | Press the Render button in the README, then follow the Render steps in [going-live](going-live.md#render) | The service starts, `/healthz` answers `{"ok":true}`, Readiness shows no red item after you set the keys. Delete the service afterwards |
| 8 | Vercel, from the button | The button adds a Neon database through an integration. A CLI deploy of this branch ran on 2026-12-22 | Press the Vercel button, then follow [the Vercel steps](going-live.md#vercel) | Same as Render. Held texts go out only with a request or a cron call, see the cron note in going-live. Delete the project and the database afterwards |
| 9 | What a real model does with your own facts | Tests use fake models. One model was run on fictional texts, on one day | Part 2, step 6, with the facts of your shop | You read the replies and judge them |

## Part 4. Risks and costs

| Item | What to know |
| --- | --- |
| A number | A number on your Sent account has its own cost in Sent's pricing. The author did not read the price list, so this page states none. Check the Sent dashboard before you buy one |
| Texts | Each reply and each text you send counts on your Sent account like any other text, and carriers may charge on your own phone. Nine texts, plus a few for the extra checks, is the size of this test. `SENT_SANDBOX=true` validates the send and delivers nothing |
| Registration | US business texts need a registered sender, which is a step in the Sent dashboard that you finish before the test. The author did not read what it costs or how long it takes |
| Model key | The model is paid per call by its provider. The author's 2026-12-16 runs (about 130 small calls on `openai/gpt-4o-mini` through OpenRouter) cost 0.0156 USD. A different model costs different. The caps `LLM_CALLS_PER_CONTACT_PER_HOUR`, `MAX_LLM_CALLS_PER_HOUR` and `MAX_LLM_CALLS_PER_DAY` bound the spend of a live line |
| No credit | A key with no credit answers 402. The app then hands every thread to a person and says so on the thread. That tests the handoff and nothing else |
| Customer data | The customer's text, the recent messages and order results go to the model provider you choose. Use fictional orders and your own number |
| A public address | ngrok exposes your computer's port 8080 to the internet while it runs. The webhook is signed, and the console needs `ADMIN_PASSWORD`. Stop ngrok when you finish |
| The webhook | A webhook is created on your Sent account and removed by `webhook delete`. If you skip the cleanup, Sent keeps posting to a dead address |
| Render and Vercel | Both can bill. Render's blueprint names the `starter` plan with a disk, which Render may bill. Delete the service and the database after the test |

If a check fails, open an issue with the command, the last lines of output and the console timeline of the thread. Do not paste an API key, a webhook secret or a real customer number.

# What does this AI support agent not do?

This is an example. These are the gaps a reader should know before running it for real customers.

## About the model

- The facts are short. The assistant answers from a list of about seven facts, an order table and two tools. A shop with a large help center needs retrieval, which is not built here.
- The checks catch numbers, links, order numbers, promises and prompt copying. They do not judge meaning, so a wrong answer that uses allowed words can be sent.
- Only one real model was run, `openai/gpt-4o-mini`, on 2026-12-16: three complete runs (14, 26 and 26 texts) and a fourth that stopped early. The same text can give a different outcome on another run. See [llm-choice.md](llm-choice.md#what-was-run).
- A text that asks about an own order and an order of another number at once ends in a handoff, because the reply may not name an order number that the tool did not confirm.
- The Anthropic client has not made a real call. Its request and response handling is tested against a mock transport.
- The model call is made while the webhook request waits. A slow provider holds a worker thread for up to `LLM_TURN_SECONDS` (20) per text. Many slow texts at once can use up the thread pool. There is no queue and no circuit breaker.
- When the model fails, the thread goes to a person with a fixed notice. A provider outage therefore sends every new customer to the Waiting tab.
- Replies are plain text. There is no streaming, no images, no voice notes and no media. A text with media and no words is ignored.
- A customer who writes in a language the facts do not cover can get a reply in that language, translated by the model. Nothing checks the translation.
- A refund request is checked for an amount only in the text that holds the refund word, not across several texts.
- The offline stand in model is a handful of rules and not a language model. The browser tests drive it with prompt injections and order lookup attacks, and they show that the code around a model holds: the lookup is bound to the signed number, the reply check runs and guessing ends at a person. They say nothing about how a real model answers such a text. That is what `scripts/live_model_check.py` is for, and it needs a funded key, so it is not part of the browser tests.
- The browser tests run on Chrome (Chromium) only, by the owner's decision. Firefox and Safari are not tested.
- A text that Sent refuses with 429 is retried by the flush job every minute, with no `Retry-After` and no backoff, for as long as Sent keeps refusing. A reply can therefore arrive late. A text that nothing has tried for an hour is marked failed.
- Quiet hours are read in `BUSINESS_TIMEZONE` for every customer. A customer in another zone is held by the shop's clock: with a shop in New York, a reply at 18:30 in Los Angeles is held until 08:00 Eastern, which is 05:00 there. Sent applies its own gate in the recipient's zone as well. The app has no table that maps a number to a zone, so this is not fixed. `tests/test_windows.py` pins the behavior, and the issue is tracked as sentdm-examples/two-way-support-bot#10.

## About the channels

- The 24 hour window, quiet hours, opt outs and the limits are enforced against a stand in for Sent in the tests. No staff reply was sent through a real WhatsApp number from this repository.
- One real handset session was run on 2026-12-21 (a real Indian mobile handset texting a US number, the Sent test account, `SENT_SANDBOX=false`, `openai/gpt-4o-mini`). It reached a real signed webhook into the app, the real model answering an inbound SMS, the handoff notice, HELP, STOP and START with Sent's own texts and events, and delivery receipts. That run is the evidence for a sender from another country whose code is allowed. A later run the same day covered the blocked path on the real handset: with `ALLOWED_COUNTRY_CODES=+1` only, a `Hello` from the Indian handset was stored, the timeline showed `country_blocked`, and nothing was sent back in 90 seconds of polling the app and Sent. No handset from a third country or a US handset was used. A staff reply received on a handset, the own order and another number's order over a handset, the release and delivery of a held quiet hours reply and WhatsApp were not reached in the recorded run (the maintainer reports them tested by hand, see below). Five checks of that run were not completed because the harness waited for exact phrases while the person typed variants or sent nothing in time. They are not app faults.
- A person who texts STOP, HELP or START gets Sent's own text as well as the app's. HELP therefore reaches the handset twice, once from the app and once from Sent.
- Every SMS costs about 0.063 USD per segment in each direction, and an inbound text is billed too. A longer reply is more than one segment, for example the help text is 2.
- Sent's own compliance replies (to START, STOP and HELP) are not in the thread. They were seen arriving on the handset on 2026-12-21.
- On 2026-12-21 the live handset run found that `webhook register` could report a webhook that did not exist: Sent replays the stored answer for a repeated idempotency key, and the key was made from the address alone. It is fixed (a key per run, and a check that the new id is in Sent's list), see [review-notes.md](review-notes.md).
- Only SMS, WhatsApp and RCS texts as Sent reports them are handled. MMS is treated as SMS.

## About operations

- Orders come from a file you import. The app does not read a live order system.
- Staff share one password and pick a display name, so the name is a label and not a proven identity.
- On Vercel there is no timer. A held text goes out at the next request, or when a cron job calls `/api/cron/flush`.
- Messages are never deleted. `RETENTION_DAYS` removes only the timeline events of closed threads.
- Texts are stored in clear. The model provider receives the customer's text and the order result.
- There is no lockfile for Python packages, except that the Sent SDK is pinned.
- The Twilio, Intercom and Telnyx facts in the README and in [alternatives-to-twilio-ai-assistants.md](alternatives-to-twilio-ai-assistants.md) and [hosted-ai-agent-or-build-your-own.md](hosted-ai-agent-or-build-your-own.md) are from public pages read on 2026-12-16 and may change. Twilio's own pages disagree with each other about whether AI Assistants is discontinued or retiring.

## What was not tested

No Render or Vercel deploy was made from this repository in a recorded run. One approved template was sent over WhatsApp on 2026-12-21 and Sent reported DELIVERED, so outbound works on the test account. No inbound WhatsApp from the handset is recorded at Sent after three attempts, and the reason is not known (inference only: the account's WhatsApp sender is named `Sent` and may be a shared sender whose inbound is not routed to this account). So no WhatsApp round trip, no model answer on WhatsApp and no closed window template reply has been run live. They are covered only by the offline browser tests and the maintainer's report. The repository's CLI was run live on 2026-12-21 and created and submitted a throwaway copy of the template (PENDING, no duplicate on a second run), which was then deleted. The review of that copy was not awaited, so no run shows it reaching APPROVED. On 2026-12-21 a read only list of the account's templates showed one `support_follow_up`, APPROVED, whose body text, variables and samples match `templates/follow_up.json`, so a template is in place for this account. Which tool created it is not known, and the live submission of a throwaway copy is described above. Real SMS texts were exchanged with one handset on 2026-12-21, see the list above. On 2026-12-17 a webhook was registered on a real Sent account, tested and deleted, and signed texts were posted through ngrok with `SENT_SANDBOX=true`, which delivers nothing. The Docker image was built and run on the author's computer with the offline model and no Sent key, so its replies were stored and not delivered. [going-live.md](going-live.md#what-has-been-verified) lists what ran, with dates.

The maintainer reported on 2026-12-21 that a screen reader, iOS Safari, Firefox, the Vercel and Render buttons, the own order and another customer's order, a staff reply on the phone and the release of a held reply were tested by hand and worked. Nothing of that was recorded in this repo. The automated browser tests run on Chrome (Chromium) only and their axe checks are automated rules. The country rule was also seen on a real handset on 2026-12-21 (no reply, a `country_blocked` event), as the list above says. WhatsApp was tried twice from the handset on 2026-12-21 and nothing was recorded at Sent. The reason is not known. The offline browser tests cover an own order and another number's order, a staff reply and the release of a held reply, but they use the mock Sent, so they do not show delivery to a handset.

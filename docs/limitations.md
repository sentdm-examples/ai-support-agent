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
- The full browser suite runs on Chrome (Chromium) only. Firefox and WebKit run a smoke subset of 5 tests in CI, and WebKit with an iPhone 13 profile approximates Safari on iOS but is not a real iPhone. Accessibility in CI is an automated axe scan plus accessible name checks. The maintainer reported on 2026-12-22 that the deployed demo was opened on an iPhone in Safari (model and iOS version not recorded) and checked with VoiceOver on a Mac, with no problems found. There is no log of that check.
- A text that Sent refuses with 429 is retried by the flush job every minute, with no `Retry-After` and no backoff, for as long as Sent keeps refusing. A reply can therefore arrive late. A text that nothing has tried for an hour is marked failed.
- Quiet hours are read in `BUSINESS_TIMEZONE` for every customer. A customer in another zone is held by the shop's clock: with a shop in New York, a reply at 18:30 in Los Angeles is held until 08:00 Eastern, which is 05:00 there. Sent applies its own gate in the recipient's zone as well. The app has no table that maps a number to a zone, so this is not fixed. `tests/test_windows.py` pins the behavior, and the issue is tracked as sentdm-examples/two-way-support-bot#10.

## About the channels

- The 24 hour window, quiet hours, opt outs and the limits are enforced against a stand in for Sent in the tests. No staff reply was sent through a real WhatsApp number from this repository. A model reply was sent over WhatsApp on 2026-12-22.
- One real handset session was run on 2026-12-21. It did not reach the own order, another number's order, a staff reply arriving on the phone or the release of a held reply. Offline Playwright specs cover them against the mock Sent. The record is in [testing-record.md](testing-record.md).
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

- Not tested: the Vercel and Render buttons (they work only after the merge), NVDA, JAWS and TalkBack, other iOS versions, a handset in a third country or a US handset.
- WhatsApp round trip: one text and one model answer ran live on 2026-12-22. A closed window template reply has not run live. The offline browser tests cover it against the mock Sent, which does not show delivery to a handset.
- WhatsApp inbound reaches the app only when the webhook is inheritable and the number belongs to a child sender profile (see [the page on WhatsApp replies](why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md)). `doctor` warns when it is not.
- No Docker run reached Sent: the container ran with the offline model and no Sent key.

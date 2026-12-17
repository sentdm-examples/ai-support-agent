# What can I use instead of Twilio AI Assistants for an SMS and WhatsApp support agent?

Twilio's documentation says AI Assistants has been discontinued, and its sample code is an archived repository. If you need an AI agent on SMS and WhatsApp, you can run the agent in your own app, use a hosted agent product, or look at the product that Twilio names. This page lists what I read on 2026-12-16, checked again on 2026-12-17, and what I did not.

## What Twilio says

| Source | What it says (read 2026-12-16, checked again 2026-12-17) |
| --- | --- |
| [Error 99002](https://www.twilio.com/docs/api/errors/99002), page last modified 2026-08-04 | Titled "Deprecated: AI Assistants has been discontinued". It says the code is no longer generated, and describes "The discontinued AI Assistants product" |
| [Code Exchange, Twilio AI Assistants Samples](https://www.twilio.com/code-exchange/ai-assistants-samples) | Still says "Twilio AI Assistants (Developer Preview) is retiring in July 2026" and asks you to migrate to Twilio Agent Connect. The page was not updated to say that the date has passed |
| [twilio-labs/ai-assistants-samples](https://github.com/twilio-labs/ai-assistants-samples) | MIT, 33 stars, archived (read only), last commit 2025-02-06 |

So the product is discontinued according to the error page, and the older "retiring in July 2026" wording is out of date.

## Options

| Option | What it is | What I read | Not read |
| --- | --- | --- | --- |
| Run the agent in your own app (this repository) | The model call, two tools, the reply checks and the handoff are your code. Messaging goes through Sent. Any model with tool calling | The README, docs and tests in this repository | Your volume or cost |
| Twilio Agent Connect | The product that the Code Exchange page names for migration | That the page names it, and that [twilio.com/docs/conversations/agent-connect](https://www.twilio.com/docs/conversations/agent-connect) exists | How it works, its channels and its price |
| A hosted agent product, for example Intercom Fin | A vendor runs the agent. [Intercom's help page](https://www.intercom.com/help/en/articles/13377077-choose-channels-to-deploy-fin-ai-agent) lists SMS and WhatsApp among the channels Fin can be deployed on, and notes the 24 hour reply window for WhatsApp | The channel list and the window note on that page | Price, limits, data handling, how handoff is configured |
| Telnyx | [`team-telnyx/telnyx-code-examples`](https://github.com/team-telnyx/telnyx-code-examples) has an `agent-sms-triage-bot` example. Its README says it classifies inbound customer SMS by topic with an LLM and routes to a queue, on Telnyx Edge Compute | That README and the repository's public metadata (170 stars, not archived, last pushed 2026-12-16, read 2026-12-17) | WhatsApp, handoff to a person, and anything about Telnyx's hosted assistants |

## When to run it yourself

Run the agent in your own app when you want the order binding, the handoff rules and the reply checks to be code you can read and test. This example has 1347 tests that pass on SQLite, and the full suite passed on Postgres 17 in CI. It has been run against one real model only ([llm-choice.md](llm-choice.md#what-was-run)), and no real SMS or WhatsApp message has been sent through it yet ([going-live.md](going-live.md#what-has-been-verified)).

## When not to

Use a hosted product if you do not want to run a server, a database and a webhook, or if you need ticketing, per person accounts or search over a large help center. This example has none of those ([limitations.md](limitations.md)). See also [hosted-ai-agent-or-build-your-own.md](hosted-ai-agent-or-build-your-own.md).

## Moving from the Twilio samples

I did not migrate a project, so I make no claim about effort. The pieces map like this, from the sample's README and from this repository: the sample connects a Twilio AI Assistant to channels through Twilio Functions, and here the model call is `support_agent/agent.py` and messaging goes through Sent ([architecture.md](architecture.md)). The sample's tools included handing a conversation to a Flex agent or a Studio flow. Here a handoff goes to the console of this app ([human-handoff.md](human-handoff.md)).

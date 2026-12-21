# Should I use a hosted AI support agent or build my own on SMS and WhatsApp?

Use a hosted product if you want someone else to run it and you accept its rules. Build your own, as in this example, if you want the checks, the handoff rules and the data flow to be code you can read, and you can run a small server. This page says what each choice gives you, using only what I could read on 2026-12-16, checked again on 2026-12-17.

## What a hosted agent covers

Intercom's help page [Choose channels to deploy Fin AI Agent](https://www.intercom.com/help/en/articles/13377077-choose-channels-to-deploy-fin-ai-agent) lists Intercom Messenger, email, phone, WhatsApp, Facebook Messenger and Instagram, SMS and Slack as channels Fin can be deployed on. It says WhatsApp has a 24 hour reply window that requires pre-approved message templates outside it, and that SMS replies are limited to 1600 characters per message. So a hosted agent can cover SMS and WhatsApp. I did not read its price, its limits or how it stores data.

## What this example gives you instead

| You get | Where |
| --- | --- |
| The model call, the tools and the reply checks as code in your repository | `support_agent/agent.py`, `tools.py`, `guard.py` |
| The order lookup bound to the sender's number by the signed webhook | `support_agent/tools.py`, [another-customers-order.md](another-customers-order.md) |
| STOP, the WhatsApp window, quiet hours and send limits enforced outside the prompt | `rules.py`, `windows.py`, `outbound.py` |
| A model of your choice (Anthropic, or any OpenAI compatible server) | [llm-choice.md](llm-choice.md) |
| Tests that attack each limit | `tests/test_injection.py`, [prompt-injection.md](prompt-injection.md) |

## What you take on

- A server, a database (SQLite for one instance, Postgres for more) and a registered Sent webhook.
- Model cost, capped by `LLM_CALLS_PER_CONTACT_PER_HOUR`, `MAX_LLM_CALLS_PER_HOUR` and `MAX_LLM_CALLS_PER_DAY`.
- The limits in [limitations.md](limitations.md): a short list of facts and an order table, no ticketing, one shared console password, and a model call that holds the webhook open for up to 20 seconds.
- Keeping the reply checks current. They are patterns, not a judge of correctness.
- The parts that have not been run for real in this repository: a real SMS or WhatsApp message, a deploy and a handoff on a handset ([going-live.md](going-live.md#what-has-been-verified)).

## Open source options in other shapes

If your search is "open source alternative to Intercom Fin" or "open source AI support agent for WhatsApp", these repositories came up on 2026-12-21. This is what each repository's own page says, read that day through the GitHub API. I did not run any of them, and I did not read their licenses beyond what GitHub reports, their prices or their security.

| Repository | Stars | Last push | What its description says |
| --- | --- | --- | --- |
| [chatwoot/chatwoot](https://github.com/chatwoot/chatwoot) | 41735 | 2026-12-18 | Open source live chat, email support and omni channel desk, an alternative to Intercom and Zendesk |
| [chattermate/chattermate.chat](https://github.com/chattermate/chattermate.chat) | 205 | 2026-12-20 | Open source AI customer support chatbot with human handoff and an omnichannel inbox that lists WhatsApp, Apache-2.0 |
| [hay-chat/hay-core](https://github.com/hay-chat/hay-core) | 10 | 2026-12-21 | Self hosted AI customer support with order lookups, refunds and order updates through Shopify, WooCommerce and Stripe, human handoff, WhatsApp among the channels |
| [Hesper-Labs/owly](https://github.com/Hesper-Labs/owly) | 157 | 2026-04-14 | AI customer support agent with WhatsApp, email and phone channels, MIT |

These are products or platforms with their own inbox and settings. This repository is a small example for one fictional shop: one facts file, one order file, two tools, a staff console and code checks you can read in an afternoon. It does not read a live order system and it has no ticketing. If you want a product, look at the list above. If you want to read and adapt the parts that keep a model from showing another customer's order or from sending something unchecked, start here. Star counts and dates change, so check the pages before you decide.

## A rule of thumb, with its limits

If you have a small team and want to read every line the assistant may say, an example like this one is a place to start. If you need many agents, reporting, ticketing or an audit trail across channels, a hosted product covers more than this example does. This is a judgment, not a measurement, and I give no volume threshold because I have none.

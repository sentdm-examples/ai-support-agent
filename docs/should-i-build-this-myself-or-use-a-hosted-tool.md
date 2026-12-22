# Should I build this myself or use a hosted tool?

Use a hosted tool if you want someone else to run it and you accept its rules. Build your own, as in this example, if you want the checks, the handoff rules and the data flow to be code you can read, and you can run a small server. This page lists the questions that decide it.

## Questions to ask

| Question | If the answer is yes |
| --- | --- |
| Do you need ticket routing, queues by skill, reporting or service level targets? | A hosted helpdesk has them. This example has one shared console, no tickets and no reports. |
| Do you need many channels in one inbox (email, chat, social, voice)? | A hosted tool covers more channels. This example covers SMS and WhatsApp through Sent. |
| Do you want to read, test and change every rule between a customer text and the model? | Build your own. The rules here are code in `rules.py`, `windows.py`, `outbound.py` and `guard.py`, with tests. |
| Must the customer's text stay on a server you control, apart from the model call? | Build your own, and pick a model provider whose terms you accept. |
| Can you run a small server, a database and a webhook? | Then you can run this example. If not, a hosted tool saves that work. |
| Is the cost of owning the code (updates, monitoring, model spend) less than a subscription? | Compare both for your volume. Here the model spend is capped by settings, see [limit-what-an-llm-costs-per-customer.md](limit-what-an-llm-costs-per-customer.md). |

## What this example gives you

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

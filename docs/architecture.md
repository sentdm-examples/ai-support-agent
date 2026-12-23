# How does the AI support agent work, from webhook to reply?

A customer texts the line. Sent posts a signed `message.received` event to this app. The app checks it, runs code rules, calls a language model that may use two tools, checks the model's reply and sends one answer. This page follows one text through the code.

<picture>
  <source media="(max-width: 600px)" srcset="flow-narrow.svg">
  <img src="flow.svg" alt="Swim lanes for the customer, Sent, your app and a person: the customer texts, Sent posts a signed webhook, the app runs its rules and the model, Sent sends the reply once, or a person takes over" width="100%">
</picture>

## The path of one text

| Step | File | What happens |
| --- | --- | --- |
| 1 | `support_agent/webhooks.py`, `verify.py` | The signature is checked over `id.timestamp.body` with the webhook secret. The timestamp must be within 5 minutes. The event id is claimed once in the database, so a repeat answers 200 and does nothing |
| 2 | `support_agent/threads.py` | The text is stored once by its Sent message id. A claim on it lasts 60 seconds and is given back on failure, so Sent's retry is handled |
| 3 | `support_agent/agent.py` (`compliance`) | STOP, START and HELP words are handled here and never reach a model |
| 4 | `support_agent/handoff.py` | Opt out, country list and the thread state are checked. A thread held by a person or waiting for one gets no model call |
| 5 | `support_agent/agent.py` (`_rules`) | Code rules for a request for a person, sensitive topics, cancel requests and large refunds send the thread to a person or send a fixed text. No model call |
| 6 | `support_agent/agent.py` (`ModelBudget`) | Per contact and per line model call caps. The state of the counters lives in the database |
| 7 | `support_agent/prompt.py`, `llm/` | The model gets the rules, the facts, up to 6 earlier messages and the customer's text. It may call `lookup_order` and `hand_off` |
| 8 | `support_agent/tools.py` | Code runs each tool call, bound to the phone number of the signed webhook |
| 9 | `support_agent/guard.py` | The reply is checked for leaks, links, numbers, order numbers, promises and length |
| 10 | `support_agent/outbound.py` | The send checks the opt out, the WhatsApp window, quiet hours and the limits, and sends under the idempotency key `reply:<inbound message id>` |
| 11 | `support_agent/sentclient.py` | The only file that imports the Sent SDK. It sends the text through `messages.send` |
| 12 | `support_agent/webhooks.py` | Delivery status events move the message forward: queued, sent, delivered, read or failed. A status never moves backwards |

## The model layer

`support_agent/llm/` holds one small interface (`ChatModel.complete`) and three implementations.

| Provider | File | Notes |
| --- | --- | --- |
| `anthropic` | `llm/anthropic.py` | The Messages API over `httpx`, with tool use blocks |
| `openai` | `llm/openai.py` | Chat completions with tool calls. Works with OpenAI and with any compatible server such as OpenRouter, through `LLM_BASE_URL` |
| `offline` | `llm/offline.py` | A rule based stand in for demos and tests. It finds an order number and calls the order tool, picks the fact that shares the most words with the text, and calls `hand_off` when no fact fits. It is not a language model, and the console says so |

There is no vendor SDK for the model. The clients send plain HTTPS requests, never follow redirects, cap the answer at 1 MB and map every failure to a short kind such as `timeout`, `auth` or `rate_limited`. An error never holds the request, the answer or the key.

## What the model can and cannot reach

The model gets text and two tools. It never gets the customer's phone number, the customer's name, an order total or a database handle.

- `lookup_order` takes an order number. The phone it compares against is fixed by the code from the signed webhook.
- `hand_off` takes a reason and a note.
- A call to any other tool name does nothing.
- The model's words reach the customer only after `ReplyGuard` passes them. A handoff, the help text, the cancel notice and the unavailable notice are fixed texts in the knowledge file.

[prompt-injection.md](prompt-injection.md) lists the attacks this design is tested against.

## Where state lives

| Table | Holds |
| --- | --- |
| `contacts` | The number, the opt out flag, the channel and the time of the last inbound text |
| `threads` | One per contact: state, holder, miss count, handoff reason, the Sent account that received the text |
| `messages` | Every inbound and outbound text with its status, idempotency key and the Sent message id |
| `thread_events` | The timeline: why a thread moved, what each assistant turn did, who acted |
| `orders` | Orders you import |
| `webhook_events`, `rate_counters`, `revoked_sessions` | Event claims, counters for every limit and signed out sessions |

SQLite fits one machine. Postgres runs several instances, and Vercel needs it.

## What the app does not do

The app polls nothing. Sent pushes events to it. It does not store the raw webhook body, the model's prompt or the model's raw answer. It does not train or fine tune anything.

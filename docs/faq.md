# Frequently asked questions about the AI support agent

The README answers the first questions. These are the others, in the words developers use.

## The assistant

**How do I build an AI support agent for SMS and WhatsApp?**

Read [architecture.md](architecture.md). The short version: receive Sent's signed `message.received` webhook, run code rules for opt outs and sensitive topics, call a model with a short list of facts and two tools, check the reply in code, and send one answer under an idempotency key. This repository is a working example in Python and FastAPI.

**How do I change what the assistant knows?**

Edit the `facts` list in `knowledge/harbor.yaml` and restart the app. The file is checked in full at startup, and the app stops with a list of problems when a placeholder is unknown or a fact is too long. `python -m support_agent.cli doctor` and the Readiness page report the same check. [features.md](features.md#the-knowledge-file) has the format.

**How does the order lookup tool work, and can it show someone else's order?**

The model calls `lookup_order` with an order number. Code compares the order's phone with the number the signed webhook came from and answers `found: false` for an unknown order and for someone else's order alike. The model cannot pass a phone number. When a turn finds nothing, the customer gets the fixed `order_not_found` text, so a reply never confirms that an order exists.

**What if the model is wrong or makes something up?**

Code checks every reply before it is sent. A reply that names an order the tool did not return, adds a link, email or phone number that is not in the facts, promises a refund or a cancel, or copies the prompt is dropped and the thread goes to a person. A made up price, an over long reply or a hedging reply sends a fixed fallback and counts a miss. The checks do not judge meaning, see [limitations.md](limitations.md).

**When does the assistant hand a thread to a person?**

When the customer asks, when a code rule matches (complaint, damaged item, allergy, billing dispute, legal matter, cancel request, refund above the limit), when the model calls `hand_off`, when a hard check stops a reply, when the model is down, or after `HANDOFF_AFTER_MISSES` unusable replies in a row. See [human-handoff.md](human-handoff.md).

**Why does the console say Assistant and not Bot?**

Customers type AGENT to reach a person, so the word agent would mean two things. The state is stored as `bot` for compatibility with the keyword bot example, and the console calls it Assistant.

**What does the offline demo use as a model?**

A rule based stand in, `llm/offline.py`. It finds an order number, calls the order tool, picks the fact that shares the most words with the text and hands off when none fits. It is not a language model, and the console badge says so. It is what `python scripts/demo.py` and most tests use.

**Can the assistant answer in another language?**

A model may answer in the customer's language, and one live check did so in French. Nothing checks the translation. The opt out words are fixed in the code, in English, see [features.md](features.md#opt-out-words).

**Does it use RAG or a vector database?**

No. The facts go into the prompt whole. Up to 40 facts of 600 characters each are accepted. For a larger help center, replace the prompt's facts with a retrieval step and keep the reply checks, which compare against the text you allow.

**How do I stop an AI support bot from showing one customer another customer's order?**

Do not give the model a phone number or customer id to choose. Here `lookup_order` takes only an order number, the phone comes from the signed Sent webhook, and an unknown order and another number's order give the same answer. See [another-customers-order.md](another-customers-order.md), which includes what a real model did when asked.

**How do I stop prompt injection in an LLM bot that has tools?**

Assume the model can be talked into anything, and limit what that can cost. The model has no send tool, no phone argument and no data beyond the facts, its reply is checked in code before it is sent, and rules for STOP, handoff topics and refund amounts run before it. [prompt-injection.md](prompt-injection.md) lists each limit with the test that attacks it, and what is not covered.

**Can an AI answer my customers' texts and hand over to me when it is unsure?**

Yes, in this example. The assistant answers from your facts and the sender's own orders, and the thread goes to a person when the customer asks, when a rule matches, or when the model says it is unsure. You answer in a web console. See [ai-answers-customer-texts-hands-over.md](ai-answers-customer-texts-hands-over.md).

**What can I use instead of Twilio AI Assistants?**

Twilio's error page says AI Assistants has been discontinued. You can run the agent in your own app, as here, or use a hosted product. See [alternatives-to-twilio-ai-assistants.md](alternatives-to-twilio-ai-assistants.md).

**Should I use a hosted AI support agent or build my own?**

A hosted product is run for you. An example like this one is code you read, test and run, and you run the server. See [hosted-ai-agent-or-build-your-own.md](hosted-ai-agent-or-build-your-own.md).

**How do I use the Sent MCP server with a support agent?**

Connect a client to `https://mcp.sent.dm/mcp` so a person, or an agent that helps a person, can read the conversation, the contact and the delivery status before answering a handed over thread. The support agent itself does not call MCP and sends through its own checked path. See [mcp.md](mcp.md).

## Models and cost

**Which model should I use?**

See [llm-choice.md](llm-choice.md). Any model with tool calling on the Anthropic Messages API or an OpenAI compatible API works. One real model was run once, and the page says which.

**How do I use OpenRouter or a local model?**

Set `LLM_PROVIDER=openai`, `LLM_BASE_URL` to the server (for example `https://openrouter.ai/api/v1`), `LLM_MODEL` to its model name and `LLM_API_KEY`. The client sends `POST {base}/chat/completions` with `tools`.

**How do I cap what this costs?**

`LLM_CALLS_PER_CONTACT_PER_HOUR`, `MAX_LLM_CALLS_PER_HOUR` and `MAX_LLM_CALLS_PER_DAY` stop model calls before they happen. `LLM_MAX_OUTPUT_TOKENS`, `MAX_MODEL_INPUT_CHARS` and `HISTORY_MESSAGES` bound each call. Sending costs are capped by `BOT_REPLIES_*` and `MAX_BOT_REPLIES_*`. A contact over the model limit gets no reply, and a line over its limit sends new customers to a person.

**Where does the customer's text go?**

To your Sent account and to the model provider you configured. The provider also gets the last 6 messages of the thread and an order tool result. It does not get the customer's phone number, name or order total.

## WhatsApp and SMS

**Why can staff not send free text on WhatsApp after 24 hours?**

WhatsApp allows free text only within 24 hours of the customer's last message. See [whatsapp-24-hour-window.md](whatsapp-24-hour-window.md).

**What happens on STOP?**

STOP, CANCEL, UNSUBSCRIBE, QUIT, END, STOPALL, REVOKE, OPTOUT and the forms `STOP ALL` and `OPT OUT` mark the contact as opted out before any model call. The app sends nothing back, the console shows the thread as opted out, and every later reply is refused until the customer sends START. HELP still gets the help text.

**Does it work with RCS?**

The channel is mapped and the rules apply as for SMS. It was not run on RCS.

## Handoff and staff

**What happens when the customer writes while a person holds the thread?**

The text is stored and shows in the thread. The model is not called and nothing is sent. STOP, START and HELP still work.

**What happens when the customer writes after the thread was closed?**

The thread reopens to the assistant with a `reopened` event, and the miss count starts again.

**Can two people take the same thread?**

No. A take is one conditional update, so the second person gets a 409. Only the holder can hand a held thread back or close it.

**Why does the console not have an account for each person?**

It is an example with one shared password. [security.md](security.md#known-limits) says what that does and does not prove.

## Sent

**How is this different from the Twilio AI Assistants samples?**

As of 2026-12-17, `twilio-labs/ai-assistants-samples` (MIT, JavaScript, archived, last commit 2025-02-06) connects Twilio's hosted AI Assistants product to SMS and WhatsApp through Twilio Functions. Twilio's [error page 99002](https://www.twilio.com/docs/api/errors/99002) (last modified 2026-08-04) says AI Assistants has been discontinued, and Twilio's Code Exchange page for the samples still says the preview was "retiring in July 2026" and points to Twilio Agent Connect. Here the model call, the tools and the reply checks are code in your own app, with a model of your choice, and messaging goes through Sent. That is where the pieces run, not a comparison of quality or price. More options: [alternatives-to-twilio-ai-assistants.md](alternatives-to-twilio-ai-assistants.md).

**Does it use the Sent MCP server?**

Not for answering customers. The MCP server is used on the staff side, see [mcp.md](mcp.md).

**What if Sent does not confirm a send?**

After a timeout or a server error the message is stored as `unconfirmed`. The flush job retries it under the same idempotency key, so Sent drops a duplicate, after checking the rules again. A 429 from Sent means nothing was accepted, so an assistant reply and a held text that a person wrote are kept as `pending` and sent again by the next flush, under the same key. A text that nothing has tried for an hour ends as `failed`, with a `send_failed` event on the thread, so no message stays unconfirmed for ever. A reply that a person sends from the console and that meets a 429 fails at once, so the person sees it and decides.

**Why does the app need a webhook, and does it poll?**

It does not poll. Inbound texts and delivery statuses reach it only as signed webhook events, so a missing or wrong `WEBHOOK_SECRET` means no text is handled.

## Running it

**Can I run more than one instance?**

With Postgres, yes. The limits, the lockout, the event claims and the model budget all live in the database. With SQLite, run one instance.

**What does the model call do to webhook timing?**

The model is called while Sent waits for the webhook answer. Sent waits 30 seconds by default and you can set 5 to 120. `LLM_TURN_SECONDS` (20) is the longest the app spends on one text. If you lower the webhook timeout in Sent, lower `LLM_TIMEOUT_SECONDS` and `LLM_TURN_SECONDS` below it.

**How do held texts go out on Vercel?**

There is no timer. A small flush step runs after each webhook and console request. To send them without traffic, set `CRON_SECRET` and call `/api/cron/flush` from a scheduler, see [going-live.md](going-live.md#vercel).

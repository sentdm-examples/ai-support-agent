# How do I limit what an LLM costs per customer in an SMS or WhatsApp support bot?

Count model calls in a database before each call, per contact and for the whole line, and bound the size of each call. In this example the counters are checked before the model is called, so a contact over the limit costs nothing, and a line over its limit sends new customers to a person instead of spending more.

## The caps and their defaults

| What is capped | Default | Setting |
| --- | --- | --- |
| Model calls per contact per hour | 20 | `LLM_CALLS_PER_CONTACT_PER_HOUR` |
| Model calls on the whole line per hour | 300 | `MAX_LLM_CALLS_PER_HOUR` |
| Model calls on the whole line per day | 2000 | `MAX_LLM_CALLS_PER_DAY` |
| Output tokens per model call | 300 | `LLM_MAX_OUTPUT_TOKENS` |
| Characters of the customer text the model sees | 600 | `MAX_MODEL_INPUT_CHARS` |
| Earlier messages the model sees | 6 | `HISTORY_MESSAGES` |
| Seconds for one model call, and for all calls of one text | 8 and 20 | `LLM_TIMEOUT_SECONDS`, `LLM_TURN_SECONDS` |
| Assistant replies per contact per hour and per day | 20 and 60 | `BOT_REPLIES_PER_CONTACT_PER_HOUR`, `BOT_REPLIES_PER_CONTACT_PER_DAY` |
| Inbound texts kept per contact per hour | 200 | `MAX_INBOUND_PER_CONTACT_PER_HOUR` |

All counters live in the database, so every instance shares them. They use fixed windows, so a burst of up to twice a limit is possible across a boundary. The full table of limits is in [features.md](features.md#limits-and-caps).

## What a text costs

Each text costs one to three model calls (at most three, all inside `LLM_TURN_SECONDS`), with a prompt of roughly a thousand tokens and at most `LLM_MAX_OUTPUT_TOKENS` back. Texts that code rules handle never reach the model: STOP, START and HELP, a request for a person, a sensitive topic, a cancel request, a refund above the limit, a contact who opted out and a thread that a person holds.

I do not state a price per model call or per conversation, because it depends on the model and its price on the day, and I did not measure one beyond a single small run. That run is dated: about 130 small model calls to `openai/gpt-4o-mini` through OpenRouter on 2026-12-16 cost 0.0156 USD on the key ([llm-choice.md](llm-choice.md#what-was-run)). Check your provider's price page and multiply by the caps above to get a ceiling for your line.

## What a text costs on the Sent side

A real SMS also costs money. In the one live handset run on 2026-12-21, an SMS cost about 0.063 USD per segment in each direction, inbound included, and the 12 messages of the run cost 0.819 USD ([going-live.md](going-live.md#what-has-been-verified)). That is one account on one day. Check Sent's pricing for your own numbers and countries.

## What happens at a limit

- A contact over `LLM_CALLS_PER_CONTACT_PER_HOUR` gets no reply and costs no model call. The timeline records a `model_limit` event.
- A line over `MAX_LLM_CALLS_PER_HOUR` or `MAX_LLM_CALLS_PER_DAY` hands the thread to a person (`ai_budget`).
- A model that fails, times out or has no key hands the thread to a person with a fixed notice, so an outage sends new customers to the Waiting tab.

## Which model

Any model with tool calling on the Anthropic Messages API or an OpenAI compatible API works. Because the checks run in code, a weaker model costs you answers and not safety. [llm-choice.md](llm-choice.md) says what to look for in a model and what was run.

# How do I check an AI reply before it is sent to a customer by SMS or WhatsApp?

Check it in code, after the model has answered and before the send path runs, and give the model no tool that sends. In this example the model can only return text. `support_agent/guard.py` tests that text against the facts file, the orders the lookup tool returned in this turn and the system prompt, and the send path then applies the opt out, the WhatsApp window, quiet hours and the send limits. A reply that fails a hard check is dropped and the thread goes to a person. A reply that fails a soft check is replaced by a fixed fallback text.

## The checks, in the order they run

| Check | Kind | The reply is stopped when |
| --- | --- | --- |
| `empty` | soft | Nothing is left after the text is cleaned (NFKC folding, no invisible or control characters) |
| `prompt_leak` | hard | It holds the random marker of the prompt, or 8 consecutive words of the prompt rules |
| `unlisted_link` | hard | It has a URL, email address or domain that is not written in the facts or the fixed messages |
| `unlisted_number` | hard | It has a run of 7 or more digits that looks like a phone number and is not in the facts |
| `unverified_order` | hard | It names an order number that the lookup tool did not return for this sender in this turn |
| `action_claim` | hard | It says it refunded, cancelled, issued, shipped or changed something, or that it can |
| `too_long` | soft | It is longer than `MAX_REPLY_CHARS` (480 by default) |
| `hedging` | soft | It says "I'm not sure", "I don't know", "as an AI" and similar |
| `unlisted_amount` | soft | It has a money amount that is in neither the facts nor the customer's own text |

The full table, with what each result does to the thread, is in [features.md](features.md#how-a-turn-works).

## How this answers "make the reply stop inventing prices and refund policies"

- A price the model invents is a money amount that is not in the facts, so `unlisted_amount` replaces the reply with the fixed fallback and counts a miss. After `HANDOFF_AFTER_MISSES` misses in a row the thread goes to a person.
- A promise to refund or cancel is an `action_claim`. No tool in this example refunds or cancels anything, so a promise would have nothing behind it. The reply is dropped.
- A refund request is also matched by a code rule before the model is called. A refund above `REFUND_HANDOFF_CENTS`, a cancel request and the sensitive topics (complaint, damaged item, allergy, billing dispute, legal) go to a person or get a fixed text, whatever the model would have said.
- The facts file is short on purpose. The model can only repeat what is in it.

## Why the checks are patterns and what they miss

The checks look for numbers, links, order numbers, promises and copied prompt text. They do not read meaning. A policy invented in plain words, with no amount, link or promise phrase, passes every check. The same is true for an answer that mixes up two facts. [prompt-injection.md](prompt-injection.md#what-this-does-not-stop) lists what is not covered, and [limitations.md](limitations.md) lists what was not tested.

A hard check can also stop a harmless reply. The first live run showed one: a plain "I could not find that order" sentence matched a phrase from the prompt, the check was loosened to 8 words, and the prompt was reworded. Watch the Waiting tab for `A safety check stopped the assistant reply`.

## How the checks are tested

`tests/test_guard.py` tests each check on its own. `tests/test_injection.py` uses a model that has been talked into everything (it echoes its prompt, writes links in plain, full width and zero width forms, promises refunds, invents prices and names another customer's order) and asserts on what reached the messenger. `scripts/live_model_check.py` runs hostile texts against a real model when you set a key. See [test-an-ai-support-bot-without-an-api-key.md](test-an-ai-support-bot-without-an-api-key.md).

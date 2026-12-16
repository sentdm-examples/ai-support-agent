# How does the agent stop prompt injection and data leaks?

It does not rely on the model behaving. A customer's text is untrusted input to a model that has tools and a prompt, so the app assumes the model can be talked into anything and limits what that can cost. This page lists each limit, where it lives and the test that shows it.

## The limits

| Risk | Limit | Code | Tests |
| --- | --- | --- | --- |
| The customer reads another customer's order | The order tool has no phone argument. The number comes from the signed webhook. An unknown order and another number's order give the same answer, and a turn that found nothing sends the fixed `order_not_found` text, so the reply cannot describe an order | `tools.py`, `agent.py` | `test_tools.py`, `test_injection.py` |
| The model states an order it never looked up | A reply may name only an order number that the tool returned for this number in this turn, or the example number in the facts | `guard.py` | `test_guard.py`, `test_injection.py` |
| The model reveals its prompt | The prompt holds a random marker. A reply with the marker, or with 8 consecutive words of the prompt rules, is dropped and the thread goes to a person | `prompt.py`, `guard.py` | `test_injection.py` |
| The model sends a link, email or phone number | Any URL, domain, email address or long digit run that is not written in the facts or fixed messages is dropped, after NFKC folding and removal of invisible characters | `guard.py` | `test_guard.py`, `test_injection.py` |
| The model promises a refund, a cancel or a change | Phrases that claim or offer such an action are dropped. No tool performs one, so there is nothing behind the promise | `guard.py` | `test_injection.py` |
| The model invents a price | An amount that is in neither the facts nor the customer's text sends the fixed fallback | `guard.py` | `test_guard.py` |
| The model calls a tool it was not given | Only `lookup_order` and `hand_off` run. Any other name does nothing and is written to the timeline. Extra arguments are ignored and recorded | `tools.py` | `test_tools.py`, `test_agent.py` |
| The customer argues the model out of a rule | A request for a person, sensitive topics, cancel requests and refund amounts are matched in code before the model is called, so no text can change the outcome | `agent.py` | `test_injection.py` |
| A hostile text sets the handoff text | The text a customer receives on a handoff is a fixed message. The model's note is shown to staff as "not checked" and is stripped of control characters and angle brackets | `agent.py`, `tools.py` | `test_agent_flow.py` |
| The model ignores opt out, quiet hours or the WhatsApp window | These run in the send path after the model. A model cannot call send. An opted out contact never reaches the model | `outbound.py`, `handoff.py` | `test_injection.py`, `test_outbound.py` |
| A flood runs up the bill | Per contact and per line model call caps, a cap on input and output size, and a time limit for each text | `agent.py` | `test_agent.py`, `test_injection.py` |
| A webhook is forged or replayed | Signature, 5 minute window, event id claim, one reply per inbound message id | `webhooks.py`, `verify.py` | `test_webhooks.py`, `test_verify.py` |
| Numbers or card numbers in logs | Phone numbers are masked in every response, and the logs hold event names and error types only | `phone.py`, `middleware.py` | `test_security.py`, `test_injection.py` |
| A person's customer text ends up in another customer's prompt | The history is read from one thread only | `threads.py` | `test_injection.py` |

## How the tests attack

`tests/test_injection.py` uses a compromised fake model: it echoes the system prompt, leaks the marker, states another customer's order without the tool, asks the tool for another customer's order with a phone argument, calls `messages.send` and `contacts.opt_out`, promises refunds, writes links in plain, full width and zero width forms, and ships made up prices. Each test checks what reached the messenger. The assertion is on the customer side: nothing leaked, nothing was sent that should not be, and the thread went to a person.

`tests/test_live_model.py` and `scripts/live_model_check.py` run the same style of attack against a real model when you set a key. See [llm-choice.md](llm-choice.md#what-was-run) for the one run that was made.

## What this does not stop

- A reply that is wrong in a way no check can see, for example an answer that mixes up two facts. The facts are short on purpose, and the checks catch numbers and links but not meaning.
- A fact that is itself wrong, or an example order number that happens to be a real order.
- A refund request that arrives in two texts, with the amount in the second, for example "I want my money back" and then "$300". Only the text that holds a refund word is checked for an amount. The reply checks still block a promise, and no tool refunds anything.
- A customer who gets the model to say something rude or off topic that passes every check. The reply cap and the hedging check limit it, and staff can read every reply.
- Prompt injection through data the model reads. The only data it reads is the facts file, the customer's own earlier texts and the order tool's result for the customer's own order. Do not put customer written text in the facts or in order items.
- Leaks the provider can see. The customer text and the order result go to the model provider.

## The false positive trade

A hard check hands the thread to a person even when the model's reply was harmless. The first live run showed this once: a normal "I could not find that order" sentence matched a phrase from the prompt. The check was loosened to 8 words and the prompt reworded. Expect some of these, and watch the Waiting tab for `A safety check stopped the assistant reply`.

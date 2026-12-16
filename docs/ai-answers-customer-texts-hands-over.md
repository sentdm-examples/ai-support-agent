# How can an AI answer my customers' texts about orders and hand the thread to me when it is unsure?

Run a support agent that answers from a short list of facts and the customer's own orders, and that stops and gives the thread to a person in the cases you choose. This example does that for SMS and WhatsApp, in Python, for a fictional shop (Harbor Coffee Roasters). You can run it on your computer without an account first.

## What the customer sees

- A question about opening hours, shipping or returns gets an answer from the facts in `knowledge/harbor.yaml`.
- A question about an order gets the status of that order, read from the orders you import, for the number that texted. Another number's order gets the same "no order matches" text as an unknown order ([another-customers-order.md](another-customers-order.md)).
- A request for a person, a complaint, a damaged item, an allergy, a billing dispute, a legal matter, a cancel request or a refund above `REFUND_HANDOFF_CENTS` goes to you. The customer gets a fixed notice and the assistant stops answering that thread.
- STOP stops all replies, before any model call.

## What you see

A web console with a Waiting tab, oldest first. Each waiting thread shows the reason (for example "The customer asked for a person" or "The assistant was not sure") and the assistant's note, marked as not checked. You take the thread, reply, and hand it back or close it. See [human-handoff.md](human-handoff.md).

## Try it before you sign up for anything

```bash
git clone https://github.com/sentdm-examples/ai-support-agent.git
cd ai-support-agent
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
python scripts/demo.py
```

The demo uses a stand in for Sent and a rule based stand in for the model, so nothing leaves your computer. It seeds eight fictional threads.

## What you need for a real line

- A Sent account with a number that can receive texts, and the `support_follow_up` template approved for WhatsApp ([going-live.md](going-live.md)).
- A key for a model with tool calling. Anthropic and any OpenAI compatible server are supported ([llm-choice.md](llm-choice.md)). Without a key every text goes to a person.
- Your orders as a file (`orders.example.json` shows the shape). The app does not read a live shop system.

## What to expect

- The assistant knows a short list of facts and an order table. It does not search a large help center.
- The reply checks stop leaks and promises they name. They do not judge whether an answer is right.
- Staff share one console password.
- The customer's text, recent messages and order results go to the model provider you choose.
- No real SMS or WhatsApp message has been sent through this repository yet ([going-live.md](going-live.md#what-has-been-verified)).

Full list: [limitations.md](limitations.md).

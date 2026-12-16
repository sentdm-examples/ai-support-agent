# How does human handoff work in an AI support agent?

A thread moves from the assistant to a person in four ways: the customer asks, a code rule fires, the model says it is unsure, or something goes wrong with the model. Each way has a reason code that the console shows in words and the timeline records.

## When the assistant hands off

| Who decides | Examples | Model called? |
| --- | --- | --- |
| Code, before the model | The customer writes `agent`, `human` or `let me talk to a person`. The text is about a complaint, a damaged item, an allergy, a billing dispute or a legal matter. A refund above `REFUND_HANDOFF_CENTS`. A request to cancel an order | No |
| The model | The facts do not cover the question, the customer is upset, the request needs an action such as a refund. The model calls `hand_off` | Yes |
| A check on the reply | The reply would have leaked the prompt, named an order the tool did not return, added a link or a phone number that is not in the facts, or promised a refund or a cancel | Yes, and the reply is dropped |
| Failure | The model call failed, timed out, has no key, or the model call budget is used up | Attempted |
| Repeated misses | `HANDOFF_AFTER_MISSES` unusable replies in a row | Yes |

The list of reason codes with their console wording is in [features.md](features.md#handoff-triggers).

## What the customer sees

The customer gets one fixed message from the knowledge file, such as "A person from Harbor Coffee Roasters will reply here. Support hours: Monday to Friday, 9am to 5pm Eastern. The automated replies stop until then." The model never writes this text, so a model that was talked into something cannot change what a customer is promised.

After that the assistant sends nothing to the thread, whatever the customer writes. Their messages are stored and shown in the console. STOP, START and HELP still work.

## What staff see

The Waiting tab lists threads oldest first with the reason. A thread page shows the whole chat, the reason, who moved it and the timeline. For each assistant turn the timeline says which model answered, which tools it called (for example `lookup_order HC-1003: found`) and whether the reply checks passed. When the model gave a note on a handoff, it is shown as "not checked", because it is the model's own summary of customer text.

1. Take the thread. It becomes `with_person` and is held by you. A second person gets a 409.
2. Reply in free text. Before the send, code checks the opt out, the WhatsApp window, quiet hours and your send limit. A refusal says why, and a closed WhatsApp window offers the approved follow up template.
3. Hand the thread back to the assistant, or close it with a note. A closed thread reopens to the assistant when the customer writes again, with the miss count reset.

## What the model sees when a thread comes back

When a thread is handed back, the model reads the last 6 text messages of the thread, including the staff member's replies as assistant turns, so it does not repeat what a person already said. `HISTORY_MESSAGES=0` turns that off.

## What was and was not tested

The handoff paths, the fixed notices and the console were tested with a scripted fake model and with the offline stand in. A real model was run once on the model side of this, see [llm-choice.md](llm-choice.md#what-was-run). No real handoff was taken to a handset.

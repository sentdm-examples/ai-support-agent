# How does the WhatsApp 24 hour window work for a support agent?

WhatsApp lets a business send free text only while a customer conversation window is open. The window is 24 hours long and starts when the customer sends a message. An AI support agent that replies at once stays inside it. A person who answers the next morning may not. This app enforces the rule in code for staff replies, and it tells the staff member what to do.

## The rule

Sent's documentation describes two separate rules, and they depend on the channel.

| | Sent's conversation rule | WhatsApp's customer service window |
| --- | --- | --- |
| Applies to | SMS, RCS and sends with the channel left to Sent | Sends pinned to WhatsApp |
| Free text allowed when | The contact has ever replied, or you sent an approved template in the last 7 days | The contact messaged you on WhatsApp in the last 24 hours |
| Whose rule | Sent's | Meta's |

A template does not open Meta's window. Only the customer's message does, and each new message from the customer starts a new 24 hours. Source: [Two-Way Conversations](https://docs.sent.dm/start/guides/two-way-conversations.md) in the Sent docs, read on 2026-12-16.

## What this app does

- It measures the window from the customer's last inbound text. A staff reply after exactly 24 hours is refused.
- A refused reply names the reason (`window_closed`), says when the window closed and offers the approved follow up template. The template can go outside the window. The customer's answer opens a new window.
- The assistant's own replies answer an inbound text, so they are always inside the window. If the window were closed for some reason, the same check would refuse the send.
- SMS has no 24 hour window. Quiet hours and opt outs apply on SMS and RCS. WhatsApp has no quiet hours in this app.
- A contact whose channel is unknown gets both rule sets, because a contact that may be on WhatsApp must not get free text outside the window.
- This app starts a thread only when a customer writes, so Sent's rule for SMS (the contact has replied) is always met. The app does not model the 7 day template rule, because it never sends free text to a contact who has not written first.

| Channel | Free text | Template | Quiet hours |
| --- | --- | --- | --- |
| `whatsapp` | Inside 24 hours of the last customer text | Any time | Do not apply |
| `sms` | Any time | Any time | Apply |
| `rcs` | Any time | Any time | Apply |
| unknown | Needs the open window as well | Any time | Apply |

## Try it

Run `python scripts/demo.py` and open the WhatsApp thread (`+1***0106`, in the With a person tab). The window closed more than a day ago. Free text is refused, the reason shows in the composer and the follow up template button is offered. The code is in `support_agent/windows.py`, and `tests/test_windows.py` covers the boundary cases.

## What was not tested

The rule is enforced against a stand in for Sent. A staff reply into a closed window was not sent through a real WhatsApp number from this repository. Meta can change its rules, and Sent can refuse a send that this app allows, so a send can still fail with `WHATSAPP_TEMPLATE_REQUIRED`. The app records that as a failed delivery with the reason.

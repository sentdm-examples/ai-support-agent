# How do I build STOP opt out and quiet hours for automatic customer texts in code?

Handle them before the model is called, store the opt out per contact, and apply quiet hours in the send path, so nothing the model writes can skip either. In this example a text that is exactly a stop word marks the contact as opted out, the app sends nothing back, and every later send to that contact is refused. Quiet hours hold SMS replies until the morning and do not apply to WhatsApp.

## Opt out words

A text counts only when it is exactly the word, ignoring case, spacing, punctuation and full width letters. `STOP.` counts, and `please stop` or `do not stop` do not. A text of more than 4 words never counts.

| Words | Effect |
| --- | --- |
| `stop`, `cancel`, `unsubscribe`, `quit`, `end` (Sent's own opt out keywords) | The contact is opted out, an `opted_out` event is written, the app sends no reply and every later send is refused |
| `stopall`, `revoke`, `optout`, `stop all`, `opt out`, and `stop` followed by `all`, `please` or `now` (the app's own) | The same. Sent does not know these words, so Sent's consent flag stays as it was |
| `start`, `unstop`, `subscribe` (Sent's own opt in keywords) | The flag is cleared and an `opted_in` event is written |
| `help`, `info` | The help message goes out, also to an opted out contact and during quiet hours |

A plain `yes` does not opt anyone back in, because Sent's keyword list has no such word and an app that cleared the flag would send texts that Sent then refuses. Sent can report consent too, and the app follows it. More in [features.md](features.md#opt-out-words).

## Quiet hours

`QUIET_HOURS` is `HH:MM-HH:MM` in `BUSINESS_TIMEZONE`, `21:00-08:00` by default, or `off`. A start after the end crosses midnight. Free text and templates on SMS, RCS and unknown channels are held during quiet hours, including assistant replies and the handoff notice. A held text is stored with its release time and sent when quiet hours end, after the checks run again. It is dropped when the contact opted out meanwhile, or when a person took the thread. The reply to HELP is never held. Details: [features.md](features.md#quiet-hours).

Quiet hours are read in the shop's time zone for every customer, so a customer in another zone is held by the shop's clock. This and other gaps are in [limitations.md](limitations.md).

## Where it runs

Both are code, not prompt text. The opt out check runs before any model call, so an opted out contact costs no model call. Quiet hours, the WhatsApp window and the send limits run in the send path (`support_agent/outbound.py`) after the model, and the model has no tool that sends. [prompt-injection.md](prompt-injection.md) lists the test that tries to talk the model past each of them.

## What this does not do

This is an example, not legal advice. The rules for consent and sending hours differ by country and by carrier, and I did not check any of them for this page. Check the rules for your countries before you send. WhatsApp has its own 24 hour rule: see [whatsapp-24-hour-window.md](whatsapp-24-hour-window.md).

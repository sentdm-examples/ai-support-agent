# Why do my WhatsApp replies not show up in the inbox?

A WhatsApp text from a customer can reach the Sent account without reaching this app, and the app's replies can seem to vanish from the inbox. The usual cause is that the WhatsApp number belongs to a child sender profile and not to the organization. This page says how to see that and how to fix it.

## What happens

An organization in Sent can own several sender profiles. A profile can own the WhatsApp number. Sent records a WhatsApp message inside the profile that owns the number. Two things follow:

- A read at organization level does not list that profile's inbound messages. `GET /v3/conversations` without a profile header misses them. The same read with the header `x-profile-id` set to the profile lists them.
- Sent delivers the profile's events (`message.received` and the delivery receipts) to an organization webhook only when the webhook is inheritable. A webhook that is not inheritable never sees them, so the app never gets the text.

On 2026-12-21 the test handset's WhatsApp text did not appear in an organization level read, after three attempts. On 2026-12-22 the cause was found: the account's WhatsApp number belongs to a child profile, and the inbound messages were in that profile.

## How to fix it

1. Register the webhook as inheritable:

   ```bash
   python -m support_agent.cli webhook register https://your-address.example.com --inheritable
   ```

   If the webhook already exists, the same command turns the setting on and keeps the signing secret.
2. Run `python -m support_agent.cli doctor`. It warns when the account has more than one sender profile and no webhook is inheritable. The Readiness page of the console shows the same warning.
3. Read a conversation of the profile with the header, for example `x-profile-id: <profile id>`, when you check the Sent dashboard or the API by hand.

## How the app picks the profile

Every `message.received` event carries `payload.account_id`, the profile that received the text. The app stores it on the thread. When it answers, it sends the reply with `x-profile-id` set to that thread's profile, so the reply goes out as the profile that owns the number and opens the 24 hour window there. A reply sent as the organization would fail with `WHATSAPP_TEMPLATE_REQUIRED`. When the thread's account id is the organization's own, no profile header is sent. [whatsapp-24-hour-window.md](whatsapp-24-hour-window.md) explains the window.

## What was run

On 2026-12-22, in a guided Playwright run in a Chrome window with the real Sent test account, one real handset and the real model, with the webhook registered inheritable: a WhatsApp text from the handset reached the app through a signed webhook (`message.received`, channel `whatsapp`, valid signature, `payload.account_id` the profile). The app stored it on WhatsApp, the model replied from the facts file, the reply went out as the profile, delivery receipts (`message.routed`, `queued`, `sent`, `delivered`) arrived, and the handset showed the reply in WhatsApp. See [testing-record.md](testing-record.md).

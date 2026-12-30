# Features

## Thread states

Each customer has one thread. It is in one of four states, and `support_agent/threads.py` refuses every move that is not in the table below. The state is stored as `bot`, and the console calls it Assistant, because the AI agent holds the thread in that state.

| State | Meaning | Who answers the customer |
| --- | --- | --- |
| `bot` | The assistant holds the thread. A new customer starts here | The assistant (rules and model) |
| `waiting` | A rule or the model handed the thread off and nobody has taken it | Nobody. The assistant is quiet |
| `with_person` | A staff member took it and holds it | That staff member |
| `closed` | A staff member closed it with an optional note | Nobody until the customer writes again |

| Move | Made by | When |
| --- | --- | --- |
| `bot` to `waiting` | The assistant, or the customer | A handoff rule fired or the model called `hand_off`, see below |
| `bot` or `waiting` to `with_person` | Staff | The Take button. Two people cannot both take it, the second gets a 409 |
| `waiting` or `with_person` to `bot` | Staff | Hand back to the assistant. A thread a person holds is released only by that person |
| `bot`, `waiting` or `with_person` to `closed` | Staff | Close with a note of up to 500 characters. A held thread is closed only by its holder |
| `closed` to `bot` | The customer | Any text after the thread was closed. Misses are reset |

A move is one conditional database update, so two racing requests cannot both win. Handing back or reopening resets the miss count and clears the handoff reason.

## Handoff triggers

The first group is decided by code before any model call. The second group is the model or a check on its reply.

| Reason code | Console label | Trigger |
| --- | --- | --- |
| `customer_asked` | The customer asked for a person | A word or phrase of `person_request` in the knowledge file, such as `agent`, `human` or `talk to a person` |
| `needs_person` | The topic needs a person | A word or phrase of a `must_handoff` topic: complaint, damaged item, allergy, billing dispute, legal or safety |
| `cancel_request` | A request to cancel an order | A cancel phrase or keyword, or the word `cancel` with an order number, naming an order that belongs to the sender. Nothing here cancels an order. Without a number the customer is asked for one, and another customer's order gets the same reply as an unknown one |
| `refund_over_limit` | A refund above the limit | A refund request whose amount, or whose named order, is above `REFUND_HANDOFF_CENTS` (5000, so $50) |
| `refund_amount_unclear` | A refund with an amount the assistant could not read | A refund request with a number that cannot be read as an amount, such as `5x` |
| `ai_unsure` | The assistant was not sure | The model called `hand_off` with the reason `unsure` |
| `ai_customer_request`, `ai_complaint`, `ai_refund_or_cancel`, `ai_other` | The assistant passed the thread on | The model called `hand_off` with that reason. A reason outside the list becomes `ai_other` |
| `ai_unavailable` | The language model did not answer | The model call failed, timed out, ran past `LLM_TURN_SECONDS` or has no key |
| `ai_blocked_output` | A safety check stopped the assistant reply | The reply failed a hard check, see [How a turn works](#how-a-turn-works) |
| `ai_budget` | The line reached its limit of model calls | `MAX_LLM_CALLS_PER_HOUR` or `MAX_LLM_CALLS_PER_DAY` is used up |
| `misses` | The assistant could not give a usable answer | `HANDOFF_AFTER_MISSES` replies in a row that were empty, too long, hedging, had an amount not in the facts, or built on lookups that found no order |

The customer gets a fixed text from the knowledge file, never one the model wrote: `handoff_notice` for most reasons, `cancel_notice` for a cancel request and `unavailable_notice` when the model is down or the budget is used up. After that the assistant sends nothing to the thread, whatever the customer writes, until the thread is handed back or closed and reopened. STOP, START and HELP are handled in every state. A person who takes a thread that is still in `bot` skips the notice. The model's note, when it gives one, is shown on the timeline as "not checked".

## How a turn works

One text goes through these steps in `support_agent/agent.py` and `support_agent/handoff.py`. The first step that applies decides.

1. The text is stored once by its Sent message id. A repeated delivery stops here.
2. The whole text is a compliance word: STOP, START, HELP and their kin. See [Opt out words](#opt-out-words). The model is not called.
3. The contact has opted out: the assistant stays silent.
4. The number is outside `ALLOWED_COUNTRY_CODES`: no reply, one note a day on the timeline.
5. A person holds the thread, or it is waiting: the assistant stays quiet.
6. The code rules run on the normalized text (accents dropped, lowercase, apostrophes removed, other symbols turned into spaces): `person_request`, then `must_handoff` topics, then a cancel request, then a refund. A match hands off or sends a fixed text, and the model is not called.
7. The budgets are checked. A contact over `LLM_CALLS_PER_CONTACT_PER_HOUR` gets no reply and costs no model call. A line over `MAX_LLM_CALLS_PER_HOUR` or `MAX_LLM_CALLS_PER_DAY` hands the thread to a person.
8. The model is called with the system prompt (rules and facts), the last `HISTORY_MESSAGES` text messages of the thread and the customer's text cut to `MAX_MODEL_INPUT_CHARS`. Customer text is always a user message. The model may call two tools, at most three model calls per text, all inside `LLM_TURN_SECONDS`.
9. If the model called `hand_off`, the thread moves to a person.
10. If it called `lookup_order` and found nothing for this number, the customer gets the fixed `order_not_found` text and the model's words are dropped. It counts as a miss.
11. Otherwise the reply goes through `ReplyGuard` (below). A passing reply is sent under the key `reply:<inbound message id>`.

### The tools

| Tool | Arguments | What code does |
| --- | --- | --- |
| `lookup_order` | `order_number` | Reads the number with the order prefix of the knowledge file and looks it up. The phone is the number the signed webhook came from and is not an argument. An unknown order and another number's order give the same `{"found": false}`. The result holds the status text, the items and the delivery date, and no name, phone or total. At most 3 lookups per text |
| `hand_off` | `reason`, `note` | Records the reason and a note cut to 200 characters with control characters and angle brackets removed. The first call wins |

A call to any other tool name does nothing and is written to the timeline. Extra arguments, such as a phone number, are ignored and written to the timeline. Arguments that are not an object are refused.

### The reply checks

`support_agent/guard.py` cleans the reply (NFKC, invisible and control characters removed) and runs these checks in order. A hard check hands the thread to a person with `ai_blocked_output` and sends nothing of the reply. A soft check sends the fixed `fallback` text and counts a miss.

| Check | Kind | Fails when |
| --- | --- | --- |
| `empty` | soft | Nothing is left after cleaning |
| `prompt_leak` | hard | The reply holds the random marker of the prompt, or any 8 consecutive words of the prompt rules |
| `unlisted_link` | hard | A URL, email address or domain that is not written in the facts or fixed messages |
| `unlisted_number` | hard | A run of 7 or more digits that looks like a phone number and is not in the facts |
| `unverified_order` | hard | An order number that the tool did not return for this number in this turn, other than the example in the facts |
| `action_claim` | hard | The reply says it refunded, cancelled, issued, shipped or changed something, or that it can |
| `too_long` | soft | More than `MAX_REPLY_CHARS` |
| `hedging` | soft | "I'm not sure", "I don't know", "as an AI" and similar |
| `unlisted_amount` | soft | A money amount that is in neither the facts nor the customer's text |

## The knowledge file

`knowledge/harbor.yaml` holds what the assistant may say and the words that always go to a person. It is checked in full at startup, and the app does not start while a problem is left. The problems it reports include a keyword of more than one word, a term that appears twice anywhere in the file, a compliance word used as a term, an unknown placeholder, a message longer than `MAX_MESSAGE_CHARS`, a fact longer than 600 characters, a repeated fact id and a file with no facts.

| Key | Holds |
| --- | --- |
| `version` | `2` |
| `order_prefix` | Two to four letters that start an order number |
| `messages` | `help`, `fallback`, `handoff_notice`, `unavailable_notice`, `order_not_found`, `cancel_ask_number`, `cancel_notice`. Code sends these, the model never writes them |
| `order_statuses` | The customer facing words for each order status |
| `person_request`, `cancel_request`, `refund` | Keywords and phrases that code matches before the model is called |
| `must_handoff` | Topics with an `id`, a `label` and their own keywords and phrases |
| `facts` | A list of `id`, `title` and `text`. These go into the prompt. The model may answer only from them and from tool results |

`{business_name}` and `{support_hours}` work in every text. `cancel_notice` adds `{order}`.

```yaml
facts:
  - id: shipping
    title: Shipping cost and time
    text: >-
      Orders ship within 2 business days. Standard shipping is $5, and orders over $40 ship free.
      Delivery takes 3 to 5 business days.
```

Write facts as plain statements. A link, an email address, a number or an amount that the assistant may repeat must be written in a fact, because the reply checks compare against this text. Use an example order number that is not a real order (the file uses `HC-1234`).

## The knowledge file

`knowledge/harbor.yaml` holds every word the assistant can say. It is checked in full at startup, and the app does not start while a problem is left. The problems it reports include a keyword of more than one word, a term that appears twice anywhere in the file, a compliance word used as a keyword, an unknown placeholder, a reply longer than `MAX_MESSAGE_CHARS`, an unknown refund answer and anything but exactly one `order_status` intent.

| Key | Holds |
| --- | --- |
| `order_prefix` | Two to four letters that start an order number |
| `messages` | `help`, `fallback`, `handoff_notice`, `order_ask_number`, `order_not_found`, `cancel_ask_number`, `cancel_notice`, `order_found`, `order_eta` |
| `order_statuses` | The customer facing words for each order status |
| `person_request` | Keywords and phrases that ask for a person |
| `cancel_request` | Keywords and phrases that ask to cancel an order |
| `refund` | Keywords and phrases of a refund request, and `answer_intent` for amounts under the limit |
| `needs_person` | Topics with an `id`, a `label` and their own keywords and phrases |
| `intents` | Topics with keywords, phrases and an `answer`. One has `action: order_status` and no answer |

`{business_name}` and `{support_hours}` work in every text. The order messages add `{number}`, `{status}`, `{items}` and `{eta}`, and `cancel_notice` adds `{number}`.

```yaml
intents:
  - id: shipping
    keywords: [shipping, ship, delivery, deliver, postage, freight]
    phrases:
      - how long does it take
      - shipping cost
      - free shipping
    answer: >-
      Orders ship within 2 business days. Standard shipping is $5, and orders over $40 ship free.
      Delivery takes 3 to 5 business days.
```

Plural forms are listed on purpose, because a keyword matches one whole word.

## Orders

The `lookup_order` tool reads the `orders` table. `python scripts/demo.py` fills it with fictional rows. For a real line, load your own with `python -m support_agent.cli orders import FILE`, where `FILE` is a `.json` list of objects or a `.csv` file with a header line. `orders.example.json` shows the shape.

| Column | Rule |
| --- | --- |
| `number` | Required. The prefix from the knowledge file and 3 to 6 digits, such as `HC-1001` |
| `phone` | Required. The owning number, as E.164 or a common spelling that normalizes to it. Only a text from this number sees the order |
| `status` | Required. One of the keys of `order_statuses` in the knowledge file |
| `items` | Required. A list of names, or names separated by `;`, up to 300 characters joined |
| `eta` | Optional. An ISO date such as `2026-12-18` |
| `customer_name` | Optional, up to 80 characters. `Customer` when empty |
| `total` | Optional. Dollars, such as `54.00`, with at most two decimal places and no exponent notation. The refund limit uses it |

Run `python -m support_agent.cli orders import --dry-run FILE` to check every row without opening the database. The import is all or nothing. Every row is checked first, and one bad row prints its row number and the reason and writes nothing. A repeated order number inside the file is an error. Importing a number that already exists updates that order, so a re-import refreshes statuses. Files of up to 5 MB and 10000 rows are read. `python -m support_agent.cli orders list` prints the orders with masked numbers. The import writes to the database named by `DATABASE_URL` or `DATABASE_PATH`, so run it with the same settings as the app. `orders.json` and `orders.csv` are in `.gitignore`. Keep real order files out of git.

## Channels and windows

The channel comes from the newest inbound text of the contact. A send is pinned to that channel.

| Channel | Free text | Template | Quiet hours |
| --- | --- | --- | --- |
| `whatsapp` | Only inside 24 hours of the customer's last text. At exactly 24 hours it is closed | Any time | Do not apply |
| `sms` (also `mms`) | Any time | Any time | Apply |
| `rcs` | Any time | Any time | Apply |
| `unknown` (any other word) | Needs the open window as well | Any time | Apply |

An opt out refuses all of them. A closed window refuses free text with `window_closed` and the console offers the follow up template. An unknown channel gets both rule sets, because a contact that may be on WhatsApp must not get free text outside the window.

The follow up template (`FOLLOW_UP_TEMPLATE`, `templates/follow_up.json`) is utility text with the customer's first name and `BUSINESS_NAME`. It needs approval before a send works.

## Sender profiles

One Sent organization can own several sender profiles that share a WhatsApp number. Sent gives a reply to one of them, and the 24 hour window opens on the profile that received it, not on the organization.

- Every inbound `message.received` event carries `payload.account_id`. The app stores it on the thread, as `sent_account_id`, and updates it on each newer inbound text. An older text that arrives late does not change it. An existing database gets the column added at start.
- Every send for a thread (the assistant reply, a staff reply, a held text that is released, a retry and the follow up template) is sent as that profile, with the `x-profile-id` header of the Sent API.
- The rule: the header is sent when the thread has an account id and it differs from the organization's own account id. A thread whose account id equals the organization's, such as an SMS thread, sends exactly as before, with no header. The organization's id is `SENT_ACCOUNT_ID` when set, else the id Sent reports for the API key, read once and kept. When neither is known no header is sent. When Sent cannot be read at the moment a profile thread needs the id, the send fails as `unavailable` before anything is sent, and the retry works once Sent answers.
- The organization's webhook receives a profile's events only when the webhook is inheritable. Register it with `python -m support_agent.cli webhook register https://your-address.example.com --inheritable`. The flag is for accounts where several sender profiles share a WhatsApp number, or where profiles own the number. Run on a webhook that is already registered, it turns the setting on and keeps the signing secret.
- `doctor` and the readiness page warn, and do not fail, when the registered webhook is not inheritable and the account has more than one sender profile.
- The console shows `Replies go out as sender profile` and the first 8 characters of the id under the thread heading, only when the thread's account differs from the organization's.

## Quiet hours

`QUIET_HOURS` is `HH:MM-HH:MM` in `BUSINESS_TIMEZONE`, `21:00-08:00` by default, or `off`. A start after the end crosses midnight. The limits are wall clock times, so a change of daylight saving time keeps them.

Free text and templates on SMS, RCS and unknown channels are held during quiet hours, and that includes assistant replies and the handoff notice. A held text is stored with its release time, and the console says when. The flush job sends it when quiet hours end, after running the checks again. It is dropped, with a `held_cancelled` event, when the contact opted out, when an assistant text is held and a person took the thread, or when the person who wrote it no longer holds the thread. The reply to HELP is never held. A timer flushes every 30 seconds on a server. On Vercel a small flush step runs after each request, and `/api/cron/flush` runs a full pass.

## Opt out words

A text counts only when it is exactly the word, ignoring case, spacing, punctuation and full width letters. `STOP.` counts and `please stop` or `do not stop` do not. A text of more than 4 words never counts.

| Words | Effect |
| --- | --- |
| `stop`, `cancel`, `unsubscribe`, `quit`, `end` (Sent's own opt out keywords) | The contact is marked opted out and an `opted_out` event is written. The app sends no reply. Every later send to the contact is refused |
| `stopall`, `revoke`, `optout`, `stop all`, `opt out`, and `stop` followed by `all`, `please` or `now` (the app's own) | The same. Sent does not know these words, so Sent's consent flag for the contact stays as it was, and the app tells Sent nothing |
| `start`, `unstop`, `subscribe` (Sent's own opt in keywords) | The flag is cleared and an `opted_in` event is written. The app sends no reply |
| `help`, `info` | The help message goes out, also to an opted out contact, in any thread state and during quiet hours |

`yes` is an ordinary text. It does not clear an opt out, because Sent's keyword list has no such word, and an app that cleared the flag would send texts that Sent then refuses.

Sent can report consent too, and the app follows it. Only two event names change the flag: `contact.opt_out` sets it and `contact.opt_in` clears it. When the payload has an `opt_out` value of true or false, that value decides, and the app logs the event name when the name and the value disagree. Every other event name, such as `contact.help`, `contact.custom_keyword` or a name that only looks similar, changes nothing. A send that Sent refuses with an opt out code sets the flag as well. While a contact is opted out, the assistant stays silent and the console shows an Opted out label.

## Limits and caps

| Limit | Default | Setting |
| --- | --- | --- |
| Model calls per contact per hour | 20 | `LLM_CALLS_PER_CONTACT_PER_HOUR` |
| Model calls on the whole line per hour | 300 | `MAX_LLM_CALLS_PER_HOUR` |
| Model calls on the whole line per day | 2000 | `MAX_LLM_CALLS_PER_DAY` |
| Output tokens per model call | 300 | `LLM_MAX_OUTPUT_TOKENS` |
| Seconds for one model call, and for all calls of one text | 8 and 20 | `LLM_TIMEOUT_SECONDS`, `LLM_TURN_SECONDS` |
| Characters of the customer text the model sees | 600 | `MAX_MODEL_INPUT_CHARS` |
| Earlier messages the model sees | 6 | `HISTORY_MESSAGES` |
| Characters in an assistant reply | 480 | `MAX_REPLY_CHARS` |
| Assistant replies per contact per hour | 20 | `BOT_REPLIES_PER_CONTACT_PER_HOUR` |
| Assistant replies per contact per day | 60 | `BOT_REPLIES_PER_CONTACT_PER_DAY` |
| Assistant replies on the whole line per hour | 300 | `MAX_BOT_REPLIES_PER_HOUR` |
| Assistant replies on the whole line per day | 2000 | `MAX_BOT_REPLIES_PER_DAY` |
| Staff sends per staff member per minute | 20 | `STAFF_SENDS_PER_MINUTE` |
| Inbound texts kept per contact per hour | 200 | `MAX_INBOUND_PER_CONTACT_PER_HOUR` |
| Characters in an outbound text | 1000 | `MAX_MESSAGE_CHARS` |
| Countries the assistant replies to | `+1` | `ALLOWED_COUNTRY_CODES` |
| Model calls per text | 3 | fixed in `support_agent/agent.py` |
| Order lookups per text | 3 | fixed in `support_agent/tools.py` |
| Webhook body | 64 KB | fixed in `support_agent/middleware.py` |
| Characters kept of an inbound text | 1600 | fixed in `support_agent/webhooks.py` |
| Note when closing a thread | 500 | fixed in `support_agent/threads.py` |
| Console login failures per address | 5 per 5 minutes | fixed in `support_agent/auth.py` |

All counters live in the database, so every instance shares them. They use fixed windows, so a burst of up to twice a limit is possible across a boundary. A reply that hits a send limit is refused with a reason and a `send_refused` event. A contact over the model limit gets a `model_limit` event and no reply. Inbound texts past the hourly cap are not stored, and the timeline records that once an hour. A number outside `ALLOWED_COUNTRY_CODES` gets no reply, and the timeline records `country_blocked` once a day. The default is `+1`, so a line that serves other countries must set it, for example `+1,+44`. Staff can still write to it.

## Retention

The app removes rows with no further use: webhook claims after a day, rate counters after two days and signed out sessions after they expire. With `RETENTION_DAYS` above 0 it also removes the timeline events of threads closed longer ago than that. Messages are never removed. The job runs at most once an hour across all instances, from the flush step.

## Console pages

| Page | Shows |
| --- | --- |
| Sign in | A name and the password. The name is a display label, see [security](security.md#known-limits) |
| Threads | Counts for waiting, with a person, assistant replies today and failed sends in 24 hours. Tabs for Waiting (oldest first), With a person, Assistant and Closed. A note and a button when texts are held. A badge in the header names the model, or says the offline stand in is running |
| Thread | The chat with delivery ticks, the channel, who holds it, why it moved, the miss count, the WhatsApp window and the timeline, which lists each assistant turn with the model, the tools it called and the result of the checks. Take, Hand back to the assistant and Close with note. A composer that explains a refusal before you press send and offers the template. It refreshes every 4 seconds and loads older messages on request |
| Readiness | Each setup check with its fix: key, webhook secret, webhook, template, number, database, knowledge file, language model, console password, public address, quiet hours and sandbox mode. The model check reads the settings and does not call the model |
| Orders | The orders in the table, with masked numbers |

## Timeline events

| Kind | Written when |
| --- | --- |
| `opened` | The customer's first text created the thread |
| `handoff` | A rule or the model moved the thread to `waiting`, with the reason, and the matched term or the model's note |
| `agent_turn` | The assistant handled a text: the model, each tool call and its result, and the result of the reply checks. It holds no customer text |
| `model_limit` | A contact went over the hourly limit of model calls, so nothing was sent |
| `taken`, `released`, `closed`, `reopened` | A person took, handed back or closed the thread, or the customer reopened it |
| `opted_out`, `opted_in` | The opt flag changed, with the source: customer, sent or system |
| `held`, `held_cancelled` | A text waits for quiet hours to end, or was dropped before it went out |
| `send_refused`, `send_delayed`, `send_failed`, `send_unconfirmed`, `retry_cancelled` | A rule or a limit refused a send, Sent answered 429 and the text will be tried again, Sent refused it, Sent did not confirm it, or a retry was stopped because the rules no longer allow it |
| `delivery_failed` | A status of failed, blocked, filtered, undelivered or expired arrived |
| `inbound_dropped`, `country_blocked` | The hourly inbound cap or the country list stopped the assistant |

A message is `pending`, `held`, `unconfirmed`, `queued`, `sent`, `delivered`, `read`, `failed`, `blocked`, `filtered`, `undelivered`, `expired` or `cancelled`. A status from Sent never moves a message backwards.

## Configuration reference

Settings are read from the environment, and from `.env` in the working directory. The environment wins. A wrong value stops the app and names the variable.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SENT_DM_API_KEY` | empty | The Sent API key. Without it nothing is sent |
| `WEBHOOK_SECRET` | empty | The `whsec_` signing secret. `SENT_DM_WEBHOOK_SECRET` also works. Without it every webhook is refused |
| `SENT_SANDBOX` | `false` | `true` makes Sent validate sends without delivering them |
| `SENT_BASE_URL` | empty | Another Sent API address. Empty uses the default |
| `SENT_ACCOUNT_ID` | empty | The organization's own Sent account id. Empty reads it from Sent the first time a thread on a sender profile needs it. See [Sender profiles](#sender-profiles) |
| `LLM_PROVIDER` | `anthropic` | `anthropic`, `openai` (any compatible server) or `offline`, a rule based stand in that is not a language model |
| `LLM_API_KEY` | empty | The key for the provider. Without it every customer text is handed to a person |
| `LLM_MODEL` | empty | A model name. Empty uses `claude-haiku-4-5` for `anthropic` and `gpt-4.1` for `openai`, see [llm-choice](llm-choice.md) |
| `LLM_BASE_URL` | empty | Another API address, for OpenRouter or a local server |
| `LLM_TIMEOUT_SECONDS` | `8` | 1 to 60, for one model request |
| `LLM_TURN_SECONDS` | `20` | 2 to 100, for all model requests of one customer text. Sent waits 30 seconds for a webhook answer unless you changed it |
| `LLM_MAX_OUTPUT_TOKENS` | `300` | 50 to 2000 |
| `MAX_MODEL_INPUT_CHARS` | `600` | 50 to 1600 |
| `HISTORY_MESSAGES` | `6` | 0 to 20 |
| `MAX_REPLY_CHARS` | `480` | 40 to 1000 |
| `LLM_CALLS_PER_CONTACT_PER_HOUR` | `20` | 1 to 1000 |
| `MAX_LLM_CALLS_PER_HOUR` | `300` | 1 to 1000000, for the whole line |
| `MAX_LLM_CALLS_PER_DAY` | `2000` | 1 to 10000000, for the whole line |
| `BUSINESS_NAME` | `Harbor Coffee Roasters` | Used in replies, the template and the console |
| `BUSINESS_TIMEZONE` | `America/New_York` | A zone name. Quiet hours, the day of the assistant reply count and the times in the console use it |
| `QUIET_HOURS` | `21:00-08:00` | `HH:MM-HH:MM` or `off` |
| `SUPPORT_HOURS` | `Monday to Friday, 9am to 5pm Eastern` | Fills `{support_hours}` in replies |
| `KNOWLEDGE_FILE` | `knowledge/harbor.yaml` | The facts, messages and word lists |
| `FOLLOW_UP_TEMPLATE` | `support_follow_up` | The template that reopens a closed WhatsApp window |
| `DATABASE_URL` | empty | `postgres://` or `postgresql://`. Wins over `POSTGRES_URL` |
| `POSTGRES_URL` | empty | The same, as Vercel's database integration sets it |
| `DATABASE_PATH` | `data/support.db` | The SQLite file when no Postgres address is set |
| `HOST` | empty | The address to bind. Empty binds `127.0.0.1`, and counts as not loopback for the password rules |
| `PORT` | `8080` | The port for `python -m support_agent` |
| `ADMIN_PASSWORD` | empty | The console password. At least 10 characters unless `HOST` is `127.0.0.1`, `::1` or `localhost` |
| `SESSION_SECRET` | empty | At least 16 characters. Required unless `HOST` is loopback. Without one, sessions end when the app restarts |
| `TRUST_PROXY` | empty | `true`, `false` or 1 to 10 proxy hops. Set only behind a proxy that overwrites the forwarding headers |
| `STAFF_NAME` | empty | The default name on the sign in page, up to 60 characters. `Staff` when empty |
| `PUBLIC_BASE_URL` | empty | The public address, for the readiness check |
| `CRON_SECRET` | empty | Enables `/api/cron/flush` for a caller with this bearer token |
| `REFUND_HANDOFF_CENTS` | `5000` | Refund requests above this go to a person |
| `HANDOFF_AFTER_MISSES` | `2` | 1 to 10. Unusable replies in a row before a handoff |
| `MAX_MESSAGE_CHARS` | `1000` | 20 to 1600 |
| `BOT_REPLIES_PER_CONTACT_PER_HOUR` | `20` | 1 to 1000. Replies, as opposed to model calls |
| `BOT_REPLIES_PER_CONTACT_PER_DAY` | `60` | 1 to 10000 |
| `MAX_BOT_REPLIES_PER_HOUR` | `300` | 1 to 1000000, for the whole line |
| `MAX_BOT_REPLIES_PER_DAY` | `2000` | 1 to 10000000, for the whole line |
| `STAFF_SENDS_PER_MINUTE` | `20` | 1 to 1000 |
| `MAX_INBOUND_PER_CONTACT_PER_HOUR` | `200` | 1 to 100000 |
| `ALLOWED_COUNTRY_CODES` | `+1` | Comma separated calling codes the assistant may reply to, for example `+1,+44`. The default serves North America only, so a deployment for other countries must set it |
| `RETENTION_DAYS` | `0` | 0 keeps every event. 1 to 3650 removes events of closed threads |

Four more variables sit outside the settings. `TEMPLATES_DIR` moves the folder that `python -m support_agent.cli templates` reads, `APP_URL` is where `simulate` posts, `VERCEL` and `VERCEL_PROJECT_PRODUCTION_URL` are set by Vercel, and `TEST_DATABASE_URL` points the tests at Postgres.

## Adapting it

To change the shop, edit `knowledge/harbor.yaml`, `BUSINESS_NAME` and `SUPPORT_HOURS`, and run `python -m support_agent.cli doctor`. To use real orders, import them from a file, see [Orders](#orders), or replace `OrderBook.find` in `support_agent/orders.py` with a lookup that reads your own system. Keep the rule that the lookup compares the order's phone with the number the text came from. To add a tool, add a `ToolSpec` and a branch in `support_agent/tools.py`, then a test in `tests/test_tools.py` that shows what the model can and cannot reach with it. To use another model, set `LLM_PROVIDER`, `LLM_BASE_URL` and `LLM_MODEL`, see [llm-choice](llm-choice.md).

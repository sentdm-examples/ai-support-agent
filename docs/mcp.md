# How do I use the Sent MCP server with this support agent?

The Sent MCP server lets an AI client such as Claude Code, Cursor or VS Code read your Sent account and call Sent tools. This repository uses it on the staff side: a person, or an agent that helps a person, reads what happened in a conversation before answering a thread the assistant handed over. The support agent itself does not call the MCP server. It calls the Sent REST API through the SDK, and its own two tools are described in [features.md](features.md#the-tools).

## What the server offers

The server is at `https://mcp.sent.dm/mcp` and speaks MCP over HTTP. The documentation page lists 36 tools, and the live server returned 37 on 2026-12-16 (the live list has `onboarding.business.lookup`, and names the WhatsApp link tool `channels.whatsapp.signup_link` where the page says `channels.whatsapp.embedded_signup_link`). The tool names below were read from `tools/list` on the live server, not copied from the page.

| Group | Tools |
| --- | --- |
| Messaging | `messages.send`, `messages.get`, `messages.activities.list`, `conversations.get` |
| Contacts | `contacts.list`, `contacts.get`, `contacts.create_many`, `contacts.delete`, `contacts.opt_out`, `contacts.message_summary` |
| Templates | `templates.create`, `templates.list`, `templates.get`, `templates.get_by_name`, `templates.delete` |
| Numbers and webhooks | `numbers.list`, `numbers.lookup`, `webhooks.list` |
| Analytics | `dashboard.messages_sent`, `dashboard.deliverability`, `dashboard.contacts` |
| Account | `account.get`, `balance.get` |
| Onboarding | `onboarding.status`, `onboarding.business.lookup`, `onboarding.business.submit`, `onboarding.payment_method.link`, `onboarding.auto_charge.set` |
| Sender profiles | `sender_profiles.list`, `sender_profiles.get`, `sender_profiles.create`, `sender_profiles.update`, `sender_profiles.delete` |
| Other | `channels.whatsapp.signup_link`, `compliance.requirements`, `compliance.setup_plan`, `feedback.send` |

Facts worth knowing, from the Sent documentation and the tool descriptions:

- `messages.send` sends templates. Its description says free text is available only to agent runs once the contact has replied, so a client with an API key sends a template that already exists on the account. This app sends free text through the REST API instead.
- `conversations.get` reads the thread with a contact, newest first, including messages your team sent. Claude's hosted connector does not list it, nor `contacts.opt_out`. Claude Code and other MCP clients keep every tool.
- `contacts.opt_out` records an opt out, the same as the contact replying STOP. It cannot opt a contact back in.
- The server documents OAuth 2.1 with dynamic client registration. It also accepted the account's API key as a bearer token in a read only check on 2026-12-16, which is what a script needs. Treat that as observed behavior, and check the Sent docs before you depend on it.

## Connect an editor

Follow the Sent page [Sent MCP Server](https://docs.sent.dm/start/llm-docs/mcp-server.md). For Claude Code:

```bash
claude mcp add --transport http sent https://mcp.sent.dm/mcp
```

Then ask, after a thread was handed over: "Read the conversation with +14155550142 and the delivery status of the last three messages, and tell me what the customer still needs." The client picks `contacts.list`, `conversations.get` and `messages.activities.list`.

## The example client

`mcp-example/` is a small TypeScript client with the official MCP SDK. It connects with the API key as a bearer token and calls only the read only tools in a list that it enforces itself.

```bash
cd mcp-example
npm install
npm test                      # builds, then runs the tests against a local fake MCP server
export SENT_DM_API_KEY=...
npm run tools                 # lists the server's tools and marks the 11 this client may call
npm run triage -- +14155550142   # reads one conversation, with phone numbers masked
```

| File | Does |
| --- | --- |
| `src/sent-mcp.ts` | Connects, lists tools, and calls a tool only when it is on the read only list. `messages.send`, `contacts.opt_out`, `contacts.delete` and every other tool are refused before a request is made |
| `src/triage.ts` | `contacts.list` by phone, `contacts.message_summary`, `conversations.get`. Masks the number and any number in a message |
| `src/cli.ts` | The `tools` and `triage` commands |
| `test/triage.test.ts` | Runs against a local MCP server that records every call and header |

The read only list is: `contacts.list`, `contacts.get`, `contacts.message_summary`, `conversations.get`, `messages.get`, `messages.activities.list`, `templates.list`, `templates.get_by_name`, `numbers.list`, `webhooks.list` and `dashboard.deliverability`.

## What was run

- `npm test` in `mcp-example/`: 11 tests pass against a local fake server. They check the bearer header, the three calls, the exact match on the number, masking, the refusal of tools that can write and error handling.
- On 2026-12-16, `npm run tools` listed the live server's 37 tools with the account's API key, and `npm run triage` read one existing contact of that account (a fictional sample contact). Both are read only. Nothing was sent, created or changed.

## What was not run

- The OAuth flow that an editor starts. The example uses the API key.
- Any write tool, and the Claude connector.
- Using the MCP server from inside the support agent. This is a design choice. An agent that can call `messages.send` or `contacts.opt_out` would be one more place where a talked into model could act, so the support agent keeps its tools to two and sends through its own checked path.

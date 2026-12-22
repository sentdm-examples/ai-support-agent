# Documentation index for the AI support agent on SMS and WhatsApp

Each page answers one question. The first lines of a page give the answer. The project README is [../README.md](../README.md).

## Build and understand it

| Question | Page |
| --- | --- |
| How does the AI support agent work, from webhook to reply? | [architecture.md](architecture.md) |
| What are all the states, handoff reasons, limits and settings? | [features.md](features.md) |
| Where is each file? | [project-layout.md](project-layout.md) |
| What are the common questions, in short? | [faq.md](faq.md) |

## Safety and guardrails

| Question | Page |
| --- | --- |
| How do I stop an AI support bot from showing one customer another customer's order? | [another-customers-order.md](another-customers-order.md) |
| How does the agent stop prompt injection and data leaks? | [prompt-injection.md](prompt-injection.md) |
| How do I check an AI reply before it is sent to a customer? | [check-an-ai-reply-before-it-is-sent.md](check-an-ai-reply-before-it-is-sent.md) |
| What is the threat model? | [security.md](security.md) |

## Handoff and channels

| Question | Page |
| --- | --- |
| How does human handoff work in an AI support agent? | [human-handoff.md](human-handoff.md) |
| How does the WhatsApp 24 hour window work for a support agent? | [whatsapp-24-hour-window.md](whatsapp-24-hour-window.md) |
| Why do my WhatsApp replies not show up in the inbox? | [why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md](why-do-my-whatsapp-replies-not-show-up-in-the-inbox.md) |
| How do I build STOP opt out and quiet hours for automatic customer texts in code? | [stop-words-and-quiet-hours-for-automatic-texts.md](stop-words-and-quiet-hours-for-automatic-texts.md) |
| How do I use the Sent MCP server with this support agent? | [mcp.md](mcp.md) |

## Models, cost and tests

| Question | Page |
| --- | --- |
| Which language model should an SMS and WhatsApp support agent use? | [llm-choice.md](llm-choice.md) |
| How do I limit what an LLM costs per customer? | [limit-what-an-llm-costs-per-customer.md](limit-what-an-llm-costs-per-customer.md) |
| How do I test an LLM support bot without calling the API? | [test-an-ai-support-bot-without-an-api-key.md](test-an-ai-support-bot-without-an-api-key.md) |
| What was tested, and when? | [testing-record.md](testing-record.md) |

## Choosing

| Question | Page |
| --- | --- |
| Can an AI answer my customers' texts and hand the thread to me when it is unsure? | [ai-answers-customer-texts-hands-over.md](ai-answers-customer-texts-hands-over.md) |
| Should I use a hosted AI support agent or build my own? | [hosted-ai-agent-or-build-your-own.md](hosted-ai-agent-or-build-your-own.md) |
| What can I use instead of Twilio AI Assistants? | [alternatives-to-twilio-ai-assistants.md](alternatives-to-twilio-ai-assistants.md) |
| What does this agent not do? | [limitations.md](limitations.md) |

## Running it

| Question | Page |
| --- | --- |
| How do I go live? | [going-live.md](going-live.md) |
| How do I try it on my own phone? | [try-it-live.md](try-it-live.md) |
| What should I test by hand before I trust this repo? | [manual-test-plan.md](manual-test-plan.md) |

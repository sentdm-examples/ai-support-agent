import type { ReadOnlySent } from './sent-mcp.js';

export interface TriageMessage {
  direction: string;
  channel: string;
  status: string;
  at: string;
  text: string;
}

export interface Triage {
  /** The number with all but the first two and last four characters hidden. */
  phone: string;
  contactId: string;
  optedOut: boolean;
  messageCount: number;
  channelsUsed: string[];
  lastMessageAt: string | null;
  /** Newest first, as the server returns them. */
  messages: TriageMessage[];
}

export class NoContact extends Error {
  constructor() {
    super('No contact matches that number.');
    this.name = 'NoContact';
  }
}

export class InvalidNumber extends Error {
  constructor() {
    super('Use the number with its country code, for example +14155550142.');
    this.name = 'InvalidNumber';
  }
}

export function maskPhone(phone: string): string {
  if (phone.length <= 6) return '*'.repeat(phone.length);
  return `${phone.slice(0, 2)}${'*'.repeat(phone.length - 6)}${phone.slice(-4)}`;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function maskDigits(value: string): string {
  return value.replace(/\+?\d[\d\s().-]{5,}\d/g, (match) => maskPhone(match.replace(/[\s().-]/g, '')));
}

/**
 * What a person needs before they answer a thread the assistant handed over: who it is, how much was said and the last
 * few messages. It makes three read only calls and writes nothing.
 */
export async function triage(sent: ReadOnlySent, phone: string, limit = 10): Promise<Triage> {
  const number = phone.replace(/[\s().-]/g, '');
  if (!/^\+[1-9]\d{6,14}$/.test(number)) throw new InvalidNumber();
  const found = await sent.call('contacts.list', { search: number.slice(1).slice(-10), pageSize: 5 });
  const items = Array.isArray(found.items) ? (found.items as Record<string, unknown>[]) : [];
  const contact = items.find((item) => text(item.formatE164) === number);
  if (!contact || !text(contact.id)) throw new NoContact();
  const contactId = text(contact.id);

  const summary = await sent.call('contacts.message_summary', { contactId });
  const thread = await sent.call('conversations.get', { contactId, pageSize: limit });
  const rows = Array.isArray(thread.items) ? (thread.items as Record<string, unknown>[]) : [];

  return {
    phone: maskPhone(number),
    contactId,
    optedOut: contact.optOut === true,
    messageCount: typeof summary.messageCount === 'number' ? summary.messageCount : 0,
    channelsUsed: Array.isArray(summary.channelsUsed) ? summary.channelsUsed.map(String) : [],
    lastMessageAt: typeof summary.lastMessageAt === 'string' ? summary.lastMessageAt : null,
    messages: rows.slice(0, limit).map((row) => {
      const rendered = row.renderedContent as Record<string, unknown> | null | undefined;
      return {
        direction: text(row.direction),
        channel: text(row.resolvedChannel) || text(row.channel),
        status: text(row.status),
        at: text(row.createdAt),
        text: maskDigits(text(rendered?.content)).slice(0, 300),
      };
    }),
  };
}

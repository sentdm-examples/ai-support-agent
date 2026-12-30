import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

import { Server as McpServer } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

import { READ_ONLY_TOOLS, ReadOnlySent, RefusedTool, ToolFailed } from '../src/sent-mcp.js';
import { InvalidNumber, NoContact, maskPhone, triage } from '../src/triage.js';

const PHONE = '+14155550142';
const CONTACT_ID = '3f2b8c1e-0000-4000-8000-000000000001';

/** A stand in for the Sent MCP server. It records every call and the Authorization header of every request. */
class FakeSent {
  readonly calls: string[] = [];
  readonly authorization: (string | undefined)[] = [];
  contacts: Record<string, unknown>[] = [{ id: CONTACT_ID, formatE164: PHONE, optOut: false }];
  fail = false;
  private http!: Server;

  async start(): Promise<string> {
    this.http = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.http.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.http.address() as AddressInfo).port}/mcp`;
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.http.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
    this.authorization.push(req.headers.authorization);
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
    const server = new McpServer({ name: 'fake-sent', version: '0' }, { capabilities: { tools: {} } });
    const names = [...READ_ONLY_TOOLS, 'messages.send', 'contacts.opt_out', 'contacts.delete'];
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: names.map((name) => ({ name, inputSchema: { type: 'object' as const } })),
    }));
    server.setRequestHandler(CallToolRequestSchema, (request) => {
      const name = request.params.name;
      this.calls.push(name);
      if (this.fail) return { isError: true, content: [{ type: 'text', text: 'balance too low' }] };
      const structured = this.answer(name);
      return { content: [{ type: 'text', text: JSON.stringify(structured) }], structuredContent: structured };
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => void transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  private answer(name: string): Record<string, unknown> {
    if (name === 'contacts.list') return { items: this.contacts, totalCount: this.contacts.length, page: 1, pageSize: 5 };
    if (name === 'contacts.message_summary') {
      return { messageCount: 3, firstMessageAt: '2026-12-14T10:00:00Z', lastMessageAt: '2026-12-15T10:00:00Z', channelsUsed: ['sms'] };
    }
    if (name === 'conversations.get') {
      return {
        contactId: CONTACT_ID,
        totalCount: 2,
        items: [
          { direction: 'inbound', resolvedChannel: 'sms', status: 'RECEIVED', createdAt: '2026-12-15T10:00:00Z', renderedContent: { content: 'Call me on +1 415 555 0199 please' } },
          { direction: 'outbound', resolvedChannel: 'sms', status: 'DELIVERED', createdAt: '2026-12-15T09:59:00Z', renderedContent: { content: 'The cafe opens at 7am.' } },
        ],
      };
    }
    return {};
  }
}

describe('triage over the Sent MCP server', () => {
  const fake = new FakeSent();
  let url = '';
  let sent: ReadOnlySent;

  before(async () => {
    url = await fake.start();
    sent = await ReadOnlySent.connect({ url, apiKey: 'test-key-123' });
  });
  after(async () => {
    await sent.close();
    await fake.stop();
  });

  it('sends the API key as a bearer token on every request', async () => {
    await sent.toolNames();
    assert.ok(fake.authorization.length > 0);
    assert.ok(fake.authorization.every((value) => value === 'Bearer test-key-123'));
  });

  it('reads the contact, the summary and the thread with three read only calls', async () => {
    fake.calls.length = 0;
    const result = await triage(sent, PHONE);
    assert.deepEqual(fake.calls, ['contacts.list', 'contacts.message_summary', 'conversations.get']);
    assert.equal(result.contactId, CONTACT_ID);
    assert.equal(result.messageCount, 3);
    assert.deepEqual(result.channelsUsed, ['sms']);
    assert.equal(result.messages.length, 2);
    assert.equal(result.messages[1]?.text, 'The cafe opens at 7am.');
  });

  it('masks the number and any number inside a message', async () => {
    const result = await triage(sent, PHONE);
    assert.equal(result.phone, '+1******0142');
    assert.ok(!JSON.stringify(result).includes('4155550142'));
    assert.ok(!JSON.stringify(result).includes('415 555'));
    assert.match(result.messages[0]?.text ?? '', /\*{3,}/);
  });

  it('refuses a tool that can send, opt out or delete, before any request is made', async () => {
    fake.calls.length = 0;
    for (const tool of ['messages.send', 'contacts.opt_out', 'contacts.delete', 'onboarding.auto_charge.set']) {
      await assert.rejects(sent.call(tool, { to: [PHONE] }), RefusedTool);
    }
    assert.deepEqual(fake.calls, []);
  });

  it('lists the tools of the server', async () => {
    const names = await sent.toolNames();
    assert.ok(names.includes('messages.send'));
    assert.ok(names.includes('conversations.get'));
  });

  it('says so when no contact matches', async () => {
    fake.contacts = [];
    await assert.rejects(triage(sent, PHONE), NoContact);
    fake.contacts = [{ id: CONTACT_ID, formatE164: PHONE, optOut: true }];
    assert.equal((await triage(sent, PHONE)).optedOut, true);
  });

  it('does not show another contact whose number ends in the same digits', async () => {
    fake.contacts = [{ id: 'other-id', formatE164: '+444155550142', optOut: false }];
    fake.calls.length = 0;
    await assert.rejects(triage(sent, PHONE), NoContact);
    assert.deepEqual(fake.calls, ['contacts.list']);
    fake.contacts = [{ id: 'other-id', formatE164: '+442079460142', optOut: false }];
    await assert.rejects(triage(sent, PHONE), NoContact);
    fake.contacts = [{ id: CONTACT_ID, formatE164: PHONE, optOut: false }];
  });

  it('refuses an input that is not an international number, before any request is made', async () => {
    fake.calls.length = 0;
    for (const input of ['abc', '', '4155550142', '+0155550142', '+123456', '+1234567890123456']) {
      await assert.rejects(triage(sent, input), InvalidNumber);
    }
    assert.deepEqual(fake.calls, []);
  });

  it('finds the contact when the number is written with spaces, dots, dashes or brackets', async () => {
    for (const input of ['+1 (415) 555-0142', '+1.415.555.0142', ' +1 415 555 0142 ']) {
      const result = await triage(sent, input);
      assert.equal(result.contactId, CONTACT_ID);
      assert.equal(result.phone, '+1******0142');
    }
  });

  it('reports a tool error without echoing more than a short detail', async () => {
    fake.fail = true;
    await assert.rejects(sent.call('contacts.list', {}), (error: unknown) => error instanceof ToolFailed && /balance too low/.test(error.message));
    fake.fail = false;
  });

  it('masks short and long numbers', () => {
    assert.equal(maskPhone('+14155550142'), '+1******0142');
    assert.equal(maskPhone('12345'), '*****');
  });
});

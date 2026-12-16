import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export const DEFAULT_URL = 'https://mcp.sent.dm/mcp';

/**
 * The only Sent MCP tools this client will call. Every one is read only. The server also lists tools that send a
 * message, opt a contact out, delete a contact or change billing, and a person who takes over a thread has no use for
 * them here, so the client refuses them before a request leaves the machine.
 */
export const READ_ONLY_TOOLS = [
  'contacts.list',
  'contacts.get',
  'contacts.message_summary',
  'conversations.get',
  'messages.get',
  'messages.activities.list',
  'templates.list',
  'templates.get_by_name',
  'numbers.list',
  'webhooks.list',
  'dashboard.deliverability',
] as const;

export type ReadOnlyTool = (typeof READ_ONLY_TOOLS)[number];

export class RefusedTool extends Error {
  constructor(readonly tool: string) {
    super(`${tool} is not on the read only list of this client, so no request was made.`);
    this.name = 'RefusedTool';
  }
}

export class ToolFailed extends Error {
  constructor(
    readonly tool: string,
    detail: string,
  ) {
    super(`${tool} failed: ${detail}`);
    this.name = 'ToolFailed';
  }
}

export function isReadOnly(tool: string): tool is ReadOnlyTool {
  return (READ_ONLY_TOOLS as readonly string[]).includes(tool);
}

export interface Connection {
  readonly url: string;
  readonly apiKey: string;
}

/** A connected client that calls read only tools and returns their structured content. */
export class ReadOnlySent {
  private constructor(private readonly client: Client) {}

  /** The Sent MCP server takes the same API key as the REST API, as a bearer token. */
  static async connect({ url, apiKey }: Connection): Promise<ReadOnlySent> {
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
    });
    const client = new Client({ name: 'ai-support-agent-mcp-example', version: '1.0.0' });
    await client.connect(transport);
    return new ReadOnlySent(client);
  }

  async toolNames(): Promise<string[]> {
    const { tools } = await this.client.listTools();
    return tools.map((tool) => tool.name).sort();
  }

  async call(tool: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!isReadOnly(tool)) throw new RefusedTool(tool);
    const result = await this.client.callTool({ name: tool, arguments: args });
    if (result.isError) {
      const first = Array.isArray(result.content) ? result.content[0] : undefined;
      const text = first && typeof first === 'object' && 'text' in first ? String(first.text) : 'no detail';
      throw new ToolFailed(tool, text.slice(0, 200));
    }
    const structured = result.structuredContent;
    if (!structured || typeof structured !== 'object') throw new ToolFailed(tool, 'no structured content');
    return structured as Record<string, unknown>;
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

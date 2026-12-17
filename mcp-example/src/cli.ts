import { DEFAULT_URL, ReadOnlySent, READ_ONLY_TOOLS, isReadOnly } from './sent-mcp.js';
import { NoContact, triage } from './triage.js';

const USAGE = `Usage:
  node dist/src/cli.js tools            list the tools the Sent MCP server offers and mark the ones this client may call
  node dist/src/cli.js triage <phone>   read the conversation with one number, for example +14155550142

Reads SENT_DM_API_KEY, and SENT_MCP_URL (default ${DEFAULT_URL}), from the environment.`;

async function main(argv: string[]): Promise<number> {
  const [command, argument] = argv;
  const apiKey = process.env.SENT_DM_API_KEY?.trim();
  if (!command || !['tools', 'triage'].includes(command) || (command === 'triage' && !argument)) {
    console.error(USAGE);
    return 2;
  }
  if (!apiKey) {
    console.error('Set SENT_DM_API_KEY to your Sent API key.');
    return 2;
  }
  const sent = await ReadOnlySent.connect({ url: process.env.SENT_MCP_URL?.trim() || DEFAULT_URL, apiKey });
  try {
    if (command === 'tools') {
      const names = await sent.toolNames();
      for (const name of names) console.log(`${isReadOnly(name) ? 'read  ' : 'other '} ${name}`);
      console.log(`\n${names.length} tools, ${READ_ONLY_TOOLS.length} on this client's read only list.`);
      return 0;
    }
    console.log(JSON.stringify(await triage(sent, argument ?? ''), null, 2));
    return 0;
  } catch (error) {
    if (error instanceof NoContact) {
      console.error(error.message);
      return 1;
    }
    console.error(error instanceof Error ? error.message : 'The call failed.');
    return 1;
  } finally {
    await sent.close();
  }
}

process.exitCode = await main(process.argv.slice(2));

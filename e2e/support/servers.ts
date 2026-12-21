import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** The repository root, where `scripts/demo.py` is run from. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PASSWORD = 'demo-passphrase-2026';
export const ORDERS_FILE = 'e2e/fixtures/test-orders.json';
/** The staff member the seeded threads belong to. Signing in as this name takes over Sam's threads. */
export const SEEDED_STAFF = 'Sam Rivera';

const BASE_PORT = Number(process.env.E2E_PORT_BASE ?? 4300);

export type ServerName = 'chromium' | 'phone' | 'quiet' | 'caps' | 'global' | 'nokey' | 'lockout' | 'firefox' | 'webkit' | 'iphone';

/** The demos of the smoke run on Firefox and WebKit. `playwright.config.ts` does not start them. */
export const ENGINE_SERVERS: ServerName[] = ['firefox', 'webkit', 'iphone'];

export interface ServerSpec {
  name: ServerName;
  port: number;
  mockPort: number;
  args: string[];
}

const withOrders = ['--orders-file', ORDERS_FILE];
const bare = ['--no-seed', ...withOrders];

/** One demo per browser project, so a test can create threads without disturbing another browser's counts. The rest
 * start with other settings: quiet hours on a frozen clock, tiny caps, no model key. */
const DEFINITIONS: Record<ServerName, string[]> = {
  chromium: withOrders,
  phone: withOrders,
  // 22:00 in New York, quiet hours on, and no flush timer, so the test releases held texts with the button.
  quiet: [...bare, '--set', 'quiet_hours=21:00-08:00', '--clock', '2026-12-15T03:00:00Z', '--flush-seconds', '3600'],
  caps: [
    ...bare,
    '--set', 'llm_calls_per_contact_per_hour=2',
    '--set', 'bot_replies_per_contact_per_hour=3',
    '--set', 'max_inbound_per_contact_per_hour=6',
  ],
  global: [...bare, '--set', 'max_llm_calls_per_hour=3', '--set', 'max_bot_replies_per_hour=5'],
  nokey: [...bare, '--set', 'llm_provider=anthropic'],
  lockout: bare,
  firefox: withOrders,
  webkit: withOrders,
  iphone: withOrders,
};

export const SERVERS: ServerSpec[] = (Object.keys(DEFINITIONS) as ServerName[]).map((name, index) => ({
  name,
  port: BASE_PORT + index * 2,
  mockPort: BASE_PORT + index * 2 + 1,
  args: DEFINITIONS[name],
}));

export function server(name: ServerName): ServerSpec {
  const found = SERVERS.find((entry) => entry.name === name);
  if (!found) throw new Error(`Unknown server ${name}`);
  return found;
}

export const urlOf = (name: ServerName): string => `http://127.0.0.1:${server(name).port}`;

/** The mock Sent that belongs to the app at `baseURL`. */
export function mockOf(baseURL: string): string {
  const port = Number(new URL(baseURL).port);
  const found = SERVERS.find((entry) => entry.port === port);
  if (!found) throw new Error(`No demo listens on ${baseURL}`);
  return `http://127.0.0.1:${found.mockPort}`;
}

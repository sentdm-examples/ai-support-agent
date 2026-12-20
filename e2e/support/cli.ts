import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { demoSecret } from './mock.ts';
import { PASSWORD, REPO_ROOT } from './servers.ts';

const run = promisify(execFile);
const python = process.env.E2E_PYTHON ?? 'python';

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

async function call(args: string[], env: NodeJS.ProcessEnv = {}): Promise<CliResult> {
  try {
    const { stdout, stderr } = await run(python, args, { cwd: REPO_ROOT, env: { ...process.env, ...env }, timeout: 30_000 });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: typeof failed.code === 'number' ? failed.code : 1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' };
  }
}

/** `python -m support_agent.cli simulate`, the command the demo prints: a signed text posted straight to the app. */
export function simulate(baseURL: string, from: string, text: string, options: { channel?: string; secret?: string } = {}): Promise<CliResult> {
  const args = ['-m', 'support_agent.cli', 'simulate', '--from', from, '--text', text, '--url', baseURL];
  if (options.channel) args.push('--channel', options.channel);
  return call(args, { HOST: '127.0.0.1', WEBHOOK_SECRET: options.secret ?? demoSecret() });
}

export interface ChecklistLine {
  ok: boolean;
  name: string;
  detail: string;
}

export interface ChecklistResult {
  code: number;
  lines: ChecklistLine[];
  summary: string;
}

/** `scripts/live_checklist.py` run against a demo, parsed into its PASS and FAIL lines and the closing count. */
export async function liveChecklist(baseURL: string, phone: string, order: string, otherOrder: string): Promise<ChecklistResult> {
  const result = await call(['scripts/live_checklist.py', '--url', baseURL, '--password', PASSWORD, '--phone', phone, '--order', order, '--other-order', otherOrder]);
  const rows = result.stdout.trim().split('\n');
  const lines = rows.slice(0, -1).map((row) => {
    const [, status, rest] = /^(PASS|FAIL)\s+(.*)$/.exec(row) ?? [];
    const [name, ...detail] = (rest ?? row).split(': ');
    return { ok: status === 'PASS', name, detail: detail.join(': ') };
  });
  return { code: result.code, lines, summary: rows.at(-1) ?? '' };
}

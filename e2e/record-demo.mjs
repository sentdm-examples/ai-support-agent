// Records docs/demo.gif from the offline demo in the presentation view: a clean walk of about 28 seconds.
// Needs ffmpeg. Run from the e2e folder with the virtualenv active: npm run record
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const port = 4792;
const base = `http://127.0.0.1:${port}`;
const python = process.env.E2E_PYTHON ?? 'python';
const work = mkdtempSync(path.join(tmpdir(), 'demo-'));

const demo = spawn(python, ['scripts/demo.py', '--port', String(port), '--mock-port', String(port + 1), '--seconds', '240'], { cwd: root, stdio: 'ignore' });
const stop = () => demo.kill('SIGINT');
process.on('exit', stop);

async function waitForDemo() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('the demo did not start');
}

try {
  await waitForDemo();
  const browser = await chromium.launch({ slowMo: 70 });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: work, size: { width: 1280, height: 800 } } });
  const login = await context.request.post(`${base}/api/login`, { data: { password: 'demo-passphrase-2026', name: 'Sam Rivera' } });
  if (!login.ok()) throw new Error('the demo password did not sign in');
  const page = await context.newPage();
  const rest = (ms) => page.waitForTimeout(ms);
  const openRow = async (phone) => {
    await page.locator('#thread-panel li.row').filter({ hasText: phone }).getByRole('link').click();
    await page.getByRole('heading', { level: 1 }).filter({ hasText: phone }).waitFor();
  };
  const scrollTo = async (y, steps = 12) => {
    for (let i = 1; i <= steps; i += 1) {
      await page.evaluate(([target, step, total]) => window.scrollTo(0, (target * step) / total), [y, i, steps]);
      await page.waitForTimeout(60);
    }
  };

  // 1. The board: two threads wait for a person.
  await page.goto(`${base}/?view=present#/board/waiting`);
  await page.locator('#thread-panel li.row').first().waitFor();
  await rest(3000);

  // 2. A thread the assistant answered: a fact, then an order lookup.
  await page.getByRole('tab', { name: /^Assistant/ }).click();
  await rest(1000);
  await openRow('+1***0103');
  await rest(2500);
  await scrollTo(260);
  await rest(3000);
  await scrollTo(0);
  await rest(800);

  // 3. A thread that waits because the assistant was not sure.
  await page.getByRole('link', { name: 'Back to threads' }).click();
  await page.getByRole('tab', { name: /^Waiting/ }).click();
  await rest(900);
  await openRow('+1***0110');
  await rest(2800);

  // 4. A person takes it and replies, and the reply shows as sent once.
  await page.getByRole('button', { name: 'Take', exact: true }).click();
  await page.getByText('You took the thread.').waitFor();
  await rest(1200);
  await page.getByRole('textbox', { name: 'Reply to the customer' }).click();
  await page.keyboard.type('Hi, this is Sam. We sell beans and brewing gear, not espresso machines. Can I help with an order?', { delay: 22 });
  await rest(900);
  await page.getByRole('button', { name: 'Send reply' }).click();
  await page.getByText('Reply sent.').waitFor();
  await scrollTo(240, 8);
  await page.locator('li.bubble.person').last().waitFor();
  await rest(3000);
  await context.close();
  await browser.close();

  const video = readdirSync(work).find((name) => name.endsWith('.webm'));
  const input = path.join(work, video);
  const palette = path.join(work, 'palette.png');
  const out = path.join(root, 'docs', 'demo.gif');
  const scale = 'fps=6,scale=720:-1:flags=lanczos';
  for (const args of [
    ['-v', 'error', '-y', '-i', input, '-vf', `${scale},palettegen=stats_mode=diff:max_colors=40`, palette],
    ['-v', 'error', '-y', '-i', input, '-i', palette, '-lavfi', `${scale}[x];[x][1:v]paletteuse=dither=none:diff_mode=rectangle`, out],
  ]) {
    const result = spawnSync('ffmpeg', args, { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('ffmpeg failed');
  }
  console.log('docs/demo.gif');
} finally {
  stop();
  rmSync(work, { recursive: true, force: true });
}

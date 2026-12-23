// Takes the README screenshots from the offline demo: real 1280 by 800 viewport captures, not full page.
// Run from the e2e folder with the virtualenv active: npm run screenshots
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(root, 'docs', 'screenshots');
const port = 4790;
const base = `http://127.0.0.1:${port}`;
const python = process.env.E2E_PYTHON ?? 'python';

const demo = spawn(python, ['scripts/demo.py', '--port', String(port), '--mock-port', String(port + 1), '--seconds', '180', '--orders-file', 'e2e/fixtures/test-orders.json'], { cwd: root, stdio: 'ignore' });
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

const SHOTS = [
  { file: 'thread-order-lookup', tab: 'bot', phone: '+1***0103' },
  { file: 'thread-other-order', tab: 'bot', phone: '+1***0109' },
  { file: 'thread-not-sure', tab: 'waiting', phone: '+1***0110' },
  { file: 'board-waiting', tab: 'waiting' },
  { file: 'thread-window-closed', tab: 'with_person', phone: '+1***0106', scroll: 360 },
  { file: 'readiness', page: 'readiness' },
];

try {
  mkdirSync(out, { recursive: true });
  await waitForDemo();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const login = await context.request.post(`${base}/api/login`, { data: { password: 'demo-passphrase-2026', name: 'Sam Rivera' } });
  if (!login.ok()) throw new Error('the demo password did not sign in');
  const page = await context.newPage();
  for (const shot of SHOTS) {
    if (shot.page) {
      await page.goto(`${base}/#/${shot.page}`);
      await page.locator('.ready-list li').first().waitFor();
    } else {
      await page.goto(`${base}/#/board/${shot.tab}`);
      await page.locator('#thread-panel li.row').first().waitFor();
      if (shot.phone) {
        await page.locator('#thread-panel li.row').filter({ hasText: shot.phone }).getByRole('link').click();
        await page.getByRole('heading', { level: 1 }).filter({ hasText: shot.phone }).waitFor();
      }
    }
    await page.evaluate((y) => window.scrollTo(0, y), shot.scroll ?? 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `${shot.file}.png`), fullPage: false });
    console.log(`${shot.file}.png`);
  }
  await browser.close();
} finally {
  stop();
}

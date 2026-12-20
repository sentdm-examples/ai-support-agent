import { defineConfig, devices } from '@playwright/test';
import { REPO_ROOT, SERVERS, urlOf, type ServerName } from './support/servers.ts';

const python = process.env.E2E_PYTHON ?? 'python';
const slowMo = Number(process.env.E2E_SLOW_MO ?? 0);
const ci = Boolean(process.env.CI);

const desktop = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] };
const phone = { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** `full` runs every spec, including the ones that need a demo with other settings. `main` runs the specs that fit any
 * demo, and `smoke` only those tagged @smoke. Every browser has a `:seed` project that runs first and reads the untouched demo, then the main project runs
 * against the same demo, with tests that make their own customers. */
function browser(name: ServerName, device: object, scope: 'full' | 'smoke' | 'main') {
  const use = { ...device, baseURL: urlOf(name) };
  const seed = `${name}:seed`;
  return [
    { name: seed, testMatch: /seed\/.*\.spec\.ts/, use },
    {
      name,
      dependencies: [seed],
      testMatch: scope === 'full' ? /(main|special)\/.*\.spec\.ts/ : /main\/.*\.spec\.ts/,
      grep: scope === 'smoke' ? /@smoke/ : undefined,
      use,
    },
  ];
}

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 4 : undefined,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    launchOptions: { slowMo },
  },
  projects: [
    ...browser('chromium', desktop.chromium, 'full'),
    ...browser('phone', phone, 'main'),
    ...browser('firefox', desktop.firefox, 'smoke'),
    ...browser('webkit', desktop.webkit, 'smoke'),
  ],
  webServer: SERVERS.map((entry) => ({
    command: `${python} scripts/demo.py --port ${entry.port} --mock-port ${entry.mockPort} ${entry.args.join(' ')}`,
    cwd: REPO_ROOT,
    url: `http://127.0.0.1:${entry.port}/healthz`,
    reuseExistingServer: false,
    timeout: 60_000,
    gracefulShutdown: { signal: 'SIGINT' as const, timeout: 5_000 },
    stdout: 'ignore' as const,
    stderr: 'pipe' as const,
  })),
});

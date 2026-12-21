import { defineConfig, devices } from '@playwright/test';
import { ENGINE_SERVERS, REPO_ROOT, SERVERS, urlOf, type ServerName } from './support/servers.ts';

const python = process.env.E2E_PYTHON ?? 'python';
const slowMo = Number(process.env.E2E_SLOW_MO ?? 0);
const ci = Boolean(process.env.CI);

const desktop = devices['Desktop Chrome'];
const phone = { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** The main suite runs on Chrome (Chromium). Firefox and WebKit run a smoke subset from `playwright.smoke.config.ts`. `full` runs every spec, including the ones that need a demo with other
 * settings. `main` runs the specs that fit any demo. Each project has a `:seed` project that runs first and reads the
 * untouched demo, then the main project runs against the same demo, with tests that make their own customers. */
function browser(name: ServerName, device: object, scope: 'full' | 'main') {
  const use = { ...device, baseURL: urlOf(name) };
  const seed = `${name}:seed`;
  return [
    { name: seed, testMatch: /seed\/.*\.spec\.ts/, use },
    {
      name,
      dependencies: [seed],
      testMatch: scope === 'full' ? /(main|special)\/.*\.spec\.ts/ : /main\/.*\.spec\.ts/,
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
    ...browser('chromium', desktop, 'full'),
    ...browser('phone', phone, 'main'),
  ],
  webServer: SERVERS.filter((entry) => !ENGINE_SERVERS.includes(entry.name)).map((entry) => ({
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

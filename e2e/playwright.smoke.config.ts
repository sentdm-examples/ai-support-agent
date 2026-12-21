import { defineConfig, devices } from '@playwright/test';
import { ENGINE_SERVERS, REPO_ROOT, SERVERS, urlOf } from './support/servers.ts';

// A short smoke subset on Firefox and WebKit, and on WebKit with an iPhone 13 profile. The iPhone profile gives
// WebKit's engine, the phone viewport, touch and the mobile user agent. It is not a real iPhone and not iOS Safari.
// No retries: a test that fails here fails.
const python = process.env.E2E_PYTHON ?? 'python';

const engines = [
  { name: 'firefox', device: devices['Desktop Firefox'] },
  { name: 'webkit', device: devices['Desktop Safari'] },
  { name: 'iphone', device: devices['iPhone 13'] },
] as const;

export default defineConfig({
  testDir: './tests/smoke',
  outputDir: './test-results-smoke',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: 3,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-smoke' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: engines.map(({ name, device }) => ({ name, use: { ...device, baseURL: urlOf(name) } })),
  webServer: SERVERS.filter((entry) => ENGINE_SERVERS.includes(entry.name)).map((entry) => ({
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

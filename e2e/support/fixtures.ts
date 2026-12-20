import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { customerSays, type Channel } from './mock.ts';
import { PASSWORD } from './servers.ts';

interface Options {
  /** The name the test signs in with. Staff ids come from the name, so a name is one staff member. */
  staffName: string;
  /** False leaves the browser signed out. */
  signedIn: boolean;
}

interface World {
  /** A new fictional number that no other test of this demo uses. */
  phone: () => string;
  /** A new fictional number outside the allowed country codes. */
  foreignPhone: () => string;
  say: (from: string, text: string, channel?: Channel) => Promise<void>;
  /** Console errors a test expects, for example the browser's note about a refused request. */
  allowConsole: (pattern: RegExp) => void;
}

let counter = 0;

export const test = base.extend<Options & { world: World; allowedConsole: RegExp[]; watched: void }>({
  staffName: ['E2E Tester', { option: true }],
  signedIn: [true, { option: true }],

  allowedConsole: async ({}, use) => {
    await use([]);
  },

  world: async ({ baseURL, allowedConsole }, use, testInfo) => {
    const next = () => ++counter;
    await use({
      phone: () => `+1415555${String(1000 + testInfo.workerIndex * 100 + next()).padStart(4, '0')}`,
      foreignPhone: () => `+447700900${String(100 + ((testInfo.workerIndex * 100 + next()) % 900))}`,
      say: (from, text, channel = 'sms') => customerSays(baseURL!, from, text, channel),
      allowConsole: (pattern) => allowedConsole.push(pattern),
    });
  },

  // Every test fails on a console error or an uncaught page error, so a broken page cannot pass by its text alone.
  watched: [
    async ({ page, allowedConsole }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
      await use();
      expect(problems.filter((line) => !allowedConsole.some((pattern) => pattern.test(line))), 'no console or page errors').toEqual([]);
    },
    { auto: true },
  ],

  page: async ({ page, context, baseURL, signedIn, staffName }, use) => {
    if (signedIn) {
      const login = await context.request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: staffName } });
      expect(login.ok(), 'the demo password signs in').toBe(true);
    }
    await use(page);
  },
});

export { expect };

/** Fails on a serious or critical accessibility violation. `exclude` names a part of the page and the reason. */
export async function expectAccessible(page: Page, exclude: string[] = []): Promise<void> {
  // The sign in page fades its text in. Axe would measure the contrast of half transparent text.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  for (const selector of exclude) builder = builder.exclude(selector);
  const { violations } = await builder.analyze();
  const blocking = violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical');
  expect(
    blocking.map((violation) => `${violation.impact} ${violation.id}: ${violation.help} (${violation.nodes.length} nodes, first ${violation.nodes[0]?.target.join(' ')})`),
    'serious or critical accessibility violations',
  ).toEqual([]);
}

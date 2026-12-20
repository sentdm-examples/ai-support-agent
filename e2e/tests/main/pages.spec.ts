import type { Page } from '@playwright/test';
import { expect, expectAccessible, test } from '../../support/fixtures.ts';
import { masked, openBoard, openThread, take } from '../../support/console.ts';

async function expectNoSideScroll(page: Page): Promise<void> {
  const wide = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const over = [...document.querySelectorAll('body *')].filter((node) => node.getBoundingClientRect().right > width + 1);
    return [document.documentElement.scrollWidth - width, ...over.slice(0, 5).map((node) => `${node.tagName}.${node.className}`)];
  });
  const [overflow, ...culprits] = wide;
  expect(overflow, `the page does not scroll sideways, and these reach past the screen: ${culprits.join(', ')}`).toBeLessThanOrEqual(1);
}

test.describe('every page loads without a console error, passes the accessibility check and fits the screen', () => {
  test.describe('signed out', () => {
    test.use({ signedIn: false });

    test('the sign in page @smoke', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectAccessible(page);
      await expectNoSideScroll(page);
    });
  });

  test('the board, on each tab @smoke', async ({ page, world }) => {
    await world.say(world.phone(), 'Let me talk to a person');
    for (const tab of ['waiting', 'with_person', 'bot', 'closed'] as const) {
      await openBoard(page, tab);
      await expectAccessible(page);
      await expectNoSideScroll(page);
    }
  });

  test('a thread in each state', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await expectAccessible(page);
    await expectNoSideScroll(page);
    await take(page);
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Close with note' }).click();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expectNoSideScroll(page);
  });

  test('Readiness and Orders', async ({ page }) => {
    await page.goto('/#/readiness');
    await expect(page.locator('.ready-list li').first()).toBeVisible();
    await expectAccessible(page);
    await expectNoSideScroll(page);
    await page.goto('/#/orders');
    await expect(page.getByRole('table')).toBeVisible();
    await expectAccessible(page);
    await expectNoSideScroll(page);
  });

  test('an unknown thread and an unknown address show a message, not a blank page', async ({ page, world }) => {
    world.allowConsole(/404/);
    await page.goto('/#/thread/does-not-exist');
    await expect(page.getByRole('alert')).toContainText('That thread does not exist.');
    await expect(page.getByRole('link', { name: 'Back to threads' })).toBeVisible();
    await page.goto('/#/nowhere');
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
    expect((await page.context().request.get('/nowhere')).status()).toBe(404);
  });

  test('a thread whose number is masked everywhere on the page', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, `my number is ${phone} and +1 (415) 555 ${phone.slice(-4)}, call me`);
    await openThread(page, phone, 'waiting');
    const body = await page.locator('body').innerText();
    expect(body).not.toContain(phone);
    expect(body).not.toContain(phone.slice(2));
    expect(body).not.toContain(`555 ${phone.slice(-4)}`);
    expect(body).toContain(masked(phone));
  });
});

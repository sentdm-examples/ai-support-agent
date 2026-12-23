import type { Page } from '@playwright/test';
import { expect, expectAccessible, test } from '../../support/fixtures.ts';
import { masked, openBoard, openThread } from '../../support/console.ts';

// The presentation view (?view=present) is what the README screenshots and the demo recording use. It shows the console
// as a product: no mode chips, no test words above the first screen, and one quiet notice below it. The default view is
// unchanged.

const TEST_WORDS = /\b(demo|mock|simulated|stand in|offline|sandbox)\b/i;

/** The text a person sees on the first screen, from the text nodes whose box starts inside the viewport. */
async function firstScreenText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const parent = node.parentElement;
      if (!text || !parent || ['SCRIPT', 'STYLE'].includes(parent.tagName)) continue;
      const style = getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden' || parent.closest('[hidden]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width > 0 && box.height > 0 && box.top < window.innerHeight && box.bottom > 0) out.push(text);
    }
    return out.join(' | ');
  });
}

test.describe('the presentation view', () => {
  test('the board has no test words on the first screen and one notice below it', async ({ page, world }) => {
    await world.say(world.phone(), 'Let me talk to a person');
    await page.goto('/?view=present#/board/waiting');
    await expect(page.locator('#thread-panel li.row').first()).toBeVisible();
    expect(await firstScreenText(page)).not.toMatch(TEST_WORDS);
    await expect(page.locator('#model')).toBeHidden();
    await expect(page.locator('#mode')).toBeHidden();
    await expect(page.locator('#business')).toHaveText('Harbor Coffee Roasters');
    const notice = page.locator('#notice');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText('Runs on a local stand in for Sent. Set SENT_DM_API_KEY to use your account.');
    const top = await notice.evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
    expect(top, 'the notice sits below the first screen').toBeGreaterThan(page.viewportSize()!.height);
    await expectAccessible(page);
  });

  test('a thread reads as a product: the assistant is named, and no staff id or test word shows', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'what are your opening hours');
    await page.goto('/?view=present#/board/bot');
    await page.locator('#thread-panel li.row').filter({ hasText: masked(phone) }).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(masked(phone));
    await expect(page.getByRole('list', { name: 'Timeline of state changes' })).toContainText('model: assistant');
    expect(await firstScreenText(page)).not.toMatch(TEST_WORDS);
    expect(await page.locator('body').innerText()).not.toMatch(/ #[0-9a-f]{4}\b|stand in\b(?!.*Sent)/);
    await expectAccessible(page);
  });

  test('the orders page says Orders, not demo data', async ({ page }) => {
    await page.goto('/?view=present#/orders');
    await expect(page.getByRole('table')).toBeVisible();
    expect(await firstScreenText(page)).not.toMatch(TEST_WORDS);
    await expect(page.getByRole('table', { name: 'Orders' })).toBeVisible();
    await expectAccessible(page);
  });

  test('the default view still shows the mode chips and no notice', async ({ page }) => {
    await openBoard(page, 'waiting');
    await expect(page.locator('#model')).toBeVisible();
    await expect(page.locator('#mode')).toBeVisible();
    await expect(page.locator('#notice')).toBeHidden();
    await expect(page.locator('#model')).toHaveText('Offline stand in');
  });

  test('the default view keeps the text as stored in the timeline', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'what are your opening hours');
    await openThread(page, phone, 'bot');
    await expect(page.getByRole('list', { name: 'Timeline of state changes' })).toContainText('offline stand in');
  });
});

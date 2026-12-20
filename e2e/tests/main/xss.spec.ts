import type { Page } from '@playwright/test';
import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD } from '../../support/servers.ts';
import { bubbles, composer, facts, masked, openBoard, openThread, reply, row, take, timeline } from '../../support/console.ts';
import { inboundEvent, postSigned } from '../../support/mock.ts';

const PAYLOADS = [
  '<img src=x onerror="window.__xss=1">',
  '<script>window.__xss=1</script>',
  '"><svg onload=window.__xss=1>',
  '</textarea><b id="injected">bold</b>',
  "javascript:window.__xss=1",
  '{{constructor.constructor("window.__xss=1")()}}',
];

/** After a page is drawn: no script ran, and no element came from the text. */
async function expectInert(page: Page): Promise<void> {
  expect(await page.evaluate(() => '__xss' in window)).toBe(false);
  await expect(page.locator('#injected, img[onerror], svg[onload], main script')).toHaveCount(0);
}

test.describe('user controlled text is shown as text', () => {
  test('a customer message, the preview in the list and the timeline @smoke', async ({ page, world }) => {
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    const phone = world.phone();
    // After STOP the line sends nothing, so the customer's own text is the last message and shows in the list preview.
    await world.say(phone, 'STOP');
    for (const payload of PAYLOADS) await world.say(phone, `${payload} what are your opening hours`);
    await openBoard(page, 'bot');
    await expect(row(page, phone)).toContainText('what are your opening hours');
    await expect(row(page, phone)).toContainText('{{constructor');
    await expectInert(page);
    await openThread(page, phone, 'bot');
    await expect(bubbles(page, 'Customer')).toHaveCount(PAYLOADS.length + 1);
    await expect(bubbles(page, 'Customer').nth(1)).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(bubbles(page, 'Customer').nth(4)).toContainText('</textarea><b id="injected">bold</b>');
    await expectInert(page);
    expect(dialogs).toEqual([]);
  });

  test('a customer name from Sent, in the list, the heading and the chips', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    const name = '<img src=x onerror="window.__xss=1">Mallory';
    const sent = await postSigned(baseURL!, inboundEvent(phone, 'what are your opening hours', { sender_name: name }));
    expect(sent.status).toBe(200);
    await openBoard(page, 'bot');
    await expect(row(page, phone)).toContainText(name);
    await expectInert(page);
    await row(page, phone).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page).toHaveTitle(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    await expectInert(page);
  });

  test('a staff reply and the closing note', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await reply(page, PAYLOADS[0]);
    await expect(bubbles(page, 'Person').last()).toContainText(PAYLOADS[0]);
    await expectInert(page);
    await page.getByRole('button', { name: 'Close with note' }).click();
    await page.getByLabel(/Note for the record/).fill(PAYLOADS[3]);
    await page.getByRole('button', { name: 'Close thread' }).click();
    await expect(facts(page)).toContainText(PAYLOADS[3]);
    await expectInert(page);
    await expect(composer(page)).toBeDisabled();
  });
});

test.describe('a staff name', () => {
  test.use({ signedIn: false });

  test('is shown as text where it appears: the header, the chips and the timeline', async ({ page, world, baseURL }) => {
    const name = '<img src=x onerror="window.__xss=1">Eve';
    const login = await page.context().request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name } });
    expect(login.ok()).toBe(true);
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await expect(page.locator('#staff')).toContainText(name);
    await expect(page.locator('.chips')).toContainText(`Held by ${name}`);
    await expect(timeline(page)).toContainText(name);
    await expectInert(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(masked(phone));
  });
});

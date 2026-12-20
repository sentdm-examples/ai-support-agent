import { expect, test } from '../../support/fixtures.ts';
import { SEEDED_STAFF } from '../../support/servers.ts';
import { bubbles, chat, composer, facts, handBack, masked, openBoard, openThread, reply, stat, take, timeline } from '../../support/console.ts';
import { expectAccessible } from '../../support/fixtures.ts';

// These tests run first, in order, against the demo as it was seeded, so they may assert its counts and threads. The
// refund test changes them, which is why it comes after the counts.
test.use({ staffName: SEEDED_STAFF });
test.describe.configure({ mode: 'serial' });

test('the board counts the seeded line @smoke', async ({ page }) => {
  await openBoard(page, 'waiting');
  await expect(stat(page, 'Waiting for a person')).toHaveText('2');
  await expect(stat(page, 'With a person')).toHaveText('2');
  await expect(stat(page, 'Failed sends')).toHaveText('0');
  const summary = await (await page.context().request.get('/api/summary')).json();
  await expect(stat(page, 'Assistant replies today')).toHaveText(String(summary.bot_replies_today));
  expect(summary.counts).toEqual({ bot: 3, waiting: 2, with_person: 2, closed: 1 });
  await expect(page.getByRole('tab', { name: /^Waiting/ })).toContainText('2');
  await expect(page.getByRole('tab', { name: /^Assistant/ })).toContainText('3');
  await expect(page.getByRole('tab', { name: /^Closed/ })).toContainText('1');
  await expect(page.locator('.stat.hot')).toHaveCount(1);
});

test('the waiting tab lists the refund and the unsure question with their reasons, oldest first', async ({ page }) => {
  await openBoard(page, 'waiting');
  const rows = page.locator('#thread-panel li.row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(masked('+14155550104'));
  await expect(rows.nth(0)).toContainText('A refund above the limit');
  await expect(rows.nth(1)).toContainText(masked('+14155550110'));
  await expect(rows.nth(1)).toContainText('The assistant was not sure');
  await expect(rows.nth(0)).toContainText(/Waiting \d+ min/);
});

test('an answer from the facts and an order lookup show on the timeline', async ({ page }) => {
  await openThread(page, '+14155550103', 'bot');
  await expect(bubbles(page, 'Assistant').first()).toContainText('7am to 4pm');
  await expect(bubbles(page, 'Assistant').nth(1)).toContainText('Order HC-1003 is delivered');
  await expect(timeline(page)).toContainText('model: offline stand in (rules, not a language model)');
  await expect(timeline(page)).toContainText('lookup_order HC-1003: found');
  await expect(timeline(page)).toContainText('checks: passed');
  await expect(page.getByText('Take the thread to reply.')).toBeVisible();
});

test("someone else's order is refused and the lookup is on the timeline", async ({ page }) => {
  await openThread(page, '+14155550109', 'bot');
  const answer = bubbles(page, 'Assistant');
  await expect(answer).toHaveCount(1);
  await expect(answer).toContainText('No order matches that number for this phone number.');
  await expect(chat(page)).not.toContainText('Harbor Blend');
  await expect(timeline(page)).toContainText('lookup_order HC-1001: not found');
});

test('STOP shows as opted out and nothing is sent after it', async ({ page }) => {
  await openThread(page, '+14155550107', 'bot');
  await expect(page.locator('.chips')).toContainText('Opted out');
  const texts = chat(page).locator('li');
  await expect(texts.filter({ hasText: 'STOP' })).toHaveCount(1);
  await expect(chat(page).locator('li').last()).toContainText('Opted out');
  await expect(timeline(page)).toContainText('Opted out');
});

test('a question the facts do not cover waits as not sure', async ({ page }) => {
  await openThread(page, '+14155550110', 'waiting');
  await expect(page.locator('.chips')).toContainText('The assistant was not sure');
  await expect(facts(page)).toContainText('Why it moved');
  await expect(timeline(page)).toContainText('The assistant handed the thread to a person (unsure)');
  await expect(bubbles(page, 'Customer')).toContainText('Do you sell espresso machines?');
  await expect(bubbles(page, 'Assistant')).toHaveCount(0);
  await expect(bubbles(page, 'System notice')).toContainText('A person from Harbor Coffee Roasters will reply here');
});

test('a closed thread keeps its note', async ({ page }) => {
  await openThread(page, '+14155550108', 'closed');
  await expect(facts(page)).toContainText('Closing note');
  await expect(facts(page)).toContainText('Replacement bag ships tomorrow.');
  await expect(page.getByText('The thread is closed. It reopens when the customer writes again.')).toBeVisible();
  await expect(composer(page)).toBeDisabled();
});

test('Take, reply and Hand back on the refund thread @smoke', async ({ page }) => {
  await openThread(page, '+14155550104', 'waiting');
  await expect(page.locator('.chips')).toContainText('Waiting for a person');
  await expect(page.locator('.chips')).toContainText('A refund above the limit');
  await expect(timeline(page)).toContainText('A refund of $249.00 is above the limit of $50.00.');
  await expect(composer(page)).toBeDisabled();
  await take(page);
  await expect(page.locator('.chips')).toContainText('Held by Sam Rivera');
  await expect(page.getByText('The reply goes out as soon as you send it.')).toBeVisible();
  await reply(page, 'E2E staff reply, thanks for waiting.');
  const sent = bubbles(page, 'Person').last();
  await expect(sent).toContainText('E2E staff reply, thanks for waiting.');
  await expect(sent.locator('.ticks')).toContainText(/Queued|Sent|Delivered/);
  await expect(composer(page)).toHaveValue('');
  await handBack(page);
  await expect(page.locator('.chips')).toContainText('Assistant');
  await openBoard(page, 'bot');
  await expect(page.locator('#thread-panel li.row').filter({ hasText: masked('+14155550104') })).toHaveCount(1);
  await expect(stat(page, 'Waiting for a person')).toHaveText('1');
});

test('a person who holds a thread can reply to it', async ({ page }) => {
  await openThread(page, '+14155550105', 'with_person');
  await expect(page.locator('.chips')).toContainText('Held by Sam Rivera');
  await expect(composer(page)).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Hand back to the assistant' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close with note' })).toBeVisible();
});

test('a WhatsApp thread whose 24 hour window closed offers the template', async ({ page }) => {
  await openThread(page, '+14155550106', 'with_person');
  await expect(page.locator('.chips')).toContainText('WhatsApp');
  await expect(facts(page)).toContainText(/Closed since/);
  await expect(page.getByText('The WhatsApp 24 hour window is closed, so free text cannot be sent.')).toBeVisible();
  await expect(composer(page)).toBeDisabled();
  const template = page.getByRole('button', { name: 'Send follow up template' });
  await expect(template).toBeEnabled();
  await template.click();
  await expect(page.getByText('Follow up template sent.')).toBeVisible();
  await expect(bubbles(page, 'Person').last()).toContainText('Template support_follow_up');
  await expect(bubbles(page, 'Person').last().locator('.by')).toContainText('template');
});

test('Readiness lists each check and shows no failed item', async ({ page }) => {
  await page.goto('/#/readiness');
  await expect(page.getByRole('heading', { level: 1, name: 'Readiness' })).toBeVisible();
  const items = page.locator('.ready-list li');
  await expect(items.first()).toBeVisible();
  await expect(page.getByText('The line works, with warnings.')).toBeVisible();
  await expect(items.filter({ hasText: 'Knowledge file' })).toContainText('OK');
  await expect(items.filter({ hasText: 'Webhook' }).first()).toBeVisible();
  await expect(items.locator('.pill', { hasText: 'Failed' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('Readiness checked again.')).toBeVisible();
});

test('Orders lists the four demo orders with masked numbers', async ({ page }) => {
  await page.goto('/#/orders');
  const table = page.getByRole('table');
  await expect(table.locator('tbody tr').filter({ hasText: 'HC-1001' })).toContainText('shipped');
  for (const number of ['HC-1001', 'HC-1002', 'HC-1003', 'HC-1004']) await expect(table).toContainText(number);
  await expect(table.locator('tbody tr').filter({ hasText: 'HC-1004' })).toContainText('$249.00');
  await expect(table).toContainText('+1***0101');
  await expect(table).not.toContainText('+14155550101');
});

test('the model chip says the answers come from an offline stand in', async ({ page }) => {
  await openBoard(page);
  await expect(page.locator('#model')).toHaveText('Offline stand in');
  await expect(page.locator('#model')).toHaveAttribute('title', /not a language model/);
  await expect(page.locator('#mode')).toHaveText('Live');
  await expectAccessible(page);
});

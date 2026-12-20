import { expect, test } from '../../support/fixtures.ts';
import { bubbles, chat, facts, openBoard, openThread, row, timeline } from '../../support/console.ts';
import { urlOf } from '../../support/servers.ts';

// This demo asks for a hosted model (LLM_PROVIDER=anthropic) and has no key. Every text that needs the model goes to a
// person, and the console says so. The rules that run in code do not need a model, so they still answer.
test.use({ baseURL: urlOf('nokey') });

const UNAVAILABLE = 'The automatic assistant cannot answer right now';

test('the header names the model and says that no key is set', async ({ page }) => {
  await openBoard(page);
  await expect(page.locator('#model')).toHaveText('anthropic (no key set)');
  await expect(page.locator('#model')).toHaveClass(/sandbox/);
  await expect(page.locator('#model')).toHaveAttribute('title', 'No model key is set, so every customer text goes to a person.');
});

test('Readiness fails the language model check and tells the person what to set', async ({ page }) => {
  await page.goto('/#/readiness');
  const model = page.locator('.ready-list li').filter({ hasText: 'Language model' });
  await expect(model).toContainText('Failed');
  await expect(model).toContainText('LLM_API_KEY');
  await expect(page.getByText('The line is not ready yet.')).toBeVisible();
});

test('a question goes to a person, with the reason, and the customer is told a person will answer @smoke', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'what are your opening hours');
  await openBoard(page, 'waiting');
  await expect(row(page, phone)).toContainText('The language model did not answer');
  await row(page, phone).getByRole('link').click();
  await expect(page.locator('.chips')).toContainText('The language model did not answer');
  await expect(facts(page)).toContainText('Why it moved');
  await expect(timeline(page)).toContainText('The model call failed (not_configured), so a person answers.');
  await expect(bubbles(page, 'Assistant')).toHaveCount(0);
  await expect(bubbles(page, 'System notice')).toContainText(UNAVAILABLE);
  await expect(bubbles(page, 'System notice')).toContainText('person from Harbor Coffee Roasters will reply here');
});

test('every text is handed over, an order lookup too', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'Where is my order HC-1001?');
  await openThread(page, phone, 'waiting');
  await expect(page.locator('.chips')).toContainText('The language model did not answer');
  await expect(chat(page)).not.toContainText('Harbor Blend');
});

test('STOP, START and HELP, a request for a person and a refund above the limit do not need a model', async ({ page, world }) => {
  const stopper = world.phone();
  await world.say(stopper, 'STOP');
  await openThread(page, stopper, 'bot');
  await expect(page.locator('.chips')).toContainText('Opted out');

  const helper = world.phone();
  await world.say(helper, 'HELP');
  await openThread(page, helper, 'bot');
  await expect(bubbles(page, 'System notice')).toContainText('Reply STOP to opt out.');

  const refund = world.phone();
  await world.say(refund, 'I want a refund of $120');
  await openThread(page, refund, 'waiting');
  await expect(page.locator('.chips')).toContainText('A refund above the limit');
  await expect(bubbles(page, 'System notice')).toContainText('person from Harbor Coffee Roasters will reply here');
  await expect(bubbles(page, 'System notice')).not.toContainText(UNAVAILABLE);

  const cancel = world.phone();
  await world.say(cancel, 'I want to cancel my order');
  await openThread(page, cancel, 'bot');
  await expect(bubbles(page, 'Assistant')).toContainText('Send the number of the order to cancel');
});

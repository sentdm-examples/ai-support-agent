import { expect, test } from '../../support/fixtures.ts';
import { bubbles, composer, openThread, timeline, threadOf } from '../../support/console.ts';

test('a UK sender is blocked by country and gets no reply @smoke', async ({ page, world }) => {
  const phone = world.foreignPhone();
  await world.say(phone, 'hello from the UK');
  await world.say(phone, 'what are your opening hours');
  await openThread(page, phone, 'bot');
  await expect(bubbles(page, 'Customer')).toHaveCount(2);
  await expect(bubbles(page, 'Assistant')).toHaveCount(0);
  await expect(bubbles(page, 'System notice')).toHaveCount(0);
  await expect(timeline(page)).toContainText('Customer text blocked by country');
  await expect(timeline(page)).toContainText('Reason: That country is not allowed on this line');
  await expect(timeline(page)).toContainText('The number is outside ALLOWED_COUNTRY_CODES, so the agent does not reply to it.');
  const detail = await threadOf(page, phone);
  expect(detail.messages.filter((m: { direction: string }) => m.direction === 'out')).toHaveLength(0);
  expect(detail.events.filter((e: { kind: string }) => e.kind === 'country_blocked'), 'one note a day, not one per text').toHaveLength(1);
});

test('a person cannot be handed a foreign number to text either, since the assistant never wrote to it', async ({ page, world }) => {
  const phone = world.foreignPhone();
  await world.say(phone, 'Let me talk to a person');
  await openThread(page, phone, 'bot');
  await page.getByRole('button', { name: 'Take', exact: true }).click();
  await expect(page.getByText('You took the thread.')).toBeVisible();
  await expect(composer(page)).toBeEnabled();
  await expect(page.locator('.chips')).toContainText('Held by');
});

test('STOP from a foreign number is still recorded', async ({ page, world }) => {
  const phone = world.foreignPhone();
  await world.say(phone, 'STOP');
  await openThread(page, phone, 'bot');
  await expect(page.locator('.chips')).toContainText('Opted out');
});

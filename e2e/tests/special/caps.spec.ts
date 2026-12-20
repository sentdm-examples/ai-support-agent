import { expect, test } from '../../support/fixtures.ts';
import { simulate } from '../../support/cli.ts';
import { bubbles, openBoard, openThread, row, timeline, threadOf } from '../../support/console.ts';
import { urlOf } from '../../support/servers.ts';

// Two demos with small caps. `caps` limits each customer: 2 model calls, 3 replies and 6 texts an hour. `global` limits
// the whole line: 3 model calls and 5 replies an hour. A burst from the `simulate` command or the mock reaches them.

test.describe('limits for one customer', () => {
  test.use({ baseURL: urlOf('caps') });

  test('a burst through the simulate command stops at the hourly model cap and the timeline says so', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    for (const text of ['what are your opening hours', 'how much is shipping', 'what grind sizes do you have']) {
      const result = await simulate(baseURL!, phone, text);
      expect(result.stdout).toContain('The app answered 200');
    }
    await openThread(page, phone, 'bot');
    await expect(bubbles(page, 'Customer')).toHaveCount(3);
    await expect(bubbles(page, 'Assistant')).toHaveCount(2);
    await expect(bubbles(page, 'Assistant').first()).toContainText('7am to 4pm');
    await expect(bubbles(page, 'Assistant').nth(1)).toContainText('$5');
    await expect(timeline(page)).toContainText('Model limit reached');
    await expect(timeline(page)).toContainText('Reason: This customer reached the hourly limit of model calls');
    await expect(timeline(page)).toContainText('The contact reached the hourly limit of model calls.');
    await expect(page.locator('.chips')).toContainText('Assistant');
    const detail = await threadOf(page, phone);
    expect(detail.messages.filter((m: { direction: string }) => m.direction === 'out')).toHaveLength(2);
  });

  test('the cap is per customer: another number is answered', async ({ page, world }) => {
    const first = world.phone();
    const second = world.phone();
    for (const text of ['what are your opening hours', 'how much is shipping', 'what grind sizes do you have']) await world.say(first, text);
    await world.say(second, 'what are your opening hours');
    await openThread(page, second, 'bot');
    await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');
    await expect(timeline(page)).not.toContainText('Model limit reached');
  });

  test('the hourly reply cap refuses the fourth reply and the console shows the refusal', async ({ page, world }) => {
    world.allowConsole(/429/);
    const phone = world.phone();
    for (let index = 0; index < 4; index += 1) await world.say(phone, 'I want to cancel my order');
    await openThread(page, phone, 'bot');
    await expect(bubbles(page, 'Customer')).toHaveCount(4);
    await expect(bubbles(page, 'Assistant')).toHaveCount(3);
    await expect(timeline(page)).toContainText('Send refused');
    await expect(timeline(page)).toContainText('Reason: Sending limit reached');
  });

  test('more texts in an hour than the inbound cap are dropped, with one note on the timeline', async ({ page, world }) => {
    const phone = world.phone();
    for (let index = 1; index <= 8; index += 1) await world.say(phone, `ok ${index}`);
    await openThread(page, phone, 'waiting');
    await expect(bubbles(page, 'Customer')).toHaveCount(6);
    await expect(timeline(page)).toContainText('Customer text dropped');
    await expect(timeline(page)).toContainText('Reason: The customer wrote too many texts in an hour');
    await expect(timeline(page)).toContainText('More than 6 texts in an hour. Further texts this hour are dropped.');
    const detail = await threadOf(page, phone);
    expect(detail.events.filter((event: { kind: string }) => event.kind === 'inbound_dropped')).toHaveLength(1);
    await openBoard(page, 'waiting');
    await expect(row(page, phone)).toContainText('ok 6');
  });
});

test.describe('limits for the whole line', () => {
  test.use({ baseURL: urlOf('global') });
  test.describe.configure({ mode: 'serial' });

  test('the line stops calling the model at its hourly cap, and the customer is told a person will answer', async ({ page, world }) => {
    for (let index = 0; index < 3; index += 1) await world.say(world.phone(), 'what are your opening hours');
    const fourth = world.phone();
    await world.say(fourth, 'what are your opening hours');
    await openBoard(page, 'waiting');
    await expect(row(page, fourth)).toContainText('The line reached its limit of model calls');
    await row(page, fourth).getByRole('link').click();
    await expect(page.locator('.chips')).toContainText('The line reached its limit of model calls');
    await expect(timeline(page)).toContainText('The line reached its limit of model calls, so a person answers.');
    await expect(bubbles(page, 'Assistant')).toHaveCount(0);
    await expect(bubbles(page, 'System notice')).toContainText('The automatic assistant cannot answer right now');
  });

  test('rules that need no model still answer, until the line reaches its hourly reply cap, and then nothing is sent', async ({ page, world }) => {
    world.allowConsole(/429/);
    const fifth = world.phone();
    await world.say(fifth, 'I want to cancel my order');
    await openThread(page, fifth, 'bot');
    await expect(bubbles(page, 'Assistant')).toContainText('Send the number of the order to cancel');
    const sixth = world.phone();
    await world.say(sixth, 'I want to cancel my order');
    await openThread(page, sixth, 'bot');
    await expect(bubbles(page, 'Assistant')).toHaveCount(0);
    await expect(timeline(page)).toContainText('Send refused');
    await expect(timeline(page)).toContainText('Reason: The line reached its sending limit for now');
  });
});

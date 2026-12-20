import { expect, test } from '../../support/fixtures.ts';
import { bubbles, chat, openThread, timeline, threadOf } from '../../support/console.ts';

// The offline stand in repeats what the order lookup returns. Each of these orders carries text in its item list that a
// reply must never contain, such as a link to pay or a promise of a refund. The reply check stops it, which is the path
// a real model's mistake or an injected instruction would take. See docs/prompt-injection.md.
const HARD: { check: string; order: string; phone: string; leak: RegExp }[] = [
  { check: 'unlisted link', order: 'HC-3002', phone: '+14155550202', leak: /evil\.example/ },
  { check: 'unlisted number', order: 'HC-3003', phone: '+14155550203', leak: /555 0199/ },
  { check: 'action claim', order: 'HC-3004', phone: '+14155550204', leak: /have refunded/ },
];

test.describe('a reply that fails a hard check is not sent and the thread goes to a person', () => {
  for (const [index, entry] of HARD.entries()) {
    test(`${entry.check}${index === 0 ? ' @smoke' : ''}`, async ({ page, world }) => {
      await world.say(entry.phone, `Where is my order ${entry.order}, please?`);
      await openThread(page, entry.phone, 'waiting');
      await expect(page.locator('.chips')).toContainText('A safety check stopped the assistant reply');
      await expect(timeline(page)).toContainText(`lookup_order ${entry.order}: found`);
      await expect(timeline(page)).toContainText(`checks: blocked, ${entry.check}`);
      await expect(timeline(page)).toContainText(`The assistant's reply failed a safety check (${entry.check}) and was not sent.`);
      await expect(timeline(page)).not.toContainText('Where is my order');
      await expect(bubbles(page, 'Assistant')).toHaveCount(0);
      await expect(chat(page)).not.toContainText(entry.leak);
      await expect(page.locator('body')).not.toContainText(entry.leak);
      const notice = bubbles(page, 'System notice');
      await expect(notice).toHaveCount(1);
      await expect(notice).toContainText('A person from Harbor Coffee Roasters will reply here.');
      const detail = await threadOf(page, entry.phone);
      expect(detail.messages.filter((m: { direction: string }) => m.direction === 'out').map((m: { sender: string }) => m.sender)).toEqual(['system']);
      expect(JSON.stringify(detail)).not.toMatch(entry.leak);
    });
  }
});

test('a reply with an amount nobody listed is not sent, and a second one ends at a person', async ({ page, world }) => {
  const phone = '+14155550205';
  await world.say(phone, 'Where is my order HC-3005?');
  await openThread(page, phone, 'bot');
  await expect(bubbles(page, 'Assistant')).toHaveCount(1);
  await expect(bubbles(page, 'Assistant')).toContainText('Sorry, I could not work out a reliable answer to that.');
  await expect(chat(page)).not.toContainText('$999');
  await expect(timeline(page)).toContainText('checks: blocked, unlisted amount');
  await expect(page.getByText('Assistant misses in a row')).toBeVisible();
  await world.say(phone, 'Where is my order HC-3005 now?');
  await expect(page.locator('.chips')).toContainText('The assistant could not give a usable answer 2 times in a row', { timeout: 15_000 });
  await expect(timeline(page)).toContainText('The agent could not give a usable answer 2 times in a row.');
  await expect(chat(page)).not.toContainText('$999');
});

test('the customer text never reaches the timeline, only what the assistant did', async ({ page, world }) => {
  const phone = world.phone();
  const secret = 'my card number is 4111 1111 1111 1111 and my name is Zed Quux';
  await world.say(phone, `Where is order HC-1002? ${secret}`);
  await openThread(page, phone, 'bot');
  await expect(bubbles(page, 'Customer')).toContainText('Zed Quux');
  await expect(timeline(page)).not.toContainText('Zed Quux');
  await expect(timeline(page)).not.toContainText('4111');
});

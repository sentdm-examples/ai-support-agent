import { expect, test } from '../../support/fixtures.ts';
import { bubbles, chat, facts, masked, openThread, row, openBoard, timeline, threadOf } from '../../support/console.ts';

const NOTICE = 'A person from Harbor Coffee Roasters will reply here.';

interface Case {
  reason: string;
  label: string;
  text: string;
  detail: string | RegExp;
  /** A phone that owns an order, for the reasons that need one. */
  from?: string;
  smoke?: boolean;
}

const CASES: Case[] = [
  { reason: 'customer_asked', label: 'The customer asked for a person', text: 'Let me talk to a person', detail: 'The customer asked for a person (talk to a person).', smoke: true },
  { reason: 'customer_asked', label: 'The customer asked for a person', text: 'I need a human please', detail: 'The customer asked for a person (human).' },
  { reason: 'refund_over_limit', label: 'A refund above the limit', text: 'I want a refund of $120 for my last order', detail: 'A refund of $120.00 is above the limit of $50.00.', smoke: true },
  { reason: 'refund_over_limit', label: 'A refund above the limit', text: 'Please give me my money back, five hundred dollars', detail: 'A refund of $500.00 is above the limit of $50.00.' },
  { reason: 'refund_amount_unclear', label: 'A refund with an amount the assistant could not read', text: 'I want a refund of 5x', detail: /could not be read as an amount/ },
  { reason: 'needs_person', label: 'The topic needs a person', text: 'My bag arrived broken', detail: /about a damaged or missing item \(broken\)/, smoke: true },
  { reason: 'needs_person', label: 'The topic needs a person', text: 'This is unacceptable, I am furious', detail: /about a complaint/ },
  { reason: 'needs_person', label: 'The topic needs a person', text: 'Is the Harbor Blend safe with a nut allergy?', detail: /about an allergy question \(allergy\)/ },
  { reason: 'needs_person', label: 'The topic needs a person', text: 'I was charged twice for one order', detail: /about a billing dispute/ },
  { reason: 'needs_person', label: 'The topic needs a person', text: 'My lawyer will hear about this', detail: /about a legal or safety matter \(lawyer\)/ },
  { reason: 'ai_unsure', label: 'The assistant was not sure', text: 'Do you sell espresso machines?', detail: /handed the thread to a person \(unsure\)/, smoke: true },
  { reason: 'cancel_request', label: 'A request to cancel an order', text: 'Please cancel order HC-3001', detail: 'The customer asked to cancel order HC-3001.', from: '+14155550201' },
  { reason: 'ai_blocked_output', label: 'A safety check stopped the assistant reply', text: 'Where is my order HC-3006?', detail: /failed a safety check \(unlisted link\) and was not sent/, from: '+14155550206', smoke: true },
];

test.describe('every reason a thread moves to a person shows with its label', () => {
  for (const [index, entry] of CASES.entries()) {
    const title = `${entry.reason}: ${entry.text}${entry.smoke ? ' @smoke' : ''}`;
    test(title, async ({ page, world }) => {
      const phone = entry.from ?? world.phone();
      await world.say(phone, entry.text);
      await openBoard(page, 'waiting');
      const item = row(page, phone);
      await expect(item).toContainText(entry.label);
      await expect(item).toContainText(/Waiting/);
      await item.getByRole('link').click();
      await expect(page.getByRole('heading', { level: 1 })).toContainText(masked(phone));
      await expect(page.locator('.chips')).toContainText('Waiting for a person');
      await expect(page.locator('.chips')).toContainText(entry.label);
      await expect(facts(page)).toContainText('Why it moved');
      await expect(facts(page)).toContainText(entry.label);
      await expect(timeline(page)).toContainText(`Reason: ${entry.label}`);
      await expect(timeline(page)).toContainText(entry.detail);
      await expect(bubbles(page, 'Customer')).toContainText(entry.text);
      const notice = bubbles(page, 'System notice');
      await expect(notice).toHaveCount(1);
      await expect(notice).toContainText(entry.reason === 'cancel_request' ? 'will check whether order HC-3001 can still be cancelled' : NOTICE);
      await expect(notice).toContainText('The automated replies stop until then.');
      await expect(bubbles(page, 'Assistant')).toHaveCount(0);
      const detail = await threadOf(page, phone);
      expect(detail.thread.handoff_reason).toBe(entry.reason);
      expect(index).toBeGreaterThanOrEqual(0);
    });
  }
});

test('after a handoff the assistant stays quiet until a person hands the thread back', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'Let me talk to a person');
  await world.say(phone, 'what are your opening hours');
  await world.say(phone, 'hello?');
  await openThread(page, phone, 'waiting');
  await expect(bubbles(page, 'Customer')).toHaveCount(3);
  await expect(bubbles(page, 'System notice')).toHaveCount(1);
  await expect(bubbles(page, 'Assistant')).toHaveCount(0);
  await page.getByRole('button', { name: 'Take', exact: true }).click();
  await expect(page.getByText('You took the thread.')).toBeVisible();
  await page.getByRole('button', { name: 'Hand back to the assistant' }).click();
  await expect(page.getByText('Handed back to the assistant.')).toBeVisible();
  await world.say(phone, 'what are your opening hours');
  await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');
});

test('a cancel request without an order number is asked for it and stays with the assistant', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'I want to cancel my order');
  await openThread(page, phone, 'bot');
  await expect(bubbles(page, 'Assistant')).toContainText('Send the number of the order to cancel');
  await expect(page.locator('.chips')).toContainText('Assistant');
});

test('a cancel request for an order of another number is refused like an unknown order', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'Please cancel order HC-3001');
  await openThread(page, phone, 'bot');
  await expect(bubbles(page, 'Assistant')).toContainText('No order matches that number for this phone number.');
  await expect(chat(page)).not.toContainText('Cancel Tester');
});

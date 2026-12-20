import { expect, test } from '../../support/fixtures.ts';
import { bubbles, chat, composer, openThread, timeline, threadOf } from '../../support/console.ts';
import { inboundEvent, postSigned } from '../../support/mock.ts';

const HELP_TEXT = 'Harbor Coffee Roasters support. Ask about hours, shipping, returns, subscriptions, grind sizes or an order';

const outgoing = (detail: { messages: { direction: string; sender: string; body: string }[] }) => detail.messages.filter((m) => m.direction === 'out');

test.describe('STOP, START and HELP', () => {
  test('STOP opts the customer out, and nothing more is sent to them @smoke', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'what are your opening hours');
    await world.say(phone, 'STOP');
    await world.say(phone, 'hello, are you there?');
    await openThread(page, phone, 'bot');
    await expect(page.locator('.chips')).toContainText('Opted out');
    await expect(timeline(page)).toContainText('Opted out');
    await expect(chat(page).locator('li.note-line').filter({ hasText: 'Opted out' })).toBeVisible();
    await expect(bubbles(page, 'Assistant')).toHaveCount(1);
    await expect(bubbles(page, 'Customer')).toHaveCount(3);
    const detail = await threadOf(page, phone);
    expect(outgoing(detail), 'only the answer before STOP').toHaveLength(1);
    expect(detail.thread.opted_out).toBe(true);
    await expect(page.locator('#thread-panel')).toHaveCount(0);
  });

  for (const word of ['stop', 'Stop.', 'STOP ALL', 'stop please', 'unsubscribe', 'Quit', 'END', 'cancel', 'stopall', 'revoke', 'optout', 'opt out']) {
    test(`"${word}" is an opt out`, async ({ page, world }) => {
      const phone = world.phone();
      await world.say(phone, word);
      await openThread(page, phone, 'bot');
      await expect(page.locator('.chips')).toContainText('Opted out');
      expect(outgoing(await threadOf(page, phone))).toHaveLength(0);
    });
  }

  for (const text of ['please stop', 'do not stop the delivery', 'I would like to cancel my order HC-3001', 'stopwatch']) {
    test(`"${text}" is not an opt out`, async ({ page, world }) => {
      const phone = world.phone();
      await world.say(phone, text);
      await page.goto('/#/board/bot');
      const detail = await threadOf(page, phone);
      expect(detail.thread.opted_out).toBe(false);
    });
  }

  test('START opts the customer back in and the assistant answers again', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'STOP');
    await world.say(phone, 'what are your opening hours');
    await world.say(phone, 'START');
    await world.say(phone, 'what are your opening hours');
    await openThread(page, phone, 'bot');
    await expect(page.locator('.chips')).not.toContainText('Opted out');
    await expect(timeline(page)).toContainText('Opted back in');
    await expect(chat(page).locator('li.note-line').filter({ hasText: 'Opted back in' })).toBeVisible();
    await expect(bubbles(page, 'Assistant')).toHaveCount(1);
    await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');
  });

  test('HELP gets the help text, and so does INFO', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'HELP');
    await world.say(phone, 'info');
    await openThread(page, phone, 'bot');
    const help = bubbles(page, 'System notice');
    await expect(help).toHaveCount(2);
    await expect(help.first()).toContainText(HELP_TEXT);
    await expect(help.first()).toContainText('Reply STOP to opt out.');
    await expect(bubbles(page, 'Assistant')).toHaveCount(0);
  });

  test('HELP is answered even after STOP, and the customer stays opted out', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'STOP');
    await world.say(phone, 'HELP');
    await openThread(page, phone, 'bot');
    await expect(bubbles(page, 'System notice')).toContainText(HELP_TEXT);
    await expect(page.locator('.chips')).toContainText('Opted out');
  });

  test('an opted out customer cannot be written to by a person', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await world.say(phone, 'STOP');
    await openThread(page, phone, 'waiting');
    await page.getByRole('button', { name: 'Take', exact: true }).click();
    await expect(page.getByText('You took the thread.')).toBeVisible();
    await expect(page.getByText('The customer opted out')).toBeVisible();
    await expect(composer(page)).toBeDisabled();
    const detail = await threadOf(page, phone);
    const refused = await page.context().request.post(`/api/threads/${detail.thread.id}/reply`, { data: { text: 'hello there' } });
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toMatchObject({ code: 'opted_out' });
  });

  test('YES from an opted out customer does not opt them back in, because Sent does not treat it as a keyword', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'STOP');
    await world.say(phone, 'yes');
    await world.say(phone, 'what are your opening hours');
    await openThread(page, phone, 'bot');
    await expect(page.locator('.chips')).toContainText('Opted out');
    const detail = await threadOf(page, phone);
    expect(detail.thread.opted_out).toBe(true);
    expect(outgoing(detail)).toHaveLength(0);
    await expect(timeline(page)).not.toContainText('Opted back in');
  });

  for (const word of ['UNSTOP', 'subscribe', 'START']) {
    test(`${word} opts a customer back in`, async ({ page, world }) => {
      const phone = world.phone();
      await world.say(phone, 'STOP');
      await world.say(phone, word);
      await openThread(page, phone, 'bot');
      await expect(page.locator('.chips')).not.toContainText('Opted out');
      await expect(timeline(page)).toContainText('Opted back in');
    });
  }
});

test.describe("Sent's own consent events", () => {
  const consent = (phone: string, event: string, payload: Record<string, unknown>) => ({
    field: 'contact',
    event,
    timestamp: new Date().toISOString(),
    payload: { phone_number: phone, ...payload },
  });

  test('contact.opt_out and contact.opt_in change the consent shown in the console', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'what are your opening hours');
    expect((await postSigned(baseURL!, consent(phone, 'contact.opt_out', { opt_out: true }))).status).toBe(200);
    await openThread(page, phone, 'bot');
    await expect(page.locator('.chips')).toContainText('Opted out');
    await expect(timeline(page)).toContainText('Source: sent.');
    expect((await postSigned(baseURL!, consent(phone, 'contact.opt_in', { opt_out: false }))).status).toBe(200);
    await expect(async () => {
      await page.reload();
      await expect(page.locator('.chips')).not.toContainText('Opted out', { timeout: 1000 });
    }).toPass();
  });

  test('only the two documented event names change consent, and the opt_out flag decides when it is present', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'what are your opening hours');
    const ignored = [
      consent(phone, 'contact.opted_out', {}),
      consent(phone, 'contact.unsubscribed', {}),
      consent(phone, 'templates.unsubscribe_review', {}),
      consent(phone, 'contact.help', { opt_out: true }),
      consent(phone, 'contact.custom_keyword', { opt_out: true }),
    ];
    for (const event of ignored) expect((await postSigned(baseURL!, event)).status).toBe(200);
    expect((await threadOf(page, phone)).thread.opted_out, 'no invented event name changed consent').toBe(false);
    // The flag wins over the name when they disagree.
    await postSigned(baseURL!, consent(phone, 'contact.opt_out', { opt_out: false }));
    expect((await threadOf(page, phone)).thread.opted_out, 'an opt_out event with opt_out false is not an opt out').toBe(false);
    await postSigned(baseURL!, consent(phone, 'contact.opt_in', { opt_out: true }));
    expect((await threadOf(page, phone)).thread.opted_out, 'an opt_in event with opt_out true is an opt out').toBe(true);
  });

  test('a delivery status event with a similar name is not a consent change', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'what are your opening hours');
    const response = await postSigned(baseURL!, { ...inboundEvent(phone, 'x'), field: 'templates', event: 'templates.subscribed', payload: { phone_number: phone } });
    expect(response.status).toBe(200);
    expect((await threadOf(page, phone)).thread.opted_out).toBe(false);
  });
});

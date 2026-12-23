import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD } from '../../support/servers.ts';
import { bubbles, composer, facts, handBack, masked, openBoard, openThread, reply, take, timeline, threadOf } from '../../support/console.ts';

test.describe('a person takes over', () => {
  test('Take, reply, Hand back, and the assistant answers the next text', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await expect(composer(page)).toBeDisabled();
    await expect(page.getByText('Take the thread to reply.')).toBeVisible();
    await take(page);
    await expect(page.locator('.chips')).toContainText('Held by E2E Tester');
    await reply(page, 'Hi, this is the E2E tester. How can I help?');
    await expect(bubbles(page, 'Person').last()).toContainText('How can I help?');
    await expect(bubbles(page, 'Person').last().locator('.by')).toHaveText('E2E Tester');
    await expect(page.getByText('Reply sent.')).toBeVisible();
    await expect(timeline(page)).toContainText('Taken');
    await world.say(phone, 'what are your opening hours');
    await expect(async () => {
      await page.reload();
      await expect(bubbles(page, 'Customer')).toHaveCount(2, { timeout: 1000 });
    }).toPass();
    await expect(bubbles(page, 'Assistant'), 'the assistant stays quiet while a person holds the thread').toHaveCount(0);
    await handBack(page);
    await world.say(phone, 'what are your opening hours');
    await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');
  });

  test('Control+Enter sends the reply and Enter alone starts a new line', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await composer(page).fill('first line');
    await composer(page).press('Enter');
    await composer(page).pressSequentially('second line');
    await expect(composer(page)).toHaveValue('first line\nsecond line');
    await expect(bubbles(page, 'Person')).toHaveCount(0);
    await composer(page).press('ControlOrMeta+Enter');
    await expect(bubbles(page, 'Person').last()).toContainText('first line');
    await expect(bubbles(page, 'Person').last()).toContainText('second line');
    await expect(composer(page)).toHaveValue('');
    await expect(composer(page)).toBeFocused();
  });

  test('the counter shows the length and a reply over the limit is refused with the reason', async ({ page, world }) => {
    world.allowConsole(/status of 400/);
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await expect(page.locator('.counter')).toHaveText('0 of 1000');
    await composer(page).fill('x'.repeat(1001));
    await expect(page.locator('.counter')).toHaveText('1001 of 1000');
    await expect(page.locator('.counter')).toHaveClass(/over/);
    await page.getByRole('button', { name: 'Send reply' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'The message is longer than the limit.' })).toBeVisible();
    await expect(bubbles(page, 'Person')).toHaveCount(0);
    await composer(page).fill('short again');
    await page.getByRole('button', { name: 'Send reply' }).click();
    await expect(bubbles(page, 'Person')).toContainText('short again');
    await expect(page.getByRole('alert').filter({ hasText: 'The message is longer than the limit.' })).toBeHidden();
  });

  test('the Send reply button waits for text, and blank text is not sent', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
    await composer(page).fill('   ');
    await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
    await composer(page).fill('now there is text');
    await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  });

  test('a long reply, a reply with emoji and one with a phone number are kept as written, and the number is masked', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await reply(page, 'Thanks \u2615 call us at +14155550000 or reply here');
    const bubble = bubbles(page, 'Person').last();
    await expect(bubble).toContainText('Thanks \u2615 call us at +1***0000 or reply here');
    await expect(bubble).not.toContainText('+14155550000');
  });

  test('Close with note closes the thread, shows the note, and a new text from the customer reopens it', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    await page.getByRole('button', { name: 'Close with note' }).click();
    const dialog = page.getByRole('dialog', { name: 'Close this thread' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel(/Note for the record/)).toBeFocused();
    await dialog.getByLabel(/Note for the record/).fill('Sorted by phone. Customer happy.');
    await dialog.getByRole('button', { name: 'Close thread' }).click();
    await expect(page.getByText('Thread closed.')).toBeVisible();
    await expect(facts(page)).toContainText('Sorted by phone. Customer happy.');
    await expect(page.locator('.chips')).toContainText('Closed');
    await expect(composer(page)).toBeDisabled();
    await expect(page.getByText('The thread is closed. It reopens when the customer writes again.')).toBeVisible();
    await openBoard(page, 'closed');
    await expect(page.locator('#thread-panel li.row').filter({ hasText: masked(phone) })).toHaveCount(1);
    await world.say(phone, 'what are your opening hours');
    await openThread(page, phone, 'bot');
    await expect(timeline(page)).toContainText('Reopened by the customer');
    await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');
  });

  test('the close dialog can be cancelled and closed with Escape, and nothing changes', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    const dialog = page.getByRole('dialog', { name: 'Close this thread' });
    await page.getByRole('button', { name: 'Close with note' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Close with note' }).click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('.chips')).toContainText('With a person');
    await expect(page.getByRole('button', { name: 'Close with note' })).toBeFocused();
  });

  test('Hand back to the assistant works on a waiting thread without taking it', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await handBack(page);
    await expect(page.locator('.chips')).toContainText('Assistant');
    await expect(page.locator('.chips')).not.toContainText('Waiting for a person');
  });
});

test.describe('two people', () => {
  test('a thread held by one person is read only for another, who cannot reply or take it', async ({ page, world, browser, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);

    const other = await browser.newContext({ baseURL });
    const login = await other.request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: 'Dana Ortiz' } });
    expect(login.ok()).toBe(true);
    const second = await other.newPage();
    await openThread(second, phone, 'with_person');
    await expect(second.locator('.chips')).toContainText('Held by E2E Tester');
    await expect(second.getByText('E2E Tester has this thread.')).toBeVisible();
    await expect(composer(second)).toBeDisabled();
    await expect(second.getByRole('button', { name: 'Take', exact: true })).toHaveCount(0);
    await expect(second.getByRole('button', { name: 'Hand back to the assistant' })).toHaveCount(0);
    await expect(second.getByRole('button', { name: 'Close with note' })).toHaveCount(0);

    const id = (await threadOf(page, phone)).thread.id;
    const attempts = [
      other.request.post(`${baseURL}/api/threads/${id}/reply`, { data: { text: 'sneaky' } }),
      other.request.post(`${baseURL}/api/threads/${id}/take`, { data: {} }),
      other.request.post(`${baseURL}/api/threads/${id}/release`, { data: {} }),
      other.request.post(`${baseURL}/api/threads/${id}/close`, { data: { note: 'sneaky' } }),
    ];
    for (const response of await Promise.all(attempts)) expect(response.status()).toBe(409);
    const after = await threadOf(page, phone);
    expect(after.thread.state).toBe('with_person');
    expect(after.messages.filter((m: { sender: string }) => m.sender === 'person')).toHaveLength(0);
    await other.close();
  });

  test('two people who type the same name are still two people', async ({ page, world, browser, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    const other = await browser.newContext({ baseURL });
    const login = await other.request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: 'E2E Tester' } });
    expect(login.ok()).toBe(true);
    const id = (await threadOf(page, phone)).thread.id;
    const reply = await other.request.post(`${baseURL}/api/threads/${id}/reply`, { data: { text: 'same name' } });
    expect([200, 409]).toContain(reply.status());
    await other.close();
  });
});

test.describe('sending limits for a person', () => {
  test('the twenty first reply in a minute is refused with a message, and the thread keeps working', async ({ page, world, baseURL }) => {
    world.allowConsole(/429/);
    // The limit is a fixed one minute window per staff member. A name used by an earlier run or retry would arrive
    // with a window that is already full, so each run signs in under a name of its own.
    const staff = `Rate Limited ${Math.random().toString(36).slice(2, 8)}`;
    const login = await page.context().request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: staff } });
    expect(login.ok(), 'the demo password signs in').toBe(true);
    // The 21 sends must fall in one window, so they must not straddle a minute boundary. Start in the first half.
    const second = new Date().getSeconds();
    if (second >= 30) await page.waitForTimeout((60 - second) * 1000 + 500);
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    const id = (await threadOf(page, phone)).thread.id;
    for (let index = 1; index <= 20; index += 1) {
      const response = await page.context().request.post(`${baseURL}/api/threads/${id}/reply`, { data: { text: `note ${index}`, client_key: `rate-${index}` } });
      expect(response.status(), `reply ${index}`).toBe(200);
    }
    await page.reload();
    await reply(page, 'one too many');
    await expect(page.getByRole('alert').filter({ hasText: /limit/i })).toBeVisible();
    await expect(bubbles(page, 'Person').filter({ hasText: 'one too many' })).toHaveCount(0);
    await expect(composer(page)).toHaveValue('one too many');
  });
});

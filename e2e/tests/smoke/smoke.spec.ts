import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD } from '../../support/servers.ts';
import { bubbles, composer, openBoard, openThread, reply, take, timeline } from '../../support/console.ts';

// The smoke subset for Firefox, WebKit and WebKit with an iPhone 13 profile. Each test makes its own customer, so the
// order does not matter and the three engines can share the code. Each engine has its own demo.

test.describe('sign in', () => {
  test.use({ signedIn: false });

  test('a name and the demo password open the console', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sign in');
    await page.getByLabel('Your name').fill('Smoke Tester');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('#staff')).toHaveText('Signed in as Smoke Tester');
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
  });
});

test('a text that asks for a person shows on the waiting board with its reason', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'Let me talk to a person');
  await openBoard(page, 'waiting');
  const rowOfPhone = page.locator('#thread-panel li.row').filter({ hasText: `${phone.slice(0, 2)}***${phone.slice(-4)}` });
  await expect(rowOfPhone).toContainText('The customer asked for a person');
});

test('an order lookup answers the owner of the order', async ({ page, world }) => {
  await world.say('+14155550221', 'Where is my order HC-3021?');
  await openThread(page, '+14155550221', 'bot');
  await expect(bubbles(page, 'Assistant')).toContainText('Order HC-3021 is on its way.');
  await expect(timeline(page)).toContainText('lookup_order HC-3021: found');
});

test('a handoff sends the fixed notice and the thread waits for a person', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'I need a human please');
  await openThread(page, phone, 'waiting');
  await expect(bubbles(page, 'System notice')).toContainText('A person from Harbor Coffee Roasters will reply here.');
  await expect(composer(page)).toBeDisabled();
});

test('a person takes the thread and replies', async ({ page, world }) => {
  const phone = world.phone();
  await world.say(phone, 'Let me talk to a person');
  await openThread(page, phone, 'waiting');
  await take(page);
  await reply(page, 'Hi, this is the smoke tester. How can I help?');
  await expect(bubbles(page, 'Person').last()).toContainText('How can I help?');
  await expect(page.getByText('Reply sent.')).toBeVisible();
});

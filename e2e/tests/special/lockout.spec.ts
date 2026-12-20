import type { Page } from '@playwright/test';
import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD, urlOf } from '../../support/servers.ts';

// The lockout counts wrong passwords by address, and every test here comes from the same address, so this demo has
// its own server and the tests run in order. Five wrong passwords lock the address for five minutes.
test.use({ baseURL: urlOf('lockout'), signedIn: false });
test.describe.configure({ mode: 'serial' });

async function wrong(page: Page) {
  await page.locator('#password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('four wrong passwords, a right one and four more do not lock anybody out, because a right password clears the count', async ({ page, world }) => {
  world.allowConsole(/401/);
  await page.goto('/login');
  for (let index = 0; index < 4; index += 1) {
    await wrong(page);
    await expect(page.getByRole('alert')).toHaveText('That password is not right.');
  }
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  for (let index = 0; index < 4; index += 1) {
    await wrong(page);
    await expect(page.getByRole('alert')).toHaveText('That password is not right.');
  }
});

test('the fifth wrong password locks the address, and then even the right password is refused with a wait time', async ({ page, world, baseURL }) => {
  world.allowConsole(/401|429/);
  await page.goto('/login');
  await wrong(page);
  await expect(page.getByRole('alert')).toHaveText('That password is not right.');
  // Six tries in this window: the sixth is refused before the password is looked at.
  await wrong(page);
  await expect(page.getByRole('alert')).toHaveText('Too many attempts. Try again in a few minutes.');
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Too many attempts. Try again in a few minutes.');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();

  const api = await page.context().request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: 'x' } });
  expect(api.status()).toBe(429);
  expect(Number(api.headers()['retry-after'])).toBeGreaterThan(0);
  expect(await api.json()).toMatchObject({ code: 'rate_limited' });
  const threads = await page.context().request.get(`${baseURL}/api/threads`);
  expect(threads.status(), 'the lockout did not sign anybody in').toBe(401);
  expect((await page.context().cookies()).filter((cookie) => cookie.name === 'support_admin_session')).toHaveLength(0);
});

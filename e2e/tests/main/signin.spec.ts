import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD, SEEDED_STAFF } from '../../support/servers.ts';

test.use({ signedIn: false });

test.describe('sign in and out', () => {
  test('a name and the demo password open the console @smoke', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sign in');
    await expect(page.getByLabel('Your name')).toHaveValue(SEEDED_STAFF);
    await page.getByLabel('Your name').fill('E2E Tester');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/#?\/?$|\/$/);
    await expect(page.locator('#staff')).toHaveText('Signed in as E2E Tester');
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });

  test('a wrong password is refused with a message and the field is selected', async ({ page, world }) => {
    world.allowConsole(/401/);
    await page.goto('/login');
    await page.locator('#password').fill('not the password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('That password is not right.');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('#password')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
  });

  test('an empty password asks for the password without calling the server', async ({ page }) => {
    await page.goto('/login');
    let calls = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/login')) calls += 1;
    });
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter the password.');
    expect(calls).toBe(0);
  });

  test('Show and Hide reveal the password field', async ({ page }) => {
    await page.goto('/login');
    const field = page.locator('#password');
    await expect(field).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(field).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(field).toHaveAttribute('type', 'password');
  });

  test('Enter in the password field signs in', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#password').fill(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page.locator('#staff')).toHaveText(`Signed in as ${SEEDED_STAFF}`);
  });

  test('Sign out ends the session, and the old cookie no longer works @smoke', async ({ page, context, baseURL }) => {
    await page.goto('/login');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    const before = (await context.cookies()).filter((cookie) => cookie.name === 'support_admin_session');
    expect(before).toHaveLength(1);
    expect(before[0].httpOnly).toBe(true);
    expect(before[0].sameSite).toBe('Strict');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await context.cookies()).filter((cookie) => cookie.name === 'support_admin_session')).toHaveLength(0);
    await context.addCookies([{ name: before[0].name, value: before[0].value, url: baseURL! }]);
    const replay = await context.request.get(`${baseURL}/api/threads`);
    expect(replay.status(), 'a revoked session cookie is refused').toBe(401);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a signed in browser that opens the sign in page goes to the console', async ({ page, context, baseURL }) => {
    const login = await context.request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: 'E2E Tester' } });
    expect(login.ok()).toBe(true);
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
  });

  test('the name is cleaned and shown as text, never as markup', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Your name').fill('  Dana   <b>Ortiz</b> ');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('#staff')).toHaveText('Signed in as Dana <b>Ortiz</b>');
    await expect(page.locator('#staff b')).toHaveCount(0);
  });

  test('a console page sends a signed out browser to the sign in page', async ({ page }) => {
    for (const hash of ['#/board/waiting', '#/readiness', '#/orders', '#/thread/abc']) {
      await page.goto(`/${hash}`);
      await expect(page).toHaveURL(/\/login$/);
    }
  });
});

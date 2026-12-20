import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD } from '../../support/servers.ts';
import { composer, openBoard, openThread, row, take } from '../../support/console.ts';

// Safari only Tabs to links and buttons when a system setting is on, so the Tab order is checked in the other engines.
const NO_TAB_TO_BUTTONS = 'Safari does not Tab to links and buttons unless the system setting is on';

test.describe('the sign in page by keyboard', () => {
  test.use({ signedIn: false });

  test('the password field has focus on arrival, Shift+Tab goes back through the name to the skip link, Tab goes forward through Show to Sign in', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', NO_TAB_TO_BUTTONS);
    await page.goto('/login');
    await expect(page.locator('#password')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#name')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('link', { name: 'Skip to the sign in form' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.locator('#password')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Show password' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
  });

  test('typing the password and pressing Enter signs in', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('#password')).toBeFocused();
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeVisible();
  });
});

test.describe('the console by keyboard', () => {
  test('Shift+Tab from the heading reaches the skip link, and Enter on it moves focus to the content', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', NO_TAB_TO_BUTTONS);
    await openBoard(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Threads' })).toBeFocused();
    const skip = page.getByRole('link', { name: 'Skip to the content' });
    for (let step = 0; step < 8 && !(await skip.evaluate((node) => node === document.activeElement)); step += 1) await page.keyboard.press('Shift+Tab');
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#view')).toBeFocused();
  });

  test('the arrow keys move between the tabs of the board and each tab shows its own list', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openBoard(page, 'waiting');
    const waiting = page.getByRole('tab', { name: /^Waiting/ });
    await waiting.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: /^With a person/, selected: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: /^Assistant/, selected: true })).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: /^Closed/, selected: true })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.getByRole('tab', { name: /^Waiting/, selected: true })).toBeFocused();
    await expect(row(page, phone)).toHaveCount(1);
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: /^Closed/, selected: true })).toBeFocused();
    await expect(page).toHaveURL(/#\/board\/closed$/);
    await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tab-closed');
    await expect(row(page, phone)).toHaveCount(0);
  });

  test('Enter on a row opens the thread and focus lands on its heading', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openBoard(page, 'waiting');
    await row(page, phone).getByRole('link').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('a thread can be taken, answered and closed without a mouse', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await page.getByRole('button', { name: 'Take', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(composer(page)).toBeEnabled();
    await composer(page).focus();
    await page.keyboard.type('typed by keyboard');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(page.getByText('Reply sent.')).toBeVisible();
    await expect(composer(page)).toBeFocused();
    await page.getByRole('button', { name: 'Close with note' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Close this thread' })).toBeVisible();
    await expect(page.getByLabel(/Note for the record/)).toBeFocused();
    await page.keyboard.type('closed by keyboard');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Close thread' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Thread closed.')).toBeVisible();
    await expect(page.locator('.chips')).toContainText('Closed');
  });

  test('the controls have names and the message list can be scrolled with the keyboard', async ({ page, world }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    await openThread(page, phone, 'waiting');
    await take(page);
    for (const name of ['Hand back to the assistant', 'Close with note', 'Send reply']) await expect(page.getByRole('button', { name })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Message list' })).toHaveAttribute('tabindex', '0');
  });
});

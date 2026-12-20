import { expect, type Locator, type Page } from '@playwright/test';

export type Tab = 'waiting' | 'with_person' | 'bot' | 'closed';
export const TAB_LABEL: Record<Tab, string> = { waiting: 'Waiting', with_person: 'With a person', bot: 'Assistant', closed: 'Closed' };

/** The console shows `+14155550132` as `+1***0132`. */
export const masked = (phone: string): string => `${phone.slice(0, 2)}***${phone.slice(-4)}`;

export async function openBoard(page: Page, tab: Tab = 'waiting'): Promise<void> {
  await page.goto(`/#/board/${tab}`);
  await expect(page.getByRole('tab', { name: new RegExp(`^${TAB_LABEL[tab]}`), selected: true })).toBeVisible();
}

export const row = (page: Page, phone: string): Locator => page.locator('#thread-panel li.row').filter({ hasText: masked(phone) });

/** Opens a thread the way a person does: the tab it is in, then its row. */
export async function openThread(page: Page, phone: string, tab: Tab): Promise<void> {
  await openBoard(page, tab);
  await row(page, phone).getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(masked(phone));
}

/** The chat as a list of the bubbles and notes in it. */
export const chat = (page: Page): Locator => page.getByRole('log', { name: 'Messages' });
export const timeline = (page: Page): Locator => page.getByRole('list', { name: 'Timeline of state changes' });
/** The bubbles of one sender. A person's bubble is labelled with the name, so it is found by its class. */
export const bubbles = (page: Page, sender: 'Customer' | 'Assistant' | 'Person' | 'System notice'): Locator =>
  sender === 'Person'
    ? chat(page).locator('li.bubble.person')
    : chat(page).locator('li.bubble').filter({ has: page.locator('.by', { hasText: new RegExp(`^${sender}`) }) });
export const composer = (page: Page): Locator => page.getByRole('textbox', { name: 'Reply to the customer' });
export const facts = (page: Page): Locator => page.getByRole('complementary', { name: 'Thread details' });

export async function take(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Take', exact: true }).click();
  await expect(page.getByText('You took the thread.')).toBeVisible();
  await expect(composer(page)).toBeEnabled();
}

export async function reply(page: Page, text: string): Promise<void> {
  await composer(page).fill(text);
  await page.getByRole('button', { name: /^(Send reply|Queue the reply)$/ }).click();
}

export async function handBack(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Hand back to the assistant' }).click();
  await expect(page.getByText('Handed back to the assistant.')).toBeVisible();
}

/** The number on a board card, by its label. */
export const stat = (page: Page, label: string): Locator => page.locator('.stats .stat').filter({ hasText: label }).locator('span').first();

/** The whole API-side thread of a phone, read through the signed in browser context. */
export async function threadOf(page: Page, phone: string): Promise<any> {
  const listing = await (await page.context().request.get('/api/threads?state=all&limit=200')).json();
  const found = listing.threads.filter((entry: { phone: string }) => entry.phone === masked(phone));
  expect(found, `one thread for ${masked(phone)}`).toHaveLength(1);
  return (await page.context().request.get(`/api/threads/${found[0].id}`)).json();
}

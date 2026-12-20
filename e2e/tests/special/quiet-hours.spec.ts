import { expect, test } from '../../support/fixtures.ts';
import { liveChecklist } from '../../support/cli.ts';
import { bubbles, composer, facts, openBoard, openThread, take, timeline, threadOf } from '../../support/console.ts';
import { expectBrowserAgrees, playGuide } from '../../support/guide.ts';
import { advanceClock, clockNow } from '../../support/mock.ts';
import { PASSWORD, urlOf } from '../../support/servers.ts';

// This demo has quiet hours on (21:00 to 08:00 in New York) and a clock that stands at 22:00 until a test moves it.
// The tests run in order and move the clock forward, never back. The timer that releases held texts is turned off, so
// the release is the button on the board.
test.use({ baseURL: urlOf('quiet') });
test.describe.configure({ mode: 'serial' });

const HELD = 'Held for quiet hours';
const RELEASE_AT = '8:00 AM EST';
let held: string;
let stopped: string;
let whatsapp: string;
let staffHeld: string;

test('the clock stands at 22:00 in New York and the console says quiet hours hold texts', async ({ page, baseURL }) => {
  expect(await clockNow(baseURL!)).toBe('2026-12-15T03:00:00+00:00');
  await page.goto('/#/readiness');
  const quiet = page.locator('.ready-list li').filter({ hasText: 'Quiet hours' });
  await expect(quiet).toContainText('OK');
  await expect(quiet).not.toContainText('Quiet hours are off');
});

test('an assistant reply in quiet hours is held with its release time, and the board counts it', async ({ page, world }) => {
  held = world.phone();
  await world.say(held, 'what are your opening hours');
  await openBoard(page, 'bot');
  await expect(page.getByText(/1 text is held until quiet hours end\./)).toBeVisible();
  await openThread(page, held, 'bot');
  const answer = bubbles(page, 'Assistant');
  await expect(answer).toContainText('7am to 4pm');
  await expect(answer.locator('.ticks')).toContainText(HELD);
  await expect(answer).toContainText(`goes out ${RELEASE_AT}`);
  await expect(timeline(page)).toContainText('Text held');
  await expect(timeline(page)).toContainText('Reason: Held until quiet hours end');
  await expect(timeline(page)).toContainText('Quiet hours. The text goes out at 08:00 EST.');
  const detail = await threadOf(page, held);
  expect(detail.messages.filter((m: { status: string }) => m.status === 'held')).toHaveLength(1);
});

test('the reply to HELP is never held, and WhatsApp has no quiet hours', async ({ page, world }) => {
  const help = world.phone();
  await world.say(help, 'HELP');
  whatsapp = world.phone();
  await world.say(whatsapp, 'what are your opening hours', 'whatsapp');
  await openThread(page, help, 'bot');
  await expect(bubbles(page, 'System notice')).toContainText('Reply STOP to opt out.');
  await expect(bubbles(page, 'System notice').locator('.ticks')).not.toContainText(HELD);
  await openThread(page, whatsapp, 'bot');
  await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');
  await expect(bubbles(page, 'Assistant').locator('.ticks')).not.toContainText(HELD);
  await expect(facts(page)).toContainText('Open until');
});

test('a person who replies in quiet hours is told the text is held, and queues it', async ({ page, world }) => {
  staffHeld = world.phone();
  await world.say(staffHeld, 'Let me talk to a person');
  await openThread(page, staffHeld, 'waiting');
  await take(page);
  await expect(page.getByText('Quiet hours are on, so the text is held until 08:00 EST.')).toBeVisible();
  await expect(page.getByText('You can write the reply now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Queue the reply' })).toBeDisabled();
  await composer(page).fill('We will look into it first thing.');
  await page.getByRole('button', { name: 'Queue the reply' }).click();
  await expect(page.getByText('Quiet hours are on, so the text is held until 08:00 EST.').first()).toBeVisible();
  const mine = bubbles(page, 'Person').last();
  await expect(mine).toContainText('We will look into it first thing.');
  await expect(mine.locator('.ticks')).toContainText(HELD);
});

test('a customer who sends STOP while a text is held never receives it', async ({ page, world }) => {
  stopped = world.phone();
  await world.say(stopped, 'what are your opening hours');
  await world.say(stopped, 'STOP');
  await openThread(page, stopped, 'bot');
  await expect(bubbles(page, 'Assistant').locator('.ticks')).toContainText(HELD);
  await expect(page.locator('.chips')).toContainText('Opted out');
});

test('the Send held texts button before the end of quiet hours sends nothing', async ({ page }) => {
  await openBoard(page, 'bot');
  await page.getByRole('button', { name: 'Send held texts that are due' }).click();
  await expect(page.getByText('Sent 0, still held 0, dropped 0.')).toBeVisible();
  await expect(page.getByText(/texts are held until quiet hours end\./)).toBeVisible();
});

test('the live checklist reads 9 of 9 while quiet hours hold the replies, and the page agrees', async ({ page, world, baseURL }) => {
  test.setTimeout(120_000);
  const phone = '+14155550212';
  await playGuide(page, world.say, phone, 'HC-3012', 'HC-1001', { reply: true });
  const result = await liveChecklist(baseURL!, phone, 'HC-3012', 'HC-1001');
  expect(result.summary).toBe('9 of 9 passed.');
  expect(result.code).toBe(0);
  expect(result.lines.every((line) => line.ok)).toBe(true);
  await expectBrowserAgrees(page, phone, result.lines, true);
});

test('when quiet hours end, the button sends the held texts once and drops the one for the customer who sent STOP', async ({ page, baseURL }) => {
  const now = await advanceClock(baseURL!, 10 * 3600 + 5 * 60);
  expect(now).toBe('2026-12-15T13:05:00+00:00');
  await openBoard(page, 'bot');
  const note = page.getByText(/texts? (is|are) held until quiet hours end\./);
  await expect(note).toBeVisible();
  await page.getByRole('button', { name: 'Send held texts that are due' }).click();
  await expect(page.getByText(/^Sent \d+, still held 0, dropped \d+\.$/)).toBeVisible();
  await expect(note).toBeHidden();

  await openThread(page, held, 'bot');
  await expect(bubbles(page, 'Assistant').locator('.ticks')).not.toContainText(HELD);
  await expect(bubbles(page, 'Assistant').locator('.ticks')).toContainText(/Queued|Sent|Delivered/);
  const detail = await threadOf(page, held);
  expect(detail.messages.filter((m: { direction: string }) => m.direction === 'out').map((m: { status: string }) => m.status)).toEqual(['queued']);

  await openThread(page, stopped, 'bot');
  await expect(bubbles(page, 'Assistant').locator('.ticks')).toContainText('Cancelled');
  await expect(timeline(page)).toContainText('Held text dropped');
  await expect(timeline(page)).toContainText('A held text was dropped because the thread or the contact changed.');

  await openThread(page, staffHeld, 'with_person');
  await expect(bubbles(page, 'Person').last().locator('.ticks')).toContainText(/Queued|Sent|Delivered/);
  await expect(page.getByText('The reply goes out as soon as you send it.')).toBeVisible();
});

test('after the release there is nothing left to send, and nothing goes out twice', async ({ page, baseURL }) => {
  await openBoard(page, 'bot');
  await expect(page.getByText(/held until quiet hours end\./)).toBeHidden();
  const response = await page.context().request.post(`${baseURL}/api/flush`, { data: {} });
  expect(await response.json()).toEqual({ sent: 0, cancelled: 0, held_again: 0, failed: 0 });
});

test('a WhatsApp window that closed after 24 hours offers the template, and the customer is not held by quiet hours', async ({ page, baseURL }) => {
  await advanceClock(baseURL!, 20 * 3600);
  // A session lasts 12 hours of the app's clock, which has now moved on, so the person signs in again.
  const login = await page.context().request.post(`${baseURL}/api/login`, { data: { password: PASSWORD, name: 'E2E Tester' } });
  expect(login.ok()).toBe(true);
  await openThread(page, whatsapp, 'bot');
  await page.getByRole('button', { name: 'Take', exact: true }).click();
  await expect(page.getByText('You took the thread.')).toBeVisible();
  await expect(page.getByText('The WhatsApp 24 hour window is closed, so free text cannot be sent.')).toBeVisible();
  await expect(composer(page)).toBeDisabled();
  await expect(facts(page)).toContainText('Closed since');
  const template = page.getByRole('button', { name: 'Send follow up template' });
  await expect(template).toBeEnabled();
  await template.click();
  await expect(page.getByText('Follow up template sent.')).toBeVisible();
  const sent = bubbles(page, 'Person').last();
  await expect(sent).toContainText('Template support_follow_up');
  await expect(sent.locator('.ticks')).not.toContainText(HELD);
  await expect(timeline(page)).toContainText('Taken');
});


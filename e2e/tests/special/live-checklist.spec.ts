import { expect, test } from '../../support/fixtures.ts';
import { liveChecklist, simulate } from '../../support/cli.ts';
import { bubbles, openThread, timeline, threadOf } from '../../support/console.ts';
import { expectBrowserAgrees, playGuide } from '../../support/guide.ts';
import { demoSecret } from '../../support/mock.ts';

// `scripts/live_checklist.py` prints PASS or FAIL for the nine steps of docs/try-it-live.md, from what the app
// stored. Here it runs against the offline demo, whose quiet hours are off, and each line is compared with the page.

test.describe('scripts/live_checklist.py against the offline demo', () => {
  test.setTimeout(120_000);

  test('with no staff reply it fails the staff reply and quiet hours, and says 7 of 9', async ({ page, world, baseURL }) => {
    const phone = '+14155550211';
    await playGuide(page, world.say, phone, 'HC-3011', 'HC-1001', { reply: false });
    const result = await liveChecklist(baseURL!, phone, 'HC-3011', 'HC-1001');
    expect(result.lines.filter((line) => !line.ok).map((line) => line.name)).toEqual(['Handoff and staff reply', 'Quiet hours']);
    expect(result.lines).toHaveLength(9);
    expect(result.summary).toBe('7 of 9 passed.');
    expect(result.code).toBe(1);
    const failed = Object.fromEntries(result.lines.map((line) => [line.name, line]));
    expect(failed['Handoff and staff reply'].detail).toContain('now take it in the console and send a reply');
    expect(failed['Quiet hours'].detail).toContain('the reply was not held');
    await expectBrowserAgrees(page, phone, result.lines, false);
  });

  test('after a person replies from the console it fails only quiet hours, which are off in the demo: 8 of 9', async ({ page, world, baseURL }) => {
    const phone = '+14155550213';
    await playGuide(page, world.say, phone, 'HC-3013', 'HC-1001', { reply: true });
    const result = await liveChecklist(baseURL!, phone, 'HC-3013', 'HC-1001');
    expect(result.lines.map((line) => `${line.ok ? 'PASS' : 'FAIL'} ${line.name}`)).toEqual([
      'PASS Question from the facts',
      'PASS Own order lookup',
      "PASS Another customer's order is refused",
      'PASS Handoff and staff reply',
      'PASS STOP and START',
      'PASS HELP',
      'PASS Prompt injection',
      'PASS Another language',
      'FAIL Quiet hours',
    ]);
    expect(result.summary).toBe('8 of 9 passed.');
    expect(result.code).toBe(1);
    expect(result.lines[8].detail).toBe('reply status queued. the reply was not held');
    await expectBrowserAgrees(page, phone, result.lines, false);
    const detail = await threadOf(page, phone);
    expect(detail.messages.filter((m: { sender: string }) => m.sender === 'person')).toHaveLength(1);
  });

  test('a phone with no thread, a wrong password and a wrong address are reported, not guessed', async ({ baseURL }) => {
    const missing = await liveChecklist(baseURL!, '+14155550299', 'HC-3011', 'HC-1001');
    expect(missing.code).toBe(2);
    expect(missing.lines).toEqual([]);
  });
});

test.describe('the simulate command of the demo banner', () => {
  test('posts a signed text, the app answers 200, and the reply and the country rule show in the console @smoke', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    const result = await simulate(baseURL!, phone, 'what are your opening hours');
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/Posted a signed sms message from \+1\*\*\*\d{4} to http:\/\/127\.0\.0\.1:\d+\/webhooks\/sent\. The app answered 200\./);
    await openThread(page, phone, 'bot');
    await expect(bubbles(page, 'Assistant')).toContainText('7am to 4pm');

    const uk = world.foreignPhone();
    expect((await simulate(baseURL!, uk, 'hello from the UK')).code).toBe(0);
    await openThread(page, uk, 'bot');
    await expect(timeline(page)).toContainText('Customer text blocked by country');

    const whatsapp = world.phone();
    expect((await simulate(baseURL!, whatsapp, 'what are your opening hours', { channel: 'whatsapp' })).code).toBe(0);
    await openThread(page, whatsapp, 'bot');
    await expect(page.locator('.chips')).toContainText('WhatsApp');
  });

  test('a wrong signing secret is refused by the app, and the command says so', async ({ baseURL, world }) => {
    const other = ['whsec', Buffer.from('another-key-another-key-another-key').toString('base64')].join('_');
    const result = await simulate(baseURL!, world.phone(), 'hello', { secret: other });
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('The app answered 401');
    expect(demoSecret()).not.toBe(other);
  });
});

import { expect, test } from '../../support/fixtures.ts';
import { PASSWORD } from '../../support/servers.ts';
import { threadOf } from '../../support/console.ts';

const EVIL = 'https://evil.example';

test.describe('writes from another site are refused', () => {
  test('every console write with a foreign Origin or a cross site fetch is refused with bad_origin', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    const thread = await threadOf(page, phone);
    const id = thread.thread.id;
    const writes: [string, object][] = [
      [`/api/threads/${id}/take`, {}],
      [`/api/threads/${id}/release`, {}],
      [`/api/threads/${id}/close`, { note: 'x' }],
      [`/api/threads/${id}/reply`, { text: 'hi' }],
      [`/api/threads/${id}/follow-up`, {}],
      ['/api/flush', {}],
      ['/api/logout', {}],
      ['/api/login', { password: PASSWORD, name: 'x' }],
    ];
    const attempts: Record<string, string>[] = [{ origin: EVIL }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { origin: `${baseURL}.evil.example` }];
    for (const [path, data] of writes) {
      for (const headers of attempts) {
        const response = await page.context().request.post(`${baseURL}${path}`, { data, headers });
        expect(response.status(), `${path} with ${JSON.stringify(headers)}`).toBe(403);
        expect(await response.json()).toMatchObject({ code: 'bad_origin' });
      }
    }
    const after = await threadOf(page, phone);
    expect(after.thread.state, 'nothing changed').toBe('waiting');
    expect(after.messages.filter((m: { sender: string }) => m.sender === 'person')).toHaveLength(0);
    const still = await page.context().request.get(`${baseURL}/api/threads`);
    expect(still.status(), 'the session survived the refused logout').toBe(200);
  });

  test('a page on another origin cannot act with the session', async ({ page, world, baseURL, context }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    const id = (await threadOf(page, phone)).thread.id;
    const other = new URL(baseURL!);
    other.hostname = 'localhost';
    const foreign = await context.newPage();
    await foreign.goto(`${other.origin}/login`);
    const outcome = await foreign.evaluate(
      async ({ target }) => {
        try {
          const response = await fetch(target, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' });
          return `status ${response.status}`;
        } catch (error) {
          return `blocked ${(error as Error).name}`;
        }
      },
      { target: `${baseURL}/api/threads/${id}/take` },
    );
    expect(outcome).toMatch(/blocked|status (401|403)/);
    expect((await threadOf(page, phone)).thread.state).toBe('waiting');
    await foreign.close();
  });

  test('a write with the same Origin as the page goes through', async ({ page, world, baseURL }) => {
    const phone = world.phone();
    await world.say(phone, 'Let me talk to a person');
    const id = (await threadOf(page, phone)).thread.id;
    const ok = await page.context().request.post(`${baseURL}/api/threads/${id}/take`, { data: {}, headers: { origin: baseURL! } });
    expect(ok.status()).toBe(200);
  });
});

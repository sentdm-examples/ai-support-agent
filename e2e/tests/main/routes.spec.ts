import { expect, test } from '../../support/fixtures.ts';
import { inboundEvent, postSigned } from '../../support/mock.ts';
import { threadOf } from '../../support/console.ts';

test.use({ signedIn: false });

const PROTECTED: [string, string][] = [
  ['GET', '/api/summary'],
  ['GET', '/api/threads'],
  ['GET', '/api/threads?state=waiting'],
  ['GET', '/api/threads/abc'],
  ['POST', '/api/threads/abc/take'],
  ['POST', '/api/threads/abc/release'],
  ['POST', '/api/threads/abc/close'],
  ['POST', '/api/threads/abc/reply'],
  ['POST', '/api/threads/abc/follow-up'],
  ['POST', '/api/flush'],
  ['GET', '/api/readiness'],
  ['GET', '/api/orders'],
];

test.describe('route authorization', () => {
  for (const [method, path] of PROTECTED) {
    test(`${method} ${path} refuses a request with no session @smoke`, async ({ request }) => {
      const response = await request.fetch(path, { method, data: method === 'POST' ? {} : undefined });
      expect(response.status()).toBe(401);
      expect(await response.json()).toMatchObject({ code: 'unauthorized' });
      expect(await response.text()).not.toMatch(/\+1\d{10}|HC-\d{4}/);
    });
  }

  test('a forged or tampered session cookie is refused', async ({ request, baseURL }) => {
    const forged = ['999999999999.aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbb.U2Ft.AAAA', 'junk', '', 'a.b.c.d.e'];
    for (const value of forged) {
      const response = await request.get(`${baseURL}/api/threads`, { headers: { cookie: `support_admin_session=${value}` } });
      expect(response.status(), `cookie ${value}`).toBe(401);
    }
  });

  test('the open routes are the health check, the session probe, the pages and the signed webhook', async ({ request }) => {
    expect((await request.get('/healthz')).status()).toBe(200);
    const session = await (await request.get('/api/session')).json();
    expect(session).toMatchObject({ required: true, signed_in: false, staff: null });
    expect((await request.get('/login')).status()).toBe(200);
    expect((await request.get('/')).status()).toBe(200);
    expect(await (await request.get('/')).text()).not.toMatch(/\+1\d{10}|HC-\d{4}/);
  });

  test('there is no API documentation, no cron route without a secret and no directory listing', async ({ request }) => {
    for (const path of ['/docs', '/redoc', '/openapi.json', '/api/cron/flush', '/static/', '/static/js/../../db.py', '/.env']) {
      const response = await request.get(path);
      expect([404, 307, 308, 405], path).toContain(response.status());
    }
  });

  test('pages carry the security headers', async ({ request }) => {
    const response = await request.get('/login');
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("script-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('no-referrer');
    const api = await request.get('/api/session');
    expect(api.headers()['cache-control']).toBe('no-store');
  });
});

test.describe('the webhook takes only a signed event', () => {
  test.use({ signedIn: true });

  test('an unsigned post is refused', async ({ request, baseURL }) => {
    const response = await request.post(`${baseURL}/webhooks/sent`, { data: inboundEvent('+14155550990', 'hello') });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'missing_headers' });
  });

  test('a signature made with another key is refused and changes nothing', async ({ baseURL, world }) => {
    const other = ['whsec', Buffer.from('another-key-another-key-another-key').toString('base64')].join('_');
    const response = await postSigned(baseURL!, inboundEvent(world.phone(), 'hello'), { secret: other });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'invalid_signature' });
  });

  test('a body changed after signing is refused', async ({ baseURL, world }) => {
    const response = await postSigned(baseURL!, inboundEvent(world.phone(), 'hello'), { tamper: true });
    expect(response.status).toBe(401);
  });

  test('a signed event older than five minutes is refused', async ({ baseURL, world }) => {
    const old = Math.floor(Date.now() / 1000) - 600;
    const response = await postSigned(baseURL!, inboundEvent(world.phone(), 'hello'), { timestamp: old });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'timestamp_out_of_range' });
  });

  test('a replay of one signed event is handled once', async ({ baseURL, world, page }) => {
    const phone = world.phone();
    const event = inboundEvent(phone, 'what are your opening hours');
    const id = `msg_${phone.slice(-4)}replay`;
    expect((await postSigned(baseURL!, event, { id })).status).toBe(200);
    const second = await postSigned(baseURL!, event, { id });
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ result: 'duplicate' });
    const thread = await threadOf(page, phone);
    expect(thread.messages.filter((m: { direction: string }) => m.direction === 'in')).toHaveLength(1);
    expect(thread.messages.filter((m: { direction: string }) => m.direction === 'out')).toHaveLength(1);
  });
});

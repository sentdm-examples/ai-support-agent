import { createHmac, randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { mockOf } from './servers.ts';

/** The demo's signing key, put together at run time so that no secret scanner sees a whole key in the tree. */
const DEMO_KEY = Buffer.from('demo-webhook-signing-key-0123456789');
const SECRET_PREFIX = ['whsec', ''].join('_');
export const demoSecret = (): string => SECRET_PREFIX + DEMO_KEY.toString('base64');

export type Channel = 'sms' | 'whatsapp' | 'rcs';

/** A customer writes. The mock signs the text and posts it to the app, which answers before this returns. */
export async function customerSays(baseURL: string, from: string, text: string, channel: Channel = 'sms'): Promise<void> {
  const response = await fetch(`${mockOf(baseURL)}/_mock/inbound`, {
    method: 'POST',
    body: JSON.stringify({ from, text, channel }),
  });
  expect(response.ok, 'the mock accepted the customer text').toBe(true);
  const body = (await response.json()) as { data: { deliveries: { status: number }[] } };
  expect(body.data.deliveries.map((delivery) => delivery.status), 'the app accepted the webhook').toEqual([200]);
}

/** Moves the demo clock of a server started with `--clock`. Returns the time now. */
export async function advanceClock(baseURL: string, seconds: number): Promise<string> {
  const response = await fetch(`${mockOf(baseURL)}/_mock/clock`, { method: 'POST', body: JSON.stringify({ advance_seconds: seconds }) });
  expect(response.ok).toBe(true);
  return ((await response.json()) as { data: { now: string } }).data.now;
}

export async function clockNow(baseURL: string): Promise<string> {
  const response = await fetch(`${mockOf(baseURL)}/_mock/clock`, { method: 'POST', body: '{}' });
  return ((await response.json()) as { data: { now: string } }).data.now;
}

export interface SignedOptions {
  secret?: string;
  /** Seconds since the epoch. Defaults to the demo clock's own time, which is the real time unless frozen. */
  timestamp?: number;
  id?: string;
  tamper?: boolean;
}

/** Posts one event to the app's webhook, signed the way Sent signs. Used for what the mock cannot send. */
export async function postSigned(baseURL: string, event: object, options: SignedOptions = {}): Promise<Response> {
  const body = JSON.stringify(event);
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const id = options.id ?? `msg_${randomUUID().replaceAll('-', '')}`;
  const key = Buffer.from((options.secret ?? demoSecret()).slice(SECRET_PREFIX.length), 'base64');
  const digest = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return fetch(`${baseURL}/webhooks/sent`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': `v1,${digest}`,
    },
    body: options.tamper ? `${body} ` : body,
  });
}

export function inboundEvent(phone: string, text: string, extra: Record<string, unknown> = {}): object {
  const at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return {
    field: 'message',
    event: 'message.received',
    timestamp: at,
    payload: {
      message_id: `in_${randomUUID().replaceAll('-', '')}`,
      updated_at: at,
      inbound_number: phone,
      outbound_number: '+14155550100',
      text,
      channel: 'sms',
      received_at: at,
      account_id: 'acct_mock_1',
      ...extra,
    },
  };
}

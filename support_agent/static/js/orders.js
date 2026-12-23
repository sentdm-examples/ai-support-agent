import { api, errorMessage } from './api.js';
import { h, replace } from './dom.js';
import { money, present } from './format.js';
import { emptyState } from './parts.js';

/**
 * @typedef {{ number: string, customer_name: string, phone: string, status: string, items: string, eta: string | null, total_cents: number }} Order
 */

/**
 * @param {HTMLElement} root
 * @param {{ arg: string }} _params
 * @param {import('./app.js').Context} ctx
 * @returns {() => void}
 */
export function mount(root, _params, ctx) {
  const body = h('div', { class: 'card pad table-wrap', role: 'region', 'aria-label': 'Orders table', tabindex: '0', 'aria-live': 'polite' }, h('p', { class: 'muted', text: 'Loading orders.' }));

  replace(
    root,
    h(
      'section',
      { class: 'band pad' },
      h('p', { class: 'eyebrow', text: present ? 'Support line' : 'Demo data' }),
      h('h1', { class: 'mt-14', text: 'Orders' }),
      h('p', {
        class: 'lede mt-14',
        text: 'The assistant looks up orders here with its order tool. It shows an order only to the number it belongs to.',
      }),
    ),
    h('section', { class: 'band pad' }, body),
  );

  async function load() {
    try {
      /** @type {Order[]} */
      const orders = await api('/api/orders');
      if (orders.length === 0) {
        replace(body, emptyState('No orders.', 'The demo orders are added when the demo or the tests start.'));
        return;
      }
      replace(
        body,
        h(
          'table',
          {},
          h('caption', { class: 'visually-hidden', text: present ? 'Orders' : 'Demo orders' }),
          h('thead', {}, h('tr', {}, ['Order', 'Customer', 'Number', 'Status', 'Items', 'Arrives', 'Total'].map((label) => h('th', { scope: 'col', text: label })))),
          h(
            'tbody',
            {},
            orders.map((order) =>
              h(
                'tr',
                {},
                h('td', { class: 'num', text: order.number }),
                h('td', { text: order.customer_name }),
                h('td', { class: 'num', text: order.phone }),
                h('td', { text: order.status }),
                h('td', { text: order.items }),
                h('td', { text: order.eta ?? 'Not set' }),
                h('td', { class: 'num', text: money(order.total_cents) }),
              ),
            ),
          ),
        ),
      );
    } catch (error) {
      replace(body, h('p', { class: 'alert-error', role: 'alert', text: errorMessage(error) }));
    }
  }

  load().then(() => ctx.focusHeading());
  return () => {};
}

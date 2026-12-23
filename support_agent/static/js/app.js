import { api, errorMessage } from './api.js';
import * as board from './board.js';
import { $, h, replace, toast } from './dom.js';
import { configure, present } from './format.js';
import * as orders from './orders.js';
import * as readiness from './readiness.js';
import * as thread from './thread.js';

/**
 * @typedef {{ required: boolean, signed_in: boolean, staff: string | null, default_staff: string, business_name: string, timezone: string, sandbox: boolean, max_message_chars: number, handoff_after_misses: number, model: string, model_is_language_model: boolean, model_ready: boolean }} Session
 * @typedef {{ session: Session, focusHeading: () => void }} Context
 * @typedef {{ mount: (root: HTMLElement, params: { arg: string }, ctx: Context) => () => void }} View
 */

const root = $('#view');

/** @type {Record<string, { view: View, nav: string }>} */
const ROUTES = {
  board: { view: board, nav: 'nav-board' },
  thread: { view: thread, nav: 'nav-board' },
  readiness: { view: readiness, nav: 'nav-readiness' },
  orders: { view: orders, nav: 'nav-orders' },
};

/** @type {() => void} */
let dispose = () => {};
/** @type {Session} */
let session;

function focusHeading() {
  const heading = root.querySelector('h1');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    /** @type {HTMLElement} */ (heading).focus({ preventScroll: true });
  }
}

function render() {
  dispose();
  dispose = () => {};
  const [name = 'board', arg = ''] = window.location.hash.replace(/^#\/?/, '').split('/');
  const route = ROUTES[name] ?? ROUTES.board;
  for (const link of document.querySelectorAll('.tabnav a')) {
    if (link.id === route.nav) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  replace(root);
  dispose = route.view.mount(root, { arg }, { session, focusHeading });
}

async function start() {
  session = await api('/api/session');
  configure({ timezone: session.timezone, handoffAfterMisses: session.handoff_after_misses });
  if (session.required && !session.signed_in) {
    window.location.replace('/login');
    return;
  }
  $('#business').textContent = session.business_name;
  document.title = `${session.business_name} support console`;
  const mode = $('#mode');
  mode.textContent = session.sandbox ? 'Sandbox' : 'Live';
  mode.className = `mode ${session.sandbox ? 'sandbox' : 'live'}`;
  mode.title = session.sandbox ? 'Sandbox mode. Nothing is delivered to a phone.' : 'Live mode. Texts reach real phones.';
  const model = $('#model');
  model.textContent = session.model_is_language_model ? session.model : 'Offline stand in';
  model.className = `mode ${session.model_is_language_model && session.model_ready ? 'live' : 'sandbox'}`;
  if (!session.model_is_language_model) model.title = 'A rule based stand in answers. It is not a language model.';
  else if (!session.model_ready) model.title = 'No model key is set, so every customer text goes to a person.';
  else model.title = `The language model that answers: ${session.model}.`;
  $('#staff').textContent = session.staff ? `Signed in as ${session.staff}` : '';
  if (present) {
    document.body.classList.add('present');
    $('#notice').hidden = false;
  }

  if (session.required) {
    const signOut = $('#signout');
    signOut.hidden = false;
    signOut.addEventListener('click', async () => {
      try {
        await api('/api/logout', { method: 'POST' });
        window.location.assign('/login');
      } catch (error) {
        toast(errorMessage(error));
      }
    });
  }

  window.addEventListener('hashchange', render);
  render();
}

start().catch((error) => {
  replace(root, h('section', { class: 'band pad' }, h('p', { class: 'alert-error', role: 'alert', text: errorMessage(error) })));
});

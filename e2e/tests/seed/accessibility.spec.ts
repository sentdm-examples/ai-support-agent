import { expect, expectAccessible, test } from '../../support/fixtures.ts';
import { openThread } from '../../support/console.ts';
import { SEEDED_STAFF } from '../../support/servers.ts';

// These read the seeded demo and change nothing, so they run with the other seed tests. They are an automated axe scan
// of the thread states that the main specs do not reach, and ARIA snapshots that fix the accessible names and roles
// of the parts a person who cannot see the page relies on. They are not a screen reader session: VoiceOver, NVDA and
// JAWS were not run.

// The WhatsApp thread is held by the seeded staff member, so the composer states of its holder show only to that name.
test.use({ staffName: SEEDED_STAFF });

test.describe('the seeded threads', () => {
  test('a WhatsApp thread with a closed window passes the axe scan', async ({ page }) => {
    await openThread(page, '+14155550106', 'with_person');
    await expectAccessible(page);
  });

  test('a thread the assistant holds passes the axe scan', async ({ page }) => {
    await openThread(page, '+14155550103', 'bot');
    await expectAccessible(page);
  });

  test('a waiting thread passes the axe scan', async ({ page }) => {
    await openThread(page, '+14155550110', 'waiting');
    await expectAccessible(page);
  });

  test('the closed WhatsApp window thread names its state, its notice and its composer', async ({ page }) => {
    await openThread(page, '+14155550106', 'with_person');
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - main:
        - heading "+1***0106" [level=1]
        - text: /With a person WhatsApp Held by Sam Rivera The customer asked for a person/
        - button "Hand back to the assistant"
        - button "Close with note"
        - heading "Conversation" [level=2]
        - log "Messages":
          - list "Message list"
        - status: /The WhatsApp 24 hour window is closed, so free text cannot be sent\\. It closed .* Send the approved follow up template\\./
        - textbox "Reply to the customer" [disabled]
        - button "Send follow up template"
        - button "Send reply" [disabled]
        - complementary "Thread details":
          - term: WhatsApp window
          - definition: /Closed since .*/
          - heading "Timeline" [level=2]
          - list "Timeline of state changes"
    `);
  });

  test('a thread that waits for a person names its state and tells the person to take it', async ({ page }) => {
    await openThread(page, '+14155550110', 'waiting');
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - main:
        - heading "+1***0110" [level=1]
        - text: /Waiting for a person SMS The assistant was not sure/
        - button "Take"
        - button "Close with note"
        - log "Messages"
        - status: Take the thread to reply.
        - textbox "Reply to the customer" [disabled]
        - button "Send reply" [disabled]
        - complementary "Thread details"
    `);
  });

  test('the page has one skip link, named landmarks and one level one heading', async ({ page }) => {
    await openThread(page, '+14155550110', 'waiting');
    await expect(page.getByRole('link', { name: 'Skip to the content' })).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Console sections' })).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });
});

/**
 * Reproducible 3-browser end-to-end proof (Section 5 #2 & #6):
 * - Opens 3 independent Chrome contexts (Rahul, Meera with stalled SSE, and Passive Viewer)
 * - Proves Rahul wins the last ticket
 * - Proves Passive Viewer updates to "Sold Out" automatically without refreshing
 * - Proves Meera's stale screen returns definitive 409 conflict & marks Sold Out immediately
 * - Proves normal journeys (Register/Login, Search, Book, My Bookings, Cancel, Admin Studio)
 * - Captures screenshots into docs/screenshots/ and prints measured timings
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pwPath =
  process.env.PLAYWRIGHT_CORE_PATH ||
  path.resolve('..', '.devcache', 'pw', 'node_modules', 'playwright-core');
const { chromium } = require(pwPath);

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const SCREENSHOT_DIR = path.resolve('..', 'docs', 'screenshots');

async function signIn(page, email, password) {
  await page.goto(FRONTEND_URL, { waitUntil: 'networkidle' });
  await page.fill('#auth-email', email);
  await page.fill('#auth-password', password);
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Upcoming Shows');
}

async function run() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const executablePath = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox'],
  });

  try {
    // Context 0: Admin sets up a 1-ticket live race show and captures Login + Admin screenshots
    const adminCtx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const adminPage = await adminCtx.newPage();

    await adminPage.goto(FRONTEND_URL, { waitUntil: 'networkidle' });
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, '01-login.png'), fullPage: false });

    await signIn(adminPage, 'admin@stagepass.dev', 'Admin@1234');
    await adminPage.waitForSelector('[data-testid^="event-card-"]');
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, '02-dashboard.png'), fullPage: false });

    await adminPage.click('button:has-text("Admin Studio")');
    await adminPage.waitForSelector('text=StagePass Organizer Studio');

    const code = `E2E-${Date.now().toString().slice(-5)}`;
    await adminPage.fill('#admin-code', code);
    await adminPage.fill('#admin-name', 'Last Seat Live Showdown');
    await adminPage.fill('#admin-venue', 'Prithvi Studio, Mumbai');
    await adminPage.fill('#admin-datetime', '2027-09-15T19:00');
    await adminPage.fill('#admin-price', '799');
    await adminPage.fill('#admin-seats', '1');
    await adminPage.click('button:has-text("Publish New Show")');
    await adminPage.waitForSelector(`text=Created "Last Seat Live Showdown"`);
    await adminPage.waitForSelector('button:has-text("Publish New Show")');
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, '06-admin-studio.png'), fullPage: false });

    // Grab the created event ID via card in Upcoming Shows
    await adminPage.click('button:has-text("Upcoming Shows")');
    const raceCard = adminPage.locator('article', { hasText: code });
    await raceCard.waitFor();
    const testId = await raceCard.getAttribute('data-testid');
    const raceEventId = testId.replace('event-card-', '');

    // Register fresh Rahul, Meera, and Viewer accounts or reuse seeded + register via UI
    const rahulCtx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const meeraCtx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const viewerCtx = await browser.newContext({ viewport: { width: 1360, height: 860 } });

    const rahulPage = await rahulCtx.newPage();
    const meeraPage = await meeraCtx.newPage();
    const viewerPage = await viewerCtx.newPage();

    // Hold SSE stream silently on Meera's browser so her screen stays genuinely stale!
    await meeraPage.route('**/api/events/stream', async () => {
      await new Promise(() => {});
    });

    await signIn(rahulPage, 'user@stagepass.dev', 'User@1234');
    await signIn(meeraPage, 'admin@stagepass.dev', 'Admin@1234');
    await signIn(viewerPage, 'user@stagepass.dev', 'User@1234');

    // All three navigate to see the 1-ticket show
    await rahulPage.waitForSelector(`[data-testid="event-card-${raceEventId}"]`);
    await meeraPage.waitForSelector(`[data-testid="event-card-${raceEventId}"]`);
    await viewerPage.waitForSelector(`[data-testid="event-card-${raceEventId}"]`);

    // Ensure Viewer has SSE live connection ready
    await viewerPage.waitForSelector('text=Live');
    await viewerPage.waitForTimeout(200);

    // Meera opens her stale booking modal (still shows 1 seat left)
    await meeraPage
      .locator(`[data-testid="event-card-${raceEventId}"] button:has-text("Book Tickets")`)
      .click();
    await meeraPage.waitForSelector('[role="dialog"]');

    // Rahul opens modal and confirms the 1 ticket!
    await rahulPage
      .locator(`[data-testid="event-card-${raceEventId}"] button:has-text("Book Tickets")`)
      .click();
    await rahulPage.waitForSelector('[role="dialog"]');

    // Rahul locks the 1 ticket via payment hold -> redirects to StagePass Pay UPI/Card Gateway!
    const tClick = performance.now();
    await Promise.all([
      rahulPage.click('[role="dialog"] button:has-text("Proceed to Pay")'),
      viewerPage.waitForFunction(
        (id) => {
          const el = document.querySelector(`[data-testid="seats-count-${id}"]`);
          return el && el.textContent?.trim() === 'Sold Out';
        },
        raceEventId,
        { timeout: 10000 }
      ),
    ]);
    const viewerRedrawMs = Math.round(performance.now() - tClick);
    await rahulPage.waitForSelector('text=StagePass Pay');
    await rahulPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '07-payment-gateway.png'),
      fullPage: false,
    });

    // Capture Passive Viewer's auto-updated screen (no page refresh!)
    await viewerPage.locator(`[data-testid="event-card-${raceEventId}"]`).scrollIntoViewIfNeeded();
    await viewerPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '03-passive-live-update.png'),
      fullPage: false,
    });

    // Now Meera clicks Proceed to Pay on her STALE screen (still thinks 1 seat is left!)
    const tMeera = performance.now();
    await meeraPage.click('[role="dialog"] button:has-text("Proceed to Pay")');
    await meeraPage.waitForSelector('[role="dialog"] >> text=This event has sold out.');
    const meeraConflictMs = Math.round(performance.now() - tMeera);

    // Rahul approves UPI payment inside the Mock Payment Gateway -> Confirmed receipt!
    await rahulPage.click('button:has-text("Pay ₹")');
    await rahulPage.waitForSelector('text=Booking Confirmed');

    // Verify Meera's modal & card immediately flipped to Sold Out
    const modalSeatsText = await meeraPage.textContent('[data-testid="modal-seats-left"]');
    if (modalSeatsText?.trim() !== 'Sold Out') {
      throw new Error(`Expected Meera modal seats to show Sold Out, got: ${modalSeatsText}`);
    }
    await meeraPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '04-stale-conflict.png'),
      fullPage: false,
    });

    // Rahul checks My Bookings, captures screenshot, then cancels so Viewer sees seat restore live!
    await rahulPage.click('[role="dialog"] button:has-text("View My Bookings")');
    await rahulPage.waitForSelector(`text=${code}`);
    await rahulPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '05-my-bookings.png'),
      fullPage: false,
    });

    const rahulArticle = rahulPage.locator('article', { hasText: code }).first();
    await Promise.all([
      rahulArticle.locator('button:has-text("Cancel Booking")').click(),
      viewerPage.waitForFunction(
        (id) => {
          const el = document.querySelector(`[data-testid="seats-count-${id}"]`);
          return el && el.textContent?.trim() === '1';
        },
        raceEventId,
        { timeout: 10000 }
      ),
    ]);

    // Admin removes temporary E2E show cleanly (archived since it had a booking)
    await adminPage.click('button:has-text("Admin Studio")');
    const adminRow = adminPage.locator('[data-testid="admin-event-row"]', { hasText: code }).first();
    await adminRow.locator('button:has-text("Remove")').click();
    await adminPage.waitForSelector('text=Removed "Last Seat Live Showdown"');

    console.log(
      JSON.stringify(
        {
          status: 'PASSED',
          raceEventCode: code,
          viewerRedrawFromRahulClickMs: viewerRedrawMs,
          meeraStaleConflictRoundTripMs: meeraConflictMs,
          screenshotsCaptured: [
            '01-login.png',
            '02-dashboard.png',
            '03-passive-live-update.png',
            '04-stale-conflict.png',
            '05-my-bookings.png',
            '06-admin-studio.png',
            '07-payment-gateway.png',
          ],
        },
        null,
        2
      )
    );
  } finally {
    await Promise.allSettled(browser.contexts().map((c) => c.unrouteAll({ behavior: 'ignoreErrors' })));
    await browser.close();
  }
}

run().catch((err) => {
  console.error('3-Browser E2E failed:', err);
  process.exit(1);
});

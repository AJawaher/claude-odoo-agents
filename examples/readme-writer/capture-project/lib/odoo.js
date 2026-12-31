// Odoo helpers: login (unrecorded), menu navigation, idle waits, failure reporting.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { clickWithHighlight, wait } = require('./overlay');

function env() {
  const url = process.env.ODOO_URL, user = process.env.ODOO_USER, pwd = process.env.ODOO_PASSWORD;
  if (!url || !user || !pwd) {
    throw new Error('Set ODOO_URL, ODOO_USER and ODOO_PASSWORD (and optionally ODOO_DB) in your terminal first.');
  }
  return { url: url.replace(/\/$/, ''), db: process.env.ODOO_DB, user, pwd };
}

// Logs in from a separate, unrecorded browser context and saves the session to stateFile.
async function login(stateFile) {
  const { url, db, user, pwd } = env();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${url}/web/login${db ? `?db=${encodeURIComponent(db)}` : ''}`);
    await page.locator('input[name="login"]').fill(user);
    await page.locator('input[name="password"]').fill(pwd);
    await Promise.all([
      page.waitForURL((u) => !u.pathname.startsWith('/web/login'), { timeout: 30000 }),
      page.locator('button[type="submit"]').first().click(),
    ]);
    await page.locator('.o_main_navbar').waitFor({ timeout: 30000 });
    await context.storageState({ path: stateFile });
  } finally {
    await browser.close();
  }
}

// Waits until Odoo is not busy: no block-UI, no loading indicator, network quiet.
async function waitIdle(page, humanMs = 450) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => {
    const busy = document.querySelector('.o_blockUI, .o_loading_indicator, .o-main-components-container .o_loading');
    return !busy || busy.offsetParent === null;
  }, null, { timeout: 30000 }).catch(() => {});
  // Odoo keeps a long-polling/websocket bus connection open, so 'networkidle' often never fires;
  // keep the timeout short or every call silently adds the full timeout to the video.
  await page.waitForLoadState('networkidle', { timeout: 1000 }).catch(() => {});
  await wait(humanMs);
}

// Opens an app from the home/apps menu, then optional sub-menus, by visible text.
// Odoo 19: if the full-screen home menu (.o_home_menu, app icons) is already shown, click the app
// directly. Otherwise open it with the visible toggle (grid icon / "Home menu" link, or the
// Community apps dropdown).
async function openMenu(page, app, ...sub) {
  const homeVisible = await page.locator('.o_home_menu').isVisible().catch(() => false);
  if (!homeVisible) {
    const toggler = page.locator('.o_navbar_apps_menu button:visible, .o_menu_toggle:visible').first();
    await clickWithHighlight(page, toggler);
  }
  const appItem = page.locator('.o-dropdown--menu .o_app, .o_home_menu .o_app').filter({ hasText: new RegExp(`^\\s*${app}\\s*$`) }).first();
  await clickWithHighlight(page, appItem);
  await waitIdle(page);
  for (const label of sub) {
    const item = page.locator('.o_menu_sections').getByText(label, { exact: true }).first();
    await clickWithHighlight(page, item);
    await waitIdle(page);
  }
}

// Saves screenshot + HTML snippet and rethrows with the step name.
async function fail(page, outDir, slug, step, err) {
  const base = path.join(outDir, 'screenshots', `${slug}-FAILED-${step}`);
  try { await page.screenshot({ path: `${base}.png` }); } catch (_) {}
  try {
    const html = await page.locator('.o_action_manager, body').first().innerHTML();
    fs.writeFileSync(`${base}.html`, html.slice(0, 200000));
  } catch (_) {}
  const e = new Error(`Step "${step}" failed: ${err.message}\nSee ${base}.png / .html`);
  e.stack = e.message + '\n' + err.stack;
  throw e;
}

module.exports = { env, login, waitIdle, openMenu, fail };

// Odoo 19 helpers for documentation screenshots: login, navigation, waits.
// Credentials come only from environment variables (ODOO_URL, ODOO_DB, ODOO_USER, ODOO_PASSWORD).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const STATE = path.join(ROOT, '.tmp', 'state.json');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function env() {
  const url = process.env.ODOO_URL, user = process.env.ODOO_USER, pwd = process.env.ODOO_PASSWORD;
  if (!url || !user || !pwd) throw new Error('Set ODOO_URL, ODOO_USER and ODOO_PASSWORD (and optionally ODOO_DB) first.');
  return { url: url.replace(/\/$/, ''), db: process.env.ODOO_DB, user, pwd };
}

// Logs in in a separate context and stores the session in .tmp/state.json (deleted by close()).
async function login(browser) {
  const { url, db, user, pwd } = env();
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${url}/web/login${db ? `?db=${encodeURIComponent(db)}` : ''}`);
  await page.locator('input[name="login"]').fill(user);
  await page.locator('input[name="password"]').fill(pwd);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith('/web/login'), { timeout: 30000 }),
    page.locator('button[type="submit"]').first().click(),
  ]);
  await page.locator('.o_main_navbar').waitFor({ timeout: 30000 });
  await ctx.storageState({ path: STATE });
  await ctx.close();
}

// Starts a browser at 1440x900 @2x, logged in. Returns { browser, context, page, url }.
async function start() {
  const { url } = env();
  const browser = await chromium.launch();
  await login(browser);
  const context = await browser.newContext({
    storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'en-US',
  });
  // Hide things that do not belong in a manual (debug indicators, expiry banners).
  await context.addInitScript(() => {
    const css = '.o_debug_manager, .o_database_expiration_panel, .database_expiration_panel { display:none !important; }';
    const add = () => { if (!document.head) return setTimeout(add, 30); const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
    add();
  });
  const page = await context.newPage();
  return { browser, context, page, url };
}

async function close(browser) {
  try { await browser.close(); } finally { fs.rmSync(STATE, { force: true }); }
}

// Waits for Odoo to stop showing busy indicators (never waits for networkidle: the bus keeps it busy).
async function waitIdle(page, ms = 400) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => {
    const busy = document.querySelector('.o_blockUI, .o_loading_indicator, .o-main-components-container .o_loading');
    return !busy || busy.offsetParent === null;
  }, null, { timeout: 30000 }).catch(() => {});
  await pause(ms);
}

// Opens an app (home menu icon or apps dropdown), then sub-menus by visible label.
async function openMenu(page, app, ...sub) {
  const homeVisible = await page.locator('.o_home_menu').isVisible().catch(() => false);
  if (!homeVisible) await page.locator('.o_navbar_apps_menu button:visible, .o_menu_toggle:visible').first().click();
  await page.locator('.o-dropdown--menu .o_app, .o_home_menu .o_app')
    .filter({ hasText: new RegExp(`^\\s*${app}\\s*$`) }).first().click();
  await page.locator('.o_menu_sections').waitFor();
  await waitIdle(page);
  for (const label of sub) {
    await page.locator('.o_menu_sections, .o-dropdown--menu').getByText(label, { exact: true }).first().click();
    await waitIdle(page);
  }
}

// Moves the mouse away and closes stray tooltips before a screenshot.
async function tidy(page, keepPopovers = false) {
  await page.mouse.move(1435, 895);
  await page.evaluate((keep) => document.querySelectorAll(keep ? '.o-tooltip' : '.o-tooltip, .popover')
    .forEach((e) => e.remove()), keepPopovers);
  await pause(300);
}

// opts: { clip: {x,y,width,height} | locator | keepPopovers }
async function shot(page, name, opts = {}) {
  await tidy(page, opts.keepPopovers);
  const file = path.join(ROOT, 'screenshots', `${name}.png`);
  if (opts.locator) await opts.locator.screenshot({ path: file });
  else await page.screenshot({ path: file, clip: opts.clip, fullPage: false });
  console.log('SHOT', file);
  return file;
}

module.exports = { ROOT, env, start, close, waitIdle, openMenu, tidy, shot, pause };

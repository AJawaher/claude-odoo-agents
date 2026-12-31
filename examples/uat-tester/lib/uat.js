// UAT step runner: per-step screenshots, console/pageerror/network capture, explicit expectations, timings.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { env } = require('./odoo');
const { mark, clearMarks, INFO, ACTION } = require('./annotate');
const { session } = require('./rpc');

class Blocked extends Error { constructor(msg) { super(msg); this.blocked = true; } }
class AppFailure extends Error { constructor(msg) { super(msg); this.appFailure = true; } }

function users() {
  const base = env();
  const map = { admin: { login: base.user, password: base.pwd } };
  if (process.env.ODOO_USERS_JSON) Object.assign(map, JSON.parse(process.env.ODOO_USERS_JSON));
  return map;
}

// Logs in from a separate context and stores the session (deleted by the caller at the end).
async function loginState(browser, creds, stateFile) {
  const { url, db } = env();
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${url}/web/login${db ? `?db=${encodeURIComponent(db)}` : ''}`);
    await page.locator('input[name="login"]').fill(creds.login);
    await page.locator('input[name="password"]').fill(creds.password);
    await Promise.all([
      page.waitForURL((u) => !u.pathname.startsWith('/web/login'), { timeout: 30000 }),
      page.locator('button[type="submit"]').first().click(),
    ]);
    await page.locator('.o_main_navbar, .o_home_menu').first().waitFor({ timeout: 30000 });
    await context.storageState({ path: stateFile });
  } finally { await context.close(); }
}

const money = (v) => Math.round(Number(v) * 100) / 100;
const moneyEq = (a, b) => Math.abs(money(a) - money(b)) < 0.005;

class Ctx {
  constructor({ scenario, outDir, runId, attempt, page, rpc, userCall }) {
    Object.assign(this, { scenario, outDir, runId, attempt, page, rpc, userCall });
    this.tag = `[UAT-${runId}]`;
    this.evDir = path.join(outDir, 'evidence', scenario.id + (attempt > 1 ? `-try${attempt}` : ''));
    fs.mkdirSync(this.evDir, { recursive: true });
    this.steps = []; this.expected = []; this.console = []; this.network = []; this.dialogs = [];
    this.records = []; this.notes = []; this.shared = {};
  }
  rel(p) { return path.relative(this.outDir, p).split(path.sep).join('/'); }
  note(s) { this.notes.push(s); }
  record(model, id, name) { this.records.push({ model, id, name }); }

  async shot(name) {
    const p = path.join(this.evDir, `${name}.png`);
    await this.page.screenshot({ path: p }).catch(() => {});
    return this.rel(p);
  }

  async errorDialogText() {
    const d = this.page.locator('.o_error_dialog, .modal .o_dialog_error, .o_notification.text-bg-danger, .o_notification.border-danger');
    if (await d.first().isVisible().catch(() => false)) return (await d.first().innerText()).slice(0, 2000);
    return null;
  }

  // Runs one scenario step; screenshot after it. Exceptions propagate (scenario stops).
  async step(n, action, fn) {
    const s = { n, action, status: 'passed', ms: 0 };
    this.steps.push(s);
    const t0 = Date.now();
    try {
      await fn();
      s.ms = Date.now() - t0;
      const dlg = await this.errorDialogText();
      if (dlg) { this.dialogs.push({ step: n, text: dlg }); }
      s.screenshot = await this.shot(`step-${String(n).padStart(2, '0')}`);
    } catch (e) {
      s.ms = Date.now() - t0;
      s.status = e.blocked ? 'blocked' : 'error';
      s.error = e.message.split('\n')[0].slice(0, 500);
      const dlg = await this.errorDialogText();
      if (dlg) { this.dialogs.push({ step: n, text: dlg }); s.dialog = dlg; }
      s.screenshot = await this.shot(`step-${String(n).padStart(2, '0')}-FAILED`);
      if (dlg && !e.blocked && !e.appFailure) { const a = new AppFailure(`Odoo error dialog at step ${n}: ${dlg.slice(0, 300)}`); a.cause = e; throw a; }
      throw e;
    }
  }

  // Records one expected result. fn returns { actual, pass, expected?, locator?, note? }.
  async expect(id, fn) {
    const def = this.scenario.expected.find((x) => x.id === id);
    const r = { id, check: def.check, kind: def.kind, source_text: def.source_text, expected: def.expect_value, status: 'failed' };
    this.expected.push(r);
    if (def.needs_clarification) r.needs_clarification = true;
    try {
      const out = await fn();
      Object.assign(r, { actual: out.actual, expected: out.expected !== undefined ? out.expected : r.expected, note: out.note });
      r.status = out.status || (out.pass ? 'passed' : 'failed');
      if (out.locator && await out.locator.first().isVisible().catch(() => false)) {
        await mark(this.page, out.locator, id.replace('E', ''), r.status === 'passed' ? INFO : ACTION, 'left').catch(() => {});
      }
      r.evidence = await this.shot(`expect-${id}`);
      await clearMarks(this.page).catch(() => {});
    } catch (e) {
      r.status = 'failed'; r.actual = `check could not be evaluated: ${e.message.split('\n')[0]}`;
      r.check_error = true;
      r.evidence = await this.shot(`expect-${id}-ERROR`);
    }
    return r;
  }

  // ---------- Odoo UI helpers ----------
  async waitReady() {
    const page = this.page;
    await page.waitForFunction(() => {
      const busy = document.querySelector('.o_blockUI, .o_loading_indicator');
      return !busy || busy.offsetParent === null;
    }, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(250);
  }

  async openApp(name) {
    const page = this.page;
    await page.locator('.o_main_navbar, .o_home_menu').first().waitFor({ timeout: 30000 });
    const home = page.locator('.o_home_menu');
    if (!(await home.isVisible().catch(() => false))) {
      await page.locator('.o_navbar_apps_menu button:visible, .o_menu_toggle:visible').first().click();
    }
    const item = page.locator('.o_home_menu .o_app, .o-dropdown--menu .o_app').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
    try { await item.waitFor({ state: 'visible', timeout: 15000 }); } catch (e) { throw new Blocked(`App "${name}" not visible in the apps menu`); }
    await item.click();
    await page.locator('.o_menu_brand').filter({ hasText: name }).waitFor({ timeout: 30000 });
    await this.waitReady();
  }

  // Top menu entry; if `sub` is given, the entry is a dropdown and `sub` is an item inside it.
  async menu(label, sub) {
    const page = this.page;
    const top = page.locator('.o_menu_sections').locator('button, a').filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
    if (!(await top.isVisible().catch(() => false))) throw new Blocked(`Menu "${label}" not visible`);
    await top.click();
    if (sub) {
      const item = page.locator('.o-dropdown--menu .dropdown-item').filter({ hasText: new RegExp(`^\\s*${sub}\\s*$`) }).first();
      try { await item.waitFor({ state: 'visible', timeout: 5000 }); } catch (e) { throw new Blocked(`Menu item "${label} > ${sub}" not visible`); }
      await item.click();
    }
    await this.waitReady();
  }

  async clickButton(name) {
    const b = this.page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
    await b.waitFor({ state: 'visible', timeout: 15000 });
    await b.click();
    await this.waitReady();
  }

  // many2one autocomplete: type, then pick the dropdown item matching `pick` (default: the typed text).
  async many2one(scope, field, text, pick) {
    const input = scope.locator(`.o_field_widget[name="${field}"] input`).first();
    await input.waitFor({ state: 'visible', timeout: 15000 });
    await input.click();
    await input.fill(text);
    const item = this.page.locator('.o-autocomplete--dropdown-menu .o-autocomplete--dropdown-item')
      .filter({ hasText: pick || text }).first();
    await item.waitFor({ state: 'visible', timeout: 15000 });
    await item.click();
    await this.waitReady();
  }

  async fill(scope, field, value) {
    const input = scope.locator(`.o_field_widget[name="${field}"] input`).first();
    await input.waitFor({ state: 'visible', timeout: 15000 });
    await input.click();
    await input.fill(String(value));
    await input.press('Tab');
    await this.waitReady();
  }

  currentId() {
    const m = this.page.url().match(/\/(\d+)(?:[/?#]|$)/g);
    if (!m) return null;
    return Number(m[m.length - 1].replace(/\D/g, ''));
  }

  statusbarCurrent() { return this.page.locator('.o_statusbar_status button.o_arrow_button_current').first(); }
  field(name) { return this.page.locator(`.o_form_view .o_field_widget[name="${name}"]`).first(); }
}

// Runs one attempt of one scenario.
async function runScenario({ scenario, spec, outDir, runId, attempt, browser, adminCall }) {
  const creds = users()[scenario.user];
  const t0 = Date.now();
  const stateFile = path.join(outDir, `.state-${scenario.user}.json`);
  const base = { id: scenario.id, title: scenario.title, user: scenario.user, attempt, started: new Date().toISOString() };
  if (!creds) return { ...base, status: 'blocked', reason: `No credentials for user "${scenario.user}" (ODOO_USERS_JSON)`, steps: [], expected: [] };
  if (!fs.existsSync(stateFile)) await loginState(browser, creds, stateFile);
  const context = await browser.newContext({ storageState: stateFile, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const userCall = scenario.user === 'admin' ? adminCall : await session(creds);
  const ctx = new Ctx({ scenario, outDir, runId, attempt, page, rpc: adminCall, userCall });
  page.on('console', (m) => { if (m.type() === 'error') ctx.console.push({ type: 'console', text: m.text().slice(0, 1000) }); });
  page.on('pageerror', (e) => ctx.console.push({ type: 'pageerror', text: String(e.message).slice(0, 1000) }));
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 400 && (u.includes('/web/dataset') || u.includes('/json') || u.includes('/web/action'))) ctx.network.push({ status: r.status(), url: u });
  });
  page.on('requestfailed', (r) => { const u = r.url(); if (u.includes('/web/dataset') || u.includes('/json')) ctx.network.push({ status: 'failed', url: u, error: r.failure() && r.failure().errorText }); });

  let status, reason;
  const timeoutMs = scenario.timeout_ms || 180000;
  try {
    const { url } = env();
    await page.goto(`${url}/odoo`);
    await page.locator('.o_main_navbar, .o_home_menu').first().waitFor({ timeout: 30000 });
    let timer;
    await Promise.race([
      spec.run(ctx),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`Scenario timeout after ${timeoutMs} ms`)), timeoutMs); }),
    ]).finally(() => clearTimeout(timer));
    const st = ctx.expected.map((e) => e.status);
    if (ctx.expected.some((e) => e.check_error)) { status = 'script_error'; reason = 'An expectation could not be evaluated'; }
    else if (st.includes('failed')) { status = 'failed'; reason = ctx.expected.filter((e) => e.status === 'failed').map((e) => `${e.id}: expected ${e.expected}, got ${e.actual}`).join('; '); }
    else if (st.includes('needs_clarification')) { status = 'needs_clarification'; reason = ctx.expected.filter((e) => e.status === 'needs_clarification').map((e) => `${e.id}: ${e.check}`).join('; '); }
    else if (st.length && st.every((s) => s === 'passed')) { status = 'passed'; }
    else { status = 'script_error'; reason = 'No expected result was checked'; }
    const missing = scenario.expected.filter((e) => !ctx.expected.find((x) => x.id === e.id));
    if (missing.length && status !== 'script_error') { status = 'script_error'; reason = `Expected results not checked: ${missing.map((m) => m.id).join(', ')}`; }
  } catch (e) {
    if (e.blocked) { status = 'blocked'; reason = e.message; }
    else if (e.appFailure) { status = 'failed'; reason = e.message; }
    else { status = 'script_error'; reason = e.message.split('\n')[0].slice(0, 500); }
    // Record unchecked expectations as not evaluated.
    for (const def of scenario.expected) {
      if (!ctx.expected.find((x) => x.id === def.id)) ctx.expected.push({ id: def.id, check: def.check, kind: def.kind, source_text: def.source_text, expected: def.expect_value, status: 'not_run', actual: `not evaluated (${status})` });
    }
  } finally {
    if (spec.tagRecords) await spec.tagRecords(ctx).catch((e) => ctx.note(`tagging failed: ${e.message}`));
    await context.close().catch(() => {});
  }
  return { ...base, status, reason, duration_ms: Date.now() - t0, steps: ctx.steps, expected: ctx.expected,
    console: ctx.console, network: ctx.network, dialogs: ctx.dialogs, records: ctx.records, notes: ctx.notes };
}

module.exports = { runScenario, users, Blocked, AppFailure, money, moneyEq };

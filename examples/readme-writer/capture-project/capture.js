// Captures README screenshots for sale_management (Odoo 19).
// Usage: node capture.js [shots...]   shots: menu template settings quote optional portal (default: all)
// Env: ODOO_URL, ODOO_DB, ODOO_USER, ODOO_PASSWORD; optional SO_ID to reuse an existing [README] quotation.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { env, login } = require('./lib/odoo');
const { mark, markBox, unionBox, clearMarks, INFO } = require('./lib/annotate');
const { session } = require('./rpc');

const OUT = path.resolve(__dirname, '..', 'sale_management', 'static', 'description', 'screenshots');
const DBG = process.env.DBG_DIR || __dirname;
const STATE = path.join(__dirname, '.state.json');
const want = process.argv.slice(2);
const run = (k) => !want.length || want.includes(k);
const created = [];

async function settle(page, ms = 500) { await page.waitForTimeout(ms); }
const grow = (b, n) => ({ x: b.x - n, y: b.y - n, width: b.width + 2 * n, height: b.height + 2 * n });

// Hide UI added by OTHER auto-installed modules so the shots show sale_management only.
async function hideForeign(page) {
  await page.addStyleTag({ content: `
    .o_notebook_headers li:has(> a.nav-link[name="pdf_quote_builder"]) { display:none !important; }
    button[name="action_open_sale_order_spreadsheet"] { display:none !important; }
    .o_notebook_headers li:has(> a.nav-link[name="pdf_quote"]) { display:none !important; }
    .o_cell:has(> .o_field_widget[name="spreadsheet_template_id"]) { display:none !important; }
    .o_cell:has(+ .o_cell > .o_field_widget[name="spreadsheet_template_id"]) { display:none !important; }
    .o_cell:has(> label[for^="spreadsheet_template_id"]) { display:none !important; }
    .o_cell:has(> label[for^="spreadsheet_template_id"]) + .o_cell { display:none !important; }
    .o_debug_manager, .database_expiration_panel { display:none !important; }
  ` });
}

async function save(page, name, clip) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, clip });
  console.log(`saved ${name} ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

(async () => {
  const { url } = env();
  const call = await session();
  await login(STATE);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  try {
    // 01 - Configuration menu entry
    if (run('menu')) {
      await page.goto(`${url}/odoo/action-sale_management.sale_order_template_action`);
      await page.locator('.o_list_view .o_data_row').first().waitFor();
      await hideForeign(page);
      await page.locator('.o_menu_sections button, .o_menu_sections a').filter({ hasText: /^\s*Configuration\s*$/ }).first().click();
      const item = page.locator('.o-dropdown--menu .dropdown-item').filter({ hasText: /^\s*Quotation Templates\s*$/ }).first();
      await item.waitFor();
      await settle(page);
      await mark(page, item, 1, undefined, 'right');
      const menuBox = await page.locator('.o-dropdown--menu').first().boundingBox();
      await save(page, '01-configuration-menu.png', { x: 0, y: 0, width: Math.min(1440, Math.ceil(menuBox.x + menuBox.width + 220)), height: Math.ceil(menuBox.y + menuBox.height + 24) });
      await page.keyboard.press('Escape');
      await clearMarks(page);
    }

    // 02 - Template form
    if (run('template')) {
      await page.setViewportSize({ width: 1100, height: 1000 });
      await page.goto(`${url}/odoo/action-sale_management.sale_order_template_action`);
      await page.locator('.o_list_view .o_data_row').filter({ hasText: 'Office Furnitures' }).first().click();
      await page.locator('.o_form_view .o_field_widget[name="sale_order_template_line_ids"]').waitFor();
      await hideForeign(page);
      await settle(page, 700);
      const sheet = page.locator('.o_form_sheet').first();
      const lf = (names) => page.locator(names.map((n) => `label[for^="${n}_"], .o_field_widget[name="${n}"]`).join(', '));
      await markBox(page, grow(await unionBox(lf(['number_of_days', 'mail_template_id', 'company_id', 'journal_id'])), 8), 1, undefined, 'top');
      await markBox(page, grow(await unionBox(lf(['require_signature', 'require_payment', 'prepayment_percent'])), 8), 2, undefined, 'top');
      const sec = page.locator('tr.o_is_line_section').filter({ hasText: 'Optional Products Section' });
      const lastOpt = page.locator('tr.o_data_row.text-primary').last();
      const b1 = await sec.boundingBox(), b2 = await lastOpt.boundingBox();
      await markBox(page, { x: b1.x + 30, y: b1.y, width: b1.width - 34, height: b2.y + b2.height - b1.y }, 3, undefined, 'bottom');
      const sb = await sheet.boundingBox();
      const add = await page.locator('.o_field_x2many_list_row_add').first().boundingBox();
      await save(page, '02-quotation-template-form.png', { x: Math.max(0, sb.x - 2), y: Math.max(0, sb.y - 4), width: Math.min(sb.width + 4, 1100 - sb.x), height: Math.ceil(add.y + add.height + 12 - sb.y) });
      await clearMarks(page);
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    // 03 - Settings
    if (run('settings')) {
      await page.goto(`${url}/odoo/action-sale.action_sale_config_settings`);
      const s = page.locator('#standardized_offers_setting');
      await s.waitFor();
      await hideForeign(page);
      await s.scrollIntoViewIfNeeded();
      await page.evaluate(() => { const el = document.querySelector('#standardized_offers_setting'); el.scrollIntoView({ block: 'center' }); });
      await settle(page, 600);
      const block = page.locator('.o_settings_container').filter({ has: s }).first();
      await mark(page, s, 1, undefined, 'left');
      const bb = await block.boundingBox();
      const sb = await s.boundingBox();
      // Include the "Quotations & Orders" title bar just above the container.
      const title = page.locator('h2, .o_setting_title, div').filter({ hasText: /^\s*Quotations & Orders\s*$/ }).last();
      const tb = await title.boundingBox().catch(() => null);
      const top = tb ? tb.y - 8 : bb.y - 50;
      await save(page, '03-settings-quotation-templates.png', { x: bb.x - 4, y: Math.max(0, top), width: Math.min(bb.width + 8, 1440 - bb.x + 4), height: Math.ceil(sb.y + sb.height + 10 - top) });
      await clearMarks(page);
    }

    // 04/05 - New quotation from template; Set Optional menu
    let soId = process.env.SO_ID ? Number(process.env.SO_ID) : null;
    if (run('quote') || run('optional')) {
      await page.setViewportSize({ width: 1440, height: 1400 });
      await page.goto(`${url}/odoo/action-sale.action_quotations_with_onboarding/new`);
      await page.locator('.o_form_view .o_field_widget[name="partner_id"] input').waitFor();
      await hideForeign(page);
      await page.locator('.o_field_widget[name="partner_id"] input').fill('Azure Interior');
      await page.locator('.o-autocomplete--dropdown-item').filter({ hasText: /^\s*Azure Interior\s*$/ }).first().click();
      await settle(page, 600);
      const tpl = page.locator('.o_field_widget[name="sale_order_template_id"] input');
      await tpl.fill('Office Furnitures');
      await page.locator('.o-autocomplete--dropdown-item').filter({ hasText: 'Office Furnitures' }).first().click();
      await page.locator('.o_field_widget[name="order_line"] tr.o_is_line_section').first().waitFor();
      await settle(page, 900);
      // Customer reference, so the record is recognisable as created by this script.
      await page.locator('.o_notebook_headers a.nav-link').filter({ hasText: /Other Info/ }).click().catch(() => {});
      const ref = page.locator('.o_field_widget[name="client_order_ref"] input');
      if (await ref.isVisible().catch(() => false)) { await ref.fill('[README] Office furniture quote'); }
      await page.locator('.o_notebook_headers a.nav-link[name="order_lines"]').click();
      await settle(page, 500);
      await page.locator('.o_form_view').first().screenshot({ path: path.join(DBG, 'dbg-quote.png') });
      fs.writeFileSync(path.join(DBG, 'dbg-quote.html'), await page.locator('.o_action_manager').first().innerHTML());
      if (process.env.DBG_ONLY) return;

      if (run('quote')) {
        const sheet = page.locator('.o_form_sheet').first();
        await mark(page, page.locator('.o_field_widget[name="sale_order_template_id"]'), 1, undefined, 'right');
        const sec = page.locator('.o_field_widget[name="order_line"] tr.o_is_line_section').first();
        const opt = page.locator('.o_field_widget[name="order_line"] tr.o_data_row.text-primary').last();
        const b1 = await sec.boundingBox(), b2 = await opt.boundingBox();
        await markBox(page, { x: b1.x + 30, y: b1.y, width: b1.width - 34, height: b2.y + b2.height - b1.y }, 2, INFO, 'bottom');
        const sb = await sheet.boundingBox();
        const totals = await page.locator('.o_field_widget[name="tax_totals"]').first().boundingBox().catch(() => null);
        const bottom = totals ? totals.y + totals.height + 16 : b2.y + b2.height + 60;
        await save(page, '04-quotation-from-template.png', { x: Math.max(0, sb.x - 2), y: Math.max(0, sb.y - 4), width: Math.min(sb.width + 4, 1440 - sb.x), height: Math.min(Math.ceil(bottom - sb.y), 1400 - sb.y) });
        await clearMarks(page);
      }

      if (soId) {
        // Reuse the existing [README] quotation: discard this unsaved one.
        await page.locator('.o_form_button_cancel').click();
        await settle(page, 500);
        await page.goto(`${url}/odoo/action-sale.action_quotations_with_onboarding/${soId}`);
        await page.locator('.o_field_widget[name="order_line"] tr.o_is_line_section').first().waitFor();
        await hideForeign(page);
        await settle(page, 700);
      } else {
        // Save the quotation.
        await page.locator('.o_form_button_save').click();
        await page.waitForFunction(() => /\/\d+(\?|$)/.test(location.pathname));
        await settle(page, 800);
        soId = Number(page.url().match(/\/(\d+)(\?|$)/)[1]);
        const so = await call('sale.order', 'read', [[soId], ['name', 'client_order_ref']]);
        created.push(`sale.order ${soId} ${so[0].name} (${so[0].client_order_ref})`);
        console.log('created', created[created.length - 1]);
      }

      if (run('optional')) {
        // Add a new section and open its row menu to show "Set Optional". Discarded afterwards.
        await page.locator('.o_field_widget[name="order_line"] .o_field_x2many_list_row_add a').filter({ hasText: /^Add a section$/ }).click();
        const input = page.locator('.o_field_widget[name="order_line"] tr.o_selected_row textarea, .o_field_widget[name="order_line"] tr.o_selected_row input').first();
        await input.waitFor();
        await input.fill('Extras');
        await page.locator('.o_form_sheet .oe_title, .o_form_sheet h1').first().click().catch(() => {});
        await settle(page, 600);
        const row = page.locator('.o_field_widget[name="order_line"] tr.o_is_line_section').last();
        await row.hover();
        await row.locator('.o_list_section_options button, button.dropdown-toggle').first().click();
        const setOpt = page.locator('.o-dropdown--menu .dropdown-item').filter({ hasText: /^\s*Set Optional\s*$/ }).first();
        await setOpt.waitFor();
        await settle(page, 400);
        await mark(page, setOpt, 1, undefined, 'left');
        const menu = await page.locator('.o-dropdown--menu').last().boundingBox();
        const rb = await row.boundingBox();
        const listB = await page.locator('.o_field_widget[name="order_line"]').boundingBox();
        const prev = await row.locator('xpath=preceding-sibling::tr[1]').boundingBox();
        const top = Math.min(prev.y, menu.y) - 2;
        const left = Math.max(0, listB.x - 4);
        const right = Math.min(1440, Math.max(listB.x + listB.width, menu.x + menu.width) + 8);
        await save(page, '05-set-optional-section.png', { x: left, y: Math.max(0, top), width: right - left, height: Math.ceil(Math.max(menu.y + menu.height, rb.y + rb.height) + 16 - Math.max(0, top)) });
        await page.keyboard.press('Escape');
        await clearMarks(page);
        await page.locator('.o_form_button_cancel').click().catch(() => {});
        await settle(page, 600);
      }
    }

    // 06 - Customer portal: quantity controls on optional lines
    if (run('portal')) {
      if (!soId) throw new Error('portal shot needs SO_ID or the quote step');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${url}/my/orders/${soId}`);
      await page.locator('#sales_order_table').waitFor();
      await hideForeign(page);
      await settle(page, 800);
      const qty = page.locator('#sales_order_table .js_quantity_container');
      await qty.first().scrollIntoViewIfNeeded();
      await page.evaluate(() => { document.querySelector('#sales_order_table thead').scrollIntoView({ block: 'start' }); window.scrollBy(0, -20); });
      await settle(page, 400);
      await markBox(page, grow(await unionBox(qty.locator('xpath=..')), 2), 1, undefined, 'left');
      const table = await page.locator('#sales_order_table').boundingBox();
      const u = await unionBox(qty);
      const sectionRow = page.locator('#sales_order_table tr').filter({ hasText: 'Optional Products Section' }).first();
      const sr = await sectionRow.boundingBox();
      const th = await page.locator('#sales_order_table thead').boundingBox();
      const top = Math.max(0, th.y - 10);
      await save(page, '06-portal-optional-quantities.png', { x: table.x - 40, y: top, width: Math.min(table.width + 60, 1440 - table.x + 40), height: Math.min(900 - top, Math.ceil(u.y + u.height + 24 - top)) });
      await clearMarks(page);
    }
  } finally {
    await browser.close();
    fs.rmSync(STATE, { force: true });
    if (created.length) console.log('RECORDS CREATED:\n' + created.join('\n'));
  }
})().catch((e) => { console.error(e); process.exit(1); });




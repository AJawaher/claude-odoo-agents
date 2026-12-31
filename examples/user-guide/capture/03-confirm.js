// Section 5 - Confirm the quotation created by capture/02-quotation.js (number read from .tmp/so.txt).
const fs = require('fs');
const path = require('path');
const odoo = require('../lib/odoo');
const { mark, clearMarks, ACTION, INFO } = require('../lib/annotate');

const FORM = { x: 0, y: 0, width: 912, height: 620 };

(async () => {
  const soName = fs.readFileSync(path.join(odoo.ROOT, '.tmp', 'so.txt'), 'utf8').trim();
  const { browser, page, url } = await odoo.start();
  try {
    await page.goto(`${url}/odoo`);
    await page.locator('.o_main_navbar').waitFor();
    await odoo.waitIdle(page);
    await odoo.openMenu(page, 'Sales', 'Orders', 'Quotations');
    await page.locator('.o_list_view').waitFor();
    // Remove the default "My Quotations" facet and search the number.
    const search = page.locator('.o_searchview_input').first();
    await search.fill(soName);
    await search.press('Enter');
    await odoo.waitIdle(page, 600);
    await page.locator('.o_list_view .o_data_row').filter({ hasText: soName }).first().click();
    await page.locator('.o_form_view .o_field_widget[name="partner_id"]').waitFor();
    await odoo.waitIdle(page, 600);

    const confirm = page.locator('.o_form_statusbar button[name="action_confirm"]:visible').first();
    await mark(page, confirm, 1, ACTION, 'topright');
    await odoo.shot(page, '05-confirm-01-button', { clip: FORM });
    await clearMarks(page);

    await confirm.click();
    await odoo.waitIdle(page, 1200);
    const current = page.locator('.o_statusbar_status .o_arrow_button_current').first();
    await page.waitForFunction(() => /Sales Order/.test(document.querySelector('.o_statusbar_status .o_arrow_button_current')?.innerText || ''), null, { timeout: 15000 });
    await mark(page, current, 1, INFO, 'bottom');
    const invBtn = page.locator('.o_form_statusbar button:visible').filter({ hasText: /^Create Invoice$/ }).first();
    if (await invBtn.count()) await mark(page, invBtn, 2, INFO, 'topright');
    const smart = page.locator('.oe_button_box .oe_stat_button:visible').first();
    if (await smart.count()) await mark(page, smart, 3, INFO, 'left');
    await odoo.shot(page, '05-confirm-02-sales-order', { clip: FORM });
    await clearMarks(page);
    console.log('STATE', (await current.innerText()).trim());
    console.log('BUTTONS', JSON.stringify(await page.locator('.o_form_statusbar button:visible').allInnerTexts()));
    console.log('SMART', JSON.stringify(await page.locator('.oe_button_box .oe_stat_button:visible').allInnerTexts()));
  } finally {
    await odoo.close(browser);
  }
})().catch((e) => { console.error(e); process.exit(1); });

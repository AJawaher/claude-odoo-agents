// Section 4 - Create a quotation (creates one [DOC] quotation; does NOT send it by email).
// Writes the quotation number to .tmp/so.txt for capture/03-confirm.js.
const fs = require('fs');
const path = require('path');
const odoo = require('../lib/odoo');
const { mark, clearMarks, ACTION, INFO } = require('../lib/annotate');

const CUSTOMER_SEARCH = 'Azure', CUSTOMER = 'Azure Interior';
const LINES = [
  { search: 'Desk Organ', name: 'Desk Organizer', qty: '5' },
  { search: 'Cabinet with', name: 'Cabinet with Doors', qty: '2' },
];
// Unique per run: Odoo flags a quotation as a possible duplicate when another non-cancelled order
// has the same customer and Customer Reference.
const REF = `[DOC] PO-${new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '')}`;
const FORM = { x: 0, y: 0, width: 912, height: 680 }; // form area without the chatter

(async () => {
  const { browser, page, url } = await odoo.start();
  try {
    await page.goto(`${url}/odoo`);
    await page.locator('.o_main_navbar').waitFor();
    await odoo.waitIdle(page);
    await odoo.openMenu(page, 'Sales', 'Orders', 'Quotations');
    await page.locator('.o_list_view').waitFor();
    await odoo.waitIdle(page, 600);

    // Step: click New.
    const newBtn = page.locator('.o_control_panel').getByRole('button', { name: 'New', exact: true }).first();
    await mark(page, newBtn, 1, ACTION, 'topright');
    await odoo.shot(page, '04-quotation-01-new', { clip: { x: 0, y: 0, width: 1440, height: 420 } });
    await clearMarks(page);
    await newBtn.click();
    const partnerInput = page.locator('.o_field_widget[name="partner_id"] input').first();
    await partnerInput.waitFor();
    await odoo.waitIdle(page);

    // Step: choose the customer (autocomplete open).
    await partnerInput.click();
    await partnerInput.pressSequentially(CUSTOMER_SEARCH, { delay: 40 });
    const option = page.locator('.o-autocomplete--dropdown-menu .dropdown-item').filter({ hasText: CUSTOMER }).first();
    await option.waitFor();
    await odoo.pause(500);
    await mark(page, partnerInput, 2, ACTION, 'top');
    await mark(page, option, null, ACTION);
    await odoo.shot(page, '04-quotation-02-customer', { clip: { x: 0, y: 150, width: 912, height: 420 }, keepPopovers: true });
    await clearMarks(page);
    await option.click();
    await odoo.waitIdle(page, 700);

    // Step: add products.
    for (const line of LINES) {
      await page.locator('.o_field_widget[name="order_line"] .o_field_x2many_list_row_add a').filter({ hasText: 'Add a product' }).first().click();
      const row = page.locator('.o_field_widget[name="order_line"] tr.o_selected_row');
      await row.waitFor();
      const prod = row.locator('.o_field_widget[name="product_template_id"] input, .o_field_widget[name="product_id"] input').first();
      await prod.waitFor();
      await prod.pressSequentially(line.search, { delay: 40 });
      const opt = page.locator('.o-autocomplete--dropdown-menu .dropdown-item').filter({ hasText: line.name }).first();
      await opt.waitFor();
      await opt.click();
      await odoo.waitIdle(page, 600);
      const dlg = page.locator('.modal-dialog');
      if (await dlg.isVisible().catch(() => false)) {
        await dlg.getByRole('button', { name: /^(Add|Confirm|Ok)$/i }).first().click();
        await odoo.waitIdle(page);
      }
      const qty = page.locator('.o_field_widget[name="order_line"] tr.o_selected_row .o_field_widget[name="product_uom_qty"] input').first();
      await qty.click();
      await qty.fill(line.qty);
      await odoo.pause(300);
      await page.locator('.o_form_sheet .oe_title, .o_form_sheet h1').first().click();
      await odoo.waitIdle(page, 600);
    }
    const firstRow = page.locator('.o_field_widget[name="order_line"] tbody tr.o_data_row').last();
    await mark(page, page.locator('.o_field_widget[name="order_line"] .o_field_x2many_list_row_add a').filter({ hasText: 'Add a product' }).first(), 3, ACTION, 'bottom');
    await mark(page, firstRow.locator('td[name="product_template_id"], td[name="product_id"]').first(), 4, ACTION, 'left');
    await mark(page, firstRow.locator('td[name="product_uom_qty"]').first(), 5, ACTION, 'right');
    await mark(page, page.locator('.o_field_widget[name="tax_totals"]').first(), null, INFO);
    await mark(page, page.locator('.o_field_widget[name="validity_date"]').first(), null, INFO);
    await mark(page, page.locator('.o_field_widget[name="payment_term_id"]').first(), null, INFO);
    await odoo.shot(page, '04-quotation-03-lines', { clip: { x: 0, y: 150, width: 912, height: 700 } });
    await clearMarks(page);

    // Step: customer reference in Other Info, then save.
    await page.locator('.o_notebook .nav-link').filter({ hasText: 'Other Info' }).first().click();
    const ref = page.locator('.o_field_widget[name="client_order_ref"] input').first();
    await ref.waitFor();
    await ref.fill(REF);
    await odoo.pause(300);
    await page.locator('.o_form_sheet h1').first().click();
    await odoo.pause(300);
    await mark(page, ref, 6, ACTION, 'right');
    await mark(page, page.locator('.o_field_widget[name="user_id"]').first(), null, INFO);
    await mark(page, page.locator('.o_form_button_save').first(), 7, ACTION, 'right');
    await odoo.shot(page, '04-quotation-04-other-info', { clip: { x: 0, y: 0, width: 912, height: 900 } });
    await clearMarks(page);
    await page.locator('.o_form_button_save').first().click();
    await page.locator('.o_form_button_save').first().waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {});
    await odoo.waitIdle(page, 600);
    await page.locator('.o_notebook .nav-link').filter({ hasText: 'Order Lines' }).first().click();
    await odoo.waitIdle(page, 500);
    const soName = (await page.locator('.o_field_widget[name="name"]').first().innerText()).trim();
    fs.writeFileSync(path.join(odoo.ROOT, '.tmp', 'so.txt'), soName);

    // Result: saved quotation; the Send / Print / Preview buttons explained (not clicked).
    await mark(page, page.locator('.o_field_widget[name="name"] span, .o_field_widget[name="name"]').first(), 1, INFO, 'right', { text: true });
    await mark(page, page.locator('.o_statusbar_status .o_arrow_button_current').first(), 2, INFO, 'bottom');
    await mark(page, page.locator('.o_form_statusbar button:visible').filter({ hasText: /^Send$/ }).first(), 3, INFO, 'topright');
    await mark(page, page.locator('.o_form_statusbar button:visible').filter({ hasText: /^Print$/ }).first(), 4, INFO, 'topright');
    await mark(page, page.locator('.o_form_statusbar button:visible').filter({ hasText: /^Preview$/ }).first(), 5, INFO, 'topright');
    await odoo.shot(page, '04-quotation-05-saved', { clip: FORM });
    await clearMarks(page);
    console.log('SO', soName);
  } finally {
    await odoo.close(browser);
  }
})().catch((e) => { console.error(e); process.exit(1); });

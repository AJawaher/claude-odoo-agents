// Shared Sales flows and precondition setup (JSON-RPC).
const { Blocked } = require('./uat');

// Preconditions shared by the suite. Returns ctx.shared-like object. Logs what already held.
async function ensureSalesPreconditions(call, runId, log, { needDiscount = false } = {}) {
  const tag = `[UAT-${runId}]`;
  const out = {};
  const prod = await call('product.product', 'search_read', [[['name', '=', 'Large Cabinet']]], { fields: ['id', 'name', 'list_price', 'qty_available', 'taxes_id'] });
  if (!prod.length) throw new Blocked("Precondition: product 'Large Cabinet' not found");
  out.product = prod[0];
  log(`Precondition held: product 'Large Cabinet' id ${prod[0].id}, list price ${prod[0].list_price}, on hand ${prod[0].qty_available}, customer taxes ${JSON.stringify(prod[0].taxes_id)}`);

  let partner = await call('res.partner', 'search_read', [[['name', '=', 'Deco Addict']]], { fields: ['id', 'name'] });
  if (partner.length) { out.partner = partner[0]; log(`Precondition held: customer 'Deco Addict' id ${partner[0].id}`); }
  else {
    const name = `Deco Addict ${tag}`;
    partner = await call('res.partner', 'search_read', [[['name', '=', name]]], { fields: ['id', 'name'] });
    if (partner.length) out.partner = partner[0];
    else {
      const id = await call('res.partner', 'create', [{ name, is_company: true, comment: `Created by UAT run ${runId}: demo customer 'Deco Addict' does not exist in this database` }]);
      out.partner = { id, name, created: true };
    }
    log(`Precondition NOT held: no customer named exactly 'Deco Addict' in this database (Odoo 19 demo data has no such partner). Created/used '${out.partner.name}' (res.partner id ${out.partner.id}).`);
  }

  if (needDiscount) {
    // Odoo 19: the group is sale.group_discount_per_so_line (it was product.* in older versions).
    // has_group() returns false for an unknown xmlid, so verify the xmlid exists first.
    const GROUP = 'sale.group_discount_per_so_line';
    const xid = await call('ir.model.data', 'search_count', [[['module', '=', 'sale'], ['name', '=', 'group_discount_per_so_line'], ['model', '=', 'res.groups']]]);
    if (!xid) throw new Blocked(`Group ${GROUP} not found in this database`);
    const has = await call('res.users', 'has_group', [[call.uid], GROUP]);
    if (has) log('Precondition held: Sales setting "Discounts" is enabled');
    else {
      const sid = await call('res.config.settings', 'create', [{ group_discount_per_so_line: true }]);
      await call('res.config.settings', 'execute', [[sid]]);
      const now = await call('res.users', 'has_group', [[call.uid], GROUP]);
      if (!now) throw new Blocked('Precondition: could not enable the Discounts setting');
      log('Precondition NOT held: Sales setting "Discounts" (group_discount_per_so_line) was disabled, so the Disc.% column was hidden. Enabled it via res.config.settings (configuration change on the test DB).');
      out.discountEnabledByRun = true;
    }
  }
  return out;
}

// Steps 1-3 (and optional discount) of a quotation, through the UI.
async function newQuotation(ctx, { startN = 1, qty, discount }) {
  const page = ctx.page;
  const partnerName = ctx.shared.partner.name;
  await ctx.step(startN, 'Open the Sales app (Quotations) and click New', async () => {
    await ctx.openApp('Sales');
    await page.locator('.o_breadcrumb').filter({ hasText: 'Quotations' }).waitFor({ timeout: 15000 });
    await page.locator('.o_control_panel_main_buttons button.o_list_button_add, .o_control_panel_main_buttons button.o-kanban-button-new').filter({ visible: true }).first().click();
    await page.locator('.o_form_view .o_field_widget[name="partner_id"]').waitFor({ timeout: 15000 });
  });
  await ctx.step(startN + 1, `Select customer ${partnerName}`, async () => {
    await ctx.many2one(page.locator('.o_form_view'), 'partner_id', 'Deco Addict', partnerName);
    await page.locator('.o_field_widget[name="partner_id"] input').filter({ hasValue: partnerName }).first().waitFor({ timeout: 10000 })
      .catch(async () => { const v = await page.locator('.o_field_widget[name="partner_id"] input').first().inputValue(); if (!v.includes('Deco Addict')) throw new Error(`partner field shows "${v}"`); });
  });
  const label = `Add a product line: Large Cabinet, quantity ${qty}${discount ? `, discount ${discount}%` : ''}`;
  await ctx.step(startN + 2, label, async () => {
    const lines = page.locator('.o_field_widget[name="order_line"]');
    await lines.locator('.o_field_x2many_list_row_add a').filter({ hasText: 'Add a product' }).first().click();
    const row = lines.locator('.o_data_row.o_selected_row');
    await row.waitFor({ timeout: 10000 });
    const pField = (await row.locator('.o_field_widget[name="product_template_id"]').count()) ? 'product_template_id' : 'product_id';
    await ctx.many2one(row, pField, 'Large Cabinet');
    // Some products open a configurator dialog; none expected for Large Cabinet.
    await ctx.fill(row, 'product_uom_qty', qty);
    if (discount !== undefined) {
      const disc = row.locator('.o_field_widget[name="discount"] input');
      if (!(await disc.isVisible().catch(() => false))) throw new Blocked('Disc.% column is not available on the order line (Discounts setting disabled)');
      await ctx.fill(row, 'discount', discount);
    }
    // leave the line so totals recompute
    // (click a neutral spot of the sheet: the totals footer label area, never an input)
    await page.locator('.o_form_view .o_form_sheet').click({ position: { x: 3, y: 3 } }).catch(() => {});
    await page.locator('.o_data_row.o_selected_row').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await ctx.waitReady();
  });
}

async function confirmOrder(ctx, n) {
  await ctx.step(n, 'Click Confirm', async () => {
    const t0 = Date.now();
    await ctx.page.locator('.o_form_view .o_statusbar_buttons button[name="action_confirm"]').filter({ visible: true }).first().click();
    await ctx.statusbarCurrent().filter({ hasText: 'Sales Order' }).waitFor({ timeout: 30000 }).catch(() => {});
    ctx.shared.confirmMs = Date.now() - t0;
    ctx.shared.orderId = ctx.currentId();
    if (!ctx.shared.orderId) throw new Error(`could not read the order id from URL ${ctx.page.url()}`);
    const o = await ctx.rpc('sale.order', 'read', [[ctx.shared.orderId]], { fields: ['name'] });
    ctx.record('sale.order', ctx.shared.orderId, o[0].name);
    ctx.shared.orderName = o[0].name;
  });
}

// Tags the created order with the run tag (client_order_ref), after all checks.
async function tagOrder(ctx) {
  if (!ctx.shared.orderId) return;
  await ctx.rpc('sale.order', 'write', [[ctx.shared.orderId], { client_order_ref: `${ctx.tag} ${ctx.scenario.id}` }]);
}

module.exports = { ensureSalesPreconditions, newQuotation, confirmOrder, tagOrder };

const { ensureSalesPreconditions, newQuotation, confirmOrder, tagOrder } = require('../lib/sales');

module.exports = {
  async run(ctx) {
    const page = ctx.page;
    Object.assign(ctx.shared, await ensureSalesPreconditions(ctx.rpc, ctx.runId, (s) => ctx.note(s)));
    if (ctx.shared.product.qty_available < 1) ctx.note('Large Cabinet has no stock on hand; validation may require a backorder/override decision');
    await newQuotation(ctx, { qty: 1 });
    await confirmOrder(ctx, 4);

    await ctx.step(5, 'Open the Delivery smart button', async () => {
      await page.locator('button[name="action_view_delivery"]').filter({ visible: true }).first().click();
      await page.locator('.o_form_view button[name="button_validate"]').filter({ visible: true }).first().waitFor({ timeout: 15000 });
      ctx.shared.pickingId = ctx.currentId();
      const [p] = await ctx.rpc('stock.picking', 'read', [[ctx.shared.pickingId]], { fields: ['name', 'state'] });
      ctx.record('stock.picking', ctx.shared.pickingId, p.name);
      ctx.note(`Delivery ${p.name} state before validation: ${p.state}`);
    });
    await ctx.step(6, 'Click Validate on the delivery', async () => {
      await page.locator('.o_form_view button[name="button_validate"]').filter({ visible: true }).first().click();
      await ctx.waitReady();
      // A wizard (backorder / immediate transfer) would mean the delivery was not fully reserved.
      const modal = page.locator('.modal-dialog:visible');
      if (await modal.isVisible().catch(() => false)) {
        const txt = (await modal.innerText()).slice(0, 300);
        if (!/error/i.test(txt)) {
          ctx.note(`Validation opened a dialog: ${txt.replace(/\s+/g, ' ')}`);
          throw new Error(`Unexpected wizard on Validate: ${txt.replace(/\s+/g, ' ').slice(0, 150)}`);
        }
      }
      await ctx.statusbarCurrent().filter({ hasText: 'Done' }).waitFor({ timeout: 20000 });
    });
    await ctx.expect('E1', async () => {
      const el = ctx.statusbarCurrent();
      const ui = (await el.innerText()).trim();
      const [p] = await ctx.rpc('stock.picking', 'read', [[ctx.shared.pickingId]], { fields: ['state'] });
      return { actual: `status bar "${ui}", state=${p.state}`, expected: 'Done / done', pass: ui === 'Done' && p.state === 'done', locator: el };
    });
    await ctx.step(7, 'Go back to the sales order (breadcrumb)', async () => {
      await page.locator('.o_breadcrumb .breadcrumb-item a, .o_breadcrumb a').filter({ hasText: ctx.shared.orderName }).first().click();
      await page.locator('.o_form_view .o_field_widget[name="order_line"]').waitFor({ timeout: 15000 });
      await ctx.waitReady();
    });
    await ctx.expect('E2', async () => {
      const lines = await ctx.rpc('sale.order.line', 'search_read', [[['order_id', '=', ctx.shared.orderId], ['display_type', '=', false]]], { fields: ['qty_delivered', 'product_uom_qty'] });
      const q = lines.map((l) => l.qty_delivered);
      const cell = page.locator('.o_field_widget[name="order_line"] .o_data_row td[name="qty_delivered"]').first();
      return { actual: `qty_delivered = ${q.map((x) => x.toFixed(2)).join(', ')}`, expected: '1.00', pass: lines.length === 1 && Math.abs(q[0] - 1) < 1e-6, locator: cell };
    });
    await ctx.expect('E3', async () => {
      const [o] = await ctx.rpc('sale.order', 'read', [[ctx.shared.orderId]], { fields: ['delivery_status'] });
      const cell = page.locator('.o_field_widget[name="order_line"] .o_data_row td[name="qty_delivered"]').first();
      const cellTxt = (await cell.innerText().catch(() => '')).trim();
      // Is a delivery status visible somewhere on the form?
      const statusWidget = page.locator('.o_form_view .o_field_widget[name="delivery_status"]:visible');
      const uiStatus = (await statusWidget.count()) ? (await statusWidget.first().innerText()).trim() : '(delivery_status not displayed on the order form)';
      return { actual: `delivery_status=${o.delivery_status}; form: ${uiStatus}; Delivered column "${cellTxt}"`, expected: "delivery_status = full; Delivered column 1.00",
        pass: o.delivery_status === 'full' && /^1(\.0+)?$/.test(cellTxt), locator: (await statusWidget.count()) ? statusWidget : cell };
    });
  },
  tagRecords: tagOrder,
};

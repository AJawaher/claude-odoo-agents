const { ensureSalesPreconditions, newQuotation, confirmOrder, tagOrder } = require('../lib/sales');
const { money, moneyEq } = require('../lib/uat');

module.exports = {
  async run(ctx) {
    Object.assign(ctx.shared, await ensureSalesPreconditions(ctx.rpc, ctx.runId, (s) => ctx.note(s)));
    await newQuotation(ctx, { qty: 2 });
    await confirmOrder(ctx, 4);

    await ctx.expect('E1', async () => {
      const el = ctx.statusbarCurrent();
      const actual = (await el.innerText()).trim();
      return { actual, expected: 'Sales Order', pass: actual === 'Sales Order', locator: el };
    });
    await ctx.expect('E2', async () => {
      const [o] = await ctx.rpc('sale.order', 'read', [[ctx.shared.orderId]], { fields: ['amount_untaxed'] });
      const exp = money(2 * ctx.shared.product.list_price);
      return { actual: money(o.amount_untaxed).toFixed(2), expected: `${exp.toFixed(2)} (2 x ${ctx.shared.product.list_price})`, pass: moneyEq(o.amount_untaxed, exp), locator: ctx.field('tax_totals') };
    });
    await ctx.expect('E3', async () => {
      const picks = await ctx.rpc('stock.picking', 'search_read', [[['sale_id', '=', ctx.shared.orderId], ['picking_type_code', '=', 'outgoing']]], { fields: ['name', 'state'] });
      const moves = await ctx.rpc('stock.move', 'search_read', [[['picking_id', 'in', picks.map((p) => p.id)]]], { fields: ['product_id', 'product_uom_qty'] });
      const qty = moves.filter((m) => m.product_id[0] === ctx.shared.product.id).reduce((s, m) => s + m.product_uom_qty, 0);
      picks.forEach((p) => ctx.record('stock.picking', p.id, p.name));
      const btn = ctx.page.locator('button[name="action_view_delivery"]');
      return { actual: `${picks.length} delivery(ies) ${picks.map((p) => `${p.name} [${p.state}]`).join(', ')}, ${qty.toFixed(2)} units of Large Cabinet`, expected: '1 delivery, 2.00 units', pass: picks.length === 1 && Math.abs(qty - 2) < 1e-6, locator: btn };
    });
  },
  tagRecords: tagOrder,
};

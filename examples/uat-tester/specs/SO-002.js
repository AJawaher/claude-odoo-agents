const { ensureSalesPreconditions, newQuotation, confirmOrder, tagOrder } = require('../lib/sales');
const { money, moneyEq } = require('../lib/uat');

module.exports = {
  async run(ctx) {
    Object.assign(ctx.shared, await ensureSalesPreconditions(ctx.rpc, ctx.runId, (s) => ctx.note(s), { needDiscount: true }));
    await newQuotation(ctx, { qty: 3, discount: 10 });
    await confirmOrder(ctx, 4);

    const read = async () => (await ctx.rpc('sale.order', 'read', [[ctx.shared.orderId]], { fields: ['amount_untaxed', 'state'] }))[0];
    await ctx.expect('E1', async () => {
      const o = await read();
      const lines = await ctx.rpc('sale.order.line', 'search_read', [[['order_id', '=', ctx.shared.orderId], ['display_type', '=', false]]], { fields: ['product_uom_qty', 'price_unit', 'discount', 'price_subtotal'] });
      const exp = money(3 * ctx.shared.product.list_price * 0.9);
      return { actual: `${money(o.amount_untaxed).toFixed(2)} (line: qty ${lines.map((l) => l.product_uom_qty).join()}, unit ${lines.map((l) => l.price_unit).join()}, disc ${lines.map((l) => l.discount).join()}%)`,
        expected: `${exp.toFixed(2)} (3 x ${ctx.shared.product.list_price} x 0.90)`, pass: moneyEq(o.amount_untaxed, exp), locator: ctx.field('tax_totals') };
    });
    // Checked exactly as the business wrote it. Not adjusted.
    await ctx.expect('E2', async () => {
      const o = await read();
      const lp = ctx.shared.product.list_price;
      return { actual: money(o.amount_untaxed).toFixed(2), expected: '1000.00', pass: moneyEq(o.amount_untaxed, 1000),
        note: `Inconsistent with E1 at the current list price ${lp} (3 x ${lp} x 0.90 = ${(3 * lp * 0.9).toFixed(2)}). Both can only hold if the list price were 370.37 (not a round price). Likely a scenario-writing error; see clarification questions.`,
        locator: ctx.field('tax_totals') };
    });
  },
  tagRecords: tagOrder,
};

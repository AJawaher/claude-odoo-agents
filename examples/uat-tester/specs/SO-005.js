const { ensureSalesPreconditions, newQuotation, confirmOrder, tagOrder } = require('../lib/sales');

module.exports = {
  async run(ctx) {
    Object.assign(ctx.shared, await ensureSalesPreconditions(ctx.rpc, ctx.runId, (s) => ctx.note(s)));
    await newQuotation(ctx, { qty: 1 });
    await confirmOrder(ctx, 4);

    // Not testable as written: record observations only, status needs_clarification.
    await ctx.expect('E1', async () => {
      const el = ctx.statusbarCurrent();
      const state = (await el.innerText()).trim();
      const dlg = ctx.dialogs.length, cons = ctx.console.length, net = ctx.network.length;
      return { status: 'needs_clarification', expected: '(no measurable criterion)',
        actual: `Observed: status bar "${state}"; Confirm took ${ctx.shared.confirmMs} ms; ${dlg} error dialog(s), ${cons} console error(s), ${net} failed RPC(s). Not judged pass/fail.`,
        locator: el };
    });
  },
  tagRecords: tagOrder,
};

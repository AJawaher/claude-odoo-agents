// Lists (default) or cleans up (--apply) the records of one UAT run, found by its run tag.
// Usage: node cleanup.js --tag "[UAT-20261231-1820]" [--apply] [--revert-discounts]
//  --apply             cancels the tagged sales orders (orders with a done delivery cannot be cancelled: reported)
//                      and archives the tagged customers.
//  --revert-discounts  turns the Sales "Discounts" setting off again (it was enabled by run 20261231-1820).
const { session } = require('./lib/rpc');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

(async () => {
  const tag = opt('--tag');
  if (!tag || !/^\[UAT-.+\]$/.test(tag)) { console.error('Give --tag "[UAT-<runId>]"'); process.exit(2); }
  const call = await session();
  const orders = await call('sale.order', 'search_read', [[['client_order_ref', 'like', tag]]], { fields: ['name', 'state', 'picking_ids'] });
  const partners = await call('res.partner', 'search_read', [[['name', 'like', tag]]], { fields: ['name'] });
  console.log('Sales orders:', orders.map((o) => `${o.name} [${o.state}]`).join(', ') || 'none');
  console.log('Customers:', partners.map((p) => `#${p.id} ${p.name}`).join(', ') || 'none');
  if (args.includes('--apply')) {
    for (const o of orders.filter((x) => x.state !== 'cancel')) {
      try { await call('sale.order', 'action_cancel', [[o.id]], { context: { disable_cancel_warning: true } }); console.log(`cancelled ${o.name}`); }
      catch (e) { console.log(`could not cancel ${o.name}: ${e.message.split('\n')[0]}`); }
    }
    if (partners.length) { await call('res.partner', 'write', [partners.map((p) => p.id), { active: false }]); console.log(`archived ${partners.length} customer(s)`); }
  } else console.log('Dry run. Add --apply to cancel/archive.');
  if (args.includes('--revert-discounts')) {
    const sid = await call('res.config.settings', 'create', [{ group_discount_per_so_line: false }]);
    await call('res.config.settings', 'execute', [[sid]]);
    console.log('Discounts setting turned off');
  }
})().catch((e) => { console.error(e.message); process.exit(1); });

// Minimal JSON-RPC client for probing / reading data. Credentials from env only.
const { env } = require('./lib/odoo');

async function session() {
  const { url, db, user, pwd } = env();
  const r = await fetch(`${url}/web/session/authenticate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', params: { db, login: user, password: pwd } }),
  });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  const j = await r.json();
  if (j.error) throw new Error(JSON.stringify(j.error));
  return async (model, method, args = [], kwargs = {}) => {
    const res = await fetch(`${url}/web/dataset/call_kw`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ jsonrpc: '2.0', params: { model, method, args, kwargs } }),
    });
    const o = await res.json();
    if (o.error) throw new Error(o.error.data ? o.error.data.message : JSON.stringify(o.error));
    return o.result;
  };
}
module.exports = { session };

if (require.main === module) {
  (async () => {
    const call = await session();
    const mods = await call('ir.module.module', 'search_read', [[['name', 'in', ['sale', 'sale_management', 'sale_pdf_quote_builder', 'website_sale', 'sale_stock', 'account_payment', 'payment']]]], { fields: ['name', 'state', 'latest_version'] });
    console.log(mods);
    console.log(await call('sale.order.template', 'search_read', [[]], { fields: ['name', 'number_of_days', 'require_signature', 'require_payment', 'prepayment_percent', 'mail_template_id', 'company_id'] }));
    console.log(await call('res.company', 'search_read', [[]], { fields: ['name', 'sale_order_template_id', 'portal_confirmation_sign', 'portal_confirmation_pay'] }));
    console.log(await call('sale.order', 'search_count', [[]]));
    console.log(await call('sale.order', 'search_read', [[['name', 'ilike', 'README']]], { fields: ['name'] }));
  })().catch((e) => { console.error(e); process.exit(1); });
}

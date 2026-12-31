// Minimal JSON-RPC client. Credentials from env only.
// Adapted from examples/readme-writer/capture-project/rpc.js: require path fixed for lib/ layout,
// optional explicit credentials (for multi-user runs), and no probe code on require.main.
const { env } = require('./odoo');

async function session(creds) {
  const base = env();
  const url = base.url, db = base.db;
  const login = creds ? creds.login : base.user;
  const password = creds ? creds.password : base.pwd;
  const r = await fetch(`${url}/web/session/authenticate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', params: { db, login, password } }),
  });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  const j = await r.json();
  if (j.error) throw new Error(j.error.data ? j.error.data.message : JSON.stringify(j.error));
  const call = async (model, method, args = [], kwargs = {}) => {
    const res = await fetch(`${url}/web/dataset/call_kw`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ jsonrpc: '2.0', params: { model, method, args, kwargs } }),
    });
    const o = await res.json();
    if (o.error) throw new Error(o.error.data ? o.error.data.message : JSON.stringify(o.error));
    return o.result;
  };
  call.uid = j.result && j.result.uid;
  return call;
}

async function versionInfo() {
  const { url } = env();
  const r = await fetch(`${url}/web/webclient/version_info`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', params: {} }),
  });
  return (await r.json()).result;
}

module.exports = { session, versionInfo };

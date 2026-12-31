// Runs all or selected scenarios one at a time, writes results.json, report.html, junit.xml.
// Usage: node run.js [--only SO-001,SO-003] [--tag sales] [--run-id ID]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { env } = require('./lib/odoo');
const { session, versionInfo } = require('./lib/rpc');
const { runScenario } = require('./lib/uat');
const { writeReports } = require('./lib/report');

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const outDir = __dirname;

(async () => {
  const { url, db } = env();
  if (!/localhost|127\.0\.0\.1|uat|test|staging/i.test(url + db)) {
    console.error(`Refusing to run: ${url} / ${db} does not look like a test database. Set UAT_CONFIRM_TEST_DB=1 to override.`);
    if (process.env.UAT_CONFIRM_TEST_DB !== '1') process.exit(2);
  }
  const d = new Date();
  const runId = opt('--run-id') || `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  let scenarios = JSON.parse(fs.readFileSync(path.join(outDir, 'scenarios.json'), 'utf8'));
  if (opt('--only')) { const ids = opt('--only').split(','); scenarios = scenarios.filter((s) => ids.includes(s.id)); }
  if (opt('--tag')) scenarios = scenarios.filter((s) => (s.tags || []).includes(opt('--tag')));
  if (!scenarios.length) { console.error('No scenario selected'); process.exit(2); }

  const version = await versionInfo();
  const adminCall = await session();
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const scenario of scenarios) {
      const spec = require(path.join(outDir, 'specs', `${scenario.id}.js`));
      process.stdout.write(`${scenario.id} ${scenario.title} ... `);
      let r = await runScenario({ scenario, spec, outDir, runId, attempt: 1, browser, adminCall });
      if (r.status === 'script_error') {
        // Flakiness rule: one retry from scratch on a timing/selector error, never on a failed expectation.
        process.stdout.write(`script_error (${r.reason}); retrying ... `);
        const first = r;
        r = await runScenario({ scenario, spec, outDir, runId, attempt: 2, browser, adminCall });
        r.first_attempt = { status: first.status, reason: first.reason, steps: first.steps };
        if (r.status === 'passed') { r.status = 'passed'; r.flaky = true; }
      }
      r.source_text = scenario.source_text;
      r.preconditions = scenario.preconditions;
      r.clarification = scenario.expected.filter((e) => e.needs_clarification || e.conflict_note).map((e) => ({ id: e.id, check: e.check, proposal: e.proposal, conflict_note: e.conflict_note }));
      results.push(r);
      console.log(`${r.status}${r.flaky ? ' (flaky)' : ''}${r.reason ? ' - ' + r.reason.slice(0, 200) : ''}`);
    }
  } finally {
    await browser.close();
    for (const f of fs.readdirSync(outDir)) if (f.startsWith('.state-')) fs.unlinkSync(path.join(outDir, f)); // session cookies
  }
  const run = { runId, tag: `[UAT-${runId}]`, date: new Date().toISOString(), url, db, odoo_version: version.server_version, selection: { only: opt('--only'), tag: opt('--tag') } };
  // Partial rerun (--only / --tag): merge into the previous results.json instead of replacing it.
  const prevFile = path.join(outDir, 'results.json');
  if ((opt('--only') || opt('--tag')) && !args.includes('--no-merge') && fs.existsSync(prevFile)) {
    const prev = JSON.parse(fs.readFileSync(prevFile, 'utf8'));
    if (prev.run && prev.run.db === db) {
      const order = JSON.parse(fs.readFileSync(path.join(outDir, 'scenarios.json'), 'utf8')).map((s) => s.id);
      const merged = prev.scenarios.filter((s) => !results.find((r) => r.id === s.id)).concat(results);
      merged.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      results.forEach((r) => { r.rerun_at = run.date; r.rerun_id = runId; });
      run.reruns = [...(prev.run.reruns || []), { date: run.date, runId, scenarios: results.map((r) => r.id) }];
      run.runId = prev.run.runId; run.tag = prev.run.tag; run.first_date = prev.run.first_date || prev.run.date;
      results.splice(0, results.length, ...merged);
    }
  }
  writeReports(outDir, run, results);
  console.log(`\nReport: ${path.join(outDir, 'report.html')}`);
})().catch((e) => { console.error(e); process.exit(1); });

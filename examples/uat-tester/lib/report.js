// Writes results.json, report.html (self-contained, relative images) and junit.xml.
const fs = require('fs');
const path = require('path');

const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ORDER = { failed: 0, script_error: 1, blocked: 2, needs_clarification: 3, passed: 4 };

function summary(results) {
  const c = { total: results.length, passed: 0, failed: 0, blocked: 0, script_error: 0, needs_clarification: 0, flaky: 0 };
  for (const r of results) { c[r.status] = (c[r.status] || 0) + 1; if (r.flaky) c.flaky++; }
  return c;
}

function html(run, results) {
  const c = summary(results);
  const badge = (s, flaky) => `<span class="b ${esc(s)}">${esc(s.replace('_', ' '))}${flaky ? ' (flaky)' : ''}</span>`;
  const rows = results.map((r) => `<tr data-order="${ORDER[r.status]}"><td><a href="#${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.title)}</td><td>${esc(r.user)}</td><td>${badge(r.status, r.flaky)}</td><td>${esc(r.reason || '')}</td><td>${((r.duration_ms || 0) / 1000).toFixed(1)} s</td></tr>`).join('');
  const sections = results.map((r) => `
<section id="${esc(r.id)}"><h2>${esc(r.id)} - ${esc(r.title)} ${badge(r.status, r.flaky)}</h2>
<p class="muted">User: ${esc(r.user)} | attempt ${r.attempt} | ${((r.duration_ms || 0) / 1000).toFixed(1)} s</p>
<blockquote>${esc(r.source_text)}</blockquote>
${r.reason ? `<p><b>Why:</b> ${esc(r.reason)}</p>` : ''}
${r.rerun_at ? `<p class="muted">Rerun on ${esc(r.rerun_at)} (partial rerun, merged into this report).</p>` : ''}
${(r.preconditions || []).length ? `<h3>Preconditions (as normalised)</h3><ul>${r.preconditions.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
${(r.notes || []).length ? `<h3>Preconditions and notes</h3><ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
${(r.clarification || []).length ? `<h3>Clarification needed</h3><ul>${r.clarification.map((q) => `<li><b>${esc(q.id)}</b> ${esc(q.check)}${q.conflict_note ? ` - ${esc(q.conflict_note)}` : ''}${q.proposal ? `<br><i>${esc(q.proposal)}</i>` : ''}</li>`).join('')}</ul>` : ''}
<h3>Expected results</h3>
<table><tr><th>ID</th><th>Kind</th><th>Check (business wording)</th><th>Expected</th><th>Actual</th><th>Status</th><th>Evidence</th></tr>
${r.expected.map((e) => `<tr><td>${esc(e.id)}</td><td>${esc(e.kind)}</td><td>${esc(e.check)}<br><span class="muted">"${esc(e.source_text)}"</span></td><td>${esc(e.expected)}</td><td>${esc(e.actual)}${e.note ? `<br><span class="muted">${esc(e.note)}</span>` : ''}</td><td>${badge(e.status)}</td><td>${e.evidence ? `<a href="${esc(e.evidence)}"><img class="th" src="${esc(e.evidence)}"></a>` : ''}</td></tr>`).join('')}
</table>
<h3>Steps</h3>
<div class="steps">${r.steps.map((s) => `<figure><a href="${esc(s.screenshot)}"><img src="${esc(s.screenshot)}"></a><figcaption><b>${s.n}.</b> ${esc(s.action)} ${badge(s.status === 'passed' ? 'passed' : s.status === 'blocked' ? 'blocked' : 'failed')} <span class="muted">${s.ms} ms</span>${s.error ? `<br><span class="err">${esc(s.error)}</span>` : ''}</figcaption></figure>`).join('')}</div>
${r.first_attempt ? `<p class="muted">First attempt: ${esc(r.first_attempt.status)} - ${esc(r.first_attempt.reason)}</p>` : ''}
${(r.dialogs || []).length ? `<h3>Odoo error dialogs</h3><pre>${esc(r.dialogs.map((d) => `step ${d.step}: ${d.text}`).join('\n\n'))}</pre>` : ''}
<h3>Console and network errors</h3>${(r.console || []).length + (r.network || []).length ? `<pre>${esc([...(r.console || []).map((x) => `[${x.type}] ${x.text}`), ...(r.network || []).map((x) => `[HTTP ${x.status}] ${x.url}`)].join('\n'))}</pre>` : '<p class="muted">None captured.</p>'}
${(r.records || []).length ? `<h3>Records created</h3><ul>${r.records.map((x) => `<li>${esc(x.model)} #${x.id} ${esc(x.name)}</li>`).join('')}</ul>` : ''}
</section>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>UAT report ${esc(run.runId)}</title><style>
body{font:14px/1.45 "Segoe UI",Arial,sans-serif;margin:24px;color:#222;max-width:1400px}
h1{margin:0 0 8px}.muted{color:#777}.err{color:#b00020}
.bar{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0 20px}.bar div{padding:10px 16px;border-radius:8px;background:#f2f2f2;font-weight:600}
.bar .passed{background:#e3f4e6}.bar .failed{background:#fde4e4}.bar .blocked{background:#fff1d6}.bar .needs_clarification{background:#e6ecfb}.bar .script_error{background:#f0e0f7}
table{border-collapse:collapse;width:100%;margin:8px 0 16px}th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}th{background:#fafafa;cursor:pointer}
.b{display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;font-weight:600;color:#fff;background:#888;white-space:nowrap}
.b.passed{background:#2e7d32}.b.failed{background:#c62828}.b.blocked{background:#ef6c00}.b.needs_clarification{background:#3949ab}.b.script_error{background:#8e24aa}.b.not_run{background:#9e9e9e}
section{border-top:2px solid #eee;padding-top:8px;margin-top:24px}blockquote{margin:8px 0;padding:8px 12px;background:#fafafa;border-left:4px solid #714B67}
.steps{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}figure{margin:0;border:1px solid #ddd;border-radius:6px;padding:6px}figure img{width:100%}
img.th{width:220px}pre{background:#f7f7f7;padding:8px;white-space:pre-wrap;font-size:12px}
</style></head><body>
<h1>UAT report</h1>
<p class="muted">Run ${esc(run.runId)} (records tagged <code>${esc(run.tag)}</code>) | ${esc(run.first_date || run.date)}${(run.reruns || []).length ? ` (partial reruns: ${esc(run.reruns.map((x) => `${x.scenarios.join(',')} at ${x.date}`).join('; '))})` : ''} | database <b>${esc(run.db)}</b> at ${esc(run.url)} | Odoo ${esc(run.odoo_version)}</p>
<div class="bar"><div>Total ${c.total}</div><div class="passed">Passed ${c.passed}</div><div class="failed">Failed ${c.failed}</div><div class="blocked">Blocked ${c.blocked}</div><div>Flaky ${c.flaky}</div><div class="needs_clarification">Needs clarification ${c.needs_clarification}</div><div class="script_error">Script errors ${c.script_error}</div></div>
<table id="t"><thead><tr><th>ID</th><th>Title</th><th>User</th><th data-sort="status">Status (click to sort)</th><th>Why</th><th>Time</th></tr></thead><tbody>${rows}</tbody></table>
${sections}
<script>
document.querySelector('#t th[data-sort]').onclick=function(){const tb=document.querySelector('#t tbody');const asc=this.dataset.asc!=='1';this.dataset.asc=asc?'1':'0';[...tb.rows].sort((a,b)=>(a.dataset.order-b.dataset.order)*(asc?1:-1)).forEach(r=>tb.appendChild(r));};
</script></body></html>`;
}

function junit(run, results) {
  const c = summary(results);
  const cases = results.map((r) => {
    const name = `${r.id} ${r.title}`;
    let inner = '';
    const detail = r.expected.map((e) => `${e.id} [${e.status}] expected: ${e.expected} | actual: ${e.actual}`).join('\n');
    if (r.status === 'failed') inner = `<failure message="${esc(r.reason)}">${esc(detail)}</failure>`;
    else if (r.status === 'script_error') inner = `<error message="${esc(r.reason)}">${esc(detail)}</error>`;
    else if (r.status === 'blocked') inner = `<skipped message="blocked: ${esc(r.reason)}"/>`;
    else if (r.status === 'needs_clarification') inner = `<skipped message="needs clarification: ${esc(r.reason)}"/>`;
    const out = r.flaky ? `<system-out>passed on retry (flaky)</system-out>` : '';
    return `  <testcase classname="uat.${esc(r.id)}" name="${esc(name)}" time="${((r.duration_ms || 0) / 1000).toFixed(2)}">${inner}${out}</testcase>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n <testsuite name="UAT ${esc(run.runId)}" tests="${c.total}" failures="${c.failed}" errors="${c.script_error}" skipped="${c.blocked + c.needs_clarification}" timestamp="${esc(run.date)}">\n${cases}\n </testsuite>\n</testsuites>\n`;
}

function writeReports(outDir, run, results) {
  const data = { run, summary: summary(results), scenarios: results };
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(data, null, 2));
  fs.writeFileSync(path.join(outDir, 'report.html'), html(run, results));
  fs.writeFileSync(path.join(outDir, 'junit.xml'), junit(run, results));
}

module.exports = { writeReports, summary };

// `node lib/report.js` regenerates report.html and junit.xml from results.json.
if (require.main === module) {
  const outDir = path.join(__dirname, '..');
  const data = JSON.parse(fs.readFileSync(path.join(outDir, 'results.json'), 'utf8'));
  writeReports(outDir, data.run, data.scenarios);
  console.log('Regenerated report.html, junit.xml, results.json');
}

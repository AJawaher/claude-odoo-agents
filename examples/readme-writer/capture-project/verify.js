// Verifies README: image links resolve, headings unique, code identifiers exist in module/sale source.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', 'sale_management');
const md = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const SRC = process.argv[2];
const SALE = path.join(path.dirname(SRC), 'sale');
let ok = true;

// 1. Image links
const imgs = [...md.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)].filter((m) => !m[2].startsWith('http'));
for (const [, alt, p] of imgs) {
  const exists = fs.existsSync(path.join(root, p));
  if (!exists || !alt.trim()) ok = false;
  console.log(`${exists ? 'OK ' : 'MISSING'} ${p}${alt.trim() ? '' : ' (no alt)'}`);
}
const files = fs.readdirSync(path.join(root, 'static/description/screenshots'));
for (const f of files) if (!md.includes(f)) { console.log('UNUSED', f); ok = false; }

// 2. Headings unique + TOC anchors
const heads = [...md.matchAll(/^#{1,6} (.+)$/gm)].map((m) => m[1].trim());
const dup = heads.filter((h, i) => heads.indexOf(h) !== i);
console.log(dup.length ? `DUPLICATE HEADINGS: ${dup}` : `headings unique (${heads.length})`);
if (dup.length) ok = false;
const slug = (h) => h.toLowerCase().replace(/[`()]/g, '').replace(/[^\w\- ]/g, '').trim().replace(/ /g, '-');
const anchors = new Set(heads.map(slug));
for (const [, a] of md.matchAll(/\]\(#([^)]+)\)/g)) if (!anchors.has(a)) { console.log('BROKEN ANCHOR', a); ok = false; }

// 3. Code identifiers exist in sources
function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === '__pycache__' || e.name === 'i18n') continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(py|xml|js|csv)$/.test(e.name)) out.push(fs.readFileSync(p, 'utf8'));
  }
  return out;
}
const corpus = walk(SRC).join('\n') + '\n' + walk(SALE).join('\n');
const skip = new Set(['sale_management', 'sale', 'digest', 'odoo-bin', 'auto_install', 'sale_pdf_quote_builder', 'spreadsheet_sale_management', 'LICENSE', 'i18n/', 'tests/', 'static/tests/*.test.js', 'jsonrpc', 'public']);
const codes = [...new Set([...md.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]))];
for (const c of codes) {
  if (skip.has(c) || c.includes(' ') || c.startsWith('/my/')) continue;
  // check last dotted component(s): e.g. sale.order._compute_name -> _compute_name and model
  const parts = c.replace(/\(\)$/, '').split(/[.]/);
  const candidates = [c.replace(/\(\)$/, ''), parts[parts.length - 1]];
  const found = candidates.some((x) => corpus.includes(x));
  if (!found) { console.log('NOT FOUND IN CODE:', c); ok = false; }
}
if (!corpus.includes("/my/orders/<int:order_id>/update_line_dict")) { console.log('route missing'); ok = false; }
console.log(ok ? 'ALL CHECKS PASSED' : 'SOME CHECKS FAILED');

// Renders README.md to HTML (GitHub-like CSS) and screenshots it at 1000 px wide.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..', 'sale_management');
const out = process.argv[2] || path.join(__dirname, 'preview.png');

(async () => {
  const { marked } = await import('marked');
  const body = marked.parse(fs.readFileSync(path.join(root, 'README.md'), 'utf8'));
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="file:///${root.replace(/\\/g, '/')}/">
<style>body{font:16px/1.5 -apple-system,"Segoe UI",Arial,sans-serif;color:#1f2328;max-width:880px;margin:24px auto;padding:0 24px}
h1,h2{border-bottom:1px solid #d1d9e0;padding-bottom:.3em}img{max-width:100%;border:1px solid #d1d9e0}
p img[src^="https"]{border:0}code{background:#eff1f3;padding:.2em .4em;border-radius:6px;font-size:85%}
pre{background:#f6f8fa;padding:16px;border-radius:6px}pre code{background:none;padding:0}
table{border-collapse:collapse}td,th{border:1px solid #d1d9e0;padding:6px 13px}
blockquote{color:#59636e;border-left:.25em solid #d1d9e0;margin:0;padding:0 1em}</style></head><body>${body}</body></html>`;
  const file = path.join(__dirname, 'preview.html');
  fs.writeFileSync(file, html);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  await page.goto('file:///' + file.replace(/\\/g, '/'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')));
  console.log('broken images:', broken);
  const h = await page.evaluate(() => document.body.scrollHeight);
  console.log('height', h);
  // Split into pages of 2400 px for viewing.
  for (let y = 0, i = 1; y < h; y += 2400, i++) {
    await page.screenshot({ path: out.replace(/\.png$/, `-${i}.png`), clip: { x: 0, y, width: 1000, height: Math.min(2400, h - y) }, fullPage: true });
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

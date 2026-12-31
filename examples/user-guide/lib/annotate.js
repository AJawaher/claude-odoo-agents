// Screenshot annotations: coloured boxes with numbered badges, in a fixed, non-interactive layer.
// Red (#E53935) = action to take. Blue (#1E88E5) = information to look at.
const ACTION = '#E53935';
const INFO = '#1E88E5';

async function ensureLayer(page) {
  await page.evaluate(() => {
    if (document.getElementById('doc-mark-layer')) return;
    const layer = document.createElement('div');
    layer.id = 'doc-mark-layer';
    layer.setAttribute('style', 'position:fixed !important; inset:0 !important; pointer-events:none !important; z-index:2147483647 !important;');
    document.body.appendChild(layer);
  });
}

// Draws a box around the element and a numbered badge (n may be null for a box only).
// side: where the badge goes: 'left' (default), 'right', 'top', 'bottom'.
// opts.text: box only the element's text content (useful for full-width widgets such as titles).
async function mark(page, locator, n, colour = ACTION, side = 'left', opts = {}) {
  await locator.first().scrollIntoViewIfNeeded();
  const box = opts.text
    ? await locator.first().evaluate((el) => {
      const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    })
    : await locator.first().boundingBox();
  if (!box) throw new Error('mark(): element has no bounding box');
  return markBox(page, box, n, colour, side);
}

// Same as mark(), for an explicit {x,y,width,height} box in CSS pixels.
async function markBox(page, box, n, colour = ACTION, side = 'left') {
  await ensureLayer(page);
  await page.evaluate(({ box, n, colour, side }) => {
    const layer = document.getElementById('doc-mark-layer');
    const pad = 4;
    const r = document.createElement('div');
    r.setAttribute('style', `position:fixed !important; left:${box.x - pad}px !important; top:${box.y - pad}px !important;
      width:${box.width + 2 * pad}px !important; height:${box.height + 2 * pad}px !important;
      border:3px solid ${colour} !important; border-radius:6px !important; box-sizing:border-box !important;
      background:transparent !important; pointer-events:none !important; z-index:1 !important;`);
    layer.appendChild(r);
    if (n === null || n === undefined) return;
    const d = 26;
    let x, y;
    if (side === 'right') { x = box.x + box.width + pad + 4; y = box.y + box.height / 2 - d / 2; }
    else if (side === 'topright') { x = box.x + box.width + pad - d / 2; y = box.y - pad - d / 2 - 2; }
    else if (side === 'top') { x = box.x - pad - d / 2; y = box.y - pad - d / 2 - 4; }
    else if (side === 'bottom') { x = box.x + box.width / 2 - d / 2; y = box.y + box.height + pad + 4; }
    else { x = box.x - pad - d - 4; y = box.y + box.height / 2 - d / 2; }
    const b = document.createElement('div');
    b.textContent = String(n);
    b.setAttribute('style', `position:fixed !important; left:${x}px !important; top:${y}px !important;
      width:${d}px !important; height:${d}px !important; border-radius:50% !important; background:${colour} !important;
      color:#fff !important; font:700 15px/${d}px "Segoe UI", Arial, sans-serif !important; text-align:center !important;
      box-shadow:0 1px 4px rgba(0,0,0,.35) !important; border:2px solid #fff !important; box-sizing:content-box !important;
      pointer-events:none !important; z-index:2 !important;`);
    layer.appendChild(b);
  }, { box, n, colour, side });
}

async function clearMarks(page) {
  await page.evaluate(() => { const l = document.getElementById('doc-mark-layer'); if (l) l.remove(); });
}

// Union of the bounding boxes of all elements matched by a locator.
async function unionBox(locator) {
  const boxes = (await Promise.all((await locator.all()).map((l) => l.boundingBox()))).filter(Boolean);
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  const r = Math.max(...boxes.map((b) => b.x + b.width)), btm = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: r - x, height: btm - y };
}

module.exports = { mark, markBox, unionBox, clearMarks, ACTION, INFO };

// Visual overlays for training videos: caption bar, click highlight, fake cursor, title cards.

const INIT_SCRIPT = `
(() => {
  if (window.__trainingOverlay) return;
  window.__trainingOverlay = true;
  const style = document.createElement('style');
  style.textContent = \`
    #tr-caption { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%);
      max-width: 88vw; background: rgba(20,20,30,0.82); color: #fff; font: 600 26px/1.35 "Segoe UI", Arial, sans-serif;
      padding: 14px 28px; border-radius: 12px; z-index: 2147483646; pointer-events: none; text-align: center;
      box-shadow: 0 6px 24px rgba(0,0,0,.35); transition: opacity .25s; }
    #tr-caption.top { bottom: auto; top: 70px; }
    #tr-caption:empty { opacity: 0; }
    #tr-cursor { position: fixed; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%;
      background: rgba(255,60,60,.85); border: 2px solid #fff; box-shadow: 0 0 8px rgba(0,0,0,.5);
      z-index: 2147483647; pointer-events: none; left: -50px; top: -50px; transition: transform .1s; }
    #tr-cursor.down { transform: scale(.7); }
    .tr-hl { position: fixed; border: 4px solid #ff9800; border-radius: 8px; z-index: 2147483645; pointer-events: none;
      animation: tr-pulse .8s ease-in-out infinite; }
    @keyframes tr-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(255,152,0,.7);} 50% { box-shadow: 0 0 0 10px rgba(255,152,0,0);} }
    #tr-card { position: fixed; inset: 0; background: linear-gradient(135deg,#714B67,#3b2a4a); color: #fff;
      z-index: 2147483647; display: flex; flex-direction: column; align-items: center; justify-content: center;
      font-family: "Segoe UI", Arial, sans-serif; text-align: center; padding: 40px; }
    #tr-card h1 { font-size: 52px; margin: 0 0 24px; color: #fff !important; font-weight: 700; }
    #tr-card p { font-size: 28px; margin: 6px 0; max-width: 1000px; opacity: .95; color: #fff !important; }
  \`;
  const attach = () => {
    if (!document.body) return setTimeout(attach, 50);
    document.head.appendChild(style);
    const cap = document.createElement('div'); cap.id = 'tr-caption'; document.body.appendChild(cap);
    const cur = document.createElement('div'); cur.id = 'tr-cursor'; document.body.appendChild(cur);
    document.addEventListener('mousemove', e => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', () => cur.classList.add('down'), true);
    document.addEventListener('mouseup', () => cur.classList.remove('down'), true);
    // Opening title card, shown from the very first frame of the first page load only.
    const pc = window.__trPendingCard;
    if (pc && !sessionStorage.getItem('trCardShown')) {
      sessionStorage.setItem('trCardShown', '1');
      window.__tr.card(pc.title, pc.lines);
    }
  };
  attach();
  window.__tr = {
    caption(text, pos) { const c = document.getElementById('tr-caption'); if (!c) return;
      c.textContent = text || ''; c.classList.toggle('top', pos === 'top'); },
    highlight(r) { const d = document.createElement('div'); d.className = 'tr-hl';
      d.style.left = (r.x - 6) + 'px'; d.style.top = (r.y - 6) + 'px';
      d.style.width = (r.width + 12) + 'px'; d.style.height = (r.height + 12) + 'px';
      document.body.appendChild(d); return true; },
    // Move the caption to the top if the target sits behind the bottom caption area.
    autoPlace(r) { const c = document.getElementById('tr-caption'); if (!c) return;
      const bottomZone = window.innerHeight - 150;
      c.classList.toggle('top', r.y + r.height > bottomZone); },
    clearHighlights() { document.querySelectorAll('.tr-hl').forEach(e => e.remove()); },
    card(title, lines) { this.hideCard(); const c = document.createElement('div'); c.id = 'tr-card';
      const h = document.createElement('h1'); h.textContent = title; c.appendChild(h);
      (lines || []).forEach(l => { const p = document.createElement('p'); p.textContent = l; c.appendChild(p); });
      document.body.appendChild(c); },
    hideCard() { const c = document.getElementById('tr-card'); if (c) c.remove(); },
  };
})();
`;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// DRY=1 shortens all pauses for quick flow testing.
const speed = () => (process.env.DRY === '1' ? 0.1 : 1);
const wait = (ms) => pause(Math.round(ms * speed()));

async function installOverlay(context) {
  await context.addInitScript(INIT_SCRIPT);
}

// Registers the opening title card so it covers the page from the first painted frame
// (hides Odoo's loading screen). Call before context.newPage(); finish with hideOpeningCard().
async function openingCard(context, title, lines = []) {
  await context.addInitScript(({ title, lines }) => { window.__trPendingCard = { title, lines }; }, { title, lines });
}

async function hideOpeningCard(page, ms = 3500) {
  await ensure(page);
  await wait(ms);
  await page.evaluate(() => window.__tr.hideCard());
}

async function ensure(page) {
  await page.waitForFunction(() => window.__tr && document.getElementById('tr-caption'), null, { timeout: 10000 });
}

async function caption(page, text, ms = 2500, pos) {
  await ensure(page);
  await page.evaluate(([t, p]) => window.__tr.caption(t, p), [text, pos]);
  if (ms) await wait(ms);
}

async function clearCaption(page) {
  await ensure(page);
  await page.evaluate(() => window.__tr.caption(''));
}

async function moveTo(page, locator) {
  await locator.waitFor({ state: 'visible', timeout: 15000 });
  // Keep targets away from the screen edges (and from the caption bar).
  await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < 110 || r.bottom > window.innerHeight - 150) el.scrollIntoView({ block: 'center' });
  });
  await pause(250);
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element has no bounding box');
  await ensure(page);
  await page.evaluate((r) => window.__tr.autoPlace(r), box);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 25 });
  return box;
}

async function highlight(page, locator, ms = 800) {
  const box = await moveTo(page, locator);
  await ensure(page);
  await page.evaluate((r) => window.__tr.highlight(r), box);
  await wait(ms);
  await page.evaluate(() => window.__tr.clearHighlights());
  return box;
}

async function clickWithHighlight(page, locator, captionText, captionMs = 1500) {
  if (captionText) await caption(page, captionText, captionMs);
  await highlight(page, locator, 800);
  await locator.click();
}

async function typeSlowly(locator, text) {
  await locator.pressSequentially(text, { delay: process.env.DRY === '1' ? 10 : 60 });
}

async function titleCard(page, title, lines = [], ms = 3500) {
  await ensure(page);
  await page.evaluate(([t, l]) => window.__tr.card(t, l), [title, lines]);
  await wait(ms);
  await page.evaluate(() => window.__tr.hideCard());
}

// Card without a fixed duration (narrated lessons hide it once the narration has finished).
async function showCard(page, title, lines = []) {
  await ensure(page);
  await page.evaluate(([t, l]) => window.__tr.card(t, l), [title, lines]);
}
async function hideCard(page) {
  await ensure(page);
  await page.evaluate(() => window.__tr.hideCard());
}

module.exports = { installOverlay, openingCard, hideOpeningCard, showCard, hideCard, caption, clearCaption, clickWithHighlight, highlight, moveTo, typeSlowly, titleCard, wait };

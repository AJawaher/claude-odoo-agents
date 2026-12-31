// Lesson 01 - Sales: create and confirm a quotation (Odoo 19 Community), with English voice-over.
// Run:  node lessons/01-create-confirm-quotation.js      (DRY=1 for a fast dry run, NARRATE=0 for a silent video)
// Narration lines live in storyboard.md ("say:" lines); they are synthesised with Piper before recording.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ov = require('../lib/overlay');
const odoo = require('../lib/odoo');
const nar = require('../lib/narration');

const SLUG = '01-create-confirm-quotation';
const ROOT = path.resolve(__dirname, '..');
const DRY = process.env.DRY === '1';
const NARRATE = process.env.NARRATE !== '0';
const W = 1280, H = 720;

const CUSTOMER_SEARCH = 'Azure', CUSTOMER = 'Azure Interior';
const LINES = [
  { search: 'Desk Organ', name: 'Desk Organizer', qty: '5' },
  { search: 'Cabinet with', name: 'Cabinet with Doors', qty: '2' },
];
const STAMP = new Date().toISOString().slice(0, 16).replace('T', ' ');
const REF = `[TRAINING] Lesson 01 voice ${STAMP}${DRY ? ' (dry run)' : ''}`;

async function main() {
  for (const d of ['videos', 'screenshots', '.tmp']) fs.mkdirSync(path.join(ROOT, d), { recursive: true });
  const narrDir = path.join(ROOT, 'narration', SLUG);

  // 1. Narration audio first: the recording needs to know how long each line lasts.
  let narr = null;
  if (NARRATE) {
    const manifest = nar.synthesize(nar.loadScript(path.join(ROOT, 'storyboard.md'), '01'), narrDir, ROOT);
    narr = new nar.Narrator(manifest, { dry: DRY });
    console.log(`NARRATION ${manifest.clips.length} clips, ${(manifest.totalSpeechMs / 1000).toFixed(1)} s of speech`);
  }
  const say = async (id) => { if (narr) await narr.beat(id); };

  const stateFile = path.join(ROOT, '.tmp', 'state.json');
  await odoo.login(stateFile); // unrecorded login
  const { url } = odoo.env();

  const browser = await chromium.launch({ slowMo: DRY ? 0 : 150 });
  const context = await browser.newContext({
    storageState: stateFile,
    viewport: { width: W, height: H },
    recordVideo: DRY ? undefined : { dir: path.join(ROOT, '.tmp', 'raw'), size: { width: W, height: H } },
  });
  await ov.installOverlay(context);
  await ov.openingCard(context, 'Sales: create and confirm a quotation', [
    'After this video you can create a quotation for a customer,',
    'add products, and confirm it into a Sales Order.',
  ]);
  const page = await context.newPage();
  if (narr) narr.start(); // t = 0 of the narration timeline (video recording starts with the page)
  let n = 0;
  const shot = async (name) => {
    n += 1;
    await page.screenshot({ path: path.join(ROOT, 'screenshots', `${SLUG}-step${String(n).padStart(2, '0')}-${name}${DRY ? '-dry' : ''}.png`) });
  };
  const step = async (name, fn) => {
    try { await fn(); } catch (e) { await odoo.fail(page, ROOT, SLUG, name, e); }
  };
  let soName = '';
  let closeMs = null;

  try {
    // Start loading at once (the title card covers the page from its first paint; waiting before goto
    // leaves blank about:blank frames). Then a small lead-in so a negative A/V offset never pushes
    // the first line before the start of the video.
    const nav = page.goto(`${url}/odoo`);
    nav.catch(() => {}); // awaited (and reported) in the step below
    if (narr) await ov.wait(600);
    await say('intro');
    await step('open-odoo', async () => {
      await nav;
      await page.locator('.o_main_navbar').waitFor();
      await odoo.waitIdle(page);
    });

    // Keep the title card until the intro line has been spoken (at least 3.5 s).
    if (narr) { await ov.wait(Math.max(0, 3500 - narr.now())); await narr.waitFree(300); await ov.hideOpeningCard(page, 0); }
    else await ov.hideOpeningCard(page, 3500);

    await step('open-sales', async () => {
      await say('open-sales');
      await ov.caption(page, 'Open the Sales app from the main menu.', 1500);
      await odoo.openMenu(page, 'Sales');
      await page.locator('.o_list_view, .o_kanban_view').first().waitFor();
      await say('list');
      await ov.caption(page, 'This is the list of your quotations and orders.', 2500);
      await shot('quotations-list');
    });

    await step('new-quotation', async () => {
      const newBtn = page.locator('.o_control_panel').getByRole('button', { name: 'New', exact: true }).first();
      await say('new');
      await ov.clickWithHighlight(page, newBtn, 'Click "New" to start a quotation.');
      await page.locator('.o_form_view .o_field_widget[name="partner_id"]').waitFor();
      await odoo.waitIdle(page);
      await shot('new-form');
    });

    await step('choose-customer', async () => {
      const input = page.locator('.o_field_widget[name="partner_id"] input').first();
      await say('customer');
      await ov.clickWithHighlight(page, input, 'Choose the customer: type a few letters...', 1800);
      await ov.typeSlowly(input, CUSTOMER_SEARCH);
      const option = page.locator('.o-autocomplete--dropdown-menu .dropdown-item, .o-autocomplete--dropdown-menu li a')
        .filter({ hasText: CUSTOMER }).first();
      await ov.clickWithHighlight(page, option, '...and pick it from the list.', 1200);
      await odoo.waitIdle(page);
      await say('customer-filled');
      await ov.caption(page, 'The customer\'s address and terms are filled in automatically.', 2500);
      await shot('customer-chosen');
    });

    for (const [i, line] of LINES.entries()) {
      await step(`add-line-${i + 1}`, async () => {
        const addLine = page.locator('.o_field_widget[name="order_line"] .o_field_x2many_list_row_add a')
          .filter({ hasText: 'Add a product' }).first();
        await say(i === 0 ? 'line1' : 'line2');
        await ov.clickWithHighlight(page, addLine,
          i === 0 ? 'Click "Add a product" in the order lines.' : 'Add a second product the same way.');
        const row = page.locator('.o_field_widget[name="order_line"] tr.o_selected_row');
        await row.waitFor();
        const prod = row.locator('.o_field_widget[name="product_template_id"] input, .o_field_widget[name="product_id"] input').first();
        await prod.waitFor();
        await ov.typeSlowly(prod, line.search);
        const opt = page.locator('.o-autocomplete--dropdown-menu .dropdown-item, .o-autocomplete--dropdown-menu li a')
          .filter({ hasText: line.name }).first();
        await ov.clickWithHighlight(page, opt, `Pick "${line.name}".`, 1200);
        await odoo.waitIdle(page);
        // Some products open a configurator dialog; accept the defaults if it appears.
        const dlg = page.locator('.modal-dialog');
        if (await dlg.isVisible().catch(() => false)) {
          const ok = dlg.getByRole('button', { name: /^(Add|Confirm|Ok)$/i }).first();
          await ov.clickWithHighlight(page, ok, 'Confirm the product options.');
          await odoo.waitIdle(page);
        }
        const qty = page.locator('.o_field_widget[name="order_line"] tr.o_selected_row .o_field_widget[name="product_uom_qty"] input').first();
        if (i === 1) await say('qty2');
        await ov.clickWithHighlight(page, qty, 'Set the quantity.', 1200);
        await qty.fill('');
        await ov.typeSlowly(qty, line.qty);
        await ov.wait(600);
        // Click on an empty area of the form to leave the line.
        await page.locator('.o_form_sheet .oe_title, .o_form_sheet h1').first().click();
        await odoo.waitIdle(page);
        if (i === 0) await say('price');
        await ov.caption(page, 'The unit price and amount are filled in for you.', 2200);
        await shot(`line-${i + 1}`);
      });
    }

    await step('show-total', async () => {
      const totals = page.locator('.o_field_widget[name="tax_totals"]').first();
      await say('total');
      await ov.caption(page, 'The total of the quotation is updated automatically.', 0);
      await ov.highlight(page, totals, 2200);
      await shot('total');
    });

    await step('customer-reference', async () => {
      const tab = page.locator('.o_notebook .nav-link').filter({ hasText: 'Other Info' }).first();
      await say('reference');
      await ov.clickWithHighlight(page, tab, 'In "Other Info" you can note the customer\'s reference.');
      const ref = page.locator('.o_field_widget[name="client_order_ref"] input').first();
      await ov.clickWithHighlight(page, ref);
      await ov.typeSlowly(ref, REF);
      await ov.wait(800);
      await shot('customer-reference');
      if (narr) await narr.waitFree(200); // let the line finish before leaving the tab it talks about
      const linesTab = page.locator('.o_notebook .nav-link').filter({ hasText: 'Order Lines' }).first();
      await ov.clickWithHighlight(page, linesTab, 'Back to the order lines.', 1000);
    });

    await step('save', async () => {
      const save = page.locator('.o_form_button_save').first();
      await say('save');
      await ov.clickWithHighlight(page, save, 'Save the quotation (cloud icon).');
      await page.locator('.o_form_button_save').first().waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {});
      await odoo.waitIdle(page);
      soName = (await page.locator('.o_field_widget[name="name"]').first().innerText()).trim();
      await ov.caption(page, `Saved: the quotation got its number, ${soName}.`, 2500);
      await shot('saved');
    });

    await step('confirm', async () => {
      const confirm = page.locator('.o_form_statusbar button[name="action_confirm"]:visible').first();
      await say('confirm');
      await ov.clickWithHighlight(page, confirm, 'When the customer agrees, click "Confirm".', 2200);
      await odoo.waitIdle(page, 800);
      const current = page.locator('.o_statusbar_status .o_arrow_button_current').first();
      await current.waitFor();
      const state = (await current.innerText()).trim();
      if (!/Sales Order/i.test(state)) throw new Error(`Expected state "Sales Order", got "${state}"`);
      await say('done');
      await ov.caption(page, `Done: ${soName} is now a confirmed Sales Order.`, 0);
      await ov.highlight(page, current, 1500);
      await page.mouse.move(640, 300, { steps: 15 }); // move the cursor off the status bar
      await ov.wait(2500);
      await shot('confirmed');
    });

    await ov.clearCaption(page);
    const endLines = [
      '1. Sales app > New quotation',
      '2. Chose the customer and added products with quantities',
      '3. Saved, then clicked Confirm',
      `Result: ${soName} is a Sales Order.`,
    ];
    if (narr) {
      await narr.waitFree(400);
      await ov.showCard(page, 'What you did', endLines);
      await say('outro');
      await ov.wait(3500);
      await narr.finish(1200); // last line + 1.2 s of quiet before the video ends
      await ov.hideCard(page);
    } else {
      await ov.titleCard(page, 'What you did', endLines);
    }
  } finally {
    const video = page.video();
    if (narr) closeMs = narr.now();
    await context.close(); // finalises the video
    await browser.close();
    fs.rmSync(stateFile, { force: true }); // do not leave the session cookie on disk
    console.log('SO', soName, 'REF', REF);
    if (video) {
      const raw = await video.path();
      const dest = path.join(ROOT, 'videos', `${SLUG}.webm`);
      fs.copyFileSync(raw, dest);
      fs.unlinkSync(raw);
      console.log('VIDEO', dest);
      if (narr && soName) finishNarration(dest, narrDir, narr, closeMs);
    }
  }
}

// Narration track + SRT + MP4, and a timeline.json describing exactly what was placed where.
function finishNarration(webm, narrDir, narr, closeMs) {
  const chk = narr.check();
  if (chk.missing.length || chk.outOfOrder) throw new Error(`Narration beats wrong: missing=${chk.missing} outOfOrder=${chk.outOfOrder}`);
  const videoMs = nar.probeDurationMs(webm); // null for Playwright WebM (no duration in header) -> estimate below
  // The video starts slightly before narr.start() (when the page is created). Estimate the lead from
  // the end: video length minus wall-clock time from start to close. Override with AV_OFFSET_MS.
  const tmpMp4 = path.join(ROOT, '.tmp', `${SLUG}.probe.mkv`);
  let lengthMs = videoMs;
  if (!lengthMs) {
    const r = require('child_process').spawnSync(nar.findTool('ffmpeg'), ['-y', '-v', 'error', '-i', webm, '-c', 'copy', '-f', 'matroska', tmpMp4]);
    lengthMs = r.status === 0 ? nar.probeDurationMs(tmpMp4) : null;
    fs.rmSync(tmpMp4, { force: true });
  }
  let offsetMs = process.env.AV_OFFSET_MS ? Number(process.env.AV_OFFSET_MS) : (lengthMs ? lengthMs - closeMs : 0);
  // Measured on this machine: the recording starts ~0.3 s AFTER narr.start(), so the offset is usually
  // negative (audio moved earlier). Verified by caption-change frames at three beats (constant, no drift).
  if (!process.env.AV_OFFSET_MS && Math.abs(offsetMs) > 2000) { console.warn(`Odd A/V offset ${offsetMs} ms, using 0`); offsetMs = 0; }
  const wav = path.join(narrDir, 'narration-track.wav');
  const trackMs = nar.buildTrack(narr.events, narrDir, wav, lengthMs, offsetMs);
  const srt = path.join(ROOT, 'videos', `${SLUG}.srt`);
  const cues = nar.writeSrt(narr.events, srt, offsetMs);
  const mp4 = path.join(ROOT, 'videos', `${SLUG}.mp4`);
  nar.mux(webm, wav, mp4);
  const mp4Ms = nar.probeDurationMs(mp4);
  const timeline = {
    lesson: SLUG, createdRef: REF, offsetMs, wallClockMs: closeMs, videoMs: lengthMs, mp4Ms, trackMs, srtCues: cues,
    totalSpeechMs: narr.events.reduce((s, e) => s + (e.endMs - e.startMs), 0),
    beats: narr.events.map((e, i) => ({
      id: e.id, file: e.file, text: e.text,
      startMs: e.startMs + offsetMs, endMs: e.endMs + offsetMs,
      gapToNextMs: i + 1 < narr.events.length ? narr.events[i + 1].startMs - e.endMs : (closeMs - e.endMs),
    })),
  };
  fs.writeFileSync(path.join(narrDir, 'timeline.json'), JSON.stringify(timeline, null, 2));
  console.log('MP4', mp4, `${(mp4Ms / 1000).toFixed(1)} s`, 'SRT', srt, `offset ${offsetMs} ms`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });

// Explores the Sales app UI and prints menus, buttons, tabs and labels (no records created).
const odoo = require('../lib/odoo');

(async () => {
  const { browser, page, url } = await odoo.start();
  try {
    await page.goto(`${url}/odoo`);
    await page.locator('.o_main_navbar').waitFor();
    await odoo.waitIdle(page);
    await odoo.openMenu(page, 'Sales');
    const tops = await page.locator('.o_menu_sections > *').allInnerTexts();
    console.log('TOP MENUS', JSON.stringify(tops));
    for (const t of tops) {
      const btn = page.locator('.o_menu_sections > *').filter({ hasText: t.trim() }).first();
      await btn.click(); await odoo.pause(400);
      const items = await page.locator('.o-dropdown--menu .dropdown-item, .o-dropdown--menu .dropdown-header').allInnerTexts();
      console.log('MENU', t.trim(), '=>', JSON.stringify(items));
      await page.keyboard.press('Escape'); await odoo.pause(200);
    }
    console.log('BREADCRUMB', await page.locator('.o_control_panel .breadcrumb, .o_control_panel .o_last_breadcrumb_item').first().innerText().catch(() => '?'));
    console.log('LIST HEADERS', JSON.stringify(await page.locator('.o_list_view thead th').allInnerTexts()));
    await odoo.shot(page, 'explore-01-list');
    await page.locator('.o_control_panel').getByRole('button', { name: 'New', exact: true }).first().click();
    await page.locator('.o_form_view .o_field_widget[name="partner_id"]').waitFor();
    await odoo.waitIdle(page);
    console.log('STATUSBAR BTNS', JSON.stringify(await page.locator('.o_form_statusbar button:visible').allInnerTexts()));
    console.log('STATES', JSON.stringify(await page.locator('.o_statusbar_status button').allInnerTexts()));
    console.log('LABELS', JSON.stringify(await page.locator('.o_form_sheet .o_form_label:visible, .o_form_sheet label:visible').allInnerTexts()));
    console.log('TABS', JSON.stringify(await page.locator('.o_notebook .nav-link').allInnerTexts()));
    await odoo.shot(page, 'explore-02-form');
    await page.locator('.o_notebook .nav-link').filter({ hasText: 'Other Info' }).first().click();
    await odoo.waitIdle(page);
    console.log('OTHER INFO LABELS', JSON.stringify(await page.locator('.o_notebook .tab-pane.active .o_form_label:visible, .o_notebook .tab-pane.active .o_horizontal_separator:visible').allInnerTexts()));
    await odoo.shot(page, 'explore-03-otherinfo');
    // discard
    await page.locator('.o_form_button_cancel').first().click().catch(() => {});
    await odoo.waitIdle(page);
    await page.goto(`${url}/odoo`); await odoo.waitIdle(page, 800);
    await odoo.openMenu(page, 'Sales', 'Reporting', 'Sales');
    await odoo.waitIdle(page, 1000);
    console.log('REPORT VIEWS', JSON.stringify(await page.locator('.o_control_panel .o_switch_view').evaluateAll((els) => els.map((e) => e.getAttribute('data-tooltip') || e.className))));
    console.log('REPORT BTNS', JSON.stringify(await page.locator('.o_control_panel button:visible').allInnerTexts()));
    await odoo.shot(page, 'explore-04-report');
  } finally {
    await odoo.close(browser);
  }
})().catch((e) => { console.error(e); process.exit(1); });

// Section 3 - Navigating the Sales app: quotations list with the Orders menu open.
const odoo = require('../lib/odoo');
const { mark, markBox, unionBox, clearMarks, ACTION, INFO } = require('../lib/annotate');

(async () => {
  const { browser, page, url } = await odoo.start();
  try {
    await page.goto(`${url}/odoo`);
    await page.locator('.o_main_navbar').waitFor();
    await odoo.waitIdle(page);
    await odoo.openMenu(page, 'Sales');
    await page.locator('.o_list_view').waitFor();
    await odoo.waitIdle(page, 600);

    // Figure: main menu bar (blue info boxes) + the Orders menu opened.
    const sections = page.locator('.o_menu_sections > *');
    await sections.filter({ hasText: 'Orders' }).first().click();
    await page.locator('.o-dropdown--menu .dropdown-item').first().waitFor();
    await odoo.pause(400);
    await page.mouse.move(1435, 895);
    await markBox(page, await unionBox(sections), 1, INFO, 'right');
    await mark(page, page.locator('.o-dropdown--menu').first(), 2, INFO, 'right');
    await mark(page, page.locator('.o_control_panel').getByRole('button', { name: 'New', exact: true }).first(), 3, ACTION, 'topright');
    await mark(page, page.locator('.o_searchview').first(), 4, INFO, 'left');
    await mark(page, page.locator('.o_control_panel .o_cp_switch_buttons, .o_control_panel nav.o_cp_switch_buttons').first(), 5, INFO, 'top');
    await odoo.shot(page, '03-navigation-01-sales-app', { keepPopovers: true });
    await clearMarks(page);
  } finally {
    await odoo.close(browser);
  }
})().catch((e) => { console.error(e); process.exit(1); });

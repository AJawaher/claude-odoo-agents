// Section 7 - Sales Analysis report: pivot view grouped by Salesperson.
const odoo = require('../lib/odoo');
const { mark, clearMarks, ACTION, INFO } = require('../lib/annotate');

(async () => {
  const { browser, page, url } = await odoo.start();
  try {
    await page.goto(`${url}/odoo`);
    await page.locator('.o_main_navbar').waitFor();
    await odoo.waitIdle(page);
    await odoo.openMenu(page, 'Sales', 'Reporting', 'Sales');
    await page.locator('.o_graph_view, .o_pivot_view').first().waitFor();
    await odoo.waitIdle(page, 800);
    // Switch to the pivot view.
    await page.locator('.o_control_panel .o_switch_view.o_pivot').first().click();
    await page.locator('.o_pivot').first().waitFor();
    await odoo.waitIdle(page, 800);
    // Open the search options and group by Salesperson.
    await page.locator('.o_searchview_dropdown_toggler').first().click();
    const groupBy = page.locator('.o_group_by_menu, .o-dropdown--menu').getByText('Salesperson', { exact: true }).first();
    await groupBy.waitFor();
    await groupBy.click();
    await odoo.waitIdle(page, 800);
    await page.keyboard.press('Escape');
    await page.locator('.o_pivot').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
    await odoo.waitIdle(page, 600);
    // Show the Total amount instead of the default quantity measure.
    await page.getByRole('button', { name: 'Measures' }).first().click();
    await page.locator('.o-dropdown--menu .dropdown-item').filter({ hasText: /^Total$/ }).first().click();
    await odoo.waitIdle(page, 600);
    await page.locator('.o-dropdown--menu .dropdown-item').filter({ hasText: /^Qty Ordered$/ }).first().click();
    await odoo.waitIdle(page, 600);
    await page.keyboard.press('Escape');
    await odoo.waitIdle(page, 400);
    console.log('FACETS', JSON.stringify(await page.locator('.o_searchview_facet').allInnerTexts()));
    console.log('PIVOT HEADERS', JSON.stringify(await page.locator('.o_pivot thead th').allInnerTexts()));

    await mark(page, page.locator('.o_searchview_dropdown_toggler').first(), 1, ACTION, 'right');
    await mark(page, page.locator('.o_searchview_facet').last(), 2, INFO, 'bottom');
    await mark(page, page.locator('.o_control_panel .o_cp_switch_buttons').first(), 3, ACTION, 'bottom');
    await mark(page, page.getByRole('button', { name: 'Measures' }).first(), 4, ACTION, 'bottom');
    await odoo.shot(page, '07-report-01-sales-analysis', { clip: { x: 0, y: 0, width: 1440, height: 460 } });
    await clearMarks(page);
  } finally {
    await odoo.close(browser);
  }
})().catch((e) => { console.error(e); process.exit(1); });

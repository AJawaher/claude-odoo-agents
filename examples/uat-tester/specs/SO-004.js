// Negative permission test, run as the salesman (demo) user.
module.exports = {
  async run(ctx) {
    const page = ctx.page;
    const before = await ctx.rpc('ir.config_parameter', 'search_read', [[]], { fields: ['key', 'value'] });
    const groups = {};
    for (const g of ['base.group_system', 'sales_team.group_sale_manager', 'sales_team.group_sale_salesman']) {
      groups[g] = await ctx.userCall('res.users', 'has_group', [[ctx.userCall.uid], g]);
    }
    ctx.note(`User groups (as seen by the user): ${JSON.stringify(groups)}`);

    await ctx.step(1, 'Open the Sales app', async () => { await ctx.openApp('Sales'); });
    const obs = {};
    await ctx.step(2, 'Open Configuration > Settings (expected to be impossible)', async () => {
      const sections = page.locator('.o_menu_sections');
      obs.menus = (await sections.locator(':scope > *').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
      const conf = sections.locator('button, a').filter({ hasText: /^\s*Configuration\s*$/ }).first();
      obs.configVisible = await conf.isVisible().catch(() => false);
      if (obs.configVisible) {
        await conf.click();
        const item = page.locator('.o-dropdown--menu .dropdown-item').filter({ hasText: /^\s*Settings\s*$/ }).first();
        obs.settingsVisible = await item.isVisible({ timeout: 3000 }).catch(() => false);
        if (obs.settingsVisible) {
          await item.click();
          await ctx.waitReady();
          await page.waitForTimeout(1500);
        }
      }
      obs.settingsFormOpen = await page.locator('.o_setting_container, .o_settings_container, .o_form_view.o_base_settings').first().isVisible().catch(() => false);
      obs.errorDialog = await ctx.errorDialogText();
    });

    await ctx.expect('E1', async () => {
      const after = await ctx.rpc('ir.config_parameter', 'search_read', [[]], { fields: ['key', 'value'] });
      const unchanged = JSON.stringify(before) === JSON.stringify(after);
      const refused = !obs.configVisible || !obs.settingsVisible || (!!obs.errorDialog && !obs.settingsFormOpen);
      const actual = `Sales menus visible: [${obs.menus.join(' | ')}]; Configuration visible: ${obs.configVisible}; Settings item visible: ${!!obs.settingsVisible}; settings form opened: ${obs.settingsFormOpen}; error dialog: ${obs.errorDialog ? obs.errorDialog.slice(0, 120) : 'none'}; system parameters unchanged: ${unchanged}`;
      return { actual, expected: 'menu not visible or access refused; settings form not opened; nothing changed', pass: refused && !obs.settingsFormOpen && unchanged, locator: page.locator('.o_menu_sections') };
    });
  },
};

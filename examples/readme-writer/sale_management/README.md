# Sales (`sale_management`)

![Odoo](https://img.shields.io/badge/Odoo-19.0-714B67) ![License](https://img.shields.io/badge/license-LGPL--3-blue)

From quotations to invoices. `sale_management` is the **Sales** application of Odoo. It builds on the technical `sale` module and adds the visible **Sales** app menu, **quotation templates**, **optional sections** that customers can fill in from the portal, and an **All Sales** KPI for the periodic digest email.

![Quotation template form with validity, confirmation options and an optional products section](static/description/screenshots/02-quotation-template-form.png)

> This module is part of Odoo Community (core). The README describes what `sale_management` adds on top of `sale`. Standard quotation and order features (pricing, invoicing, online signature and payment) come from `sale` and are only mentioned where this module changes them.

## Table of contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [Technical details](#technical-details)
- [Known issues and notes](#known-issues-and-notes)
- [Changelog](#changelog)
- [Credits](#credits)
- [License](#license)

## Features

- **Sales app menu.** When you install the module, the menus of `sale` are switched on, under the top-level **Sales** menu (`post_init_hook`). They are switched off again when you uninstall it (`uninstall_hook`).
- **Quotation templates** (`sale.order.template`) with:
  - default lines: products, sections, subsections and notes, with quantities and an optional custom description (`sale.order.template.line`);
  - **Quotation Validity** in days, which sets the quotation's **Expiration** date (`number_of_days`);
  - a **Confirmation Mail** template sent when an order is confirmed (`mail_template_id`);
  - **Online Signature**, **Online Payment** and a **Prepayment percentage**. These default to the company settings and are copied to the quotation (`require_signature`, `require_payment`, `prepayment_percent`);
  - an **Invoicing Journal** used for orders based on the template (`journal_id`);
  - **Terms and conditions** that replace the default ones on the quotation (`note`);
  - a **Company** restriction. Leave it empty to share the template between companies.
- **Quotation Template field on quotations.** Selecting a template replaces the order lines with the template lines and applies its validity, signature, payment, journal and terms (`sale.order._onchange_sale_order_template_id` and the overridden `_compute_*` methods).
- **Default template per company.** New quotations get the company's default template automatically. Orders created through eCommerce are excluded (`res.company.sale_order_template_id`, `sale.order._compute_sale_order_template_id`).
- **Optional sections.** A section (or subsection) can be marked as optional with **Set Optional** in its row menu, both on templates and on quotations (`is_optional`). Products under an optional section get a quantity of 0, so they do not count in the total, and the rows are shown in the accent colour.
- **Customer-side upselling on the portal.** On a quotation that is still a draft or sent, the customer can raise or lower the quantity of optional lines with **+** and **−** buttons, or type a quantity. The unit price and discount stay unchanged (`/my/orders/<order_id>/update_line_dict`, `sale.order.line._can_be_edited_on_portal`).
- **Translated template descriptions.** Template line descriptions are used on the order lines in the customer's language (`sale.order.line._compute_name`, `sale.order.template._update_product_translations`).
- **Digest KPI.** Adds **All Sales** to the periodic digest email (`digest.digest.kpi_all_sale_total`), turned on in the default digest, plus two Sales tips.

## Screenshots

### 1. Quotation Templates menu

![Sales Configuration menu open, with the Quotation Templates entry boxed](static/description/screenshots/01-configuration-menu.png)

**(1)** The **Quotation Templates** entry under **Sales › Configuration** (in the **Sales Orders** group). It is visible only when the **Quotation Templates** setting is enabled.

### 2. Quotation template form

![Office Furnitures quotation template showing the validity, mail, company and journal fields, the signature and payment options, and an optional section](static/description/screenshots/02-quotation-template-form.png)

**(1)** **Quotation Validity**, **Confirmation Mail**, **Company** and **Invoicing Journal**. **(2)** **Online Signature** and **Online Payment** with the prepayment percentage. **(3)** An optional section: its products have a quantity of 0 and are shown in the accent colour. The **Terms & Conditions** tab holds the template's own terms.

### 3. Settings

![Sales settings, Quotations and Orders section, with the Quotation Templates setting, Default Template field and Quotation Templates link boxed](static/description/screenshots/03-settings-quotation-templates.png)

**(1)** The **Quotation Templates** setting, with the company's **Default Template** and a shortcut to the templates list.

### 4. Quotation created from a template

![New quotation for Azure Interior with the Office Furnitures template selected; lines and expiration date are filled from the template](static/description/screenshots/04-quotation-from-template.png)

**(1)** The **Quotation Template** field. Choosing **Office Furnitures** filled in the lines and set the **Expiration** to today + 45 days. **(2)** The optional section and its zero-quantity products. They are not counted in the total.

### 5. Making a section optional

![Row menu of a section on a quotation, with the Set Optional item boxed](static/description/screenshots/05-set-optional-section.png)

**(1)** **Set Optional** in a section's row menu (⋮). Choosing it sets the quantity of the section's products to 0. **Unset Optional** gives any product still at 0 a quantity of 1. The same menu exists on template lines.

### 6. Optional products on the customer portal

![Customer portal view of the quotation, with quantity plus and minus controls boxed on the optional lines](static/description/screenshots/06-portal-optional-quantities.png)

**(1)** On the online quotation, only lines in an optional section show quantity controls. Changing a quantity updates the order and reloads the page.

## Installation

1. **Requirements:** Odoo 19.0 (Community or Enterprise). No extra Python packages or system binaries.
2. The module ships with Odoo. Install the **Sales** app from **Apps**, or from the command line:

   ```bash
   odoo-bin -c <config> -d <database> -i sale_management
   ```

- **Dependencies:** `sale`, `digest` (and everything `sale` depends on).
- **Modules installed automatically with it** (`auto_install`) include `sale_pdf_quote_builder` (Community, adds a **Quote Builder** tab to templates and quotations). On Enterprise, `spreadsheet_sale_management` adds a **Quote calculator** field. These belong to other modules and are hidden in the screenshots above.

## Configuration

1. Go to **Sales › Configuration › Settings**, section **Quotations & Orders**.
2. Tick **Quotation Templates** and click **Save**. This gives all internal users the **Quotation Templates** group (`sale_management.group_sale_order_template`), so the menu and the **Quotation Template** field on quotations become visible.
3. Optionally pick a **Default Template**. New quotations of the current company will start from it. The setting is per company.
4. Create your templates in **Sales › Configuration › Quotation Templates**. Only **Sales: Administrator** users can create or edit templates; salespeople can use them.

Notes:

- If you turn **Quotation Templates** off, the default template is removed from every company.
- If you archive a template, it stops being the default template of any company that used it.
- **Online Signature**, **Online Payment** and **Prepayment percentage** on a new template default to the company values set in the same settings section.

## Usage

### Create a quotation template

1. Open **Sales › Configuration › Quotation Templates** and click **New**.
2. Enter a name, for example *Standard Consultancy Package*.
3. Set **Quotation Validity** (days), and optionally a **Confirmation Mail**, a **Company** and an **Invoicing Journal**.
4. Choose whether quotations need an **Online Signature** and/or an **Online Payment**, and the prepayment percentage.
5. In the **Lines** tab, use **Add a product**, **Add a section** and **Add a note**. To offer optional products, add a section, open its ⋮ menu, choose **Set Optional**, and put the optional products under it.
6. Optionally write template-specific terms in **Terms & Conditions**, then save.

### Quote a customer from a template

1. Go to **Sales › Orders › Quotations** and click **New**.
2. Select the **Customer**, then a **Quotation Template** (or keep the default one).
3. The lines, expiration date, signature and payment options, journal and terms are filled in from the template. Adjust them if needed.
4. Send the quotation as usual. Changing the customer on an unsaved quotation reloads the template, in the customer's language, provided you have not edited the lines yet.

The **Quotation Template** field becomes read-only once the order is confirmed or cancelled.

### Let the customer choose options

1. Share the quotation with the customer (**Send** or the **Preview** button).
2. On the online quotation, lines in optional sections show **+** / **−** controls and a quantity box. Mandatory lines cannot be changed.
3. Each change is saved on the quotation right away and the totals are updated. This works only while the quotation is in the **Quotation** or **Quotation Sent** state.

### On confirmation

When the order is confirmed, if its template has a **Confirmation Mail**, that email template is used instead of the default confirmation email. This also applies when you confirm from the back end.

## Technical details

### Models

| Model | Type | Purpose |
|---|---|---|
| `sale.order.template` | New | Quotation template: lines, validity, confirmation mail, signature and payment rules, journal, terms, company. Multi-company record rule. |
| `sale.order.template.line` | New | Template line: product, description, quantity, unit, or a section, subsection or note (`display_type`), and `is_optional`. SQL constraints enforce product and unit on product lines, and none on display lines. |
| `sale.order` | Extended | `sale_order_template_id`. The template drives `note`, `require_signature`, `require_payment`, `prepayment_percent`, `validity_date` and `journal_id`. Overrides `action_confirm` and `_get_confirmation_template`. |
| `sale.order.line` | Extended | `is_optional`, plus `_is_line_optional()`. Only optional lines can be edited on the portal. The description is taken from the template line. |
| `res.company` | Extended | `sale_order_template_id` (**Default Sale Template**). |
| `res.config.settings` | Extended | `group_sale_order_template` (**Quotation Templates**), `company_so_template_id` (**Default Template**). |
| `digest.digest` | Extended | `kpi_all_sale_total` (**All Sales**): total of confirmed sales from `sale.report`. |

### Views and UI

- New: template form, list and search views, and the `sale_order_template_action` action. The **Quotation Templates** menu sits under `sale.menu_sales_config`.
- Extended: `sale.view_order_form` (**Quotation Template** field after the delivery address, and a read-only **Optional Line** flag (`is_optional`) on section lines), `sale.res_config_settings_view_form`, `digest.digest_digest_view_form`, and the portal template `sale.sale_order_portal_content` (quantity controls).
- JavaScript:
  - the `so_template_line_o2m` field widget (template lines with **Set Optional** / **Unset Optional**);
  - a patch of the sale order line list renderer (optional sections, quantity reset when lines move in or out of optional sections, **Hide Prices** / **Hide Composition** disabled in optional sections);
  - a patch of the product configurator, which hides quantity and price for optional lines;
  - the public interaction `sale_management.sale_update_line_button` for the portal controls.

### Security

| Group / rule | Effect |
|---|---|
| `sale_management.group_sale_order_template` (**Quotation Templates**) | Shows the menu and the **Quotation Template** field. Enabled from Settings (with demo data it is given to every internal user). |
| `sales_team.group_sale_salesman` | Read access to templates and template lines. |
| `sales_team.group_sale_manager` | Full access to templates and template lines. |
| `base.group_system` | Read access to templates. |
| Record rule **Quotation Template multi-company** | Templates are visible when their company is one of the user's companies, or empty. |

### HTTP routes

| Route | Type | Auth | Purpose |
|---|---|---|---|
| `/my/orders/<int:order_id>/update_line_dict` | `jsonrpc` | `public` (portal access token checked) | Changes the quantity of an optional line. Parameters: `line_id`, `access_token`, `remove` (subtract 1) or `input_quantity` (set the value). It refuses non-optional lines and orders that are no longer draft or sent. |

### Data and hooks

- `pre_init_hook` creates the `sale_order.sale_order_template_id` column, so the field is not computed for existing orders when the module is installed.
- `post_init_hook` / `uninstall_hook` switch the `sale` menus on and off.
- Data: the **All Sales** KPI is turned on in the default digest, and two digest tips are added. There are no scheduled actions, sequences or reports.
- Demo: the **Office Furnitures** template (45 days, with an **Optional Products Section**).
- Translations: 53 languages in `i18n/`.

### Running the tests

The Python tests are in `tests/` (`test_sale_order.py`, `test_sale_order_template.py`, `test_sale_ui.py` with tours). The JavaScript unit tests are in `static/tests/*.test.js`.

```bash
odoo-bin -c <config> -d <test_database> -i sale_management --test-tags /sale_management --stop-after-init
```

Use a throwaway database: the tests create records.

## Known issues and notes

- In Odoo 19, optional products are handled as **optional sections** of the order lines. There is no separate "Optional Products" tab as in older versions.
- A template whose company is empty (shared) cannot contain products restricted to a specific company, and a template cannot contain products of another company (`_check_company_id`).
- **Prepayment percentage** must be between 0 and 100 % when **Online Payment** is enabled. Setting it to 0 turns **Online Payment** off.
- The type of a template line (product, section or note) cannot be changed after it is created. Delete the line and add a new one.

## Changelog

This module is part of Odoo core and follows the Odoo 19.0 release. See the [Odoo repository](https://github.com/odoo/odoo/tree/19.0/addons/sale_management) for its history.

## Credits

- **Author:** Odoo S.A.
- **Website:** https://www.odoo.com/app/sales
- **Documentation:** [Quotation templates](https://www.odoo.com/documentation/19.0/applications/sales/sales/send_quotations/quote_template.html)

## License

LGPL-3. See the `LICENSE` file at the root of the Odoo repository.

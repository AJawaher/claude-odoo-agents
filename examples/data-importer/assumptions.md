# Assumptions and transformation rules

Every rule below is implemented in `scripts/cleaning.py` / `scripts/transform.py`. Each time a rule changed a value, there is a line in `rejected/field_level_issues.csv` (source, row, key, field, raw value, action).

## Client-approved rules (2026-12-31)

| # | Rule | Applied to |
|---|---|---|
| R1 | Same tax ID, **or** same normalised name + phone = same company. Keep the **lowest code** and document the merge | C00104 merged into C00101 (both criteria matched) |
| R2 | Inactive products (`Actif = Non`) are imported **archived** | 0007 |
| R3 | Negative initial stock is **not imported** and is reported | 0006 (-3) |
| R4 | Ambiguous dates are reported, **not guessed** | C00106, C00108 (raw value kept in Notes) |
| R5 | Currency TND, 3 decimals | prices, costs, credit limits, price list |
| R6 | `19%` / `7%` → the Tunisian sales VAT taxes of the TN chart | `account.<company>_l10n_tn_tax_vat_sale_19` / `_7` |

## Reading the source

- A1. `Clients`: the header is the row containing `Code Client` (row 3). Row 1 is a title. Fully blank rows (row 14) are skipped.
- A2. `tarifs_revendeurs.csv` is cp1252 with `;` separators: the encoding is detected (UTF-8 is tried first) and the separator sniffed.
- A3. Numeric-looking codes (`0001`, postal codes, barcodes) are kept as **text**. The workbook stored them as text, so no leading zeros were lost.

## Numbers

- A4. Spaces (and non-breaking spaces) are thousands separators: `1 200` → 1200, `5 000,000` → 5000.000.
- A5. When both `,` and `.` appear, the **last** one is the decimal separator: `3,500.00` → 3500.00.
- A6. A single `,` is a decimal comma (French export): `89,500` → 89.5, `8,9` → 8.9.
- A7. A single `.` followed by exactly 3 digits (`12.750`, `6.500`) is a **decimal point** (TND millimes), not a thousands separator. Evidence: the duplicate row of 0002 says `12.75`, and the reseller prices (11.500 and 5.900) are just below 12.75 and 6.5. Logged on every occurrence.
- A8. An empty sales price is imported as 0.000 and flagged (0004). An empty cost becomes 0.000 (service 0005: normal).

## Dates

- A9. `dd/mm/yyyy` is the export's dominant format. A value that is only valid as `mm/dd/yyyy` (`07/13/2025`) is read as month/day and flagged. A value valid both ways with different results (`01/02/2021`, `05/06/2023`) is **ambiguous**: not interpreted, raw value kept. `dd = mm` (`10/10/2024`) is unambiguous.
- A10. Excel serial numbers are converted from 1899-12-30 (43831 → 2020-01-01). ISO dates are read as is.
- A11. Partner creation dates go to Notes (`comment`): Odoo has no writable field for a legacy creation date.
- A12. Price-list dates: start at 00:00:00 and end at 23:59:59 **local time**. Odoo converts them from the importing user's timezone (must be Africa/Tunis) to UTC. Verified: stored as 2026-12-31 23:00:00 UTC = 2027-01-01 00:00 Tunis.

## Text

- A13. Trim and collapse whitespace in every text field.
- A14. Mojibake (UTF-8 bytes read as cp1252, e.g. `Ã‰ta`) is repaired **only** when the reverse conversion decodes cleanly (`Éta Fournitures`). Real characters like `Ø20` are left alone.
- A15. Names written all in lowercase are title-cased (`  beta distribution  ` → `Beta Distribution`; the contact sheet itself spells it that way). City names written all in caps are title-cased (`SFAX` → `Sfax`). Arabic text is never touched.
- A16. Partner `Type` and product `Type` are compared case- and accent-insensitively (`societe` = `Société`, `stockable` = `Stockable`).

## Partners

- A17. Emails are lowercased. Invalid emails (`gamma@@…`, missing `@`) are **not** imported into the email field (Odoo would try to send to them). The raw value is kept in Notes and listed. No automatic "fix" such as removing the extra `@`.
- A18. Phones: Tunisian numbers (8 digits, with or without +216/00216) → `+216 XX XXX XXX`. Numbers already in international format are kept (brackets removed). The partner's country decides how a bare 8-digit number is read.
- A19. Duplicates (R1): names are compared without accents, case, punctuation or legal forms (SARL, SUARL, SA, Sté…); phones on their last 8 digits; tax IDs without spaces, dots, slashes or dashes. The kept record keeps **its own** values. The dropped record's differing values are listed in `rejected/res_partner_merged_duplicates.csv`, and a note is added to the kept record.
- A20. Fuzzy matches that the rule does **not** cover (same name but a different phone and tax ID) would be reported, not merged. None were found.
- A21. Contacts are attached to their company by name (exact, then normalised). The match must be unique, otherwise the contact is rejected. A contact naming a merged company is attached to the kept one.
- A22. All imported partners get `customer_rank = 1` (they come from the client file). Contacts don't.
- A23. No Tunisian states exist in Odoo's base data: `state_id` is left empty.

## Products

- A24. A duplicate reference keeps its **first** occurrence (row 3 for 0002). The second row (no stock, name `16 A`) is listed in `rejected/product_template_merged_duplicates.csv`. A barcode can only belong to one product.
- A25. Categories: families are grouped accent-insensitively and named `Électricité`. `Services` reuses Odoo's standard Services category.
- A26. Units without an Odoo equivalent (Rouleau, Seau, Boîte, pce) map to `Units`. Heure maps to `Hours`.
- A27. Purchase taxes aren't in the source, so Odoo's company default (19% OLP) applies.
- A28. Costing and valuation: the Odoo defaults on the category (Standard price, Periodic) are left as they are.

## Opening stock

- A29. One location: WH/Stock (the only warehouse). The stock goes in as an **inventory adjustment** (`inventory_quantity`, then Apply), never by writing `quantity`.
- A30. Quantities of 0 and empty quantities create no line. Negative quantities are rejected (R3). Quantities on products that aren't storable are rejected (0008, open question). So are quantities on archived products (none in this extract).
- A31. Re-running the stock step is idempotent **only** through `scripts/import_files.py`: it reuses the existing quant and applies only real differences. Re-importing the CSV through the UI importer **adds the quantity again** (tested: 2,105 → 4,210 units). See the RUNBOOK warning.
- A32. Expected valuation = quantity × cost (Standard price): 17,744.000 TND for 2,105 units.

## Technical

- A33. The tax external IDs contain the company id (`account.1_…`). In production, check the company id and rerun `transform.py --company-id N` if it differs.
- A34. The external IDs of the price-list items don't include the dates. A future extract with a new period for the same product and minimum quantity updates the existing rule instead of adding one.

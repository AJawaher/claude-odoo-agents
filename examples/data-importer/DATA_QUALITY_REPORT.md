# Data quality report: legacy export to Odoo 19.0

Test database: `imp_demo_test` (throwaway, Odoo 19.0, `sale_management` + `stock` + `l10n_tn`, company Tunisia / TND / chart `tn`, no demo data). Date: 2026-12-31.
Personal data is masked or referred to by legacy code. Full details stay in the local `rejected/` files.

## 1. Source statistics

| Source | Data rows | Notes |
|---|---|---|
| `Clients` (xlsx) | 12 (8 Société + 1 societe, 1 Particulier, 2 Contact) | title row above the header, 1 blank row inside the data |
| `Articles` (xlsx) | 10 (9 distinct references) | 7 Stockable + 1 stockable, 1 Consommable, 1 Service; 1 inactive |
| `tarifs_revendeurs.csv` | 5 (1 price list, `Revendeurs`) | cp1252, `;` separator, decimal comma |

Fill rates, formats and masked examples per column: see `profile.md`.

## 2. Counts per model

| Model / file | Source rows | Imported | Merged (duplicates) | Rejected | Other |
|---|---|---|---|---|---|
| `product.category` (01) | 6 spellings / 5 families | 4 created | 2 spellings unified | 0 | `Services` reuses Odoo's standard category |
| `res.partner` companies + individuals (02) | 10 | 9 (8 companies, 1 individual) | 1 (C00104 → C00101) | 0 | |
| `res.partner` contacts (03) | 2 | 2 | 0 | 0 | both attached to their company |
| `product.template` (04) | 10 | 9 (8 active, 1 archived) | 1 (0002 row 6 → row 3) | 0 | 9 variants created |
| `product.pricelist` (05) | 1 list name | 1 (TND) | 0 | 0 | |
| `product.pricelist.item` (06) | 5 | 4 | 0 | 1 (0099: product doesn't exist) | |
| `stock.quant` opening (07) | 8 non-empty quantities | 5 lines, 2,105 units | (the duplicate row had no stock) | 2 (0006 negative, 0008 untracked) | 1 zero (0007): nothing to import |

Total external IDs created: 29 (`__import__.mig_*`). Inventory moves: 5.

## 3. Problems found and how each was handled

| Problem | Rows / keys | Handling |
|---|---|---|
| Duplicate company (same tax ID **and** same normalised name + phone) | C00104 = C00101 | merged into C00101 (rule R1). Differences (no accents, no "SARL", lowercase street) listed in `rejected/res_partner_merged_duplicates.csv`; note on C00101 |
| Duplicate article reference and barcode | 0002 (rows 3 and 6) | first row kept (it has the stock). Row 6 (`Disjoncteur 16 A`, no stock) listed in `rejected/product_template_merged_duplicates.csv` |
| Invalid emails | C00103 (`g***@@…`), C00107 (no `@`) | email field left empty, raw value in Notes, listed |
| Email with a trailing space | C00102 | trimmed |
| 6 phone formats | 10 rows | TN numbers → `+216 XX XXX XXX`; the French number kept in international format |
| Mixed date formats | Date Création | ISO (1), Excel serial 43831 (1) → converted; `07/13/2025` read as US month/day (flagged); **2 ambiguous** (C00106, C00108) kept raw in Notes (rule R4) |
| Decimal comma and thousands separators | credit limits, prices, costs, stock, price list | parsed (assumptions A4–A7); `12.750` / `6.500` read as decimals (millimes) |
| Encoding artifact | C00108 `Ã‰ta Fournitures` | repaired to `Éta Fournitures` |
| Arabic name and address | C00109 | kept as is (valid UTF-8) |
| Lowercase name with extra spaces, all-caps city | C00102 | `Beta Distribution`, `Sfax` |
| Inconsistent type spelling | `societe`, `stockable` | normalised |
| Country spelling | `TN`, `Tunisia`, `Tunisie` | → Tunisia |
| Family spelled two ways | `Electricité` / `Électricité` | one category, `Électricité` |
| Units with no Odoo equivalent | Rouleau, Seau, Boîte, pce | → Units (open question) |
| VAT written `19` without `%` | 0003 | → 19% |
| Missing sales price | 0004 | imported at 0.000 (**open question**) |
| Inactive product | 0007 | imported archived (rule R2) |
| Negative stock | 0006 (-3) | not imported (rule R3) |
| Stock on a non-tracked product | 0008 Consommable (80) | not imported (**open question**) |
| Price-list line for an unknown product | 0099 | rejected |
| Price list file in cp1252 with `;` | whole file | detected and converted to UTF-8 |
| Contact's company name not spelled like the company | C00102-A (`Beta Distribution` vs `  beta distribution  `) | matched by normalised name |

`rejected/field_level_issues.csv` lists every individual value change (45 lines).

## 4. Rejected rows by reason

| File | Row | Key | Reason |
|---|---|---|---|
| `product_pricelist_item_rejected.csv` | 5 | 0099 | product doesn't exist in the Articles sheet |
| `stock_quant_rejected.csv` | Articles 8 | 0006 | negative initial stock (-3): not imported (rule) |
| `stock_quant_rejected.csv` | Articles 10 | 0008 | stock 80 on a product without inventory tracking (open question) |

No partner or product row was rejected (`res_partner_rejected.csv` and `product_template_rejected.csv` are empty, header only).

## 5. Test-import results

The import ran through the **same path as the UI**: CSV upload to `/base_import/set_file`, then `base_import.import.execute_import` as a **dry run** for each file, then the same call for real (batches of 500). The opening stock was loaded with `stock.quant.load` and then applied (see RUNBOOK).

| Run | Errors | Records created |
|---|---|---|
| Run 1 (empty database) | **0** in the dry runs, 0 in the real imports | 4 categories, 11 partners, 9 templates / 9 variants, 1 price list, 4 items, 5 inventory moves, 29 external IDs |
| Run 2 (same files again) | 0 | **0 new records of any model, 0 new stock moves, 0 new external IDs**: idempotent |

No transformation fix was needed after the first run. The two issues met during testing were in the import tooling, not the data (see the final report).

## 6. Verification

**Counts**: every CSV row exists in the database under its external ID (01: 4/4, 02: 9/9, 03: 2/2, 04: 9/9, 05: 1/1, 06: 4/4).

**Field by field**: all 296 values in the import files (every record, not just a sample) were compared with the database: **0 differences**. Many2ones were resolved through external IDs, floats compared to 1e-6, datetimes converted from Tunis time.

**Source to database spot checks** (10 random rows per sheet, raw source value against the database value). Some examples:

| Key | Source | Odoo |
|---|---|---|
| C00102 | `  beta distribution  `, `SFAX`, `12000`, phone `71000102` | `Beta Distribution`, `Sfax`, 12,000.000, `+216 71 000 102` |
| C00104 | duplicate | its source row resolves to C00101 (same email and phone) |
| C00103 | `3,500.00`, email `g***@@…` | 3,500.000, email empty (raw value in Notes) |
| C00102-A | Contact of `Beta Distribution` | parent = Beta Distribution |
| 0001 | `89,500` / `61.2` / Rouleau / `Electricité` / 120 | 89.500 / 61.200 / Units / Électricité / on hand 120 |
| 0003 | `stockable`, `19`, `1 200` | Goods + Track Inventory, tax 19%, on hand 1,200 |
| 0006 | `7%`, stock `-3` | tax 7%, on hand 0 (rejected) |
| 0007 | `Actif = Non` | archived |
| 0008 | Consommable, stock 80 | Goods without tracking, on hand 0 (rejected) |
| 0005 | Service, Heure | Service, Hours |

**Relational integrity**: all OK. Every contact has an imported parent company. Every product has a category, a unit and exactly one sales tax. Every price-list item points to the imported list and to an imported product. The price list is in TND. No duplicate partner reference or product internal reference exists.

**Price list**: 4 rules, fixed price, start 2027-01-01 00:00 Tunis (stored 2026-12-31 23:00 UTC), end 2027-12-31 23:59 Tunis. Two rules are open-ended (0002, and 0099 was rejected).

**Opening stock** (WH/Stock, single warehouse WH, valuation = quantity × cost, Standard price):

| Ref | Expected qty | Odoo qty | Expected value (TND) | Odoo value (TND) |
|---|---|---|---|---|
| 0001 | 120 | 120 | 7,344.000 | 7,344.000 |
| 0002 | 450 | 450 | 4,005.000 | 4,005.000 |
| 0003 | 1,200 | 1,200 | 3,300.000 | 3,300.000 |
| 0004 | 35 | 35 | 1,925.000 | 1,925.000 |
| 0009 | 300 | 300 | 1,170.000 | 1,170.000 |
| **Total** | **2,105** | **2,105** | **17,744.000** | **17,744.000** |

No count is left pending, and 5 done inventory moves exist. Not imported: 0006 (-3) and 0008 (80), see section 4. The client must confirm these totals against its own closing stock report.

**Extra test, UI re-import of the stock file**: importing `07_stock_quant_opening.csv` a **second time through the UI importer** and applying it **doubled** the stock (2,105 → 4,210 units). The UI importer creates one new quant per line and doesn't reuse the existing one. The RUNBOOK therefore says to import the stock file **once only**, or to use `import_files.py`, which reuses quants and is idempotent.

## 7. Open questions

See the end of `mapping.md` (10 questions). The ones that affect figures: 0008 tracking (80 units), the 0004 price, 0006 negative stock, the 0099 price line, and the costing/valuation method (opening value).

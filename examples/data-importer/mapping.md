# Field mapping: legacy ERP export to Odoo 19.0

Field names, types, required flags and selection keys were read from the test database with `fields_get` (`work/target_fields.json`, produced by `scripts/inspect_target.py`). Nothing is guessed.
External IDs are created as `mig_<object>_<source key>` (module `__import__` when imported from a CSV), so a re-import updates instead of duplicating.

Status: **pre-approved by the client** (duplicates rule, archived products, negative stock, ambiguous dates, TND, TN VAT taxes). Open questions are at the end.

## 1. `product.category` (`01_product_category.csv`), source `Articles.Famille`

| Source | Odoo field | Transformation | Notes |
|---|---|---|---|
| Famille (distinct, accent/case-insensitive) | `id` | `mig_categ_<name without accents>` | `Electricité` and `Électricité` are one family |
| Famille | `name` (char, required) | `Électricité` for that family; other families keep their spelling | |
| `Services` | (not created) | reuses Odoo's standard category `product.product_category_services` | avoids a second "Services" category |
| | `parent_id` | none (top-level, next to Odoo's Goods / Expenses / Services) | |
| | `property_cost_method`, `property_valuation` (company-dependent) | not set: Odoo defaults (Standard Price, Periodic) | decide per category before go-live, see RUNBOOK |

## 2. `res.partner` companies and individuals (`02_res_partner_companies.csv`), sheet `Clients`, Type = Société / societe / Particulier

| Source | Odoo field | Transformation | Notes |
|---|---|---|---|
| Code Client | `id` | `mig_partner_<code>` (`-` becomes `_`) | |
| Code Client | `ref` (char) | as is | keeps the legacy code visible and searchable |
| Raison Sociale | `name` | trim and collapse spaces; repair UTF-8/cp1252 mojibake; title-case names that are all lowercase; Arabic kept as is | |
| Type | `is_company` (boolean) | Société/societe → 1, Particulier → 0 | `company_type` is computed from `is_company` |
| Email | `email` | trim, lowercase; **invalid → empty**, raw value kept in Notes | 2 rows |
| Tél | `phone` | TN numbers → `+216 XX XXX XXX`; foreign numbers with `+` kept (brackets removed) | `mobile` no longer exists on res.partner in 19 |
| Adresse | `street` | trim | |
| Ville | `city` | title-case values that are all caps | |
| Code Postal | `zip` | text | |
| Pays | `country_id/id` | Tunisie/TN/Tunisia → `base.tn`; France → `base.fr` | `state_id` not set: base data has no Tunisian states |
| Matricule Fiscal | `vat` | trim, uppercase | `base_vat` not installed: no format check (see RUNBOOK) |
| Date Création | `comment` | no writable field for a legacy creation date (`create_date` is automatic). Unambiguous dates → ISO; ambiguous ones keep the raw value with an "AMBIGUOUS" label | |
| Plafond Crédit | `credit_limit` (float, **company-dependent**) | `5 000,000` / `3,500.00` / `8 000` → number, 3 decimals | `use_partner_credit_limit` is computed from it. The limit is only enforced when Accounting > Settings > Credit Limits is on |
| Remarques | `comment` (html) | "Legacy remark: …" | |
| (merge) | `comment` | "Merged legacy duplicate C00104 (row 7, rule …)" on the kept record | |
| | `customer_rank` | constant 1 | so the partners appear under Customers |

## 3. `res.partner` contacts (`03_res_partner_contacts.csv`), Type = Contact

| Source | Odoo field | Transformation | Notes |
|---|---|---|---|
| Code Client | `id`, `ref` | as above | |
| Raison Sociale (the person's name) | `name` | trim | |
| Contact (company name) | `parent_id/id` | look up the company by name (exact, then accent/case/legal-form-insensitive); must match exactly **one** company (after merge) | `Beta Distribution` → C00102 (source name was `  beta distribution  `) |
| | `type` | constant `contact` | |
| | `is_company` | 0 | |
| Email, Tél, Remarques | `email`, `phone`, `comment` | as for companies | |

Odoo copies the parent's address and commercial fields (including the credit limit) to contacts. That is standard behaviour.

## 4. `product.template` (`04_product_template.csv`), sheet `Articles`

| Source | Odoo field | Transformation | Notes |
|---|---|---|---|
| Réf | `id` | `mig_product_<ref>` | |
| Réf | `default_code` | **text**, leading zeros kept (`0001`) | |
| Désignation | `name` (required) | trim | |
| Famille | `categ_id/id` | see §1 | |
| Type | `type` (selection, required) + `is_storable` | Stockable → `consu` + `is_storable=1`; Consommable → `consu` + `is_storable=0`; Service → `service` | the 18+ model: "Goods" + "Track Inventory" |
| Unité | `uom_id/id` (required) | Pièce/pce/Rouleau/Seau/Boîte → `uom.product_uom_unit`; Heure → `uom.product_uom_hour` | Odoo has no Rouleau/Seau/Boîte unit. The packaging is already in the product names. `uom_po_id` no longer exists in 19 |
| Prix Vente HT | `list_price` | decimal comma; `.` followed by 3 digits = decimal point (millimes); **empty → 0.000** (flagged) | prices exclude tax (the TN taxes are tax-excluded) |
| Coût | `standard_price` (company-dependent on the variant) | as above; empty → 0.000 | drives the stock valuation |
| TVA | `taxes_id/id` | `19%`/`19` → `account.1_l10n_tn_tax_vat_sale_19`; `7%` → `account.1_l10n_tn_tax_vat_sale_7` | the `1_` is the **company id**: run `transform.py --company-id N` for another company |
| | `supplier_taxes_id` | not in the source: Odoo applies the company default purchase tax (19% OLP) | open question |
| Code Barre | `barcode` | text; must be unique | |
| Actif | `active` | Oui → 1, Non → 0 (archived) | rule |
| | `sale_ok`, `purchase_ok` | 1 | |
| | `tracking` (required) | default `none` | |
| Stock Initial | see §7 | | |

## 5. `product.pricelist` (`05_product_pricelist.csv`), `tarifs_revendeurs.csv` column `Liste`

| Source | Odoo field | Transformation |
|---|---|---|
| Liste (distinct) | `id` | `mig_pricelist_<name>` |
| Liste | `name` (required) | as is (`Revendeurs`) |
| | `currency_id/id` (required) | `base.TND` |

## 6. `product.pricelist.item` (`06_product_pricelist_item.csv`)

| Source | Odoo field | Transformation | Notes |
|---|---|---|---|
| Liste + Réf article + Qté min | `id` | `mig_plitem_<list>_<ref>_<min qty>` | a new period for the same product and quantity on a future extract **updates** the rule |
| Liste | `pricelist_id/id` | `mig_pricelist_<name>` | |
| | `applied_on` / `display_applied_on` (required) | `1_product` / `1_product` | |
| Réf article | `product_tmpl_id/id` | `mig_product_<ref>`; **rejected if the product is not in Articles** | 0099 |
| | `compute_price` / `base` (required) | `fixed` / `list_price` | |
| Prix | `fixed_price` | decimal comma | |
| Qté min | `min_quantity` | number | |
| Début | `date_start` (datetime) | `dd/mm/yyyy` → `YYYY-MM-DD 00:00:00` | Odoo reads it in the **importing user's timezone** (Africa/Tunis) and stores UTC |
| Fin | `date_end` (datetime) | → `YYYY-MM-DD 23:59:59`; empty = open-ended | |

## 7. Opening stock: `stock.quant` inventory adjustment (`07_stock_quant_opening.csv`)

| Source | Odoo field | Transformation | Notes |
|---|---|---|---|
| Réf | `product_id` | the internal reference (`0001`): Odoo resolves an exact `default_code` match first | variants have no external ID; the code is unique (checked) |
| | `location_id/id` | `stock.stock_location_stock` (WH/Stock) | single warehouse |
| Stock Initial | `inventory_quantity` (Counted) | number; then **Apply** creates the inventory moves | never write `quantity` directly |
| negative | (not imported) | rule; listed in `rejected/stock_quant_rejected.csv` | 0006 (-3) |
| 0 / empty | (no line) | nothing to count | 0007, 0005, duplicate 0002 row |
| non-storable product with stock | (not imported) | an untracked product can't hold stock | 0008 (80), open question |

No `id` column: quants are merged and garbage-collected by Odoo, so external IDs on quants are not stable.

## Columns not imported

None. Every source column is mapped. `Date Création` goes to Notes because Odoo has no field for it.

## Open questions (do not block the test import)

1. **0008 "Vis inox", Type `Consommable`, stock 80**: should it be tracked in inventory (`is_storable=1`, then its 80 units get imported) or stay untracked (80 ignored)?
2. **0004 "Robinet mélangeur" has no sales price**: imported at 0.000. What is the correct price?
3. **Ambiguous creation dates** for C00106 (`01/02/2021`) and C00108 (`05/06/2023`): 1 February or 2 January? 5 June or 6 May? They are informational only (kept raw in Notes).
4. **0006 "Peinture blanche 20L", stock -3**: it gets no opening quantity (0 on hand). Should a physical count be done before go-live?
5. **0099** is in the reseller price list but not in the article master: is it a missing product or an obsolete price line?
6. **Units**: is `Units` acceptable for Rouleau / Seau / Boîte, or should custom units (or packagings) be created?
7. **Purchase taxes**: the products get Odoo's default purchase tax (19% OLP). Confirm, or provide a purchase VAT per product.
8. **Category spelling**: `Électricité` (correct French) was chosen over the more frequent `Electricité`. Confirm.
9. **Costing and valuation** per category (Standard / AVCO / FIFO; periodic or perpetual): Odoo defaults (Standard, periodic) were used. The opening valuation (17,744.000 TND) depends on this.
10. **Tax ID validation**: should `base_vat` be installed in production? The test database didn't validate tax IDs. The French number `FR00123456789` and the Tunisian matricules should then be re-checked.

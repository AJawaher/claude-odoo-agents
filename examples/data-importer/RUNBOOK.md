# Production import runbook (Odoo 19.0)

> The person running this must be a key user or an administrator of the **production** database, with the client's go-ahead. The migration team does not import into production on its own.
> Rehearse the whole runbook once on a **copy of production** (Settings > Database Manager > Duplicate) before the real go-live.

## 0. Before go-live: refresh the files from the final extract

1. Put the final `export_legacy_clients_articles.xlsx` and `tarifs_revendeurs.csv` in a source folder (same sheet names and columns).
2. Run the transform (Python 3.10+ with `openpyxl`, for example Odoo's venv):
   ```bash
   SRC_DIR=/path/to/source OUT_DIR=/path/to/output COMPANY_ID=1 bash scripts/run_transform.sh
   ```
   `COMPANY_ID` is the id of the production company (Settings > Companies, id in the URL). It is part of the tax external IDs (`account.<id>_l10n_tn_tax_vat_sale_19`).
3. Read the new `profile.md` and the files in `rejected/`, and answer any new open questions. **Re-run the test import on the copy** (section 5) and get zero errors before touching production.

## 1. Prerequisites in production

| Item | Where | Check |
|---|---|---|
| Modules: Sales (`sale_management`), Inventory (`stock`), Tunisia accounting (`l10n_tn`) | Apps | installed |
| Company: country Tunisia, currency **TND** (3 decimals), chart of accounts **Tunisia** | Settings > Companies; Accounting > Settings | currency TND, taxes 19% / 7% (sale) exist |
| Pricelists **enabled** | Sales > Configuration > Settings > Pricelists | otherwise the price list is imported but invisible and unused |
| Importing user: timezone **Africa/Tunis** | user preferences | the price-list dates are read in this timezone |
| Importing user: Inventory **Administrator** rights | Settings > Users | needed to apply inventory adjustments |
| Warehouse: a single warehouse `WH` with location `WH/Stock` | Inventory > Configuration > Warehouses | otherwise adapt `STOCK_LOCATION` in `transform.py` |
| Product category costing and valuation decided (Standard / AVCO / FIFO; periodic or perpetual) | Inventory > Configuration > Product Categories, **after step 01** and **before step 07** | the opening stock value depends on it (17,744.000 TND at standard cost) |
| Optional: Credit limits on | Accounting > Settings > Customer Credit Limit | needed for `credit_limit` to be enforced |
| Optional: `base_vat` (tax ID validation) | Apps | if installed, rehearse first: invalid tax IDs would block the partner import |
| No existing partners or products with the same references | Contacts / Products, search `ref` C001.. and codes 0001.. | otherwise decide whether to merge or rename **before** importing |
| Backup | Database Manager > Backup | taken right before step 01 |

## 2. Import order and settings

For each file: open the list view of the model, then **gear icon > Import records > Upload File**. Settings (Formatting options, the same for every file):

| Option | Value |
|---|---|
| Encoding | `utf-8` |
| Separator | `,` (comma) |
| Text delimiter | `"` |
| Use first row as header | yes |
| Date format / Datetime format | `YYYY-MM-DD` / `YYYY-MM-DD HH:mm:ss` |
| Thousands separator / Decimal separator | `,` / `.` |
| Mapping | every column maps automatically (the headers are Odoo field paths). Tick **"Show technical names" / advanced mode** if a `/id` column is not recognised |

Click **Test** first. When it reports no errors, click **Import**.

| Step | File | Open from | Rows | Check right after |
|---|---|---|---|---|
| 01 | `files/01_product_category.csv` | Inventory > Configuration > Product Categories | 4 | 4 new categories (Électricité, Plomberie, Peinture, Quincaillerie). **Now set their costing and valuation** |
| 02 | `files/02_res_partner_companies.csv` | Contacts (list view) | 9 | 9 partners with Reference C00101…C00110 (no C00104); the Arabic name displays correctly |
| 03 | `files/03_res_partner_contacts.csv` | Contacts | 2 | C00101 and C00102 each show 1 contact |
| 04 | `files/04_product_template.csv` | Inventory > Products > Products | 9 | 8 active and 1 archived (filter Archived: 0007); 0005 is a Service; 0008 has no "Track Inventory" |
| 05 | `files/05_product_pricelist.csv` | Sales > Products > Pricelists | 1 | `Revendeurs`, TND |
| 06 | `files/06_product_pricelist_item.csv` | Sales > Products > Pricelists > Revendeurs (or the "Pricelist Rules" list) | 4 | 4 rules, start 01/01/2027 |
| 07 | `files/07_stock_quant_opening.csv` | **Inventory > Operations > Physical Inventory** | 5 | 5 lines with a "Counted" quantity, see below |

### Step 07: opening stock (inventory adjustment)

1. In **Physical Inventory**, import the file **ONCE ONLY**. The lines show *Counted Quantity* = 120 / 450 / 1,200 / 35 / 300 and *On Hand* = 0.
2. Check the 5 lines, then click **Apply All** (or select them and click **Apply**). For the accounting date, apply on the cut-over date (or set the date in the apply dialog if your version offers it).
3. Check: Inventory > Reporting > Stock: 2,105 units in total, value **17,744.000 TND** at standard cost. Not imported: 0006 (negative), 0008 (untracked), pending decision.

> **WARNING: do not import `07_stock_quant_opening.csv` a second time through the UI.** The UI importer creates a new count line per row and does not reuse the existing stock. Applying it again **adds** the quantities (tested: 2,105 → 4,210 units). If step 07 must be redone, either correct the counted quantities directly in Physical Inventory, or use `scripts/import_files.py --only 07`, which reuses the existing quants and applies only real differences.
> Opening **balances** (receivables, payables, bank, the stock account) are not in this scope. They go through an opening journal entry in Accounting, never by editing accounts.

## 3. After the import

- Run the verification against production (read-only):
  `ODOO_URL=… ODOO_DB=… ODOO_USER=… ODOO_PASSWORD=… python -I scripts/verify.py <output_dir> <source.xlsx>`.
  Expected: 0 mismatches, all integrity checks OK, stock OK.
- Spot-check 5 partners and 5 products in the UI against the client's file.
- Archive the source extract and the `output/` folder with the go-live records.

## 4. Rollback

Every record created by this migration has an external ID `__import__.mig_*` (Settings > Technical > External Identifiers, filter *Module = __import__*, *Name starts with mig_*).

```bash
ODOO_URL=… ODOO_DB=… ODOO_USER=… ODOO_PASSWORD=… python -I scripts/rollback.py            # dry run: lists what it would do
ODOO_URL=… ODOO_DB=… ODOO_USER=… ODOO_PASSWORD=… python -I scripts/rollback.py --execute  # does it
```

It sets the opening stock back to 0 with an inventory adjustment (the moves stay as history), deletes the price-list items, price lists, contacts, partners and categories, and deletes products, or **archives** them when Odoo refuses because stock moves exist. A later re-import reactivates the archived products through their external IDs. This was tested on the test database: rollback, then re-import, then 0 mismatches.
Once sales, invoices or deliveries exist, don't roll back: correct the data instead. If the whole import must be undone right after it ran, restoring the backup taken in section 1 is the cleanest option.

## 5. Re-running the test import (rehearsal on a copy)

```bash
export ODOO_URL=http://<copy-host>:8069 ODOO_DB=<copy_db> ODOO_USER=<login>   # credentials in the environment only
read -s ODOO_PASSWORD && export ODOO_PASSWORD
python -I scripts/prepare_test_db.py              # enables Pricelists, sets the user's timezone (copy only)
python -I scripts/import_files.py files work/import_rehearsal.json
python -I scripts/import_files.py files work/import_rehearsal2.json   # must report 0 new records
python -I scripts/verify.py . /path/to/export_legacy_clients_articles.xlsx
```

`import_files.py` uses the same path as the UI (upload, then dry run, then import, per file in order). It stops at the first file with errors and prints every message.

## 6. Expected duration

| Activity | Time |
|---|---|
| Refresh the files from the final extract and review `rejected/` | 30 min |
| Rehearsal on a copy (import + re-import + verify) | 15 min |
| Production: prerequisites check and backup | 20 min |
| Production: steps 01–07 through the UI (about 2 min per file, including Test) | 15–20 min |
| Verification and spot checks | 20 min |
| **Total** | **about 2 hours**, of which about 1 hour is in production (this extract is small: 11 partners, 9 products) |

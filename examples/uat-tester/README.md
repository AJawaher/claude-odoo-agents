# Sales UAT suite (Odoo 19)

Automated acceptance run of scenarios SO-001 to SO-005 (Playwright + JSON-RPC).
Results: `report.html` (open in a browser), `results.json`, `junit.xml`, screenshots in `evidence/<ID>/`.

## Environment variables

| Variable | Meaning |
|---|---|
| `ODOO_URL` | Odoo base URL (test/UAT databases only) |
| `ODOO_DB` | Database name |
| `ODOO_USER`, `ODOO_PASSWORD` | Admin test user (scenarios with `"user": "admin"`, and all JSON-RPC setup/checks) |
| `ODOO_USERS_JSON` | Other test users, e.g. `{"salesman":{"login":"...","password":"..."}}` |
| `UAT_CONFIRM_TEST_DB=1` | Required if the URL/database name does not look like a test database |

Credentials are never written to files. The login session file (`.state-<user>.json`) is deleted at the end of each run.

## Run (PowerShell)

```powershell
cd examples/uat-tester
$env:ODOO_URL="http://localhost:8096"; $env:ODOO_DB="uat_demo_test"; $env:ODOO_USER="admin"; $env:ODOO_PASSWORD="..."; $env:ODOO_USERS_JSON='{"salesman":{"login":"demo","password":"..."}}'; node run.js
```

- Selected scenarios: `node run.js --only SO-002,SO-003`
- By tag: `node run.js --tag stock`
- Reuse a run tag: `--run-id 20261231-1820`
- `--only` / `--tag` merge into the existing `results.json` (same database); add `--no-merge` for a fresh report.
- Regenerate the HTML/JUnit from `results.json`: `node lib/report.js`

Scenarios run one at a time with a 3-minute timeout. A scenario that ends in a script error (selector/timing) is retried
once from scratch; if it then passes it is reported `passed (flaky)`. Failed expected results are never retried.

## Test data

Every run tags its data with `[UAT-<runId>]`: customers are named `Deco Addict [UAT-<runId>]` (the demo customer
"Deco Addict" does not exist in Odoo 19 demo data) and sales orders get the tag in **Customer Reference**.
Find them with a search on that text in Sales or Contacts.

Cleanup (dry run first):

```powershell
node cleanup.js --tag "[UAT-20261231-1820]"            # list
node cleanup.js --tag "[UAT-20261231-1820]" --apply    # cancel orders, archive customers
node cleanup.js --tag "[UAT-20261231-1820]" --revert-discounts   # turn the Discounts setting off again
```

## Layout

```
scenarios.json    normalised scenarios (business wording kept in source_text)
specs/<ID>.js     one script per scenario
lib/uat.js        step runner (screenshots, console/network capture, expectations)
lib/sales.js      shared Sales flows + precondition setup over JSON-RPC
lib/report.js     report.html / results.json / junit.xml
lib/odoo.js, overlay.js, rpc.js, annotate.js   helpers copied from claude-odoo-agents/examples (rpc.js adapted)
```

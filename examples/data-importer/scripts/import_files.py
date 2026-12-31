"""Import the files/ CSVs into an Odoo TEST database, the way the UI importer does.

For every file, in load order:
  1. base_import.import.execute_import(..., dryrun=True)  -> collect every error, stop on error
  2. the same call with dryrun=False, in batches (skip/limit, like the UI)
Opening stock (07_stock_quant_opening.csv) is loaded with stock.quant.load() WITHOUT the
`import_file` context so that an existing quant is reused (absolute "counted quantity"
semantics), then only quants whose counted quantity differs from on-hand are applied.

Credentials from env only: ODOO_URL ODOO_DB ODOO_USER ODOO_PASSWORD
Usage: python -I import_files.py <files_dir> <report_json> [--batch 500] [--only NN]
Never point this at production without the client's explicit go-ahead.
"""
import argparse
import base64
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
from odoo_rpc import Odoo

ORDER = [
    ("01_product_category.csv", "product.category"),
    ("02_res_partner_companies.csv", "res.partner"),
    ("03_res_partner_contacts.csv", "res.partner"),
    ("04_product_template.csv", "product.template"),
    ("05_product_pricelist.csv", "product.pricelist"),
    ("06_product_pricelist_item.csv", "product.pricelist.item"),
    ("07_stock_quant_opening.csv", "stock.quant"),
]
COUNT_MODELS = ["product.category", "res.partner", "product.template", "product.product", "product.pricelist",
                "product.pricelist.item", "stock.quant", "stock.move", "ir.model.data"]

ap = argparse.ArgumentParser()
ap.add_argument("files_dir")
ap.add_argument("report")
ap.add_argument("--batch", type=int, default=500)
ap.add_argument("--only", default="")
A = ap.parse_args()

o = Odoo()
NOCTX = {"active_test": False}


def counts():
    return {m: o.call(m, "search_count", [], context=NOCTX) for m in COUNT_MODELS}


def ui_import(model, path, dryrun):
    data = open(path, "rb").read()
    header = next(csv.reader(open(path, encoding="utf-8")))
    nrows = sum(1 for _ in csv.reader(open(path, encoding="utf-8"))) - 1
    imp = o.call("base_import.import", "create", [{"res_model": model}])
    imp = imp[0] if isinstance(imp, list) else imp
    o.base_import_set_file(imp, os.path.basename(path), data)
    msgs, ids, skip = [], [], 0
    while True:
        opts = {"has_headers": True, "separator": ",", "quoting": '"', "encoding": "utf-8",
                "date_format": "%Y-%m-%d", "datetime_format": "%Y-%m-%d %H:%M:%S",
                "float_thousand_separator": ",", "float_decimal_separator": ".", "advanced": True,
                "keep_matches": False, "skip": skip, "limit": A.batch, "import_skip_records": [],
                "import_set_empty_fields": [], "fallback_values": {}, "name_create_enabled_fields": {}, "sheet": ""}
        res = o.call("base_import.import", "execute_import", [imp], header, header, opts, dryrun=dryrun)
        msgs += res.get("messages", [])
        ids += res.get("ids") or []
        nxt = res.get("nextrow") or 0
        if not nxt or nxt >= nrows or any(m.get("type") == "error" for m in res.get("messages", [])):
            break
        skip = nxt
    return nrows, ids, msgs


def stock_import(path):
    rows = list(csv.reader(open(path, encoding="utf-8")))
    header, data = rows[0], rows[1:]
    res = o.call("stock.quant", "load", header, data)
    msgs = res.get("messages", [])
    if any(m.get("type") == "error" for m in msgs):
        return len(data), [], msgs, {}
    ids = res.get("ids") or []
    quants = o.call("stock.quant", "read", ids, fields=["product_id", "quantity", "inventory_quantity", "inventory_diff_quantity", "inventory_quantity_set"])
    to_apply = [q["id"] for q in quants if abs(q["inventory_diff_quantity"]) > 1e-9]
    unchanged = [q["id"] for q in quants if q["id"] not in to_apply]
    if unchanged:  # counted == on hand: nothing to move, just clear the pending count
        o.call("stock.quant", "action_clear_inventory_quantity", unchanged, context={"inventory_mode": True})
    if to_apply:
        r = o.call("stock.quant", "action_apply_inventory", to_apply, context={"inventory_mode": True})
        if isinstance(r, dict) and r.get("res_model"):
            msgs.append({"type": "error", "message": f"apply returned a wizard ({r.get('res_model')}): resolve conflicts in the UI"})
    return len(data), ids, msgs, {"applied": len(to_apply), "unchanged_cleared": len(unchanged)}


report = {"db": o.db, "files": []}
before_all = counts()
for fn, model in ORDER:
    if A.only and not fn.startswith(A.only):
        continue
    path = os.path.join(A.files_dir, fn)
    b = counts()
    entry = {"file": fn, "model": model}
    if model == "stock.quant":
        n, dry_ids, dry_msgs = ui_import(model, path, dryrun=True)   # validate with the UI path, rolled back
        entry["dryrun_errors"] = [m for m in dry_msgs if m.get("type") == "error"]
        if entry["dryrun_errors"]:
            entry["status"] = "dry-run errors"; report["files"].append(entry); break
        n, ids, msgs, extra = stock_import(path)
        entry.update(extra)
    else:
        n, dry_ids, dry_msgs = ui_import(model, path, dryrun=True)
        entry["dryrun_errors"] = [m for m in dry_msgs if m.get("type") == "error"]
        if entry["dryrun_errors"]:
            entry["status"] = "dry-run errors"; entry["rows"] = n; report["files"].append(entry); break
        n, ids, msgs = ui_import(model, path, dryrun=False)
    a = counts()
    entry.update({"rows": n, "ids": len(set(ids)), "messages": msgs,
                  "created": {m: a[m] - b[m] for m in COUNT_MODELS if a[m] != b[m]},
                  "status": "error" if any(m.get("type") == "error" for m in msgs) else "ok"})
    report["files"].append(entry)
    print(f"{fn:34} rows={n:3} ids={len(set(ids)):3} new={entry['created']} msgs={len(msgs)} {entry['status']}"
          + (f" stock={extra}" if model == 'stock.quant' else ""))
    for m in msgs:
        print("   ", m.get("type"), m.get("rows"), m.get("field"), m.get("message"))
    if entry["status"] != "ok":
        break
after_all = counts()
report["created_total"] = {m: after_all[m] - before_all[m] for m in COUNT_MODELS}
json.dump(report, open(A.report, "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
for e in report["files"]:
    for m in e.get("dryrun_errors", []):
        print("DRYRUN ERROR", e["file"], m)
print("TOTAL created:", report["created_total"])

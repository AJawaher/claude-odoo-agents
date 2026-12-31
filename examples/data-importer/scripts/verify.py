"""Verify an import: counts, field-by-field comparison, source spot checks, integrity, stock totals.

Usage: python -I verify.py <output_dir> <source_xlsx>      (credentials from env)
Writes <output_dir>/work/verify.json and prints a summary.
"""
import csv
import datetime
import json
import os
import random
import re
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
import cleaning as C
from odoo_rpc import Odoo
from source_reader import read_sheet

OUT, XLSX = sys.argv[1], sys.argv[2]
FILES = os.path.join(OUT, "files")
log = json.load(open(os.path.join(OUT, "work", "transform_log.json"), encoding="utf-8"))
o = Odoo()
NOCTX = {"active_test": False}
TZ = ZoneInfo(o.call("res.users", "read", [o.uid], fields=["tz"])[0]["tz"] or "UTC")
res = {"counts": [], "mismatches": [], "integrity": [], "stock": {}, "samples": [], "pricelist": []}

_xcache = {}


def xmlid(x):
    if x in _xcache:
        return _xcache[x]
    mod, name = x.split(".", 1) if "." in x else ("__import__", x)
    r = o.call("ir.model.data", "search_read", [("module", "=", mod), ("name", "=", name)], fields=["res_id", "model"])
    _xcache[x] = r[0]["res_id"] if r else None
    return _xcache[x]


def strip_html(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or "")).strip()


MODELS = {"01": "product.category", "02": "res.partner", "03": "res.partner", "04": "product.template",
          "05": "product.pricelist", "06": "product.pricelist.item"}
fget = {m: o.call(m, "fields_get", attributes=["type"]) for m in set(MODELS.values())}

# ------------------------------------------------- 1. field-by-field: every CSV row vs database
for fn in sorted(os.listdir(FILES)):
    pre = fn[:2]
    if pre not in MODELS:
        continue
    model = MODELS[pre]
    rows = list(csv.DictReader(open(os.path.join(FILES, fn), encoding="utf-8")))
    ids = [xmlid(r["id"]) for r in rows]
    missing = [r["id"] for r, i in zip(rows, ids) if not i]
    cols = [c for c in rows[0].keys() if c != "id"] if rows else []
    fnames = [c.replace("/id", "") for c in cols]
    recs = {r["id"]: r for r in o.call(model, "read", [i for i in ids if i], fields=fnames, context=NOCTX)}
    checked = 0
    for r, i in zip(rows, ids):
        if not i:
            continue
        db = recs[i]
        for c, f in zip(cols, fnames):
            exp, got, t = r[c], db[f], fget[model][f]["type"]
            ok = True
            if c.endswith("/id"):
                want = xmlid(exp) if exp else False
                if t == "many2one":
                    ok = (got[0] if got else False) == want
                else:
                    ok = sorted(got) == ([want] if want else [])
            elif t == "boolean":
                ok = bool(int(exp or 0)) == bool(got)
            elif t in ("float", "monetary"):
                ok = abs(float(exp or 0) - float(got or 0)) < 1e-6
            elif t == "integer":
                ok = int(exp or 0) == int(got or 0)
            elif t == "html":
                ok = strip_html(exp) == strip_html(got)
            elif t == "datetime":
                if exp:
                    local = datetime.datetime.strptime(exp, "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ)
                    ok = got == local.astimezone(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
                else:
                    ok = not got
            else:
                ok = (exp or False) == (got or False)
            checked += 1
            if not ok:
                res["mismatches"].append({"file": fn, "id": r["id"], "field": c, "expected": exp, "got": got})
    n_db = o.call("ir.model.data", "search_count", [("module", "=", "__import__"), ("model", "=", model),
                                                      ("name", "in", [r["id"] for r in rows])])
    res["counts"].append({"file": fn, "model": model, "csv_rows": len(rows), "in_db_by_xmlid": n_db,
                          "missing": missing, "values_compared": checked})

# ------------------------------------------------- 2. source spot checks (raw source value vs database)
clients, _ = read_sheet(XLSX, "Clients", "Code Client")
arts, _ = read_sheet(XLSX, "Articles", "Réf")
random.seed(19)
merged_codes = {m["merged_code"]: m["into_code"] for m in log["merges"] if "merged_code" in m}
for r in random.sample(clients, min(10, len(clients))):
    code = C.text(r["Code Client"])
    target = merged_codes.get(code, code)
    pid = xmlid("mig_partner_" + target.replace("-", "_"))
    db = o.call("res.partner", "read", [pid], fields=["name", "ref", "email", "phone", "city", "vat", "credit_limit", "parent_id", "is_company"])[0] if pid else {}
    res["samples"].append({"model": "res.partner", "source_row": r["_row"], "code": code,
                           "into": target if target != code else "",
                           "name": [C.mask_text(r.get("Raison Sociale")) if C.key(r.get("Type")) != "societe" else C.text(r.get("Raison Sociale")), db.get("name") if C.key(r.get("Type")) == "societe" else C.mask_text(db.get("name"))],
                           "email": [C.mask_email(r.get("Email")), C.mask_email(db.get("email") or "")],
                           "phone": [C.mask_phone(r.get("Tél")), C.mask_phone(db.get("phone") or "")],
                           "city": [C.text(r.get("Ville")), db.get("city") or ""],
                           "credit": [C.text(r.get("Plafond Crédit")), db.get("credit_limit")],
                           "parent": [C.text(r.get("Contact")) and "yes", (db.get("parent_id") or [None, ""])[1]]})
for r in random.sample(arts, min(10, len(arts))):
    ref = C.text(r["Réf"])
    tid = xmlid("mig_product_" + ref)
    db = o.call("product.template", "read", [tid], fields=["default_code", "name", "list_price", "standard_price", "categ_id", "type", "is_storable", "uom_id", "taxes_id", "barcode", "active", "qty_available"], context=NOCTX)[0]
    res["samples"].append({"model": "product.template", "source_row": r["_row"], "ref": ref,
                           "name": [C.text(r.get("Désignation")), db["name"]],
                           "price": [C.text(r.get("Prix Vente HT")), db["list_price"]],
                           "cost": [C.text(r.get("Coût")), db["standard_price"]],
                           "family": [C.text(r.get("Famille")), db["categ_id"][1]],
                           "type": [C.text(r.get("Type")), f"{db['type']}/storable={db['is_storable']}"],
                           "unit": [C.text(r.get("Unité")), db["uom_id"][1]],
                           "tva": [C.text(r.get("TVA")), o.call("account.tax", "read", db["taxes_id"], fields=["name"])[0]["name"] if db["taxes_id"] else ""],
                           "actif": [C.text(r.get("Actif")), db["active"]],
                           "stock": [C.text(r.get("Stock Initial")), db["qty_available"]]})

# ------------------------------------------------- 3. relational integrity
mig = o.call("ir.model.data", "search_read", [("module", "=", "__import__"), ("name", "=like", "mig\\_%")], fields=["model", "res_id", "name"])
by_model = {}
for d in mig:
    by_model.setdefault(d["model"], []).append(d["res_id"])
contacts = o.call("res.partner", "search_read", [("id", "in", by_model.get("res.partner", [])), ("is_company", "=", False), ("ref", "like", "-")], fields=["name", "parent_id"])
res["integrity"].append({"check": "every contact has an imported parent company",
                         "ok": all(c["parent_id"] and c["parent_id"][0] in by_model["res.partner"] for c in contacts), "n": len(contacts)})
prods = o.call("product.template", "search_read", [("id", "in", by_model.get("product.template", []))], fields=["categ_id", "uom_id", "taxes_id", "default_code", "active"], context=NOCTX)
res["integrity"].append({"check": "every product has a category, a UoM and exactly one sales tax",
                         "ok": all(p["categ_id"] and p["uom_id"] and len(p["taxes_id"]) == 1 for p in prods), "n": len(prods)})
items = o.call("product.pricelist.item", "search_read", [("id", "in", by_model.get("product.pricelist.item", []))], fields=["pricelist_id", "product_tmpl_id", "fixed_price", "min_quantity", "date_start", "date_end"])
res["integrity"].append({"check": "every price-list item points to an imported price list and product",
                         "ok": all(i["pricelist_id"] and i["product_tmpl_id"] and i["product_tmpl_id"][0] in by_model["product.template"] for i in items), "n": len(items)})
pl = o.call("product.pricelist", "search_read", [("id", "in", by_model.get("product.pricelist", []))], fields=["name", "currency_id"])
res["integrity"].append({"check": "price list currency is TND", "ok": all(p["currency_id"][1] == "TND" for p in pl), "n": len(pl)})
dup_ref = o.call("res.partner", "read_group", [("ref", "!=", False)], ["ref"], ["ref"]) if False else None
refs = [p["ref"] for p in o.call("res.partner", "search_read", [("ref", "!=", False)], fields=["ref"], context=NOCTX)]
res["integrity"].append({"check": "no duplicate partner reference in the database", "ok": len(refs) == len(set(refs)), "n": len(refs)})
codes = [p["default_code"] for p in o.call("product.product", "search_read", [("default_code", "!=", False)], fields=["default_code"], context=NOCTX)]
res["integrity"].append({"check": "no duplicate product internal reference", "ok": len(codes) == len(set(codes)), "n": len(codes)})
for i in items:
    res["pricelist"].append({"product": i["product_tmpl_id"][1], "fixed_price": i["fixed_price"], "min_qty": i["min_quantity"],
                             "start_utc": i["date_start"], "end_utc": i["date_end"],
                             "start_local": datetime.datetime.strptime(i["date_start"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=datetime.timezone.utc).astimezone(TZ).strftime("%Y-%m-%d %H:%M") if i["date_start"] else "",
                             "end_local": datetime.datetime.strptime(i["date_end"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=datetime.timezone.utc).astimezone(TZ).strftime("%Y-%m-%d %H:%M") if i["date_end"] else ""})

# ------------------------------------------------- 4. stock totals vs source
wh = o.call("stock.warehouse", "search_read", [], fields=["name", "code", "lot_stock_id"])
quants = o.call("stock.quant", "search_read", [("location_id.usage", "=", "internal")], fields=["product_id", "location_id", "quantity", "value", "inventory_quantity_set"])
codes_by_pid = {p["id"]: p["default_code"] for p in o.call("product.product", "search_read", [], fields=["default_code"], context=NOCTX)}
per_prod = {}
for q in quants:
    c = codes_by_pid.get(q["product_id"][0])
    d = per_prod.setdefault(c, {"qty": 0, "value": 0})
    d["qty"] += q["quantity"]
    d["value"] += q["value"]
exp = {e["ref"]: e for e in log["expected_stock"]}
lines = []
for ref in sorted(set(exp) | set(per_prod)):
    e, g = exp.get(ref, {"qty": 0, "value": 0}), per_prod.get(ref, {"qty": 0, "value": 0})
    lines.append({"ref": ref, "expected_qty": e["qty"], "db_qty": g["qty"], "expected_value": e["value"], "db_value": round(g["value"], 3),
                  "ok": abs(e["qty"] - g["qty"]) < 1e-6 and abs(e["value"] - g["value"]) < 0.0005})
res["stock"] = {"warehouses": [w["code"] for w in wh], "lines": lines,
                "expected_total_qty": log["expected_stock_total_qty"], "db_total_qty": sum(l["db_qty"] for l in lines),
                "expected_total_value": log["expected_stock_total_value"], "db_total_value": round(sum(l["db_value"] for l in lines), 3),
                "pending_counts_left": sum(1 for q in quants if q["inventory_quantity_set"]),
                "inventory_moves": o.call("stock.move", "search_count", [("is_inventory", "=", True), ("state", "=", "done")]),
                "rejected_not_in_stock": [r for r in csv.DictReader(open(os.path.join(OUT, "rejected", "stock_quant_rejected.csv"), encoding="utf-8"))]}
res["stock"]["ok"] = all(l["ok"] for l in lines)

json.dump(res, open(os.path.join(OUT, "work", "verify.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
print("COUNTS")
for c in res["counts"]:
    print(f"  {c['file']:34} csv={c['csv_rows']} db={c['in_db_by_xmlid']} values_compared={c['values_compared']} missing={c['missing']}")
print("MISMATCHES", len(res["mismatches"]))
for m in res["mismatches"]:
    print("  ", m)
print("INTEGRITY")
for i in res["integrity"]:
    print("  ", "OK  " if i["ok"] else "FAIL", i["check"], f"(n={i['n']})")
s = res["stock"]
print("STOCK", "OK" if s["ok"] else "FAIL", "qty", s["expected_total_qty"], "->", s["db_total_qty"], "| value", s["expected_total_value"], "->", s["db_total_value"],
      "| pending counts", s["pending_counts_left"], "| inventory moves", s["inventory_moves"])
for l in s["lines"]:
    print("  ", l)
print("PRICELIST")
for p in res["pricelist"]:
    print("  ", p)
print("SAMPLES")
for smp in res["samples"]:
    print("  ", smp)

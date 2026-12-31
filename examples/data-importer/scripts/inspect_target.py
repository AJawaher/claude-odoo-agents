"""Read the target models' real fields and reference data from the database.

Writes target_fields.json (fields_get) next to this script's output dir and prints
the reference data needed by the mapping (company, currency, taxes, UoM, locations).
Usage: ODOO_URL=... ODOO_DB=... ODOO_USER=... ODOO_PASSWORD=... python inspect_target.py <out_dir>
"""
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
from odoo_rpc import Odoo

MODELS = ["res.partner", "product.category", "product.template", "product.pricelist",
          "product.pricelist.item", "stock.quant"]
ATTRS = ["string", "type", "required", "selection", "relation", "readonly", "company_dependent"]

o = Odoo()
out = {}
for m in MODELS:
    out[m] = o.call(m, "fields_get", attributes=ATTRS)
json.dump(out, open(sys.argv[1] + "/target_fields.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

comp = o.call("res.company", "search_read", [], fields=["name", "country_id", "currency_id", "chart_template"])
print("COMPANY", comp)
cur = o.call("res.currency", "search_read", [("name", "=", "TND")], fields=["name", "decimal_places", "rounding", "active"])
print("TND", cur)
taxes = o.call("account.tax", "search_read", [("type_tax_use", "in", ["sale", "purchase"])],
               fields=["name", "amount", "type_tax_use", "price_include", "company_id", "active"])
ids = [t["id"] for t in taxes]
xml = {d["res_id"]: d["module"] + "." + d["name"] for d in o.call(
    "ir.model.data", "search_read", [("model", "=", "account.tax"), ("res_id", "in", ids)], fields=["res_id", "module", "name"])}
for t in taxes:
    print("TAX", t["id"], xml.get(t["id"]), t["name"], t["amount"], t["type_tax_use"], "incl" if t["price_include"] else "excl")
print("DEFAULT TAXES", o.call("res.company", "read", [comp[0]["id"]], fields=["account_sale_tax_id", "account_purchase_tax_id"]))
uoms = o.call("uom.uom", "search_read", [], fields=["name", "relative_factor" if "relative_factor" in o.call("uom.uom", "fields_get", attributes=["type"]) else "factor"])
uxml = {d["res_id"]: d["module"] + "." + d["name"] for d in o.call(
    "ir.model.data", "search_read", [("model", "=", "uom.uom")], fields=["res_id", "module", "name"])}
for u in uoms:
    print("UOM", u["id"], uxml.get(u["id"]), u["name"])
print("LOC", o.call("stock.location", "search_read", [("usage", "=", "internal")], fields=["complete_name"]))
print("WH", o.call("stock.warehouse", "search_read", [], fields=["name", "code", "lot_stock_id"]))
print("CATEG", o.call("product.category", "search_read", [], fields=["complete_name", "property_cost_method", "property_valuation"] if "property_valuation" in out["product.category"] else ["complete_name", "property_cost_method"]))
print("COUNTRIES", o.call("res.country", "search_read", [("code", "in", ["TN", "FR"])], fields=["name", "code"]))
print("USER", o.call("res.users", "read", [o.uid], fields=["login", "tz", "lang"]))
mods = o.call("ir.module.module", "search_read", [("name", "in", ["base_vat", "l10n_tn", "stock_account", "account", "sale_stock", "product_barcodelookup"])], fields=["name", "state"])
print("MODULES", mods)
for m in MODELS:
    f = out[m]
    req = [k for k, v in f.items() if v.get("required") and not v.get("readonly")]
    print("REQUIRED", m, req)

"""Roll back this migration using its external IDs (__import__.mig_*).

DRY RUN by default: lists what would be done. Add --execute to actually do it.
Order (reverse of the load):
  1. opening stock -> inventory adjustment back to 0 for the imported products (moves stay as history)
  2. price-list items, price lists                      -> deleted
  3. products                                          -> deleted, or ARCHIVED if Odoo refuses (moves, sales...)
  4. contacts, then companies                          -> deleted, or ARCHIVED if referenced
  5. categories                                        -> deleted if empty, otherwise kept and reported
Credentials from env only (ODOO_URL ODOO_DB ODOO_USER ODOO_PASSWORD).
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
from odoo_rpc import Odoo

EXECUTE = "--execute" in sys.argv
o = Odoo()
print(("EXECUTING" if EXECUTE else "DRY RUN") + f" rollback on database {o.db}")
NOCTX = {"active_test": False}
xml = o.call("ir.model.data", "search_read", [("module", "=", "__import__"), ("name", "=like", "mig\\_%")], fields=["model", "res_id", "name"])
by = {}
for d in xml:
    by.setdefault(d["model"], []).append(d["res_id"])
print({k: len(v) for k, v in by.items()})

# 1. stock back to zero
tmpl = by.get("product.template", [])
pids = o.call("product.product", "search", [("product_tmpl_id", "in", tmpl)], context=NOCTX) if tmpl else []
quants = o.call("stock.quant", "search_read", [("product_id", "in", pids), ("location_id.usage", "=", "internal"), ("quantity", "!=", 0)],
                fields=["product_id", "quantity"]) if pids else []
print(f"stock: {len(quants)} quants, total {sum(q['quantity'] for q in quants):g} units -> counted 0")
if EXECUTE and quants:
    ids = [q["id"] for q in quants]
    o.call("stock.quant", "write", ids, {"inventory_quantity": 0}, context={"inventory_mode": True})
    o.call("stock.quant", "action_apply_inventory", ids, context={"inventory_mode": True})


def remove(model, ids, label):
    if not ids:
        return
    ids = o.call(model, "search", [("id", "in", ids)], context=NOCTX)
    print(f"{label}: {len(ids)} to delete")
    if not EXECUTE:
        return
    for i in ids:
        try:
            o.call(model, "unlink", [i])
        except RuntimeError as e:
            if "active" in o.call(model, "fields_get", attributes=["type"]):
                o.call(model, "write", [i], {"active": False})
                print(f"   {model} {i}: archived instead ({str(e).splitlines()[0][:100]})")
            else:
                print(f"   {model} {i}: kept ({str(e).splitlines()[0][:100]})")


remove("product.pricelist.item", by.get("product.pricelist.item"), "price-list items")
remove("product.pricelist", by.get("product.pricelist"), "price lists")
remove("product.template", tmpl, "products")
partners = by.get("res.partner", [])
contacts = o.call("res.partner", "search", [("id", "in", partners), ("parent_id", "!=", False)], context=NOCTX) if partners else []
remove("res.partner", contacts, "contacts")
remove("res.partner", [p for p in partners if p not in contacts], "companies / individuals")
remove("product.category", by.get("product.category"), "categories")
if EXECUTE:
    left = o.call("ir.model.data", "search_read", [("module", "=", "__import__"), ("name", "=like", "mig\\_%")], fields=["model"])
    print("external IDs still pointing to existing records:", len(left), "(archived records keep theirs: a re-import reactivates them)")

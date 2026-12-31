"""Prerequisites on the TEST database (mirror of what RUNBOOK.md asks for in production):
- Sales > Settings > Pricelists enabled (product.group_product_pricelist)
- importing user's timezone = Africa/Tunis (price-list dates are read in the user's timezone)
Credentials from env only."""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
from odoo_rpc import Odoo

o = Odoo()
if not o.call("res.users", "has_group", [o.uid], "product.group_product_pricelist"):
    sid = o.call("res.config.settings", "create", [{"group_product_pricelist": True}])
    sid = sid[0] if isinstance(sid, list) else sid
    o.call("res.config.settings", "execute", [sid])
print("pricelists enabled:", o.call("res.users", "has_group", [o.uid], "product.group_product_pricelist"))
u = o.call("res.users", "read", [o.uid], fields=["tz"])[0]
if u["tz"] != "Africa/Tunis":
    o.call("res.users", "write", [o.uid], {"tz": "Africa/Tunis"})
print("user tz:", o.call("res.users", "read", [o.uid], fields=["tz"])[0]["tz"])
c = o.call("res.company", "search_read", [], fields=["name", "currency_id", "chart_template", "country_id"])
print("company:", c)

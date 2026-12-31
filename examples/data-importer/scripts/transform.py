"""Legacy export -> Odoo 19 import files (CSV, UTF-8, comma, Odoo import headers).

Usage:
  python -I transform.py --xlsx export_legacy_clients_articles.xlsx --pricelist tarifs_revendeurs.csv \
         --out <output_dir> [--company-id 1] [--prefix mig]

Re-runnable on a fresh extract: same source keys -> same external IDs -> re-import updates.
Nothing is dropped silently: every merge, rejection and value change is written to
<out>/rejected/*.csv and summarised in <out>/work/transform_log.json.
"""
import argparse
import csv
import html
import json
import os
import re
import sys
from collections import defaultdict, OrderedDict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
import cleaning as C
from source_reader import read_sheet, read_legacy_csv

ap = argparse.ArgumentParser()
ap.add_argument("--xlsx", required=True)
ap.add_argument("--pricelist", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--company-id", type=int, default=1, help="company id used in the l10n_tn tax external IDs")
ap.add_argument("--prefix", default="mig")
A = ap.parse_args()
P = A.prefix

# ---------------------------------------------------------------- configuration
COUNTRY = {"tunisie": "TN", "tunisia": "TN", "tn": "TN", "france": "FR", "fr": "FR"}
COUNTRY_XMLID = {"TN": "base.tn", "FR": "base.fr"}
PARTNER_TYPE = {"societe": "company", "particulier": "individual", "contact": "contact"}
PRODUCT_TYPE = {"stockable": ("consu", 1), "consommable": ("consu", 0), "service": ("service", 0)}
UOM = {"piece": "uom.product_uom_unit", "pce": "uom.product_uom_unit", "pc": "uom.product_uom_unit",
       "rouleau": "uom.product_uom_unit", "seau": "uom.product_uom_unit", "boite": "uom.product_uom_unit",
       "unite": "uom.product_uom_unit", "heure": "uom.product_uom_hour", "h": "uom.product_uom_hour"}
TAX = {"19": f"account.{A.company_id}_l10n_tn_tax_vat_sale_19",
       "7": f"account.{A.company_id}_l10n_tn_tax_vat_sale_7",
       "13": f"account.{A.company_id}_l10n_tn_tax_vat_sale_13",
       "0": f"account.{A.company_id}_l10n_tn_tax_vat_sale_0"}
# Category display names (accent-insensitive key -> name). Unlisted families keep their first spelling.
CATEG_NAME = {"electricite": "Électricité"}
CATEG_EXISTING = {"services": "product.product_category_services"}  # reuse Odoo's standard category
STOCK_LOCATION = "stock.stock_location_stock"
ACTIVE = {"oui": 1, "o": 1, "yes": 1, "1": 1, "non": 0, "n": 0, "no": 0, "0": 0}

out_files = os.path.join(A.out, "files")
out_rej = os.path.join(A.out, "rejected")
out_work = os.path.join(A.out, "work")
for d in (out_files, out_rej, out_work):
    os.makedirs(d, exist_ok=True)

issues = []      # field-level changes / flags (row kept)
log = OrderedDict()


def issue(src, row, code, field, raw, action):
    issues.append({"source": src, "row": row, "key": code, "field": field, "raw_value": "" if raw is None else str(raw), "action": action})


def write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
        w.writerow(header)
        for r in rows:
            w.writerow(["" if r.get(h) is None else r.get(h) for h in header])


def xid(*parts):
    return P + "_" + "_".join(re.sub(r"[^A-Za-z0-9]+", "_", str(p)).strip("_") for p in parts)


def fmt_num(x, digits=3):
    return "" if x is None else f"{x:.{digits}f}"


# ================================================================ CLIENTS
SRC = "Clients"
clients, cmeta = read_sheet(A.xlsx, "Clients", "Code Client")
log["clients_meta"] = cmeta
recs = []
for r in clients:
    row, code = r["_row"], C.text(r.get("Code Client"))
    rec = {"row": row, "code": code, "notes": [], "raw": r}
    name = C.text(r.get("Raison Sociale"))
    if name != (r.get("Raison Sociale") or ""):
        issue(SRC, row, code, "Raison Sociale", r.get("Raison Sociale"), "leading/trailing/double spaces trimmed")
    name, n = C.fix_mojibake(name)
    if n: issue(SRC, row, code, "Raison Sociale", r.get("Raison Sociale"), n)
    name, n = C.name_case(name)
    if n: issue(SRC, row, code, "Raison Sociale", r.get("Raison Sociale"), n + f" -> {name!r}")
    rec["name"] = name
    t = C.key(r.get("Type"))
    rec["kind"] = PARTNER_TYPE.get(t)
    if C.text(r.get("Type")) not in ("Société", "Particulier", "Contact"):
        issue(SRC, row, code, "Type", r.get("Type"), f"normalised to '{rec['kind']}'" if rec["kind"] else "unknown type")
    craw = C.text(r.get("Pays"))
    rec["country"] = COUNTRY.get(C.key(craw)) if craw else None
    if craw and not rec["country"]:
        issue(SRC, row, code, "Pays", craw, "unknown country: left empty")
    elif craw and craw not in ("Tunisie", "France"):
        issue(SRC, row, code, "Pays", craw, f"mapped to {rec['country']}")
    rec["email"], n = C.email(r.get("Email"))
    if n:
        issue(SRC, row, code, "Email", r.get("Email"), n)
        if "invalid" in n:
            rec["notes"].append(f"Legacy email (invalid, not imported): {C.text(r.get('Email'))}")
    rec["phone"], n = C.phone(r.get("Tél"), rec["country"] or "TN")
    if n: issue(SRC, row, code, "Tél", r.get("Tél"), n + (f" -> {rec['phone']}" if rec["phone"] else ""))
    rec["street"] = C.text(r.get("Adresse"))
    rec["city"], n = C.city_case(C.text(r.get("Ville")))
    if n: issue(SRC, row, code, "Ville", r.get("Ville"), n)
    rec["zip"] = C.text(r.get("Code Postal"))
    rec["vat"] = C.text(r.get("Matricule Fiscal")).upper()
    iso, status, n = C.date(r.get("Date Création"))
    if status == "ok":
        rec["notes"].append(f"Legacy creation date: {iso}")
        if n: issue(SRC, row, code, "Date Création", r.get("Date Création"), n + f" -> {iso}")
    elif status in ("ambiguous", "invalid"):
        rec["notes"].append(f"Legacy creation date (AMBIGUOUS, raw value kept): {C.text(r.get('Date Création'))}")
        issue(SRC, row, code, "Date Création", r.get("Date Création"), n)
    rec["date_status"] = status
    val, n = C.number(r.get("Plafond Crédit"))
    rec["credit"] = val
    if n: issue(SRC, row, code, "Plafond Crédit", r.get("Plafond Crédit"), n + f" -> {fmt_num(val)}")
    rem = C.text(r.get("Remarques"))
    if rem:
        rec["notes"].append(f"Legacy remark: {rem}")
    rec["parent_name"] = C.text(r.get("Contact"))
    recs.append(rec)

rejected_partners, merged_partners = [], []
companies = [r for r in recs if r["kind"] in ("company", "individual")]
contacts = [r for r in recs if r["kind"] == "contact"]
for r in recs:
    if not r["kind"]:
        rejected_partners.append({"source": SRC, "row": r["row"], "code": r["code"], "reason": f"unknown Type {r['raw'].get('Type')!r}"})
    elif not r["name"]:
        rejected_partners.append({"source": SRC, "row": r["row"], "code": r["code"], "reason": "empty name"})
companies = [r for r in companies if r["name"]]
contacts = [r for r in contacts if r["name"]]

# --- duplicates: same tax ID, or same normalised name + phone => same company; keep lowest code
parent = {r["code"]: r["code"] for r in companies}


def find(c):
    while parent[c] != c:
        parent[c] = parent[parent[c]]
        c = parent[c]
    return c


def union(a, b, why):
    ra, rb = find(a), find(b)
    if ra != rb:
        lo, hi = sorted([ra, rb])
        parent[hi] = lo
    reasons[(min(a, b), max(a, b))].add(why)


reasons = defaultdict(set)
by_vat, by_np = defaultdict(list), defaultdict(list)
for r in companies:
    if r["vat"]:
        by_vat[re.sub(r"[\s./-]", "", r["vat"])].append(r["code"])
    ph = re.sub(r"\D", "", r["phone"])[-8:]
    nk = C.company_name_key(r["name"])
    if ph and nk:
        by_np[(nk, ph)].append(r["code"])
for k, codes in by_vat.items():
    for c in codes[1:]:
        union(codes[0], c, "same tax ID")
for k, codes in by_np.items():
    for c in codes[1:]:
        union(codes[0], c, "same normalised name + phone")
code_to_rec = {r["code"]: r for r in companies}
survivors = []
for r in companies:
    root = find(r["code"])
    if root == r["code"]:
        survivors.append(r)
    else:
        s = code_to_rec[root]
        why = sorted(set().union(*[v for (a, b), v in reasons.items() if r["code"] in (a, b)]))
        diffs = []
        for f in ("name", "email", "phone", "street", "city", "zip", "vat", "credit"):
            if (r.get(f) or "") != (s.get(f) or ""):
                diffs.append(f"{f}: kept {s.get(f)!r}, dropped {r.get(f)!r}")
        merged_partners.append({"source": SRC, "row": r["row"], "merged_code": r["code"], "into_code": root,
                                "rule": " + ".join(why), "differences": "; ".join(diffs),
                                "merged_row_notes": " | ".join(r["notes"])})
        s["notes"].append(f"Merged legacy duplicate {r['code']} (row {r['row']}, rule: {' + '.join(why)})")
alias = {r["code"]: find(r["code"]) for r in companies}

# fuzzy candidates that the rule did NOT merge (reported only)
fuzzy = []
for i, a in enumerate(survivors):
    for b in survivors[i + 1:]:
        if C.company_name_key(a["name"]) == C.company_name_key(b["name"]):
            fuzzy.append(f"{a['code']} / {b['code']}: same normalised name, different phone/tax ID (NOT merged)")

# --- contacts: parent by normalised company name (must be unique)
name_index = defaultdict(set)
for r in companies:
    name_index[C.key(r["name"])].add(alias[r["code"]])
    name_index["~" + C.company_name_key(r["name"])].add(alias[r["code"]])
contact_rows = []
for r in contacts:
    cands = name_index.get(C.key(r["parent_name"])) or name_index.get("~" + C.company_name_key(r["parent_name"])) or set()
    if len(cands) != 1:
        rejected_partners.append({"source": SRC, "row": r["row"], "code": r["code"],
                                  "reason": f"parent company {r['parent_name']!r} " + ("not found" if not cands else f"ambiguous {sorted(cands)}")})
        continue
    pc = cands.pop()
    if C.key(r["parent_name"]) != C.key(code_to_rec[pc]["name"]):
        issue(SRC, r["row"], r["code"], "Contact", r["parent_name"], f"parent matched by normalised name -> {pc}")
    r["parent_code"] = pc
    contact_rows.append(r)


def notes_html(notes):
    return "".join(f"<p>{html.escape(n)}</p>" for n in notes)


comp_out = []
for r in sorted(survivors, key=lambda x: x["row"]):
    comp_out.append({"id": xid("partner", r["code"]), "ref": r["code"], "name": r["name"],
                     "is_company": 1 if r["kind"] == "company" else 0,
                     "email": r["email"], "phone": r["phone"], "street": r["street"], "city": r["city"],
                     "zip": r["zip"], "country_id/id": COUNTRY_XMLID.get(r["country"], ""), "vat": r["vat"],
                     "credit_limit": fmt_num(r["credit"]), "customer_rank": 1, "comment": notes_html(r["notes"])})
cont_out = []
for r in contact_rows:
    cont_out.append({"id": xid("partner", r["code"]), "ref": r["code"], "name": r["name"],
                     "parent_id/id": xid("partner", r["parent_code"]), "type": "contact", "is_company": 0,
                     "email": r["email"], "phone": r["phone"], "comment": notes_html(r["notes"])})

# ================================================================ ARTICLES
SRC = "Articles"
arts, ameta = read_sheet(A.xlsx, "Articles", "Réf")
log["articles_meta"] = ameta
products, rejected_products, merged_products = OrderedDict(), [], []
categs = OrderedDict()
stock_lines, rejected_stock = [], []
barcodes = {}
for r in arts:
    row = r["_row"]
    ref = C.text(r.get("Réf"))
    if isinstance(r.get("Réf"), (int, float)):
        issue(SRC, row, ref, "Réf", r.get("Réf"), "numeric cell: leading zeros may have been lost in the source")
    if not ref:
        rejected_products.append({"source": SRC, "row": row, "ref": "", "reason": "empty reference"})
        continue
    name = C.text(r.get("Désignation"))
    name, n = C.fix_mojibake(name)
    if n: issue(SRC, row, ref, "Désignation", r.get("Désignation"), n)
    fam = C.text(r.get("Famille"))
    fk = C.key(fam)
    if fk not in categs:
        categs[fk] = {"name": CATEG_NAME.get(fk, fam), "spellings": set(), "rows": []}
    categs[fk]["spellings"].add(fam)
    categs[fk]["rows"].append(row)
    tkey = C.key(r.get("Type"))
    ptype = PRODUCT_TYPE.get(tkey)
    if not ptype:
        rejected_products.append({"source": SRC, "row": row, "ref": ref, "reason": f"unknown product Type {r.get('Type')!r}"})
        continue
    if C.text(r.get("Type")) not in ("Stockable", "Consommable", "Service"):
        issue(SRC, row, ref, "Type", r.get("Type"), "case normalised")
    ukey = C.key(r.get("Unité"))
    uom = UOM.get(ukey)
    if not uom:
        rejected_products.append({"source": SRC, "row": row, "ref": ref, "reason": f"unknown unit {r.get('Unité')!r}"})
        continue
    if ukey not in ("piece", "heure"):
        issue(SRC, row, ref, "Unité", r.get("Unité"), f"mapped to {uom.split('.')[-1]} (no matching Odoo UoM)")
    price, n = C.number(r.get("Prix Vente HT"))
    if price is None:
        issue(SRC, row, ref, "Prix Vente HT", r.get("Prix Vente HT"), "EMPTY sales price: imported as 0.000 (open question)")
        price = 0.0
    elif n:
        issue(SRC, row, ref, "Prix Vente HT", r.get("Prix Vente HT"), n + f" -> {fmt_num(price)}")
    cost, n = C.number(r.get("Coût"))
    if cost is None:
        if ptype[0] != "service":
            issue(SRC, row, ref, "Coût", r.get("Coût"), "empty cost: imported as 0.000")
        cost = 0.0
    elif n:
        issue(SRC, row, ref, "Coût", r.get("Coût"), n + f" -> {fmt_num(cost)}")
    traw = C.text(r.get("TVA")).replace("%", "").replace(",", ".").strip()
    traw = traw[:-2] if traw.endswith(".0") else traw
    tax = TAX.get(traw)
    if not tax:
        rejected_products.append({"source": SRC, "row": row, "ref": ref, "reason": f"unmapped VAT {r.get('TVA')!r}"})
        continue
    if C.text(r.get("TVA")) != traw + "%":
        issue(SRC, row, ref, "TVA", r.get("TVA"), f"read as {traw}%")
    bc = C.text(r.get("Code Barre"))
    act = ACTIVE.get(C.key(r.get("Actif")), None)
    if act is None:
        issue(SRC, row, ref, "Actif", r.get("Actif"), "unknown value: imported as active")
        act = 1
    stock, n = C.number(r.get("Stock Initial"))
    if n and stock is not None: issue(SRC, row, ref, "Stock Initial", r.get("Stock Initial"), n + f" -> {stock:g}")
    rec = {"row": row, "ref": ref, "name": name, "fk": fk, "type": ptype[0], "storable": ptype[1], "uom": uom,
           "price": price, "cost": cost, "tax": tax, "barcode": bc, "active": act, "stock": stock}
    if ref in products:
        s = products[ref]
        diffs = [f"{f}: kept {s[f]!r}, dropped {rec[f]!r}" for f in ("name", "price", "cost", "barcode", "stock", "uom", "tax", "active") if s[f] != rec[f]]
        merged_products.append({"source": SRC, "row": row, "ref": ref, "into_row": s["row"],
                                "rule": "same reference (first occurrence kept)", "differences": "; ".join(diffs)})
        continue
    if bc and bc in barcodes:
        issue(SRC, row, ref, "Code Barre", bc, f"barcode already used by {barcodes[bc]}: not imported on this product")
        rec["barcode"] = ""
    elif bc:
        barcodes[bc] = ref
    products[ref] = rec

categ_out, categ_xmlid = [], {}
for fk, c in categs.items():
    if fk in CATEG_EXISTING:
        categ_xmlid[fk] = CATEG_EXISTING[fk]
        continue
    categ_xmlid[fk] = xid("categ", C.strip_accents(c["name"]).lower())
    categ_out.append({"id": categ_xmlid[fk], "name": c["name"]})
    if len(c["spellings"]) > 1 or c["name"] not in c["spellings"]:
        issue(SRC, ",".join(map(str, c["rows"])), "", "Famille", " / ".join(sorted(c["spellings"])), f"unified as category {c['name']!r}")

prod_out = []
expected_stock = []
for ref, p in products.items():
    prod_out.append({"id": xid("product", ref), "default_code": ref, "name": p["name"],
                     "categ_id/id": categ_xmlid[p["fk"]], "type": p["type"], "is_storable": p["storable"],
                     "uom_id/id": p["uom"], "list_price": fmt_num(p["price"]), "standard_price": fmt_num(p["cost"]),
                     "taxes_id/id": p["tax"], "barcode": p["barcode"], "active": p["active"],
                     "sale_ok": 1, "purchase_ok": 1})
    st = p["stock"]
    if st is None:
        continue
    if st < 0:
        rejected_stock.append({"source": SRC, "row": p["row"], "ref": ref, "quantity": f"{st:g}", "reason": "negative initial stock: not imported (rule)"})
    elif st == 0:
        issue(SRC, p["row"], ref, "Stock Initial", "0", "zero stock: no inventory line needed")
    elif not p["storable"]:
        rejected_stock.append({"source": SRC, "row": p["row"], "ref": ref, "quantity": f"{st:g}",
                               "reason": f"product type '{p['type']}' without inventory tracking (source Type not 'Stockable'): quantity not imported (open question)"})
    elif not p["active"]:
        rejected_stock.append({"source": SRC, "row": p["row"], "ref": ref, "quantity": f"{st:g}", "reason": "archived product with stock: not imported (open question)"})
    else:
        stock_lines.append({"product_id": ref, "location_id/id": STOCK_LOCATION, "inventory_quantity": f"{st:g}"})
        expected_stock.append({"ref": ref, "qty": st, "cost": p["cost"], "value": round(st * p["cost"], 3)})

# ================================================================ PRICELIST
SRC = "tarifs_revendeurs.csv"
prows, pmeta = read_legacy_csv(A.pricelist)
log["pricelist_meta"] = pmeta
pl_out, item_out, rejected_items = OrderedDict(), [], []
seen_items = {}
for r in prows:
    row = r["_row"]
    ref = C.text(r.get("Réf article"))
    lname = C.text(r.get("Liste"))
    plx = xid("pricelist", C.strip_accents(lname).lower())
    if lname and plx not in pl_out:
        pl_out[plx] = {"id": plx, "name": lname, "currency_id/id": "base.TND"}
    price, n = C.number(r.get("Prix"))
    qty, _ = C.number(r.get("Qté min"))
    d1, s1, n1 = C.date(r.get("Début"))
    d2, s2, n2 = C.date(r.get("Fin"))
    reason = None
    if ref not in products:
        reason = f"product {ref!r} does not exist in the Articles sheet"
    elif price is None:
        reason = f"invalid price {r.get('Prix')!r}"
    elif "ambiguous" in (s1, s2) or "invalid" in (s1, s2):
        reason = f"date not interpretable: {n1 or ''} {n2 or ''}".strip()
    elif not products[ref]["active"]:
        issue(SRC, row, ref, "Réf article", ref, "price on an ARCHIVED product (imported)")
    if reason:
        rejected_items.append({"source": SRC, "row": row, "ref": ref, "pricelist": lname, "price": r.get("Prix"), "reason": reason})
        continue
    if n: issue(SRC, row, ref, "Prix", r.get("Prix"), n + f" -> {fmt_num(price)}")
    k = (plx, ref, qty, d1, d2)
    if k in seen_items:
        rejected_items.append({"source": SRC, "row": row, "ref": ref, "pricelist": lname, "price": r.get("Prix"), "reason": f"duplicate of row {seen_items[k]}"})
        continue
    seen_items[k] = row
    item_out.append({"id": xid("plitem", C.strip_accents(lname).lower(), ref, f"{qty or 0:g}"),
                     "pricelist_id/id": plx, "applied_on": "1_product", "display_applied_on": "1_product",
                     "product_tmpl_id/id": xid("product", ref), "compute_price": "fixed", "base": "list_price",
                     "fixed_price": fmt_num(price), "min_quantity": f"{qty or 0:g}",
                     "date_start": f"{d1} 00:00:00" if d1 else "", "date_end": f"{d2} 23:59:59" if d2 else ""})
    if price > products[ref]["price"] > 0:
        issue(SRC, row, ref, "Prix", r.get("Prix"), f"reseller price above list price {fmt_num(products[ref]['price'])}")

# ================================================================ WRITE
FILES = [
    ("01_product_category.csv", ["id", "name"], categ_out),
    ("02_res_partner_companies.csv", ["id", "ref", "name", "is_company", "email", "phone", "street", "city", "zip",
                                       "country_id/id", "vat", "credit_limit", "customer_rank", "comment"], comp_out),
    ("03_res_partner_contacts.csv", ["id", "ref", "name", "parent_id/id", "type", "is_company", "email", "phone", "comment"], cont_out),
    ("04_product_template.csv", ["id", "default_code", "name", "categ_id/id", "type", "is_storable", "uom_id/id",
                                  "list_price", "standard_price", "taxes_id/id", "barcode", "active", "sale_ok", "purchase_ok"], prod_out),
    ("05_product_pricelist.csv", ["id", "name", "currency_id/id"], list(pl_out.values())),
    ("06_product_pricelist_item.csv", ["id", "pricelist_id/id", "applied_on", "display_applied_on", "product_tmpl_id/id",
                                        "compute_price", "base", "fixed_price", "min_quantity", "date_start", "date_end"], item_out),
    ("07_stock_quant_opening.csv", ["product_id", "location_id/id", "inventory_quantity"], stock_lines),
]
for fn, hdr, rows in FILES:
    write_csv(os.path.join(out_files, fn), hdr, rows)

write_csv(os.path.join(out_rej, "res_partner_rejected.csv"), ["source", "row", "code", "reason"], rejected_partners)
write_csv(os.path.join(out_rej, "res_partner_merged_duplicates.csv"), ["source", "row", "merged_code", "into_code", "rule", "differences", "merged_row_notes"], merged_partners)
write_csv(os.path.join(out_rej, "product_template_rejected.csv"), ["source", "row", "ref", "reason"], rejected_products)
write_csv(os.path.join(out_rej, "product_template_merged_duplicates.csv"), ["source", "row", "ref", "into_row", "rule", "differences"], merged_products)
write_csv(os.path.join(out_rej, "product_pricelist_item_rejected.csv"), ["source", "row", "ref", "pricelist", "price", "reason"], rejected_items)
write_csv(os.path.join(out_rej, "stock_quant_rejected.csv"), ["source", "row", "ref", "quantity", "reason"], rejected_stock)
write_csv(os.path.join(out_rej, "field_level_issues.csv"), ["source", "row", "key", "field", "raw_value", "action"], issues)

log["counts"] = {
    "clients_source_rows": len(clients), "companies_and_individuals_source": len(companies),
    "contacts_source": len(contacts), "partners_merged": len(merged_partners),
    "partners_rejected": len(rejected_partners), "companies_out": len(comp_out), "contacts_out": len(cont_out),
    "articles_source_rows": len(arts), "products_merged": len(merged_products), "products_rejected": len(rejected_products),
    "products_out": len(prod_out), "products_archived_out": sum(1 for p in prod_out if not p["active"]),
    "categories_source_distinct_spellings": sum(len(c["spellings"]) for c in categs.values()),
    "categories_out_new": len(categ_out), "categories_reused": [v for k, v in categ_xmlid.items() if k in CATEG_EXISTING],
    "pricelist_source_rows": len(prows), "pricelists_out": len(pl_out), "pricelist_items_out": len(item_out),
    "pricelist_items_rejected": len(rejected_items),
    "stock_source_nonempty": sum(1 for p in products.values() if p["stock"] is not None),
    "stock_lines_out": len(stock_lines), "stock_rejected": len(rejected_stock),
    "field_issues": len(issues),
    "ambiguous_dates": sum(1 for r in recs if r["date_status"] in ("ambiguous", "invalid")),
}
log["expected_stock"] = expected_stock
log["expected_stock_total_qty"] = sum(e["qty"] for e in expected_stock)
log["expected_stock_total_value"] = round(sum(e["value"] for e in expected_stock), 3)
log["fuzzy_not_merged"] = fuzzy
log["merges"] = merged_partners + merged_products
json.dump(log, open(os.path.join(out_work, "transform_log.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
print(json.dumps(log["counts"], indent=1))
print("expected stock qty", log["expected_stock_total_qty"], "value", log["expected_stock_total_value"])

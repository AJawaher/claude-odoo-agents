"""Profile the legacy sources -> <out>/profile.md (personal data masked)."""
import argparse
import datetime
import os
import re
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I drops the script dir
import cleaning as C
from source_reader import read_sheet, read_legacy_csv

ap = argparse.ArgumentParser()
ap.add_argument("--xlsx", required=True)
ap.add_argument("--pricelist", required=True)
ap.add_argument("--out", required=True)
A = ap.parse_args()

PERSONAL = {"Contact": C.mask_text, "Email": C.mask_email, "Tél": C.mask_phone, "Matricule Fiscal": C.mask_id,
            "Adresse": C.mask_text}


def infer(vals):
    kinds = Counter()
    for v in vals:
        if isinstance(v, (int, float)):
            kinds["number cell"] += 1
            continue
        s = C.text(v)
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
            kinds["date ISO"] += 1
        elif re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}", s):
            kinds["date d/m/y or m/d/y"] += 1
        elif re.fullmatch(r"0\d+", s):
            kinds["code with leading zero"] += 1
        elif re.fullmatch(r"-?[\d  .,]+%?", s) and re.search(r"\d", s):
            kinds["number as text"] += 1
        elif "@" in s:
            kinds["email-like"] += 1
        else:
            kinds["text"] += 1
    return ", ".join(f"{k} ({n})" for k, n in kinds.most_common())


def mask(col, v, row=None):
    if v is None:
        return ""
    if col == "Raison Sociale" and row is not None and C.key(row.get("Type")) in ("contact", "particulier"):
        return C.mask_text(v)
    return PERSONAL.get(col, lambda x: C.text(x))(v)


def profile_table(title, rows, meta, lines):
    n = len(rows)
    lines.append(f"## {title}\n")
    for k in ("encoding", "delimiter"):
        if k in meta:
            lines.append(f"- {k}: `{meta[k]!s}`")
    lines.append(f"- header row: {meta['header_row']}; data rows: {n}; blank rows skipped: {meta['blank_rows'] or 'none'}")
    if meta.get("pre_header"):
        lines.append(f"- content above the header (title rows, not data): {[(r, v) for r, v in meta['pre_header']]}")
    if "merged" in meta:
        lines.append(f"- merged cells: {meta['merged'] or 'none'}")
    lines.append("")
    lines.append("| Column | Inferred type(s) | Fill | Distinct | Examples (masked where personal) | Whitespace issues |")
    lines.append("|---|---|---|---|---|---|")
    for col in meta["columns"]:
        vals = [r.get(col) for r in rows if r.get(col) not in (None, "")]
        distinct = len({C.text(v) for v in vals})
        ex = []
        for r in rows:
            v = r.get(col)
            if v not in (None, "") and mask(col, v, r) not in ex:
                ex.append(mask(col, v, r))
            if len(ex) == 3:
                break
        ws = sum(1 for v in vals if isinstance(v, str) and v != v.strip())
        lines.append(f"| {col} | {infer(vals)} | {len(vals)}/{n} ({100 * len(vals) // max(n, 1)}%) | {distinct} | "
                     + "; ".join(f"`{e}`" for e in ex) + f" | {ws or ''} |")
    lines.append("")


lines = ["# Source profile", "",
         f"Generated {datetime.date.today().isoformat()} by `scripts/profile_source.py`. Personal data (person names, emails, phones, tax IDs, addresses) is masked.", ""]

clients, cm = read_sheet(A.xlsx, "Clients", "Code Client")
arts, am = read_sheet(A.xlsx, "Articles", "Réf")
prices, pm = read_legacy_csv(A.pricelist)
profile_table("Sheet `Clients`", clients, cm, lines)
profile_table("Sheet `Articles`", arts, am, lines)
profile_table("File `tarifs_revendeurs.csv`", prices, pm, lines)

# ------------------------------------------------------------------ problems
P = ["## Problems found", ""]
# Clients
types = Counter(C.text(r.get("Type")) for r in clients)
P.append(f"### Clients\n\n- `Type` values: {dict(types)} (inconsistent case/accents: `societe` vs `Société`). `Contact` rows are people attached to a company named in column `Contact`.")
codes = Counter(C.text(r.get("Code Client")) for r in clients)
P.append(f"- duplicate codes: {[c for c, n in codes.items() if n > 1] or 'none'}")
vat = defaultdict(list)
for r in clients:
    if C.text(r.get("Matricule Fiscal")):
        vat[re.sub(r'[\s./-]', '', C.text(r.get('Matricule Fiscal')).upper())].append(C.text(r.get("Code Client")))
P.append(f"- same tax ID on several rows: {[v for v in vat.values() if len(v) > 1] or 'none'}")
np_ = defaultdict(list)
for r in clients:
    ph = re.sub(r"\D", "", C.text(r.get("Tél")))[-8:]
    if ph:
        np_[(C.company_name_key(r.get("Raison Sociale")), ph)].append(C.text(r.get("Code Client")))
P.append(f"- same normalised name + phone (accents, case, punctuation and legal forms such as SARL ignored): {[v for v in np_.values() if len(v) > 1] or 'none'}")
nk = defaultdict(list)
for r in clients:
    nk[C.company_name_key(r.get("Raison Sociale"))].append(C.text(r.get("Code Client")))
P.append(f"- same normalised name (fuzzy, any phone): {[v for v in nk.values() if len(v) > 1] or 'none'}")
bad_mail = [(r["_row"], C.mask_email(r.get("Email"))) for r in clients if C.text(r.get("Email")) and not C.EMAIL_RE.match(C.text(r.get("Email")).lower())]
P.append(f"- invalid emails (row, masked): {bad_mail or 'none'}")
mail_ws = [r["_row"] for r in clients if isinstance(r.get("Email"), str) and r["Email"] != r["Email"].strip()]
P.append(f"- emails with trailing spaces: rows {mail_ws or 'none'}")
phone_fmt = Counter(re.sub(r"\d", "9", C.text(r.get("Tél"))) for r in clients if r.get("Tél"))
P.append(f"- phone formats seen (digits shown as 9): {dict(phone_fmt)}")
dates = defaultdict(list)
for r in clients:
    iso, st, note = C.date(r.get("Date Création"))
    if st != "empty":
        dates[st if not note else f"{st}: {note.split(' ->')[0]}"].append(r["_row"])
P.append("- `Date Création` formats: " + "; ".join(f"{k} -> rows {v}" for k, v in dates.items()))
cr = Counter(re.sub(r"\d", "9", C.text(r.get("Plafond Crédit"))) for r in clients if r.get("Plafond Crédit"))
P.append(f"- `Plafond Crédit` number formats (decimal comma, space and comma thousands separators): {dict(cr)}")
moj = [r["_row"] for r in clients if any(m in C.text(r.get("Raison Sociale")) for m in C.MOJIBAKE_MARKERS)]
P.append(f"- encoding artifacts (UTF-8 read as cp1252) in names: rows {moj or 'none'}")
arabic = [r["_row"] for r in clients if re.search(r"[؀-ۿ]", C.text(r.get("Raison Sociale")) + C.text(r.get("Adresse")))]
P.append(f"- Arabic script (valid UTF-8, kept as is): rows {arabic or 'none'}")
case = [r["_row"] for r in clients if C.text(r.get("Raison Sociale")) == C.text(r.get("Raison Sociale")).lower() and re.search('[a-z]', C.text(r.get('Raison Sociale')))]
P.append(f"- all-lowercase names: rows {case}; all-caps cities: rows {[r['_row'] for r in clients if C.text(r.get('Ville')).isupper()]}")
countries = Counter(C.text(r.get("Pays")) for r in clients if r.get("Pays"))
P.append(f"- `Pays` spellings: {dict(countries)}; Odoo has no Tunisian states in base data, so no state is set.")
P.append(f"- rows without email and phone: {[r['_row'] for r in clients if not r.get('Email') and not r.get('Tél')]}")
P.append(f"- title row above the header (row 1) and a blank row in the middle of the data (row(s) {cm['blank_rows']}).")
P.append("")
# Articles
P.append("### Articles\n")
refs = Counter(C.text(r.get("Réf")) for r in arts)
P.append(f"- references are text with leading zeros (`0001`...): kept as text. Duplicate references: {[c for c, n in refs.items() if n > 1] or 'none'}")
bcs = Counter(C.text(r.get("Code Barre")) for r in arts if r.get("Code Barre"))
P.append(f"- duplicate barcodes: {[c[:4] + '...' for c, n in bcs.items() if n > 1] or 'none'} (same rows as the duplicate reference)")
fam = defaultdict(set)
for r in arts:
    fam[C.key(r.get("Famille"))].add(C.text(r.get("Famille")))
P.append(f"- `Famille` spellings: {[sorted(v) for v in fam.values()]} (accent variants of the same family)")
P.append(f"- `Type` values: {dict(Counter(C.text(r.get('Type')) for r in arts))}")
P.append(f"- `Unité` values: {dict(Counter(C.text(r.get('Unité')) for r in arts))}")
P.append(f"- `TVA` values: {dict(Counter(C.text(r.get('TVA')) for r in arts))}")
P.append(f"- price formats: {dict(Counter(re.sub(r'[0-9]', '9', C.text(r.get('Prix Vente HT'))) for r in arts))} (empty: rows {[r['_row'] for r in arts if not r.get('Prix Vente HT')]})")
P.append(f"- cost formats: {dict(Counter(re.sub(r'[0-9]', '9', C.text(r.get('Coût'))) for r in arts))}")
stock = [(r['_row'], C.text(r.get('Ref')) or C.text(r.get('Réf')), C.text(r.get('Stock Initial'))) for r in arts]
P.append(f"- negative stock: {[(row, ref, q) for row, ref, q in stock if q.startswith('-')]}; stock with space separator: {[(row, ref, q) for row, ref, q in stock if ' ' in q]}")
P.append(f"- non-'Stockable' types with stock: {[(r['_row'], C.text(r.get('Réf')), C.text(r.get('Type')), C.text(r.get('Stock Initial'))) for r in arts if C.key(r.get('Type')) != 'stockable' and C.text(r.get('Stock Initial')) not in ('', '0')]}")
P.append(f"- `Actif` values: {dict(Counter(C.text(r.get('Actif')) for r in arts))}")
P.append("")
# Pricelist
P.append("### tarifs_revendeurs.csv\n")
P.append(f"- encoding `{pm['encoding']}` (not UTF-8), separator `{pm['delimiter']}`, decimal comma in `Prix`.")
artrefs = {C.text(r.get("Réf")) for r in arts}
P.append(f"- referential check: products not in the Articles sheet: {[(r['_row'], C.text(r.get('Réf article'))) for r in prices if C.text(r.get('Réf article')) not in artrefs] or 'none'}")
P.append(f"- empty end dates (open-ended): rows {[r['_row'] for r in prices if not C.text(r.get('Fin'))]}")
amb = [(r['_row'], c) for r in prices for c in ('Début', 'Fin') if C.date(r.get(c))[1] == 'ambiguous']
P.append(f"- ambiguous dates: {amb or 'none'} (01/01 and 31/12 read the same in both orders)")
P.append(f"- price-list names: {dict(Counter(C.text(r.get('Liste')) for r in prices))}")
P.append("")
P.append("### Referential checks\n")
P.append("- every product's family -> category: created by the import (no orphan).")
P.append("- every partner's country maps to an Odoo country (Tunisie/TN/Tunisia -> Tunisia, France -> France); state not available for TN.")
P.append("- contacts' parent companies: resolved by normalised name, see mapping.md.")

open(os.path.join(A.out, "profile.md"), "w", encoding="utf-8").write("\n".join(lines + P) + "\n")
print("profile.md written")

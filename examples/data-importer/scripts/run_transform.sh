#!/bin/bash
# Rebuild all import files from the source extract. Paths can be overridden:
#   SRC_DIR=/path/to/source OUT_DIR=/path/to/output PY=/path/to/python bash run_transform.sh
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC_DIR="${SRC_DIR:-$(dirname "$HERE")/source}"
OUT_DIR="${OUT_DIR:-$(dirname "$HERE")}"
PY="${PY:-python3}"   # any Python 3 with openpyxl, e.g. Odoo's venv
"$PY" -I "$HERE/profile_source.py" --xlsx "$SRC_DIR/export_legacy_clients_articles.xlsx" --pricelist "$SRC_DIR/tarifs_revendeurs.csv" --out "$OUT_DIR"
"$PY" -I "$HERE/transform.py" --xlsx "$SRC_DIR/export_legacy_clients_articles.xlsx" --pricelist "$SRC_DIR/tarifs_revendeurs.csv" --out "$OUT_DIR" --company-id "${COMPANY_ID:-1}"

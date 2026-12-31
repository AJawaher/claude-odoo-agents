"""Read the legacy export exactly as delivered (no cleaning here).

Returns lists of dicts with the source row number kept in '_row' so every
transformation / rejection can be traced back to the client's file.
"""
import csv
import io
import openpyxl


def _find_header(ws, marker):
    for row in ws.iter_rows():
        vals = [c.value for c in row]
        if any(isinstance(v, str) and v.strip() == marker for v in vals):
            return row[0].row, vals
    raise ValueError(f"header '{marker}' not found in sheet {ws.title}")


def read_sheet(path, sheet, marker):
    """Rows below the header row; fully blank rows are skipped but counted."""
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb[sheet]
    hrow, header = _find_header(ws, marker)
    header = [h.strip() if isinstance(h, str) else h for h in header]
    rows, blank_rows, pre_header = [], [], []
    for r in range(1, hrow):
        vals = [c.value for c in ws[r]]
        if any(v not in (None, "") for v in vals):
            pre_header.append((r, [v for v in vals if v not in (None, "")]))
    for row in ws.iter_rows(min_row=hrow + 1):
        vals = [c.value for c in row]
        if all(v is None or (isinstance(v, str) and not v.strip()) for v in vals):
            blank_rows.append(row[0].row)
            continue
        d = {h: v for h, v in zip(header, vals) if h}
        d["_row"] = row[0].row
        rows.append(d)
    meta = {"sheet": sheet, "header_row": hrow, "blank_rows": blank_rows,
            "pre_header": pre_header, "merged": [str(m) for m in ws.merged_cells.ranges],
            "columns": [h for h in header if h]}
    return rows, meta


def read_legacy_csv(path):
    """Detect encoding (UTF-8, else cp1252) and delimiter (; or ,)."""
    raw = open(path, "rb").read()
    try:
        text, enc = raw.decode("utf-8-sig"), "utf-8"
    except UnicodeDecodeError:
        text, enc = raw.decode("cp1252"), "cp1252"
    dialect = csv.Sniffer().sniff(text.splitlines()[0], delimiters=";,\t")
    reader = csv.reader(io.StringIO(text), delimiter=dialect.delimiter)
    lines = list(reader)
    header = [h.strip() for h in lines[0]]
    rows, blank_rows = [], []
    for i, vals in enumerate(lines[1:], start=2):
        if not any(v.strip() for v in vals):
            blank_rows.append(i)
            continue
        d = dict(zip(header, vals))
        d["_row"] = i
        rows.append(d)
    meta = {"encoding": enc, "delimiter": dialect.delimiter, "columns": header,
            "blank_rows": blank_rows, "header_row": 1}
    return rows, meta

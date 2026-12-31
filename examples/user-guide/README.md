# Example: Word user guide – Sales (Odoo 19)

Produced end to end by the [`odoo-module-documenter`](../../.claude/agents/odoo-module-documenter.md) agent on an Odoo 19.0 Community demo database.

- **[Sales - User Guide.docx](Sales%20-%20User%20Guide.docx)**: 12 pages (A4), 9 annotated figures
- **[Sales - User Guide.pdf](Sales%20-%20User%20Guide.pdf)**: the same guide, exported by Microsoft Word

The table of contents is a real Word field: when you open the .docx, Word offers to update it (answer **Yes**).

## Contents

1. Introduction (the sales flow)
2. Access and roles (from the module's security groups and record rules)
3. Navigating the Sales app
4. Create a quotation
5. Confirm a quotation into a sales order
6. Field reference: the quotation form (16 fields, help texts taken from the source code)
7. Reports: Sales Analysis
8. Tips and FAQ
9. Glossary

Annotation colours: **red** for an action (click or fill in), **blue** for information to look at. Badge numbers match the numbered steps in the text.

## How it is built

| Path | Role |
|---|---|
| [`capture/NN-*.js`](capture/) | Playwright scripts, one per section, that drive Odoo and take annotated screenshots at double resolution. Dependent procedures pass the order number through `.tmp/so.txt`. |
| [`lib/annotate.js`](lib/annotate.js) | Red and blue boxes with numbered badges, union boxes, text-only boxes and badge placement that avoids labels |
| [`content/guide.json`](content/guide.json) | **All the text**: paragraphs, numbered steps, notes, tables and image references. Edit it and rebuild, with no recapture needed. |
| [`build-docx.js`](build-docx.js) | Builds the .docx with the [`docx`](https://www.npmjs.com/package/docx) library: cover page, TOC field, heading styles, real numbered lists, captions, repeating table headers, "Page X of Y" |
| [`tools/check-docx.ps1`](tools/check-docx.ps1) | Structure check: media count, headings, TOC field, captions, `updateFields` |
| [`tools/export-pdf.ps1`](tools/export-pdf.ps1) | PDF export through Word COM (read-only, TOC updated, and only the Word processes the script started are closed) |

## Rebuild

```powershell
cd examples/user-guide
npm install
node build-docx.js                                    # after editing content/guide.json
powershell -File tools\check-docx.ps1 -Docx "$PWD\Sales - User Guide.docx"
powershell -File tools\export-pdf.ps1 -Docx "$PWD\Sales - User Guide.docx" -Pdf "$PWD\Sales - User Guide.pdf"   # needs Microsoft Word
```

Recapture the screenshots against your own **test** database (credentials come from environment variables only):

```powershell
$env:ODOO_URL="http://localhost:8069"; $env:ODOO_DB="demo"; $env:ODOO_USER="admin"; $env:ODOO_PASSWORD="admin"
node capture\01-navigation.js; node capture\02-quotation.js; node capture\03-confirm.js; node capture\04-report.js
```

Each capture run creates a quotation tagged `[DOC]` with a timestamped reference. The timestamp stops Odoo flagging the run as a duplicate.
